using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Shapes;
using Moodm.Core;
using Windows.Foundation;
namespace Moodm_App;
public sealed partial class MainWindow
{
    private string timeChart = "Área";
    private UIElement TimeChart(IEnumerable<(string Name, double Value)> source)
    {
        var data = source.ToArray();
        var host = V(12);
        void Draw() { host.Children.Clear(); host.Children.Add(timeChart == "Barras" ? Bars(data, 180) : AreaChart(data)); }
        var picker = new ComboBox { ItemsSource = new[] { "Área", "Barras" }, SelectedItem = timeChart, Width = 120 };
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(picker, "Tipo de gráfica de tiempo");
        picker.SelectionChanged += (_, _) => { timeChart = picker.SelectedItem?.ToString() ?? "Área"; Draw(); };
        Draw(); return V(16, Split(Txt("Evolución del tiempo", 18, serif: true), picker), host);
    }
    private UIElement AreaChart((string Name, double Value)[] data)
    {
        var c = new Canvas { Width = 640, Height = 220 };
        double max = Math.Max(60000, data.Select(v => v.Value).DefaultIfEmpty().Max());
        for (int i = 0; i <= 3; i++) {
            double y = 180 - i * 52;
            c.Children.Add(new Line { X1 = 52, X2 = 628, Y1 = y, Y2 = y, Stroke = Brush("#293539"), StrokeThickness = 1 });
            var label = Txt($"{max * i / 3 / 3600000:0.#} h", 10, "#8D9DA3"); Canvas.SetLeft(label, 0); Canvas.SetTop(label, y - 7); c.Children.Add(label);
        }
        var area = new Polygon { Fill = new SolidColorBrush(Windows.UI.Color.FromArgb(40, 100, 190, 167)) };
        var line = new Polyline { Stroke = Brush("#A4D3C6"), StrokeThickness = 2.5 };
        area.Points.Add(new Point(52, 180));
        for (int i = 0; i < data.Length; i++) {
            double x = 52 + i * 576.0 / Math.Max(1, data.Length - 1), y = 180 - data[i].Value / max * 156;
            area.Points.Add(new Point(x, y)); line.Points.Add(new Point(x, y));
            var dot = new Ellipse { Width = 7, Height = 7, Fill = Brush("#D8EAE4") };
            ToolTipService.SetToolTip(dot, data[i].Name + " · " + Duration(data[i].Value));
            Canvas.SetLeft(dot, x - 3.5); Canvas.SetTop(dot, y - 3.5); c.Children.Add(dot);
            if (i == 0 || i == data.Length - 1 || i % Math.Max(1, data.Length / 6) == 0) {
                var label = Txt(data[i].Name, 10, "#9AA9AD"); Canvas.SetLeft(label, Math.Min(x - 10, 596)); Canvas.SetTop(label, 195); c.Children.Add(label);
            }
        }
        area.Points.Add(new Point(628, 180)); c.Children.Insert(0, area); c.Children.Add(line);
        return new Viewbox { Child = c, Stretch = Stretch.Uniform, HorizontalAlignment = HorizontalAlignment.Stretch, MaxHeight = 260 };
    }
    private UIElement RankedBars(IEnumerable<(string Name, double Value)> source)
    {
        var data = source.OrderByDescending(x => x.Value).Take(10).ToArray(); var panel = V(17);
        double max = Math.Max(1, data.Select(x => x.Value).DefaultIfEmpty().Max());
        foreach (var value in data) panel.Children.Add(V(6, Split(Txt(value.Name, 13), Txt(Duration(value.Value), 11, "#A9B9BE")),
            new ProgressBar { Minimum = 0, Maximum = max, Value = value.Value, Height = 6, Foreground = Brush("#A5CDBE"), Background = Brush("#263237") }));
        return panel;
    }
    private UIElement ListeningHeatmap(ListeningSession[] rows)
    {
        var grid = new Grid { ColumnSpacing = 4, RowSpacing = 5 };
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(30) });
        for (int h = 0; h < 24; h++) grid.ColumnDefinitions.Add(new ColumnDefinition());
        for (int d = 0; d < 8; d++) grid.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        var values = new double[7,24];
        foreach(var row in rows) values[((int)row.StartedAt.LocalDateTime.DayOfWeek + 6) % 7, row.StartedAt.LocalDateTime.Hour] += row.ListenedMs;
        double max = Math.Max(1, values.Cast<double>().Max()); string[] days = ["L", "M", "X", "J", "V", "S", "D"];
        for (int d = 0; d < 7; d++) {
            var label = Txt(days[d], 10, "#99AAAE"); Grid.SetRow(label, d); grid.Children.Add(label);
            for (int h = 0; h < 24; h++) {
                var cell = new Border { Height = 22, CornerRadius = new CornerRadius(3), Background = new SolidColorBrush(Windows.UI.Color.FromArgb((byte)(25 + values[d,h] / max * 215), 143, 204, 182)) };
                string description = $"{days[d]} · {h:00}:00 · {Duration(values[d,h])}";
                ToolTipService.SetToolTip(cell, description); Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(cell, description);
                Grid.SetRow(cell, d); Grid.SetColumn(cell, h + 1); grid.Children.Add(cell);
            }
        }
        foreach (int h in new[] { 0, 6, 12, 18, 23 }) { var label = Txt($"{h:00}", 9, "#99AAAE"); Grid.SetRow(label, 7); Grid.SetColumn(label, h + 1); grid.Children.Add(label); }
        return V(15, Txt("Tu ritmo de escucha", 18, serif:true), grid, Txt("Día de la semana × hora · más intensidad, más tiempo", 11, "#8D9DA3"));
    }
}
