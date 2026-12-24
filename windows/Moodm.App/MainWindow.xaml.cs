using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Media.Imaging;
using Microsoft.UI.Xaml.Shapes;
using Microsoft.UI.Xaml.Automation;
using Moodm.Core;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.IO.Pipes;
using System.Text.Json;
using Windows.UI;

namespace Moodm_App;
public sealed partial class MainWindow : Window
{
    private readonly DispatcherTimer timer = new() { Interval = TimeSpan.FromSeconds(1) };
    private readonly DispatcherTimer lyricsClock = new() { Interval = TimeSpan.FromMilliseconds(16) };
    private long lastSnapshotObservedTicks = 0;
    private long lastObservedPositionMs = 0;
    private long currentPlaybackClockMs = 0;
    private long lastClockTickTicks = 0;
    private string lastTrackIdForClock = "";
    private string lastTrackKeyForDisplay = "";
    private readonly SemaphoreSlim gate = new(1);
    private DashboardSnapshot? snapshot;
    private LibrarySnapshot library = new([], []);
    private string signature = "", route = "Inicio", libraryTab = "Canciones", period = "Semana", statsTab = "Resumen", activityPeriod = "Todo", settingsTab = "General";
    private string searchTerm = "", sort = "Tiempo";
    private int visibleRows = 50;
    private MusicGroup? detail;
    private string detailKind = "Canciones", detailTab = "Vista general";
    private string selectedGenre = "";
    private readonly Dictionary<string, Button> navButtons = [];
    private TextBlock? liveTitle, liveArtist, liveAlbum, liveTime, livePosition, liveSource, liveState, weekTime;
    private ProgressBar? liveProgress;
    private string displayedArtwork = "";
    private ContentControl? liveArtwork;
    private Button? liveFavorite, liveDetails;
    private bool connectionFailed;
    private readonly CultureInfo spanish = CultureInfo.GetCultureInfo("es-MX");
    private string localName = "", profileFile = "";
    private bool ready;
    private bool showAuthOnOpen;
    private string DataRoot => System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Moodm", "WindowsMvp");
    private string AgentPath => System.IO.Path.Combine(AppContext.BaseDirectory, "agent", "Moodm.Agent.exe");
    private IEnumerable<ListeningSession> AllRows => library.Sessions.Concat(snapshot?.Current is { } c ? new[] { c } : []).Where(s => !s.Excluded);
    private static readonly string[] ChartColors = ["#93BDD0", "#88ABAE", "#8AA58B", "#D7B779", "#B798B6", "#828E9B"];
    public MainWindow()
    {
        InitializeComponent();
        var icon = System.IO.Path.Combine(AppContext.BaseDirectory, "Assets", "moodm.ico"); if (File.Exists(icon)) AppWindow.SetIcon(icon);
        AppWindow.Resize(new Windows.Graphics.SizeInt32(1280, 850));
        ExtendsContentIntoTitleBar = true; SetTitleBar(DragRegion);
        AppWindow.TitleBar.ButtonBackgroundColor = Microsoft.UI.Colors.Transparent;
        AppWindow.TitleBar.ButtonInactiveBackgroundColor = Microsoft.UI.Colors.Transparent;
        AppWindow.TitleBar.ButtonForegroundColor = ColorOf("#B9C2C5");
        AppWindow.Closing += (_, e) => {
            if (exiting || IsPreview) return;
            e.Cancel = true;
            AppWindow.Hide();
            if (widgetWindow is null) ToggleWidget();
        };
        profileFile = System.IO.Path.Combine(DataRoot, "profile.json");
        try { if (File.Exists(profileFile)) localName = JsonSerializer.Deserialize<string>(File.ReadAllText(profileFile)) ?? ""; } catch { }
        LoadPreferences();
        ProfileName.Text = string.IsNullOrWhiteSpace(localName) ? "Tu perfil" : localName;
        DateLabel.Text = DateTime.Now.ToString("dddd, d 'de' MMMM", spanish);
        LoadSocialPreferences();
        foreach (var (name, glyph) in new[] { ("Inicio", "\uE80F"), ("Letras", "\uE93C"), ("Actividad", "\uE8D4"), ("Biblioteca", "\uE8F1"), ("Estadísticas", "\uE9D9"), ("Explorar", "\uE721"), ("Historias", "\uE8A5"), ("Perfil", "\uE77B"), ("Social", "\uE902") }) {
            var content = H(12, new FontIcon { Glyph = glyph, FontSize = 15 }, Txt(Localize(name), 13));
            var b = Btn(content, () => Navigate(name)); b.HorizontalAlignment = HorizontalAlignment.Stretch; b.HorizontalContentAlignment = HorizontalAlignment.Left;
            b.BorderThickness = new Thickness(0); navButtons[name] = b; Navigation.Children.Add(b);
        }
        SettingsNavigation.Content = H(12, new FontIcon { Glyph = "\uE713", FontSize = 15 }, Txt(Localize("Configuración"), 13));
        Root.SizeChanged += (_, e) => { SidebarWidth.Width = new GridLength(e.NewSize.Width < 1000 ? 170 : 184); };
        var visualizerShortcut = new Microsoft.UI.Xaml.Input.KeyboardAccelerator { Key = Windows.System.VirtualKey.V, Modifiers = Windows.System.VirtualKeyModifiers.Control | Windows.System.VirtualKeyModifiers.Shift };
        visualizerShortcut.Invoked += (_, e) => { OpenVisualizer(); e.Handled = true; };
        Root.KeyboardAccelerators.Add(visualizerShortcut);
        var lyricsShortcut = new Microsoft.UI.Xaml.Input.KeyboardAccelerator { Key = Windows.System.VirtualKey.L, Modifiers = Windows.System.VirtualKeyModifiers.Control };
        lyricsShortcut.Invoked += (_, e) => { Navigate(route == "Letras" ? "Inicio" : "Letras"); e.Handled = true; };
        Root.KeyboardAccelerators.Add(lyricsShortcut);
        var widgetShortcut = new Microsoft.UI.Xaml.Input.KeyboardAccelerator { Key = Windows.System.VirtualKey.Number0, Modifiers = Windows.System.VirtualKeyModifiers.Control };
        widgetShortcut.Invoked += (_, e) => { ToggleWidget(); e.Handled = true; };
        Root.KeyboardAccelerators.Add(widgetShortcut);
        var searchShortcut = new Microsoft.UI.Xaml.Input.KeyboardAccelerator { Key = Windows.System.VirtualKey.K, Modifiers = Windows.System.VirtualKeyModifiers.Control };
        searchShortcut.Invoked += (_, e) => { Navigate("Buscar"); e.Handled = true; }; Root.KeyboardAccelerators.Add(searchShortcut);
        Navigation.Children.Add(Btn(H(12, new FontIcon { Glyph = "\uE721", FontSize = 15 }, Txt("Buscar · Ctrl+K", 13)), () => Navigate("Buscar")));
        lyricsClock.Tick += (_, _) => OnLyricsClockTick();
        timer.Tick += async (_, _) => await Refresh(); Closed += (_, _) => { timer.Stop(); lyricsClock.Stop(); dashboardAtmosphere?.Dispose(); visualizer?.Close(); widgetWindow?.Close(); };
        Root.Loaded += async (_, _) => {
            if (IsPreview) { ready = true; LoadPreview(); return; }
            ready = true; Navigate("Inicio");
            try { await Query("status"); } catch { if (File.Exists(AgentPath)) Process.Start(new ProcessStartInfo(AgentPath) { UseShellExecute = false, CreateNoWindow = true }); }
            timer.Start(); lyricsClock.Start(); await Refresh();
            if (Environment.GetCommandLineArgs().Contains("--visualizer")) OpenVisualizer();
            // Automatically launch floating widget companion for desktop, apps and games
            ToggleWidget();
            bool backgroundStart = Environment.GetCommandLineArgs().Contains("--background");
            if (!await account.Restore()) {
                if (backgroundStart) showAuthOnOpen = Environment.GetEnvironmentVariable("MOODM_START_LOCAL") != "1";
                else if (Environment.GetEnvironmentVariable("MOODM_START_LOCAL") == "1") Navigate("Estadísticas");
                else ShowAuth();
            } else { localName = account.Name ?? localName; ProfileName.Text = localName; Render(); }
            if (backgroundStart) AppWindow.Hide();
        };
    }
    private async Task<string> Query(string command)
    {
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(8));
        await using var pipe = new NamedPipeClientStream(".", IpcNames.Pipe, PipeDirection.InOut, PipeOptions.Asynchronous | PipeOptions.CurrentUserOnly);
        await pipe.ConnectAsync(timeout.Token);
        using var reader = new StreamReader(pipe, leaveOpen: true); using var writer = new StreamWriter(pipe, leaveOpen: true) { AutoFlush = true };
        await writer.WriteLineAsync(command.AsMemory(), timeout.Token);
        return await reader.ReadLineAsync(timeout.Token) ?? throw new IOException("El detector no respondió.");
    }
    private async Task Refresh()
    {
        if (!await gate.WaitAsync(0)) return;
        try {
            var next = JsonSerializer.Deserialize<DashboardSnapshot>(await Query("status"));
            if (next?.Status is null) throw new IOException();
            snapshot = next;
            var cur = snapshot.Current;
            var obs = snapshot.Observed;
            long rawObsPos = PlaybackPosition.At(obs?.PositionMs ?? cur?.PositionEndMs ?? 0,
                obs?.DurationMs ?? cur?.DurationMs ?? 0, snapshot.Playback == "Playing",
                obs?.Utc ?? cur?.LastObservedAt ?? DateTimeOffset.UtcNow, DateTimeOffset.UtcNow);
            string trackKey = (obs?.TrackId ?? cur?.TrackId ?? (obs?.Title + ":" + obs?.Artist)) ?? "";
            long nowTicks = Environment.TickCount64;

            if (trackKey != lastTrackIdForClock || string.IsNullOrEmpty(lastTrackIdForClock))
            {
                lastTrackIdForClock = trackKey;
                currentPlaybackClockMs = rawObsPos;
                lastClockTickTicks = nowTicks;
            }
            else
            {
                // Drift correction: if seek occurred (> 2.8s) resync, otherwise gently nudge without jumping backward
                long drift = rawObsPos - currentPlaybackClockMs;
                if (Math.Abs(drift) > 250 || snapshot.Playback != "Playing")
                {
                    currentPlaybackClockMs = rawObsPos;
                    lastClockTickTicks = nowTicks;
                }
                else if (Math.Abs(drift) > 30)
                {
                    currentPlaybackClockMs += drift / 3;
                }
            }
            lastObservedPositionMs = currentPlaybackClockMs;
            lastSnapshotObservedTicks = nowTicks;
            lastClockTickTicks = nowTicks;

            var title = obs?.Title ?? cur?.Title;
            var artist = obs?.Artist ?? cur?.Artist;
            var durationMs = obs?.DurationMs ?? cur?.DurationMs ?? 0;
            CheckAndFetchLyrics(title, artist, durationMs);

            if (connectionFailed) { Notice.IsOpen = false; connectionFailed = false; }
            TrackingStatus.Text = snapshot.Tracking ? "●  Seguimiento activo" : "●  Seguimiento pausado";
            TrackingStatus.Foreground = Brush(snapshot.Tracking ? "#8ACEA3" : "#D7B779");
            var key = string.Join('|', snapshot.History.Select(s => s.Id + s.Excluded)) + ":" + snapshot.Current?.TrackId;
            bool trackChanged = trackKey != lastTrackKeyForDisplay;
            if (trackChanged)
            {
                lastTrackKeyForDisplay = trackKey;
                displayedArtwork = "\0"; // Also clear the old image when the new track has no artwork yet.
                if (liveArtwork is not null) liveArtwork.Content = Artwork(null, cur?.Title ?? obs?.Title ?? "Cargando", 96);
            }
            if (signature != key || (trackChanged && route == "Letras")) {
                var result = JsonSerializer.Deserialize<LibrarySnapshot>(await Query("library"));
                if (result?.Sessions is null) throw new IOException("Actualiza el agente para cargar la biblioteca.");
                library = result; signature = key;
                if (route is not "Configuración" and not "Buscar") Render();
            }
            UpdateLive();
        } catch (Exception ex) {
            connectionFailed = true;
            TrackingStatus.Text = "●  Detector sin conexión"; TrackingStatus.Foreground = Brush("#D7B779");
            Notice.Message = "No se pudo conectar con el detector. " + ex.Message; Notice.IsOpen = true;
        } finally { gate.Release(); }
    }
    private void OnLyricsClockTick()
    {
        long nowTicks = Environment.TickCount64;
        if (lastClockTickTicks > 0 && snapshot?.Playback == "Playing")
        {
            long dt = nowTicks - lastClockTickTicks;
            if (dt > 0 && nowTicks - lastSnapshotObservedTicks < 3000)
            {
                currentPlaybackClockMs += dt;
            }
        }
        lastClockTickTicks = nowTicks;

        long pos = currentPlaybackClockMs + lyricsOffsetMs;
        UpdateLyricsPositionLive(pos);
    }
    private async Task Command(string command)
    {
        try { await Query(command); signature = ""; await Refresh(); if (route == "Configuración") Render(); }
        catch { ShowNotice("No se pudo completar la acción. Comprueba el detector."); }
    }
    private void Navigate(string target)
    {
        route = target; searchTerm = ""; visibleRows = 50; Render(); PageScroll.ChangeView(null, 0, null);
    }
    private void Render()
    {
        if (!ready) return;
        liveTitle = liveArtist = liveAlbum = liveTime = livePosition = liveSource = liveState = weekTime = null;
        liveProgress = null; liveArtwork = null; liveFavorite = null; liveDetails = null; displayedArtwork = "";
        Page.Children.Clear();
        foreach (var (name, button) in navButtons) if (button.Content is StackPanel panel && panel.Children.Count > 1 && panel.Children[1] is TextBlock label) { label.Text = Localize(name); label.Foreground = Brush("#F2F2EF"); }
        if (SettingsNavigation.Content is StackPanel settingsPanel && settingsPanel.Children.Count > 1 && settingsPanel.Children[1] is TextBlock settingsLabel) { settingsLabel.Text = Localize("Configuración"); settingsLabel.Foreground = Brush("#F2F2EF"); }
        foreach (var (name, button) in navButtons) button.Background = Brush(name == route || (route == "Detalle" && name == "Biblioteca") ? "#242C2F" : "#0B1011");
        SettingsNavigation.Background = Brush(route == "Configuración" ? "#242C2F" : "#0B1011");
        switch (route) {
            case "Inicio": Home(); break;
            case "Actividad": Activity(); break;
            case "Biblioteca": Library(); break;
            case "Estadísticas": Statistics(); break;
            case "Detalle": Details(); break;
            case "Género": Genre(); break;
            case "Explorar": Explore(); break;
            case "Historias": Stories(); break;
            case "Perfil": ProfileView(); break;
            case "Social": SocialView(); break;
            case "PerfilExterno": ExternalProfileView(); break;
            case "VistaPublica": PublicPreviewView(); break;
            case "Letras": LyricsView(); break;
            case "Buscar": MusicSearch(); break;
            default: Settings(); break;
        }
        UpdateLive();
    }
    private void Settings_Click(object sender, RoutedEventArgs e) => Navigate("Configuración");
    private void Profile_Click(object sender, RoutedEventArgs e) => Navigate("Perfil");
    private void ShowNotice(string message) { Notice.Message = message; Notice.IsOpen = true; }
    private async Task Export()
    {
        try { var file = JsonSerializer.Deserialize<string>(await Query("export")); await new ContentDialog { XamlRoot = Root.XamlRoot, Title = "Historial exportado", Content = file, CloseButtonText = "Listo", RequestedTheme = ElementTheme.Dark }.ShowAsync(); }
        catch { ShowNotice("No se pudo exportar el historial."); }
    }
    private void OpenFolder() { Directory.CreateDirectory(DataRoot); Process.Start(new ProcessStartInfo(DataRoot) { UseShellExecute = true }); }
    private void OpenDetail(MusicGroup group, string kind) { detail = group; detailKind = kind; detailTab = "Vista general"; Navigate("Detalle"); }
    private static string Duration(double ms) { var t = TimeSpan.FromMilliseconds(Math.Max(0, ms)); return t.TotalHours >= 1 ? $"{(int)t.TotalHours} h {t.Minutes:00} min" : t.TotalMinutes >= 1 ? $"{(int)t.TotalMinutes} min {t.Seconds:00} s" : $"{t.Seconds} s"; }
    private static string PositionText(double ms) { var t = TimeSpan.FromMilliseconds(Math.Max(0, ms)); return $"{(int)t.TotalMinutes}:{t.Seconds:00}"; }
    private static string SourceName(string raw) => raw.Contains("Spotify", StringComparison.OrdinalIgnoreCase) ? "Spotify" : raw.Contains("Chrome", StringComparison.OrdinalIgnoreCase) ? "Chrome" : raw.Contains("msedge", StringComparison.OrdinalIgnoreCase) ? "Edge" : raw.Contains("VLC", StringComparison.OrdinalIgnoreCase) ? "VLC" : raw.Contains("Apple", StringComparison.OrdinalIgnoreCase) ? "Apple Music" : System.IO.Path.GetFileNameWithoutExtension(raw.Split('!')[0]);
    private static Color ColorOf(string hex) {
        if (LightTheme) {
            hex = hex.ToUpperInvariant() switch {
                "#090D0E" or "#080C0D" => "#F6F7F7", "#0B1011" or "#0E1416" or "#101719" => "#EFF2F2",
                "#111719" or "#121D21" or "#141A1C" or "#141A1F" or "#151B1D" or "#171D1F" or "#1A2225" => "#FFFFFF",
                "#202729" or "#20282B" or "#21292C" or "#242C2F" or "#252D30" or "#293439" or "#30393B" => "#D8DEDF",
                "#2A3438" => "#D5E0E3", "#56666D" => "#A5B8BF",
                "#F2F2EF" or "#DCE2E4" or "#C3CBCF" or "#BBC7CD" => "#182226",
                "#9DA7AB" => "#526168",
                _ => hex
            };
            if (hex.Length == 7) {
                var r = Convert.ToByte(hex[1..3], 16); var g = Convert.ToByte(hex[3..5], 16); var b = Convert.ToByte(hex[5..7], 16);
                if (r > 105 && g > 105 && b > 105 && hex is not "#FFFFFF" and not "#F6F7F7" and not "#EFF2F2" and not "#D8DEDF") hex = "#53646C";
            }
        }
        if (hex.Length == 9) {
            return Color.FromArgb(Convert.ToByte(hex[1..3], 16), Convert.ToByte(hex[3..5], 16), Convert.ToByte(hex[5..7], 16), Convert.ToByte(hex[7..9], 16));
        }
        return Color.FromArgb(255, Convert.ToByte(hex[1..3], 16), Convert.ToByte(hex[3..5], 16), Convert.ToByte(hex[5..7], 16));
    }
    private static SolidColorBrush Brush(string hex) => new(ColorOf(hex));
    private static TextBlock Txt(string text, double size = 13, string color = "#F2F2EF", bool serif = false) => new() { Text = Localize(text), FontSize = size, Foreground = Brush(color), FontFamily = new FontFamily(serif ? "Georgia" : "Segoe UI"), TextWrapping = TextWrapping.Wrap, VerticalAlignment = VerticalAlignment.Center };
    private static void DetachFromParent(UIElement? e) {
        if (e == null) return;
        try {
            if (e is FrameworkElement fe && fe.Parent != null) {
                if (fe.Parent is Panel p) p.Children.Remove(e);
                else if (fe.Parent is ContentControl cc) cc.Content = null;
                else if (fe.Parent is Border b) b.Child = null;
                else if (fe.Parent is Viewbox vb) vb.Child = null;
                else if (fe.Parent is ScrollViewer sv) sv.Content = null;
            }
            var vp = VisualTreeHelper.GetParent(e);
            if (vp != null) {
                if (vp is Panel p2) p2.Children.Remove(e);
                else if (vp is ContentControl cc2) cc2.Content = null;
                else if (vp is Border b2) b2.Child = null;
                else if (vp is Viewbox vb2) vb2.Child = null;
                else if (vp is ScrollViewer sv2) sv2.Content = null;
            }
        } catch { }
    }
    private static StackPanel V(double gap, params UIElement?[] elements) {
        var p = new StackPanel { Spacing = gap };
        foreach (var e in elements) {
            if (e != null) {
                DetachFromParent(e);
                try { p.Children.Add(e); } catch { }
            }
        }
        return p;
    }
    private static StackPanel H(double gap, params UIElement?[] elements) { var p = V(gap, elements); p.Orientation = Orientation.Horizontal; return p; }
    private Button Btn(object content, Action action) { var b = new Button { Content = content is string label ? Localize(label) : content }; b.Click += (_, _) => action(); return b; }
    private Button Link(string text, Action action) { var b = Btn(text, action); b.Background = new SolidColorBrush(Microsoft.UI.Colors.Transparent); b.BorderThickness = new Thickness(0); b.Foreground = Brush("#ABC9D6"); b.Padding = new Thickness(0, 6, 0, 6); return b; }
    private static Border Card(UIElement content, double padding = 20) {
        DetachFromParent(content);
        return new Border { Child = content, Padding = new Thickness(padding), CornerRadius = new CornerRadius(8), BorderThickness = new Thickness(1), BorderBrush = Brush("#332A3945"), Background = new LinearGradientBrush { StartPoint = new Windows.Foundation.Point(0, 0), EndPoint = new Windows.Foundation.Point(1, 1), GradientStops = { new GradientStop { Color = Color.FromArgb(215, 18, 24, 28), Offset = 0 }, new GradientStop { Color = Color.FromArgb(195, 12, 17, 21), Offset = 1 } } } };
    }
    private static Grid Columns(params UIElement?[] elements) {
        var g = new Grid { ColumnSpacing = 16 };
        int col = 0;
        foreach (var element in elements) {
            if (element is FrameworkElement fe) {
                DetachFromParent(fe);
                g.ColumnDefinitions.Add(new ColumnDefinition());
                Grid.SetColumn(fe, col++);
                try { g.Children.Add(fe); } catch { }
            }
        }
        return g;
    }
    private static Grid Split(UIElement? left, UIElement? right) {
        DetachFromParent(left);
        DetachFromParent(right);
        var g = Columns(left, right);
        if (g.ColumnDefinitions.Count > 1) g.ColumnDefinitions[1].Width = GridLength.Auto;
        return g;
    }
    private void Heading(string title, string? subtitle = null) { var h = V(6); if (subtitle is not null) h.Children.Add(Txt(Localize(subtitle), 12, "#9DA7AB")); h.Children.Add(Txt(Localize(title), 31, serif: true)); Page.Children.Add(h); }
    private Border Empty(string title, string description, string icon = "\uE8D6") => Card(V(14, new FontIcon { Glyph = icon, FontSize = 28, Foreground = Brush("#88A6B3"), HorizontalAlignment = HorizontalAlignment.Left }, Txt(title, 21, serif: true), Txt(description, 13, "#9DA7AB")), 26);
    private StackPanel Tabs(string[] names, string selected, Action<string> changed) {
        var row = H(5);
        foreach (var name in names) { var b = Btn(Localize(name), () => changed(name)); b.Background = Brush(name == selected ? "#2A3438" : "#141A1C"); b.BorderBrush = Brush(name == selected ? "#56666D" : "#242C2F"); b.Padding = new Thickness(12, 7, 12, 7); AutomationProperties.SetName(b, Localize(name)); row.Children.Add(b); }
        return row;
    }
    private UIElement Artwork(string? path, string label, double size, bool round = false) {
        UIElement content = new FontIcon { Glyph = round ? "\uE77B" : "\uE93C", FontSize = size * .27, Foreground = Brush("#91AAB5") };
        if (!string.IsNullOrWhiteSpace(path) && File.Exists(path)) { var image = new Image { Source = new BitmapImage(new Uri(path)), Stretch = Stretch.UniformToFill, Width = size, Height = size }; image.ImageFailed += (_, _) => image.Visibility = Visibility.Collapsed; content = image; }
        var border = new Border { Width = size, Height = size, CornerRadius = new CornerRadius(round ? size / 2 : 5), Background = new LinearGradientBrush { GradientStops = { new GradientStop { Color = ColorOf("#28383D"), Offset = 0 }, new GradientStop { Color = ColorOf("#121D21"), Offset = 1 } } }, Child = content };
        AutomationProperties.SetName(border, string.IsNullOrEmpty(path) ? "Sin portada: " + label : "Portada: " + label); return border;
    }
    private static Border Metric(string label, string value) => Card(V(7, Txt(value, 25), Txt(label, 11, "#A0AAAE")), 17);
    private UIElement Bars(IEnumerable<(string Label, double Value)> data, double height = 104) {
        var items = data.ToArray(); var max = Math.Max(1, items.Select(d => d.Value).DefaultIfEmpty().Max()); var grid = new Grid { ColumnSpacing = items.Length > 12 ? 4 : 10, Height = height + 26 };
        for (var i = 0; i < items.Length; i++) {
            grid.ColumnDefinitions.Add(new ColumnDefinition());
            var bar = new Border { Height = items[i].Value == 0 ? 1 : Math.Max(2, items[i].Value / max * height), Background = new LinearGradientBrush { StartPoint = new(0, 1), EndPoint = new(0, 0), GradientStops = { new GradientStop { Color = ColorOf("#293E48"), Offset = 0 }, new GradientStop { Color = ColorOf("#A3CADA"), Offset = 1 } } }, CornerRadius = new CornerRadius(1), VerticalAlignment = VerticalAlignment.Bottom };
            ToolTipService.SetToolTip(bar, items[i].Label + " · " + Duration(items[i].Value));
            var cell = new Grid(); cell.RowDefinitions.Add(new RowDefinition()); cell.RowDefinitions.Add(new RowDefinition { Height = new GridLength(22) }); cell.Children.Add(bar);
            var label = Txt(items[i].Label, 10, "#8E9CA2"); label.TextWrapping = TextWrapping.NoWrap; label.HorizontalAlignment = HorizontalAlignment.Center; Grid.SetRow(label, 1); cell.Children.Add(label); Grid.SetColumn(cell, i); grid.Children.Add(cell);
        }
        return grid;
    }
    private UIElement Rankings(IEnumerable<(string Name, double Value)> values, Action<string>? open = null) {
        var rows = values.ToArray(); var total = rows.Sum(r => r.Value); var list = V(15);
        foreach (var (name, value) in rows.Take(7)) {
            var row = new Grid { ColumnSpacing = 12 }; row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1.3, GridUnitType.Star) }); row.ColumnDefinitions.Add(new ColumnDefinition()); row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(40) });
            UIElement title = open is null ? Txt(name, 12, "#C3CBCF") : Link(name, () => open(name)); row.Children.Add(title);
            var progress = new ProgressBar { Value = total > 0 ? value / total * 100 : 0, Maximum = 100, Foreground = Brush("#9ABCCB"), VerticalAlignment = VerticalAlignment.Center }; Grid.SetColumn(progress, 1); row.Children.Add(progress);
            var percent = Txt(total > 0 ? $"{value / total:P0}" : "0 %", 12); percent.HorizontalAlignment = HorizontalAlignment.Right; Grid.SetColumn(percent, 2); row.Children.Add(percent); list.Children.Add(row);
        }
        if (rows.Length == 0) list.Children.Add(Txt("Aquí aparecerán tus primeras escuchas.", 13, "#8E9CA2")); return list;
    }
}



