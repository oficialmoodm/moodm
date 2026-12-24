using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Shapes;
using Moodm.Core;
using System.IO;
using System.Text.Json;

namespace Moodm_App;
public sealed partial class MainWindow
{
    private void Statistics()
    {
        Heading("Estadísticas");
        Page.Children.Add(Split(Tabs(["Resumen", "Tiempo", "Géneros", "Artistas", "Álbumes", "Comparativas"], statsTab, t => { statsTab = t; Render(); }), PeriodPicker()));
        var rows = LibraryAnalytics.Period(AllRows, period, DateTime.Today).ToArray();
        var previous = PreviousPeriodRows(period);
        var currentArtists = LibraryAnalytics.Group(rows, "Artistas").Count;
        var currentAlbums = LibraryAnalytics.Group(rows, "Álbumes").Count;
        var metrics = Columns(
            TrendMetric("Tiempo escuchado", Duration(rows.Sum(s => s.ListenedMs)), rows.Sum(s => s.ListenedMs), previous.Sum(s => s.ListenedMs)),
            TrendMetric("Reproducciones", rows.Count(s => s.Qualified).ToString(), rows.Count(s => s.Qualified), previous.Count(s => s.Qualified)),
            TrendMetric("Artistas", currentArtists.ToString(), currentArtists, LibraryAnalytics.Group(previous, "Artistas").Count),
            TrendMetric("Álbumes", currentAlbums.ToString(), currentAlbums, LibraryAnalytics.Group(previous, "Álbumes").Count));
        metrics.ColumnSpacing = 9; Page.Children.Add(metrics);
        if (rows.Length == 0) { Page.Children.Add(Empty("Todavía no hay música en este periodo.", "Prueba con otro periodo o escucha una canción. Moodm empezará a dibujar tus hábitos.")); return; }
        if (statsTab is "Artistas" or "Álbumes") { Page.Children.Add(Card(V(20, Txt(statsTab + " · tiempo escuchado", 22, serif:true), RankedBars(LibraryAnalytics.Group(rows, statsTab).Select(g => (g.Name, g.ListenedMs)))))); return; }
        if (statsTab == "Géneros") { GenreStatistics(rows); return; }
        var days = Enumerable.Range(0, 7).Select(i => (new[] { "L", "M", "X", "J", "V", "S", "D" }[i], rows.Where(s => ((7 + (int)s.StartedAt.LocalDateTime.DayOfWeek - 1) % 7) == i).Sum(s => s.ListenedMs)));
        var hours = Enumerable.Range(0, 24).Select(i => (i % 6 == 0 ? i.ToString() : "", rows.Where(s => s.StartedAt.LocalDateTime.Hour == i).Sum(s => s.ListenedMs)));
        var daily = rows.GroupBy(s => s.StartedAt.LocalDateTime.Date).ToDictionary(g => g.Key, g => g.Sum(s => s.ListenedMs));
        var firstDay = daily.Keys.Min(); var lastDay = daily.Keys.Max();
        var calendar = (lastDay - firstDay).TotalDays > 120
            ? Enumerable.Range(0, (lastDay.Year-firstDay.Year)*12+lastDay.Month-firstDay.Month+1).Select(i => new DateTime(firstDay.Year,firstDay.Month,1).AddMonths(i)).Select(d => (d.ToString("MMM yy",spanish), rows.Where(s => s.StartedAt.LocalDateTime >= d && s.StartedAt.LocalDateTime < d.AddMonths(1)).Sum(s=>s.ListenedMs))).ToArray()
            : Enumerable.Range(0, (int)(lastDay-firstDay).TotalDays+1).Select(i=>firstDay.AddDays(i)).Select(d=>(d.ToString("dd MMM",spanish),daily.GetValueOrDefault(d))).ToArray();
        var dayCard = Card(TimeChart(calendar), 20);
        var genreCard = Card(V(15, Txt("Géneros", 13), Donut(LibraryAnalytics.Genres(rows).Select(g => (g.Name, g.ListenedMs)))), 14);
        var charts = Columns(dayCard, genreCard); charts.ColumnSpacing = 9; Page.Children.Add(charts);
        var sources = rows.GroupBy(s => SourceName(s.Source)).Select(g => (g.Key, g.Sum(s => s.ListenedMs))).OrderByDescending(g => g.Item2);
        if (statsTab is "Tiempo" or "Resumen") {
            var details = Columns(Card(ListeningHeatmap(rows), 20), Card(V(15, Txt("Aplicaciones · tiempo", 18, serif:true), RankedBars(sources)), 20));
            details.ColumnSpacing = 9; Page.Children.Add(details);
        }
        if (statsTab == "Comparativas") { Page.Children.Add(Card(V(20, Txt("Periodo actual y anterior", 22, serif:true), RankedBars(new[] { ("Actual", rows.Sum(s => s.ListenedMs)), ("Anterior", previous.Sum(s => s.ListenedMs)) }), Txt("Tiempo total · periodos completos según el filtro seleccionado", 11, "#9DA7AB")))); return; }
        if (statsTab == "Resumen") {
            var top = LibraryAnalytics.Group(rows, "Canciones").First();
            Page.Children.Add(Card(Split(H(16, Artwork(top.ArtworkPath, top.Name, 66), V(5, Txt("TU CANCIÓN CON MÁS TIEMPO", 10, "#9FBAC7"), Txt(top.Name, 23, serif: true), Txt(top.Artist + " · " + Duration(top.ListenedMs), 12, "#95A6AF"))), Link("Ver canción →", () => OpenDetail(top, "Canciones")))));
        }
        Page.Children.Add(Txt("Los gráficos agrupan cada escucha por su fecha y hora de inicio local. Las reproducciones válidas requieren 30 segundos. Las repeticiones son estimaciones.", 11, "#84969F"));
    }
    private ListeningSession[] PreviousPeriodRows(string selected)
    {
        var today = DateTime.Today;
        var begin = selected switch {
            "Hoy" => today.AddDays(-1),
            "Semana" => today.AddDays(-((7 + (int)today.DayOfWeek - 1) % 7) - 7),
            "Mes" => new DateTime(today.Year, today.Month, 1).AddMonths(-1),
            "Año" => new DateTime(today.Year - 1, 1, 1),
            _ => DateTime.MinValue
        };
        var end = selected switch {
            "Hoy" => today, "Semana" => begin.AddDays(7), "Mes" => begin.AddMonths(1),
            "Año" => begin.AddYears(1), _ => DateTime.MinValue
        };
        return AllRows.Where(s => s.StartedAt.LocalDateTime >= begin && s.StartedAt.LocalDateTime < end).ToArray();
    }
    private UIElement TrendMetric(string label, string value, double current, double previous)
    {
        var change = previous > 0 ? (current - previous) / previous : 0;
        var note = period == "Todo" || previous == 0 ? "Sin comparación anterior" : $"{(change >= 0 ? "↑" : "↓")} {Math.Abs(change):P0} frente al periodo anterior";
        return Card(V(7, Txt(value, 24), Txt(label, 11, "#A0AAAE"), Txt(note, 10, previous == 0 ? "#8C9CA2" : change >= 0 ? "#8ACEA3" : "#E48585")), 14);
    }
    private void GenreStatistics(ListeningSession[] rows)
    {
        var report = GenreAnalytics.Compute(rows);
        var hero = Card(V(12,
            Split(Txt("Perfil de diversidad sonora", 18, serif: true),
                new Border { Background = Brush("#1B2A22"), CornerRadius = new CornerRadius(10), Padding = new Thickness(8, 3, 8, 3), Child = Txt($"✦ {report.Archetype}", 11, "#8ACEA3") }),
            Txt(report.ArchetypeDescription, 12, "#9DA7AB"),
            H(10,
                new Border { Background = Brush("#141D20"), BorderBrush = Brush("#233136"), BorderThickness = new Thickness(1), CornerRadius = new CornerRadius(6), Padding = new Thickness(10, 5, 10, 5), Child = V(2, Txt("Índice de diversidad", 10, "#85949B"), Txt($"{report.DiversityScore * 100:0}%", 12, "#38BDF8")) },
                new Border { Background = Brush("#141D20"), BorderBrush = Brush("#233136"), BorderThickness = new Thickness(1), CornerRadius = new CornerRadius(6), Padding = new Thickness(10, 5, 10, 5), Child = V(2, Txt("Género insignia", 10, "#85949B"), Txt(report.DominantGenre, 12, "#FBBF24")) },
                new Border { Background = Brush("#141D20"), BorderBrush = Brush("#233136"), BorderThickness = new Thickness(1), CornerRadius = new CornerRadius(6), Padding = new Thickness(10, 5, 10, 5), Child = V(2, Txt("Géneros activos", 10, "#85949B"), Txt($"{report.TotalUniqueGenres}", 12, "#A855F7")) },
                new Border { Background = Brush("#141D20"), BorderBrush = Brush("#233136"), BorderThickness = new Thickness(1), CornerRadius = new CornerRadius(6), Padding = new Thickness(10, 5, 10, 5), Child = V(2, Txt("Tiempo analizado", 10, "#85949B"), Txt(Duration(report.TotalListenedMs), 12, "#8ACEA3")) }
            )
        ), 16);
        Page.Children.Add(hero);

        var genres = LibraryAnalytics.Genres(rows);
        Page.Children.Add(Columns(Card(V(15, Txt("Distribución", 14), Donut(genres.Select(g => (g.Name, g.ListenedMs))))), Card(V(15, Txt("Géneros por tiempo", 14), Rankings(genres.Select(g => (g.Name, g.ListenedMs)), name => { selectedGenre = name; Navigate("Género"); })))));
        Page.Children.Add(Card(V(12, Txt("Evolución", 14), GenreEvolution(AllRows))));
        Page.Children.Add(Txt("Algoritmo adaptativo con análisis de entropía de Shannon, tendencias y clasificación inteligente.", 11, "#84969F"));
    }
    private UIElement MonthlyEvolution(IEnumerable<ListeningSession> source)
    {
        var months = Enumerable.Range(0, 6).Select(i => DateTime.Today.AddMonths(i - 5)).Select(d => new DateTime(d.Year, d.Month, 1)).ToArray();
        var rows = source.ToArray();
        var values = months.Select(month => (month.ToString("MMM", spanish), rows.Where(s => s.StartedAt.LocalDateTime >= month && s.StartedAt.LocalDateTime < month.AddMonths(1)).Sum(s => s.ListenedMs))).ToArray();
        return V(10, Bars(values, 126), Txt("Últimos seis meses · tiempo realmente escuchado", 11, "#8A9DA7"));
    }
    private UIElement GenreEvolution(IEnumerable<ListeningSession> source)
    {
        var rows = source.ToArray();
        var genres = LibraryAnalytics.Genres(rows).Take(5).Select(g => g.Name).ToArray();
        var months = Enumerable.Range(0, 6).Select(i => DateTime.Today.AddMonths(i - 5)).Select(d => new DateTime(d.Year, d.Month, 1)).ToArray();
        var byMonth = months.Select(month => LibraryAnalytics.Genres(rows.Where(s => s.StartedAt.LocalDateTime >= month && s.StartedAt.LocalDateTime < month.AddMonths(1))).ToArray()).ToArray();
        var canvas = new Canvas { Width = 440, Height = 155 };
        foreach (var percent in new[] { 0, 25, 50, 75, 100 }) {
            var y = 140 - percent * 1.25;
            canvas.Children.Add(new Line { X1 = 12, X2 = 430, Y1 = y, Y2 = y, Stroke = Brush("#263338"), StrokeThickness = 1 });
        }
        for (var index = 0; index < genres.Length; index++) {
            var genre = genres[index];
            var line = new Polyline { Stroke = Brush(ChartColors[index % ChartColors.Length]), StrokeThickness = 2 };
            for (var month = 0; month < months.Length; month++) {
                var total = byMonth[month].Sum(g => g.ListenedMs);
                var amount = byMonth[month].FirstOrDefault(g => g.Name.Equals(genre, StringComparison.OrdinalIgnoreCase))?.ListenedMs ?? 0;
                line.Points.Add(new Windows.Foundation.Point(12 + month * 83.6, 140 - (total <= 0 ? 0 : amount / total * 125)));
            }
            canvas.Children.Add(line);
        }
        var labels = H(13); foreach (var month in months) labels.Children.Add(Txt(month.ToString("MMM", spanish), 10, "#8E9CA2"));
        var legend = H(13); for (var i = 0; i < genres.Length; i++) legend.Children.Add(H(5, new Ellipse { Width = 7, Height = 7, Fill = Brush(ChartColors[i % ChartColors.Length]) }, Txt(genres[i], 10, "#9DA7AB")));
        return V(9, legend, canvas, labels);
    }
    private ComboBox PeriodPicker() {
        var periods = new[] { "Hoy", "Semana", "Mes", "Año", "Todo" };
        var combo = new ComboBox { Width = 128, ItemsSource = periods.Select(Localize).ToArray(), SelectedIndex = Math.Max(0, Array.IndexOf(periods, period)) };
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(combo, "Periodo de estadísticas");
        combo.SelectionChanged += (_, _) => { period = combo.SelectedIndex >= 0 ? periods[combo.SelectedIndex] : "Semana"; Render(); }; return combo;
    }
    private UIElement Donut(IEnumerable<(string Name, double Value)> values) {
        var items = values.Where(v => v.Value > 0).OrderByDescending(v => v.Value).ToArray();
        if (items.Length == 0) return Txt("Sin tiempo registrado todavía.", 13, "#9DA7AB");
        if (items.Length > 5) items = items.Take(5).Append(("Otros", items.Skip(5).Sum(i => i.Value))).ToArray();
        var sum = items.Sum(i => i.Value); var canvas = new Canvas { Width = 132, Height = 132 };
        canvas.Children.Add(new Ellipse { Width = 116, Height = 116, Stroke = Brush("#263337"), StrokeThickness = 16, Margin = new Thickness(8) });
        var offset = -Math.PI / 2; var legend = V(10); var index = 0;
        foreach (var (name, value) in items) {
            var angle = value / sum * Math.PI * 2; var steps = Math.Max(2, (int)(angle * 50));
            var line = new Polyline { Stroke = Brush(ChartColors[index % ChartColors.Length]), StrokeThickness = 16 };
            for (var i = 0; i <= steps; i++) { var a = offset + angle * i / steps; line.Points.Add(new Windows.Foundation.Point(66 + 50 * Math.Cos(a), 66 + 50 * Math.Sin(a))); }
            canvas.Children.Add(line); offset += angle;
            legend.Children.Add(H(8, new Ellipse { Width = 7, Height = 7, Fill = Brush(ChartColors[index++ % ChartColors.Length]), VerticalAlignment = VerticalAlignment.Center }, Txt($"{name}   {value / sum:P0}", 11, "#BBC7CD")));
        }
        var center = new Grid { Width = 132, Height = 132 }; center.Children.Add(Txt("Tu música", 11, "#B8CCD6")); ((TextBlock)center.Children[0]).HorizontalAlignment = HorizontalAlignment.Center; canvas.Children.Add(center);
        return H(20, canvas, legend);
    }
    private void Details()
    {
        if (detail is null) { Navigate("Biblioteca"); return; }
        // Recompute from the complete local library after a new listen or exclusion.
        var current = LibraryAnalytics.Group(AllRows, detailKind).FirstOrDefault(g => g.Id == detail.Id);
        if (current is not null) detail = current;
        else { Navigate("Biblioteca"); return; }
        var g = detail;
        if (detailKind == "Artistas") { ArtistProfileShell(g.Name); return; }
        Page.Children.Add(Link("‹  Biblioteca", () => Navigate("Biblioteca")));
        var label = detailKind == "Artistas" ? "ARTISTA" : detailKind == "Álbumes" ? "ÁLBUM" : "CANCIÓN";
        var heroInfo = V(9, Txt(label, 10, "#94B6C6"), Txt(g.Name, 37, serif: true));
        if (detailKind != "Artistas") heroInfo.Children.Add(Link(string.IsNullOrWhiteSpace(g.Artist) ? "Artista no informado" : g.Artist, () => { var artist = LibraryAnalytics.Group(AllRows, "Artistas").FirstOrDefault(a => a.Name.Equals(g.Artist, StringComparison.OrdinalIgnoreCase)); if (artist is not null) OpenDetail(artist, "Artistas"); }));
        heroInfo.Children.Add(Txt(detailKind == "Canciones" ? g.Album : "Tu historia con " + g.Name, 13, "#9EAFB7"));
        if (detailKind == "Canciones") heroInfo.Children.Add(Btn(library.Favorites.Contains(g.Id) ? "♥  Favorita personal" : "♡  Marcar favorita", () => _ = Command("favorite:" + g.Id)));
        else heroInfo.Children.Add(Txt("Metadatos de tus sesiones locales", 11, "#7C939F"));
        var hero = Columns(Artwork(g.ArtworkPath, g.Name, 162, detailKind == "Artistas"), heroInfo); hero.ColumnDefinitions[0].Width = new GridLength(162); hero.ColumnSpacing = 28;
        Page.Children.Add(Card(hero, 25));
        var tabs = detailKind == "Artistas" ? new[] { "Vista general", "Tu actividad", "Canciones", "Álbumes", "Información" } : new[] { "Vista general", "Tu actividad", "Información" };
        Page.Children.Add(Tabs(tabs, detailTab, t => { detailTab = t; Render(); }));
        Page.Children.Add(Columns(Metric("Tiempo escuchado", Duration(g.ListenedMs)), Metric("Reproducciones válidas", g.Plays.ToString()), Metric("Canciones escuchadas", g.TrackCount.ToString()), Metric("Días diferentes", g.Sessions.Select(s => s.StartedAt.LocalDateTime.Date).Distinct().Count().ToString())));
        if (detailTab == "Información") {
            Page.Children.Add(Empty("Información que podemos confirmar.", "Moodm conserva el título, artista y álbum compartidos por tu reproductor. La biografía, el año de publicación, la discografía completa y las colaboraciones requieren una fuente de metadatos que todavía no está conectada."));
            Page.Children.Add(Card(V(12, Txt("Primera escucha registrada", 13), Txt(g.Sessions.Min(s => s.StartedAt).LocalDateTime.ToString("d 'de' MMMM 'de' yyyy", spanish), 22, serif: true), Txt("Última escucha: " + g.Sessions.Max(s => s.StartedAt).LocalDateTime.ToString("g", spanish), 12, "#9DA7AB")))); return;
        }
        if (detailTab == "Tu actividad") { Page.Children.Add(SessionTable(g.Sessions)); return; }
        if (detailTab == "Álbumes" || (detailKind == "Artistas" && detailTab == "Vista general")) {
            var albums = LibraryAnalytics.Group(g.Sessions, "Álbumes"); Page.Children.Add(Txt("Álbumes en tu historial", 23, serif: true));
            Page.Children.Add(albums.Count == 0 ? Empty("Sin álbumes informados.", "El reproductor no ha compartido el álbum de estas escuchas.") : GroupCards(albums, "Álbumes"));
        }
        if (detailKind != "Canciones") { Page.Children.Add(Txt("Canciones", 23, serif: true)); Page.Children.Add(TrackTable(LibraryAnalytics.Group(g.Sessions, "Canciones"))); }
        else {
            var known = g.Sessions.Where(s => s.DurationMs > 0).ToArray(); var complete = known.Length == 0 ? "—" : known.Average(s => Math.Min(1, s.ListenedMs / s.DurationMs)).ToString("P0");
            Page.Children.Add(Columns(Metric("Finalización media", complete), Metric("Posibles repeticiones", g.Sessions.Count(s => s.RepeatCandidate).ToString()), Metric("Omitidas", g.Sessions.Count(s => s.Skipped).ToString())));
            Page.Children.Add(Txt("Tus escuchas", 23, serif: true)); Page.Children.Add(SessionTable(g.Sessions));
        }
    }
    private void Genre()
    {
        Page.Children.Add(Link("‹  Géneros", () => { libraryTab = "Géneros"; Navigate("Biblioteca"); }));
        Heading(selectedGenre, "Los matices de tu música.");
        var rows = AllRows.Where(s => selectedGenre == "Sin clasificar" ? s.Genres.Length == 0 : s.Genres.Contains(selectedGenre, StringComparer.OrdinalIgnoreCase)).ToArray();
        var allocated = LibraryAnalytics.Genres(AllRows).FirstOrDefault(g => g.Name == selectedGenre)?.ListenedMs ?? 0;
        Page.Children.Add(Columns(Metric("Tiempo asignado a este género", Duration(allocated)), Metric("Canciones", rows.Select(s => s.TrackId).Distinct().Count().ToString()), Metric("Artistas", LibraryAnalytics.Group(rows, "Artistas").Count.ToString())));
        Page.Children.Add(Card(V(12, Txt("Evolución", 14), MonthlyEvolution(rows))));
        Page.Children.Add(Card(V(16, Txt("Artistas principales", 22, serif: true), Rankings(LibraryAnalytics.Group(rows, "Artistas").Select(a => (a.Name, a.ListenedMs)), name => { var a = LibraryAnalytics.Group(rows, "Artistas").First(a => a.Name == name); OpenDetail(a, "Artistas"); }))));
        Page.Children.Add(TrackTable(LibraryAnalytics.Group(rows, "Canciones")));
        Page.Children.Add(Txt("El total de género reparte el tiempo entre las etiquetas disponibles. Las canciones muestran su tiempo completo.", 11, "#8A9DA7"));
    }
    private void Explore()
    {
        Heading("Explorar", "Vuelve a encontrar lo que ya forma parte de ti.");
        Page.Children.Add(Txt("Artistas de tu biblioteca", 22, serif: true));
        var artists = LibraryAnalytics.Group(AllRows, "Artistas");
        Page.Children.Add(artists.Count == 0 ? Empty("Tus artistas aparecerán aquí.", "Escucha desde una aplicación compatible para comenzar tu biblioteca.") : GroupCards(artists.Take(8).ToArray(), "Artistas"));
        Page.Children.Add(Txt("Álbumes para volver a escuchar", 22, serif: true));
        var albums = LibraryAnalytics.Group(AllRows, "Álbumes").OrderBy(g => g.Sessions.Max(s => s.StartedAt)).Take(8).ToArray();
        Page.Children.Add(albums.Length == 0 ? Empty("Aún no hay álbumes registrados.", "Moodm utiliza los álbumes que tu reproductor comparte con Windows.") : GroupCards(albums, "Álbumes"));
        Page.Children.Add(Txt("Esta selección utiliza tu historial local. No es una recomendación de Spotify ni de una IA.", 11, "#8499A5"));
    }
    private void Stories()
    {
        Heading("Historias", "Detrás de cada escucha hay un momento tuyo.");
        var rows = AllRows.OrderBy(s => s.StartedAt).ToArray();
        if (rows.Length == 0) { Page.Children.Add(Empty("La primera página está por escribirse.", "Cuando escuches música, aquí podrás recorrer tus primeros encuentros y los artistas que te acompañan.")); return; }
        var first = rows[0]; var top = LibraryAnalytics.Group(rows, "Artistas").FirstOrDefault();
        var opening = Card(V(15, Txt("EL COMIENZO", 10, "#9DBCCB"), Artwork(first.ArtworkPath, first.Title, 120), Txt(first.Title, 29, serif: true), Txt("Tu primera escucha registrada", 15), Txt(first.StartedAt.LocalDateTime.ToString("d 'de' MMMM 'de' yyyy", spanish) + " · " + first.Artist, 12, "#9AAEB9"), Link("Volver a esa canción →", () => OpenTrack(first))), 25);
        var companion = top is null ? Empty("Artistas por descubrir", "El reproductor aún no ha compartido artistas.") : Card(V(15, Txt("QUIEN TE ACOMPAÑA", 10, "#9DBCCB"), Artwork(top.ArtworkPath, top.Name, 120, true), Txt(top.Name, 29, serif: true), Txt(Duration(top.ListenedMs) + " de tu historia musical", 15), Txt($"{top.TrackCount} canciones · {top.Plays} reproducciones válidas", 12, "#9AAEB9"), Link("Explorar tu historia →", () => OpenDetail(top, "Artistas"))), 25);
        Page.Children.Add(Columns(opening, companion));
        Page.Children.Add(Card(V(10, Txt("Tu historia, con datos reales.", 24, serif: true), Txt("Estos hitos nacen de tus escuchas locales. Los artículos sobre producción, biografías y contexto cultural llegarán con fuentes editoriales verificadas.", 13, "#9DA7AB"))));
    }
    private void Settings() => SettingsV2();
}
