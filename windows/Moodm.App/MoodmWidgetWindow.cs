using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using Microsoft.UI.Windowing;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Input;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Media.Imaging;
using Microsoft.UI.Xaml.Shapes;
using Microsoft.UI.Xaml.Hosting;
using Microsoft.UI.Composition;
using System.Numerics;
using Moodm.Core;
using WinRT.Interop;
using Windows.Graphics;
using Windows.System;
using Windows.UI;

namespace Moodm_App;

internal sealed class MoodmWidgetWindow : Window
{
    private readonly Func<DashboardSnapshot?> playback;
    private readonly Func<string, Task> command;
    private readonly Action showMain;
    private readonly Action quit;
    private readonly Func<LyricsDocument?>? getLyrics;
    private readonly DispatcherTimer clock = new() { Interval = TimeSpan.FromMilliseconds(100) };
    private readonly List<Visual> barVisuals = [];
    private bool? barsPlaying;
    private readonly Grid root = new() { RequestedTheme = ElementTheme.Dark, Background = new SolidColorBrush(Color.FromArgb(0, 0, 0, 0)) };
    private readonly Stopwatch stopwatch = Stopwatch.StartNew();
    private TextBlock time = Text("0:00 / 0:00", 11), title = Text("Esperando música", 18, true), artist = Text("Abre Spotify o cualquier app compatible", 13), album = Text("Moodm se queda en segundo plano", 12);
    private TextBlock lyricActive = Text("", 14, true), lyricUpcoming = Text("", 11);
    private Image cover = new();
    private ImageSource? coverSource;
    private Border artworkFrame = new();
    private ProgressBar progress = new() { Minimum = 0, Maximum = 100, Height = 3 };
    private readonly Border[] equalizer = new Border[5];
    private readonly Grid canvas = new();
    private readonly Border drag = new() { Background = new SolidColorBrush(Color.FromArgb(1, 0, 0, 0)), Height = 28, VerticalAlignment = VerticalAlignment.Top };
    private TextBlock? durationText;
    private Image? fogImage;
    private ImageSource? fogSource;
    private readonly CompositeTransform fogMotion = new() { CenterX = 230, CenterY = 110, ScaleX = 1.07, ScaleY = 1.07 };
    private readonly List<FrameworkElement> controls = [];
    private string mode = "mood", trackKey = "", shownArtwork = "";
    private long basePosition, sampledAt;
    private bool isPlaying, closed;
    private int artGeneration;
    private VisualizerPalette fromPalette = VisualizerPalette.Neutral, toPalette = VisualizerPalette.Neutral;
    private long paletteAt;
    private SolidColorBrush cardBrush = new(Color.FromArgb(200, 24, 23, 22));

    [DllImport("user32.dll")] private static extern bool ReleaseCapture();
    [DllImport("user32.dll")] private static extern nint SendMessage(nint hwnd, int msg, nint wParam, nint lParam);
    [DllImport("dwmapi.dll")] private static extern int DwmSetWindowAttribute(nint hwnd, int attr, ref int attrValue, int attrSize);

    public MoodmWidgetWindow(Func<DashboardSnapshot?> playback, Func<string, Task> command, Action showMain, Action quit, Func<LyricsDocument?>? getLyrics = null)
    {
        this.playback = playback; this.command = command; this.showMain = showMain; this.quit = quit; this.getLyrics = getLyrics;
        Title = "Moodm · Widget"; Content = root; ExtendsContentIntoTitleBar = true;
        if (AppWindow.Presenter is OverlappedPresenter presenter) { presenter.IsAlwaysOnTop = true; presenter.SetBorderAndTitleBar(false, false); presenter.IsResizable = false; }
        
        try
        {
            var hwnd = WindowNative.GetWindowHandle(this);
            int cornerPref = 2; // DWMWCP_ROUND (Windows 11 native round borderless corners)
            DwmSetWindowAttribute(hwnd, 33, ref cornerPref, sizeof(int));
            int noBorder = unchecked((int)0xFFFFFFFE);
            DwmSetWindowAttribute(hwnd, 34, ref noBorder, sizeof(int));
            SystemBackdrop = new DesktopAcrylicBackdrop();
        }
        catch { }

        BuildMood();
        root.ContextFlyout = Menu();
        root.Children.Add(canvas);
        root.Children.Add(drag);
        drag.PointerPressed += (_, e) => { if (e.GetCurrentPoint(drag).Properties.IsLeftButtonPressed) { ReleaseCapture(); SendMessage(WindowNative.GetWindowHandle(this), 0xA1, (nint)2, 0); } };
        var escape = new KeyboardAccelerator { Key = VirtualKey.Escape };
        escape.Invoked += (_, _) => { if (mode == "moodom") SetMode("mood"); };
        root.KeyboardAccelerators.Add(escape);
        clock.Tick += (_, _) => Refresh();
        Activated += (_, e) => { if (e.WindowActivationState == WindowActivationState.Deactivated && mode == "moodom") SetMode("mood"); };
        Closed += (_, _) => { closed = true; artGeneration++; clock.Stop(); root.Children.Clear(); };
        AppWindow.Resize(new SizeInt32(320, 96)); PlaceBottomRight(320, 96);
        clock.Start(); Refresh();
    }

    private static TextBlock Text(string value, double size, bool serif = false) => new() { Text = value, FontSize = size, FontFamily = new FontFamily(serif ? "Georgia" : "Segoe UI"), Foreground = new SolidColorBrush(Color.FromArgb(245, 250, 249, 246)), TextTrimming = TextTrimming.CharacterEllipsis, MaxLines = 1 };
    private MenuFlyout Menu()
    {
        var menu = new MenuFlyout();
        var open = new MenuFlyoutItem { Text = "Abrir Moodm" }; open.Click += (_, _) => showMain(); menu.Items.Add(open);
        var hide = new MenuFlyoutItem { Text = "Volver a miniatura" }; hide.Click += (_, _) => SetMode("mood"); menu.Items.Add(hide);
        menu.Items.Add(new MenuFlyoutSeparator());
        var exit = new MenuFlyoutItem { Text = "Salir de Moodm" }; exit.Click += (_, _) => quit(); menu.Items.Add(exit);
        return menu;
    }
    private void PlaceBottomRight(int width, int height)
    {
        var display = DisplayArea.GetFromWindowId(AppWindow.Id, DisplayAreaFallback.Primary).WorkArea;
        AppWindow.Move(new PointInt32(display.X + display.Width - width - 24, display.Y + display.Height - height - 28));
    }
    private void SetMode(string next)
    {
        if (mode == next) return;
        mode = next;
        AppWindow.Resize(next == "mood" ? new SizeInt32(320, 96) : new SizeInt32(460, 220));
        if (next == "mood") PlaceBottomRight(320, 96);
        Build(); Refresh();
    }
    private void Build() { if (mode == "mood") BuildMood(); else BuildMoodom(); }
    private void RecreateVisuals()
    {
        foreach (var visual in barVisuals) visual.StopAnimation("Scale.Y");
        barVisuals.Clear(); barsPlaying = null;
        time = Text("0:00 / 0:00", 11);
        title = Text("Esperando música", mode == "mood" ? 17 : 19, true);
        artist = Text("Abre una app compatible", mode == "mood" ? 12 : 12);
        album = Text("Moodm · este equipo", 11);
        lyricActive = Text("", 13, true);
        lyricUpcoming = Text("", 11);
        lyricUpcoming.Opacity = .55;
        cover = new Image { Source = coverSource };
        artworkFrame = new Border();
        progress = new ProgressBar { Minimum = 0, Maximum = 100, Height = 2.5 };
        durationText = null;
        fogImage = null;
    }
    private void BuildMood()
    {
        controls.Clear(); canvas.Children.Clear(); RecreateVisuals();
        // Zero outer margin to remove any black boundary artifacts
        var card = new Border { Background = cardBrush, BorderThickness = new Thickness(0), CornerRadius = new CornerRadius(8), Padding = new Thickness(10, 10, 14, 10), Margin = new Thickness(0) };
        var row = new Grid { ColumnSpacing = 10 };
        row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(54) });
        row.ColumnDefinitions.Add(new ColumnDefinition());
        row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        SetArt(artworkFrame, cover, 54, 12, false);
        Grid.SetColumn(artworkFrame, 0); row.Children.Add(artworkFrame);
        var text = new StackPanel { VerticalAlignment = VerticalAlignment.Center, Spacing = 2 };
        text.Children.Add(time); text.Children.Add(title); text.Children.Add(artist);
        Grid.SetColumn(text, 1); row.Children.Add(text);
        var bars = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 3, VerticalAlignment = VerticalAlignment.Center, Height = 24, Margin = new Thickness(4, 0, 0, 0) };
        for (int i = 0; i < equalizer.Length; i++) {
            equalizer[i] = new Border { Width = 3, Height = 24, CornerRadius = new CornerRadius(1.5), VerticalAlignment = VerticalAlignment.Center, Background = new SolidColorBrush(Color.FromArgb(240, 255, 255, 255)) };
            var visual = ElementCompositionPreview.GetElementVisual(equalizer[i]);
            visual.CenterPoint = new Vector3(1.5f, 12, 0);
            visual.Scale = new Vector3(1, .17f, 1);
            barVisuals.Add(visual);
            bars.Children.Add(equalizer[i]);
        }
        Grid.SetColumn(bars, 2); row.Children.Add(bars);
        card.Child = row;
        card.PointerPressed += (_, e) => { if (e.GetCurrentPoint(card).Properties.IsLeftButtonPressed) SetMode("moodom"); };
        canvas.Children.Add(card);
    }
    private void BuildMoodom()
    {
        controls.Clear(); canvas.Children.Clear(); RecreateVisuals();
        // Ethereal diffuse atmosphere background filling the window seamlessly
        fogImage = new Image { Width = 460, Height = 220, Stretch = Stretch.UniformToFill, Opacity = .38, IsHitTestVisible = false, Source = fogSource, RenderTransform = fogMotion };
        canvas.Children.Add(fogImage);
        canvas.Children.Add(new Rectangle { Fill = new LinearGradientBrush { StartPoint = new Windows.Foundation.Point(0, 0), EndPoint = new Windows.Foundation.Point(1, 1), GradientStops = { new GradientStop { Color = Color.FromArgb(170, 32, 28, 25), Offset = 0 }, new GradientStop { Color = Color.FromArgb(220, 16, 16, 16), Offset = 1 } } }, IsHitTestVisible = false });
        
        var card = new Border { Background = new SolidColorBrush(Color.FromArgb(38, 225, 215, 200)), BorderThickness = new Thickness(0), CornerRadius = new CornerRadius(8), Padding = new Thickness(14), Margin = new Thickness(0) };
        var row = new Grid { ColumnSpacing = 14 };
        row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(112) });
        row.ColumnDefinitions.Add(new ColumnDefinition());
        SetArt(artworkFrame, cover, 112, 14, false);
        Grid.SetColumn(artworkFrame, 0);
        artworkFrame.VerticalAlignment = VerticalAlignment.Center;
        row.Children.Add(artworkFrame);

        var right = new Grid { RowSpacing = 4 };
        right.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto }); // Header (close + title/artist)
        right.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) }); // Letra pasante
        right.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto }); // Scrubber Progress
        right.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto }); // Controls

        // Top info + close button
        var topRow = new Grid();
        topRow.ColumnDefinitions.Add(new ColumnDefinition());
        topRow.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

        var meta = new StackPanel { Spacing = 1 };
        meta.Children.Add(title);
        meta.Children.Add(artist);
        Grid.SetColumn(meta, 0);
        topRow.Children.Add(meta);

        var close = new Button { Content = "×", HorizontalAlignment = HorizontalAlignment.Right, VerticalAlignment = VerticalAlignment.Top, Background = new SolidColorBrush(Color.FromArgb(0, 0, 0, 0)), BorderThickness = new Thickness(0), FontSize = 18, Padding = new Thickness(4, 0, 4, 2), Foreground = new SolidColorBrush(Color.FromArgb(190, 255, 255, 255)) };
        close.Click += (_, _) => SetMode("mood");
        Grid.SetColumn(close, 1);
        topRow.Children.Add(close);
        Grid.SetRow(topRow, 0);
        right.Children.Add(topRow);

        // Visualización de la letra pasante (Lyrics container, frosted ambient text)
        var lyricsBox = new Border
        {
            Background = new SolidColorBrush(Color.FromArgb(0, 0, 0, 0)),
            CornerRadius = new CornerRadius(10),
            Padding = new Thickness(10, 6, 10, 6),
            Margin = new Thickness(0, 2, 0, 2),
            VerticalAlignment = VerticalAlignment.Center
        };
        var lyricsStack = new StackPanel { Spacing = 2 };
        lyricsStack.Children.Add(lyricActive);
        lyricsStack.Children.Add(lyricUpcoming);
        lyricsBox.Child = lyricsStack;
        Grid.SetRow(lyricsBox, 1);
        right.Children.Add(lyricsBox);

        // Progress bar and times (matching image 2 scrubber)
        var progressBox = new StackPanel { Spacing = 2, Margin = new Thickness(0, 2, 0, 2) };
        progress.Foreground = new SolidColorBrush(Color.FromArgb(240, 255, 255, 255));
        progressBox.Children.Add(progress);
        var timings = new Grid();
        timings.Children.Add(time);
        Grid.SetColumn(time, 0);
        durationText = Text("", 10);
        durationText.Opacity = .75;
        durationText.HorizontalAlignment = HorizontalAlignment.Right;
        timings.Children.Add(durationText);
        progressBox.Children.Add(timings);
        Grid.SetRow(progressBox, 2);
        right.Children.Add(progressBox);

        // Media controls: |<<, [ > / || ] (solid circular button), >>| matching image 2
        var buttons = new StackPanel { Orientation = Orientation.Horizontal, HorizontalAlignment = HorizontalAlignment.Center, Spacing = 20, Margin = new Thickness(0, 2, 0, 0) };
        buttons.Children.Add(Control("\uE892", () => _ = command("previous"), 14, false));
        buttons.Children.Add(Control("\uE769", () => _ = command("toggle"), 16, true));
        buttons.Children.Add(Control("\uE893", () => _ = command("next"), 14, false));
        Grid.SetRow(buttons, 3);
        right.Children.Add(buttons);

        Grid.SetColumn(right, 1);
        row.Children.Add(right);
        card.Child = row;
        canvas.Children.Add(card);
    }
    private Button Control(string glyph, Action click, double size, bool circled = false)
    {
        var button = new Button
        {
            Content = new FontIcon
            {
                Glyph = glyph,
                FontSize = size,
                Foreground = new SolidColorBrush(circled ? Color.FromArgb(255, 20, 20, 20) : Color.FromArgb(235, 255, 255, 255))
            },
            Background = new SolidColorBrush(circled ? Color.FromArgb(245, 255, 255, 255) : Color.FromArgb(0, 0, 0, 0)),
            BorderThickness = new Thickness(0),
            CornerRadius = new CornerRadius(circled ? 20 : 16),
            Width = circled ? 40 : 32,
            Height = circled ? 40 : 32,
            Padding = new Thickness(0),
            HorizontalContentAlignment = HorizontalAlignment.Center,
            VerticalContentAlignment = VerticalAlignment.Center
        };
        button.Click += (_, _) => click();
        controls.Add(button);
        return button;
    }
    private static void SetArt(Border frame, Image image, double size, double corner = 12, bool border = false)
    {
        frame.Width = frame.Height = size; frame.CornerRadius = new CornerRadius(corner); frame.BorderThickness = new Thickness(border ? 1 : 0); frame.BorderBrush = new SolidColorBrush(Color.FromArgb(0, 0, 0, 0));
        image.Stretch = Stretch.UniformToFill; image.Width = size; image.Height = size; frame.Child = image;
    }
    private void Refresh()
    {
        if (closed) return;
        var snapshot = playback(); var sample = snapshot?.Observed;
        string nextKey = sample?.TrackId ?? snapshot?.Current?.TrackId ?? "";
        bool changed = nextKey != trackKey;
        if (changed) {
            trackKey = nextKey;
            basePosition = sample?.PositionMs ?? (long)(snapshot?.Current?.PositionEndMs ?? 0);
            sampledAt = stopwatch.ElapsedMilliseconds;
            cover.Source = null;
            coverSource = null;
            artGeneration++;
            fogSource = null;
            if (fogImage is not null) fogImage.Source = null;
            shownArtwork = "";
        }
        isPlaying = sample is not null ? sample.State == PlaybackState.Playing : snapshot?.Playback == "Playing";
        long position = sample?.PositionMs ?? (long)(snapshot?.Current?.PositionEndMs ?? 0);
        if (isPlaying && !changed) {
            long estimated = basePosition + Math.Max(0, stopwatch.ElapsedMilliseconds - sampledAt);
            if (sample is not null && Math.Abs(position - estimated) > 2500) { basePosition = position; sampledAt = stopwatch.ElapsedMilliseconds; }
            else position = estimated;
        } else { basePosition = position; sampledAt = stopwatch.ElapsedMilliseconds; }
        long durationMs = sample?.DurationMs ?? snapshot?.Current?.DurationMs ?? 0;
        var titleText = sample?.Title ?? snapshot?.Current?.Title ?? "Esperando música";
        var artistText = sample?.Artist ?? snapshot?.Current?.Artist ?? (snapshot?.Tracking == false ? "Seguimiento pausado" : "Abre una app compatible con Moodm");
        var albumText = sample?.Album ?? snapshot?.Current?.Album ?? "Moodm · este equipo";
        string? artPath = sample is not null ? sample.ArtworkPath : snapshot?.Current?.ArtworkPath;
        time.Text = mode == "mood" ? $"{FormatTime(position)} / {FormatTime(durationMs)}" : FormatTime(position);
        title.Text = titleText; artist.Text = artistText; album.Text = albumText;
        progress.Value = durationMs > 0 ? Math.Clamp(position * 100.0 / durationMs, 0, 100) : 0;
        
        // Fluid atmosphere motion
        double timeSec = stopwatch.ElapsedMilliseconds / 1000.0;
        fogMotion.TranslateX = Math.Sin(timeSec * 0.45) * 10;
        fogMotion.TranslateY = Math.Cos(timeSec * 0.35) * 6;
        fogMotion.ScaleX = fogMotion.ScaleY = 1.05 + Math.Sin(timeSec * 0.2) * .015;

        // The compositor animates independently from media polling and XAML layout.
        // This is a playing indicator, not a measured frequency spectrum.
        if (barsPlaying != isPlaying) {
            barsPlaying = isPlaying;
            for (int i = 0; i < barVisuals.Count; i++) {
                var visual = barVisuals[i]; visual.StopAnimation("Scale.Y");
                if (!isPlaying) { visual.Scale = new Vector3(1, .17f, 1); continue; }
                var animation = visual.Compositor.CreateScalarKeyFrameAnimation();
                animation.Duration = TimeSpan.FromMilliseconds(1100 + i * 137);
                animation.IterationBehavior = AnimationIterationBehavior.Forever;
                animation.InsertKeyFrame(0, .24f + i * .06f);
                animation.InsertKeyFrame(.25f, .92f - i * .08f);
                animation.InsertKeyFrame(.55f, .25f + i * .03f);
                animation.InsertKeyFrame(.8f, .65f + i * .06f);
                animation.InsertKeyFrame(1, .24f + i * .06f);
                visual.StartAnimation("Scale.Y", animation);
            }
        }

        foreach (var button in controls.OfType<Button>()) {
            if (button.Content is FontIcon icon && icon.Glyph is "\uE769" or "\uE768") {
                icon.Glyph = isPlaying ? "\uE769" : "\uE768";
            }
        }
        double fade = Math.Clamp((stopwatch.ElapsedMilliseconds - paletteAt) / 1800.0, 0, 1); fade = fade * fade * (3 - 2 * fade);
        var tint = VisualizerPalette.Mix(fromPalette.Primary, toPalette.Primary, fade);
        var warm = VisualizerPalette.Mix(tint, Color.FromArgb(255, 35, 29, 24), .68);
        cardBrush.Color = Color.FromArgb(174, warm.R, warm.G, warm.B);
        if (changed || shownArtwork != (artPath ?? "")) { shownArtwork = artPath ?? ""; _ = UpdateArtwork(artPath); }
        if (durationText is not null) durationText.Text = FormatTime(durationMs);

        // Visualización de la letra pasante en moodom
        if (mode == "moodom" && lyricActive != null)
        {
            var ldoc = getLyrics?.Invoke();
            if (ldoc != null && ldoc.Lines.Count > 0)
            {
                int activeIdx = LyricsEngine.FindActiveLine(ldoc.Lines, position);
                if (activeIdx >= 0 && activeIdx < ldoc.Lines.Count)
                {
                    var line = ldoc.Lines[activeIdx];
                    long start = line.StartMs;
                    long end = line.EndMs <= start ? (activeIdx + 1 < ldoc.Lines.Count ? ldoc.Lines[activeIdx + 1].StartMs : start + 3200) : line.EndMs;
                    double sweep = end > start ? Math.Clamp((double)(position - start) / (end - start), 0.0, 1.0) : 0.0;
                    string full = line.Text ?? "";
                    int charCount = Math.Clamp((int)Math.Round(sweep * full.Length), 0, full.Length);
                    string done = full.Substring(0, charCount);
                    string rem = full.Substring(charCount);

                    lyricActive.Inlines.Clear();
                    lyricActive.Inlines.Add(new Microsoft.UI.Xaml.Documents.Run { Text = done, Foreground = new SolidColorBrush(Color.FromArgb(255, 255, 255, 255)), FontWeight = Microsoft.UI.Text.FontWeights.SemiBold });
                    lyricActive.Inlines.Add(new Microsoft.UI.Xaml.Documents.Run { Text = rem, Foreground = new SolidColorBrush(Color.FromArgb(140, 220, 225, 225)), FontWeight = Microsoft.UI.Text.FontWeights.Normal });

                    if (lyricUpcoming != null)
                    {
                        lyricUpcoming.Text = activeIdx + 1 < ldoc.Lines.Count ? ldoc.Lines[activeIdx + 1].Text : "";
                    }
                }
                else
                {
                    lyricActive.Inlines.Clear();
                    lyricActive.Text = "···";
                    if (lyricUpcoming != null) lyricUpcoming.Text = "";
                }
            }
            else
            {
                lyricActive.Inlines.Clear();
                lyricActive.Text = ldoc?.Instrumental == true ? "♫ Pista instrumental" : "Letra sincronizada en vivo";
                if (lyricUpcoming != null) lyricUpcoming.Text = "";
            }
        }
    }
    private async Task UpdateArtwork(string? path)
    {
        int generation = ++artGeneration;
        coverSource = path is not null && File.Exists(path) ? new BitmapImage(new Uri(path)) : null;
        cover.Source = coverSource;
        var paletteTask = VisualizerPalette.Load(path); var fogTask = VisualizerPalette.Fog(path);
        var palette = await paletteTask; var fog = await fogTask;
        if (closed || generation != artGeneration) return;
        fogSource = fog ?? coverSource;
        if (fogImage is not null) fogImage.Source = fogSource;
        fromPalette = toPalette; toPalette = palette; paletteAt = stopwatch.ElapsedMilliseconds;
    }
    private static string FormatTime(long ms)
    {
        int sec = (int)Math.Max(0, ms / 1000); return $"{sec / 60}:{sec % 60:D2}";
    }
    public void ToggleVisibility() { SetMode(mode == "mood" ? "moodom" : "mood"); Activate(); }
}

public sealed partial class MainWindow
{
    private MoodmWidgetWindow? widgetWindow;
    private bool exiting;
    private void ToggleWidget()
    {
        if (widgetWindow is null) {
            widgetWindow = new MoodmWidgetWindow(() => snapshot, QueryCommand, () => { AppWindow.Show(); Activate(); if (showAuthOnOpen) { showAuthOnOpen = false; ShowAuth(); } }, ExitMoodm, () => activeLyricsDoc);
            widgetWindow.Closed += (_, _) => widgetWindow = null;
            widgetWindow.Activate();
        } else widgetWindow.ToggleVisibility();
    }
    private async Task QueryCommand(string command)
    { try { await Query("media:" + command); } catch { } }
    private void ExitMoodm()
    {
        exiting = true; widgetWindow?.Close(); dashboardAtmosphere?.Dispose(); timer.Stop(); lyricsClock.Stop(); Close();
    }
}
