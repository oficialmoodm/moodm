using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Shapes;
using Windows.UI;

namespace Moodm_App;

// Animated gradient fields and an artwork-derived fog texture, beneath the real UI.
// The effect never captures audio or replaces any dashboard data.
internal sealed class DashboardAtmosphere : Canvas, IDisposable
{
    private readonly Ellipse[] fields = new Ellipse[4];
    private readonly GradientStop[] centers = new GradientStop[4];
    private readonly TranslateTransform[] offsets = new TranslateTransform[4];
    private readonly Image oldArt = new(), art = new();
    private readonly DispatcherTimer clock = new() { Interval = TimeSpan.FromMilliseconds(33) };
    private readonly Windows.UI.ViewManagement.UISettings system = new();
    private VisualizerPalette source = VisualizerPalette.Neutral, current = VisualizerPalette.Neutral, target = VisualizerPalette.Neutral;
    private long transitionStart;
    private string? artworkKey;
    private int generation;
    private bool enabled, disposed, light, playing;
    private double phase;
    private long lastTick;
    public SolidColorBrush Surface { get; } = new();
    public SolidColorBrush Edge { get; } = new();
    public SolidColorBrush Accent { get; } = new();
    public DashboardAtmosphere()
    {
        IsHitTestVisible = false;
        for (int i = 0; i < fields.Length; i++) {
            centers[i] = new GradientStop { Offset = 0 };
            offsets[i] = new TranslateTransform();
            fields[i] = new Ellipse { RenderTransform = offsets[i], Fill = new RadialGradientBrush {
                GradientStops = { centers[i], new GradientStop { Color = Color.FromArgb(0, 0, 0, 0), Offset = 1 } }
            }};
            Children.Add(fields[i]);
        }
        Children.Add(oldArt); Children.Add(art);
        SizeChanged += (_, _) => { Clip = new RectangleGeometry { Rect = new Windows.Foundation.Rect(0, 0, ActualWidth, ActualHeight) }; LayoutFields(); };
        clock.Tick += (_, _) => Draw();
    }
    public void SetState(bool active, bool isLight, bool isPlaying)
    {
        light = isLight; playing = isPlaying;
        if (enabled != active) {
            enabled = active;
            if (active) { lastTick = Environment.TickCount64; clock.Start(); } else clock.Stop();
        }
        if (active) Draw();
    }
    public async Task SetArtwork(string? path)
    {
        string key = path ?? "";
        if (System.IO.File.Exists(path)) key += System.IO.File.GetLastWriteTimeUtc(path!).Ticks;
        if (artworkKey == key || disposed) return;
        artworkKey = key; int request = ++generation;
        var palette = await VisualizerPalette.Load(path);
        var texture = await VisualizerPalette.Fog(path);
        if (disposed || generation != request) return;
        source = current; target = palette;
        oldArt.Source = art.Source; art.Source = texture; transitionStart = Environment.TickCount64;
    }
    private void LayoutFields()
    {
        double w = ActualWidth, h = ActualHeight, size = Math.Max(w, h);
        double[] x = [.15, .8, .55, .2], y = [.15, .35, .9, .75];
        for (int i = 0; i < fields.Length; i++) {
            fields[i].Width = fields[i].Height = size * (.95 - i * .08);
            SetLeft(fields[i], w * x[i] - fields[i].Width / 2);
            SetTop(fields[i], h * y[i] - fields[i].Height / 2);
        }
        foreach (var image in new[] { oldArt, art }) {
            image.Width = image.Height = size * 1.1;
            SetLeft(image, w * .65 - image.Width / 2); SetTop(image, h * .35 - image.Height / 2);
        }
    }
    private void Draw()
    {
        if (disposed || !enabled) return;
        long now = Environment.TickCount64;
        double dt = Math.Clamp((now - lastTick) / 1000.0, 0, .1); lastTick = now;
        bool moving = playing && system.AnimationsEnabled;
        clock.Interval = TimeSpan.FromMilliseconds(moving ? 33 : 100);
        if (moving) phase += dt * .13;
        double t = Math.Clamp((now - transitionStart) / 2200.0, 0, 1); t = t * t * (3 - 2 * t);
        current = new(VisualizerPalette.Mix(source.Primary, target.Primary, t), VisualizerPalette.Mix(source.Secondary, target.Secondary, t), VisualizerPalette.Mix(source.Highlight, target.Highlight, t));
        for (int i = 0; i < fields.Length; i++) {
            var c = i % 2 == 0 ? current.Primary : current.Secondary;
            // Higher saturation and smooth vibrancy
            centers[i].Color = Color.FromArgb((byte)(light ? 70 : 215), c.R, c.G, c.B);
            if (moving) { offsets[i].X = Math.Sin(phase + i * 1.7) * ActualWidth * .12; offsets[i].Y = Math.Cos(phase * .7 + i) * ActualHeight * .10; }
        }
        oldArt.Opacity = (1 - t) * (light ? .20 : .48); art.Opacity = t * (light ? .20 : .48);
        var baseColor = light ? Color.FromArgb(255, 255, 255, 255) : Color.FromArgb(255, 10, 14, 16);
        var surface = VisualizerPalette.Mix(baseColor, current.Primary, light ? .035 : .18);
        Surface.Color = Color.FromArgb(light ? (byte)225 : (byte)150, surface.R, surface.G, surface.B);
        var edge = VisualizerPalette.Mix(baseColor, current.Highlight, light ? .35 : .40);
        Edge.Color = Color.FromArgb(100, edge.R, edge.G, edge.B);
        Accent.Color = light ? VisualizerPalette.Mix(current.Primary, Color.FromArgb(255, 30, 35, 40), .4) : current.Highlight;
    }
    public void Dispose() { disposed = true; generation++; clock.Stop(); oldArt.Source = art.Source = null; }
}

public sealed partial class MainWindow
{
    private DashboardAtmosphere? dashboardAtmosphere;
    private void UpdateDashboardAtmosphere()
    {
        dashboardAtmosphere ??= new DashboardAtmosphere();
        if (AtmosphereHost.Children.Count == 0) AtmosphereHost.Children.Add(dashboardAtmosphere);
        AtmosphereHost.Visibility = Visibility.Visible;
        AtmosphereHost.Opacity = route == "Letras" ? .28 : 1;
        bool minimized = AppWindow.Presenter is Microsoft.UI.Windowing.OverlappedPresenter presenter && presenter.State == Microsoft.UI.Windowing.OverlappedPresenterState.Minimized;
        dashboardAtmosphere.SetState(!minimized && route == "Inicio", LightTheme, snapshot?.Playback == "Playing");
        _ = dashboardAtmosphere.SetArtwork(snapshot?.Observed is { } observed ? observed.ArtworkPath : snapshot?.Current?.ArtworkPath);
        // All cards receive the ambient album tint and glowing essence border
        if (route == "Inicio") StyleCardsRecursive(Page, dashboardAtmosphere.Surface, dashboardAtmosphere.Edge);
        if (liveProgress is not null) liveProgress.Foreground = dashboardAtmosphere.Accent;
    }

    private static void StyleCardsRecursive(UIElement element, Brush surface, Brush edge)
    {
        if (element is Border b && b.Child != null && (b.CornerRadius.TopLeft >= 6 || b.Padding.Top >= 10))
        {
            b.Background = surface;
            b.BorderBrush = edge;
        }
        if (element is Panel p)
        {
            foreach (UIElement child in p.Children)
                StyleCardsRecursive(child, surface, edge);
        }
    }
}
