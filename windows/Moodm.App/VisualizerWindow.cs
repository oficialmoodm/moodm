using Microsoft.UI.Windowing;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Input;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Shapes;
using Moodm.Core;
using Windows.Foundation;
using Windows.System;
using Windows.UI;

namespace Moodm_App;

internal sealed class VisualizerWindow : Window
{
    private readonly Grid root = new() { RequestedTheme = ElementTheme.Dark, Background = new SolidColorBrush(Color.FromArgb(255, 8, 9, 10)) };
    private readonly Canvas canvas = new() { IsHitTestVisible = false };
    private readonly Microsoft.UI.Xaml.Shapes.Path[] rings = new Microsoft.UI.Xaml.Shapes.Path[4];
    private readonly Ellipse[] fog = new Ellipse[3];
    private readonly Image previousArt = new() { Opacity = 0 }, currentArt = new() { Opacity = 0 };
    private readonly TextBlock title = Label("Nada reproduciéndose", 23), artist = Label("", 14), album = Label("", 12), timing = Label("", 12), status = Label("Esperando audio del sistema", 11);
    private readonly VisualizerAudio audio = new();
    private readonly Func<DashboardSnapshot?> playback;
    private readonly DispatcherTimer metadataTimer = new() { Interval = TimeSpan.FromMilliseconds(500) };
    private readonly float[] smooth = new float[96];
    private readonly double[][] trails = Enumerable.Range(0, 4).Select(_ => new double[96]).ToArray();
    private VisualizerPalette palette = VisualizerPalette.Neutral, from = VisualizerPalette.Neutral, target = VisualizerPalette.Neutral;
    private long paletteStart, lastRender;
    private string? artwork;
    private bool closed, reducedMotion;
    private int artworkGeneration;
    private readonly Windows.UI.ViewManagement.UISettings uiSettings = new();
    public VisualizerWindow(Func<DashboardSnapshot?> playback)
    {
        this.playback = playback; Title = "Moodm · Atmósfera"; Content = root;
        AppWindow.Resize(new Windows.Graphics.SizeInt32(1100, 760));
        for (int i = 0; i < fog.Length; i++) { fog[i] = new Ellipse(); canvas.Children.Add(fog[i]); }
        canvas.Children.Add(previousArt); canvas.Children.Add(currentArt);
        for (int i = 0; i < rings.Length; i++) {
            rings[i] = new Microsoft.UI.Xaml.Shapes.Path { StrokeThickness = i == 0 ? 1.35 : .8, Opacity = new[] { .68, .16, .09, .05 }[i] };
            canvas.Children.Add(rings[i]);
        }
        root.Children.Add(canvas);
        var header = new Grid { VerticalAlignment = VerticalAlignment.Top, Margin = new Thickness(30) };
        header.ColumnDefinitions.Add(new ColumnDefinition()); header.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        header.Children.Add(Label("moodm.", 23));
        var options = new StackPanel { Spacing = 14 };
        var full = new Button { Content = "Pantalla completa · F11" }; full.Click += (_, _) => ToggleFull(); options.Children.Add(full);
        var monitor = new Button { Content = "Otro monitor" };
        monitor.Click += (_, _) => {
            var displays = DisplayArea.FindAll(); var current = DisplayArea.GetFromWindowId(AppWindow.Id, DisplayAreaFallback.Primary);
            var next = displays.FirstOrDefault(d => d.DisplayId.Value != current.DisplayId.Value);
            if (next is null) { status.Text = "Solo hay un monitor disponible"; return; }
            AppWindow.SetPresenter(AppWindowPresenterKind.Overlapped);
            AppWindow.Move(new Windows.Graphics.PointInt32(next.WorkArea.X + 40, next.WorkArea.Y + 40));
            AppWindow.SetPresenter(AppWindowPresenterKind.FullScreen);
        }; options.Children.Add(monitor);
        var motion = new ToggleSwitch { Header = "Movimiento reducido", IsOn = !uiSettings.AnimationsEnabled };
        reducedMotion = motion.IsOn; motion.Toggled += (_, _) => reducedMotion = motion.IsOn; options.Children.Add(motion);
        var controls = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 10 };
        controls.Children.Add(new Button { Content = "Opciones", Flyout = new Flyout { Content = options } });
        var close = new Button { Content = "Cerrar · Esc" }; close.Click += (_, _) => Close(); controls.Children.Add(close);
        Grid.SetColumn(controls, 1); header.Children.Add(controls);
        root.Children.Add(header);
        var meta = new StackPanel { Spacing = 5, HorizontalAlignment = HorizontalAlignment.Right, VerticalAlignment = VerticalAlignment.Bottom, Margin = new Thickness(36) };
        foreach (var text in new[] { title, artist, album, timing }) { text.HorizontalAlignment = HorizontalAlignment.Right; meta.Children.Add(text); }
        root.Children.Add(meta);
        var bottom = new StackPanel { Spacing = 6, Margin = new Thickness(30), HorizontalAlignment = HorizontalAlignment.Left, VerticalAlignment = VerticalAlignment.Bottom };
        bottom.Children.Add(status); bottom.Children.Add(Label("Audio del sistema · análisis local · sin grabación", 10)); root.Children.Add(bottom);
        Key(VirtualKey.Escape, () => { if (AppWindow.Presenter.Kind == AppWindowPresenterKind.FullScreen) AppWindow.SetPresenter(AppWindowPresenterKind.Overlapped); else Close(); });
        Key(VirtualKey.F11, ToggleFull);
        metadataTimer.Tick += (_, _) => UpdateMetadata();
        Closed += (_, _) => { closed = true; artworkGeneration++; metadataTimer.Stop(); CompositionTarget.Rendering -= Draw; audio.Dispose(); };
        audio.Start(); metadataTimer.Start(); UpdateMetadata(); CompositionTarget.Rendering += Draw;
    }
    private static TextBlock Label(string value, double size) => new() { Text = value, FontSize = size, Foreground = new SolidColorBrush(Color.FromArgb(255, 230, 230, 227)), MaxWidth = 430, TextTrimming = TextTrimming.CharacterEllipsis };
    private void Key(VirtualKey key, Action action) { var shortcut = new KeyboardAccelerator { Key = key }; shortcut.Invoked += (_, e) => { action(); e.Handled = true; }; root.KeyboardAccelerators.Add(shortcut); }
    private void ToggleFull() => AppWindow.SetPresenter(AppWindow.Presenter.Kind == AppWindowPresenterKind.FullScreen ? AppWindowPresenterKind.Overlapped : AppWindowPresenterKind.FullScreen);
    private async void UpdateMetadata()
    {
        var s = playback(); var observed = s?.Observed;
        title.Text = observed?.Title ?? s?.Current?.Title ?? "Nada reproduciéndose";
        artist.Text = observed?.Artist ?? s?.Current?.Artist ?? "";
        album.Text = observed?.Album ?? s?.Current?.Album ?? "";
        long position = observed?.PositionMs ?? s?.Current?.PositionEndMs ?? 0, duration = observed?.DurationMs ?? s?.Current?.DurationMs ?? 0;
        string Time(long ms) => TimeSpan.FromMilliseconds(Math.Max(0, ms)).ToString(@"mm\:ss");
        timing.Text = (observed?.Source ?? s?.Current?.Source ?? "") + "  ·  " + Time(position) + " / " + (duration > 0 ? Time(duration) : "—");
        string? next = observed is not null ? observed.ArtworkPath : s?.Current?.ArtworkPath;
        if (artwork == next) return;
        artwork = next; int generation = ++artworkGeneration;
        var result = await VisualizerPalette.Load(next);
        var image = await VisualizerPalette.Fog(next);
        if (closed || generation != artworkGeneration) return;
        previousArt.Source = currentArt.Source; currentArt.Source = image;
        from = palette; target = result; paletteStart = Environment.TickCount64;
    }
    private void Draw(object? sender, object args)
    {
        long now = Environment.TickCount64; double dt = Math.Clamp((now - lastRender) / 1000.0, 0, .1);
        if (now - lastRender < (reducedMotion ? 66 : 15)) return;
        lastRender = now;
        double w = root.ActualWidth, h = root.ActualHeight; if (w < 1 || h < 1) return;
        var frame = audio.Latest; double blend = 1 - Math.Exp(-dt * 10);
        for (int i = 0; i < 96; i++) smooth[i] += (float)((frame.Bins[i] - smooth[i]) * blend);
        double t = Math.Clamp((now - paletteStart) / 2000.0, 0, 1); t = t * t * (3 - 2 * t);
        palette = new(VisualizerPalette.Mix(from.Primary, target.Primary, t), VisualizerPalette.Mix(from.Secondary, target.Secondary, t), VisualizerPalette.Mix(from.Highlight, target.Highlight, t));
        double size = Math.Min(w, h), cx = w * .5, cy = h * .48;
        foreach (var art in new[] { previousArt, currentArt }) {
            art.Width = art.Height = size * .62; Canvas.SetLeft(art, cx - art.Width / 2); Canvas.SetTop(art, cy - art.Height / 2);
        }
        previousArt.Opacity = (1 - t) * .18; currentArt.Opacity = t * .18;
        for (int i = 0; i < 3; i++) {
            double diameter = size * (.85 - i * .15);
            fog[i].Width = fog[i].Height = diameter;
            Canvas.SetLeft(fog[i], cx - diameter / 2 + Math.Sin(i * 2) * size * .045);
            Canvas.SetTop(fog[i], cy - diameter / 2 + Math.Cos(i * 2) * size * .035);
            Color color = i == 1 ? palette.Secondary : palette.Primary;
            fog[i].Fill = new RadialGradientBrush { GradientStops = {
                new GradientStop { Color = Color.FromArgb((byte)(70 + frame.Bass * 22), color.R, color.G, color.B), Offset = 0 },
                new GradientStop { Color = Color.FromArgb(0, color.R, color.G, color.B), Offset = 1 } } };
        }
        for (int layer = 0; layer < 4; layer++) {
            var points = new Point[96];
            for (int i = 0; i < 96; i++) {
                double energy = (smooth[(i + 95) % 96] + 2 * smooth[i] + smooth[(i + 1) % 96]) / 4;
                double radius = size * .205 * (1 + (reducedMotion ? 0 : frame.Bass * .055));
                radius += Math.Pow(energy, .8) * size * .085 * (reducedMotion ? .2 : 1);
                if (frame.Rms < .001 && !reducedMotion) radius += Math.Sin(now * .0007) * 1.2;
                if (trails[layer][i] == 0) trails[layer][i] = radius;
                trails[layer][i] += (radius - trails[layer][i]) * (1 - Math.Exp(-dt * (18.0 / (layer + 1))));
                double angle = i / 96.0 * Math.PI * 2 + (reducedMotion ? 0 : now * .000025);
                double r = trails[layer][i] * (1 + layer * .018);
                points[i] = new(cx + Math.Cos(angle) * r, cy + Math.Sin(angle) * r);
            }
            Point Mid(Point a, Point b) => new((a.X + b.X) / 2, (a.Y + b.Y) / 2);
            var figure = new PathFigure { StartPoint = Mid(points[0], points[1]), IsClosed = true, IsFilled = false };
            for (int i = 1; i <= 96; i++) figure.Segments.Add(new QuadraticBezierSegment { Point1 = points[i % 96], Point2 = Mid(points[i % 96], points[(i + 1) % 96]) });
            rings[layer].Data = new PathGeometry { Figures = { figure } };
            rings[layer].Stroke = new SolidColorBrush(palette.Highlight);
        }
        status.Text = audio.Error ?? (frame.Rms < .001 ? "Esperando audio del sistema" : "● Audio del sistema activo");
    }
}

public sealed partial class MainWindow
{
    private VisualizerWindow? visualizer;
    private void OpenAtmosphere()
    {
        // Integrates atmosphere directly in the main window
        if (route != "Inicio" && route != "Letras")
        {
            Navigate("Inicio");
        }
        else
        {
            // Trigger an immediate atmosphere refresh
            UpdateDashboardAtmosphere();
        }
    }

    private void OpenVisualizer()
    {
        if (visualizer is null) { visualizer = new VisualizerWindow(() => snapshot); visualizer.Closed += (_, _) => visualizer = null; }
        visualizer.Activate();
    }
}
