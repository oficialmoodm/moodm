using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Moodm.Core;
using System.Globalization;

namespace Moodm_App;
public sealed partial class MainWindow
{
    private void Home()
    {
        var greeting = DateTime.Now.Hour < 12 ? "Buenos días" : DateTime.Now.Hour < 19 ? "Buenas tardes" : "Buenas noches";
        Heading("Tu música, con contexto.", greeting + (string.IsNullOrWhiteSpace(localName) ? "" : ", " + localName));
        UpdateDashboardAtmosphere();
        liveTitle = Txt("Esperando tu próxima canción", 22, serif: true);
        liveArtist = Txt("Abre tu reproductor y escucha como siempre.", 13, "#B5C0C5"); liveAlbum = Txt("", 12, "#89969C");
        liveArtwork = new ContentControl { Content = Artwork(null, "Ahora escuchando", 96) };
        var now = new Grid { ColumnSpacing = 18 }; now.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(96) }); now.ColumnDefinitions.Add(new ColumnDefinition());
        now.Children.Add(liveArtwork); var information = V(6, liveTitle, liveArtist, liveAlbum); Grid.SetColumn(information, 1); now.Children.Add(information);
        liveProgress = new ProgressBar { Value = 0, Foreground = Brush("#A9CBDA"), Margin = new Thickness(0, 4, 0, 0) };
        livePosition = Txt("— / —", 11, "#94A0A6"); liveState = Txt("Sin sesión", 11, "#A8C4CE");
        liveSource = Txt("Este equipo", 11, "#9DA7AB"); liveTime = Txt("0 s escuchados", 11, "#9DA7AB");
        liveFavorite = Btn(new FontIcon { Glyph = "\uEB51", FontSize = 12 }, () => { var id = snapshot?.Current?.TrackId ?? snapshot?.Observed?.TrackId; if (id is not null) _ = Command("favorite:" + id); });
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(liveFavorite, "Marcar canción actual como favorita");
        var more = liveDetails = Link("Ver canción →", () => { var id = snapshot?.Current?.TrackId ?? snapshot?.Observed?.TrackId; var track = LibraryAnalytics.Group(AllRows.Where(r => r.TrackId == id), "Canciones").FirstOrDefault(); if (track is not null) OpenDetail(track, "Canciones"); });
        inlineHomeLyricsBlock = Txt("Abre tu reproductor para sincronizar la letra", 14, serif: true);
        inlineHomeLyricsTranslation = Txt("", 12, "#A4C7D5");
        inlineHomeLyricsNext = Txt("", 11, "#7A8A91");
        var inlineLyricsSection = V(3,
            Split(Txt("Letra en vivo", 10, "#8ACEA3"), Link("Ver en pantalla completa ↗", OpenLyrics)),
            inlineHomeLyricsBlock,
            inlineHomeLyricsTranslation,
            inlineHomeLyricsNext
        );
        inlineLyricsSection.Margin = new Thickness(0, 4, 0, 4);
        var currentCard = Card(V(12, Split(Txt("Ahora escuchando", 13), Link("Letras", OpenLyrics)), now, liveProgress, Split(livePosition, liveState), inlineLyricsSection, Split(V(5, liveSource, liveTime), H(14, more, liveFavorite))));
        var week = LibraryAnalytics.Period(AllRows, "Semana", DateTime.Today).ToArray();
        weekTime = Txt(Duration(week.Sum(s => s.ListenedMs)), 29);
        var start = DateTime.Today.AddDays(-((7 + (int)DateTime.Today.DayOfWeek - 1) % 7));
        var chart = Bars(Enumerable.Range(0, 7).Select(i => (new[] { "L", "M", "X", "J", "V", "S", "D" }[i], week.Where(s => s.StartedAt.LocalDateTime.Date == start.AddDays(i)).Sum(s => s.ListenedMs))), 88);
        var summary = Card(V(13, Split(Txt("Resumen · esta semana", 13), Link("Ver más →", () => Navigate("Estadísticas"))), weekTime, Txt("Tiempo escuchado", 11, "#A0AAAE"), chart,
            Columns(V(4, Txt(week.Select(s => s.TrackId).Distinct().Count().ToString(), 23), Txt("canciones", 11, "#A0AAAE")), V(4, Txt(week.Where(s => s.Artist.Length > 0).Select(s => s.Artist).Distinct(StringComparer.OrdinalIgnoreCase).Count().ToString(), 23), Txt("artistas", 11, "#A0AAAE")), V(4, Txt(LibraryAnalytics.Group(week, "Álbumes").Count.ToString(), 23), Txt("álbumes", 11, "#A0AAAE")))));
        Page.Children.Add(Columns(currentCard, summary));
        var recent = V(14, Split(Txt("Escuchado recientemente", 14), Link("Ver todo →", () => Navigate("Actividad"))));
        foreach (var s in library.Sessions.Take(5)) {
            var title = Txt(s.Title, 12); title.MaxLines = 1; title.TextTrimming = TextTrimming.CharacterEllipsis;
            var trackInfo = Columns(Artwork(s.ArtworkPath, s.Title, 37), V(3, title, Cell(string.IsNullOrWhiteSpace(s.Artist) ? "Artista no informado" : s.Artist, true)));
            trackInfo.ColumnDefinitions[0].Width = new GridLength(37);
            var row = Split(trackInfo, Txt(PositionText(s.ListenedMs), 11, "#9DA7AB"));
            var b = Btn(row, () => OpenTrack(s)); b.HorizontalAlignment = HorizontalAlignment.Stretch; b.HorizontalContentAlignment = HorizontalAlignment.Stretch; b.Background = Brush("#101719"); b.BorderThickness = new Thickness(0); b.Padding = new Thickness(0, 3, 0, 3); recent.Children.Add(b);
        }
        if (library.Sessions.Count == 0) recent.Children.Add(V(14, Txt("Tu historia empieza con una canción.", 20, serif: true), Txt("Las escuchas terminadas aparecerán aquí automáticamente.", 13, "#9DA7AB")));
        var genreReport = GenreAnalytics.Compute(week);
        var genreCard = V(14,
            Split(Txt("Clasificación de géneros · esta semana", 15, serif: true),
                new Border { Background = Brush("#1B2A22"), CornerRadius = new CornerRadius(10), Padding = new Thickness(8, 3, 8, 3),
                    Child = Txt(genreReport.Archetype, 11, "#8ACEA3") }),
            Txt(genreReport.ArchetypeDescription, 12, "#9DA7AB"),
            H(8,
                MetricPill("Diversidad", $"{genreReport.DiversityScore * 100:0}%", "#38BDF8"),
                MetricPill("Dominante", genreReport.DominantGenre, "#FBBF24"),
                MetricPill("Variedad", $"{genreReport.TotalUniqueGenres} géneros", "#A855F7")),
            Rankings(genreReport.TopGenres.Select(g => (g.Name, g.ListenedMs)), name => { selectedGenre = name; Navigate("Género"); })
        );
        genreCard.Children.Add(Txt("Algoritmo adaptativo con métricas de entropía de Shannon, tendencias y clasificación inteligente.", 11, "#85949B"));
        Page.Children.Add(Columns(Card(recent), Card(genreCard)));
        Page.Children.Add(Split(Txt("Tu música se queda contigo. Guardado en este equipo.", 11, "#71848E"), Link("Privacidad y datos →", () => { settingsTab = "Privacidad"; Navigate("Configuración"); })));
    }
    private static Border MetricPill(string label, string val, string color) =>
        new() { Background = Brush("#141D20"), BorderBrush = Brush("#233136"), BorderThickness = new Thickness(1), CornerRadius = new CornerRadius(6), Padding = new Thickness(10, 5, 10, 5), Child = V(2, Txt(label, 10, "#85949B"), Txt(val, 12, color)) };
    private void UpdateLive()
    {
        UpdateDashboardAtmosphere();
        long pos = currentPlaybackClockMs + lyricsOffsetMs;
        UpdateLyricsPositionLive(pos);
        if (liveTitle is null) return;
        var s = snapshot?.Current;
        var observed = snapshot?.Observed;
        var title = observed?.Title ?? s?.Title;
        var artist = observed?.Artist ?? s?.Artist;
        var artwork = observed is not null ? observed.ArtworkPath : s?.ArtworkPath;
        var duration = observed?.DurationMs ?? s?.DurationMs ?? 0;
        var position = observed?.PositionMs ?? s?.PositionEndMs ?? 0;
        liveTitle.Text = title ?? "Esperando tu próxima canción";
        liveArtist!.Text = title is null ? "Abre tu reproductor y escucha como siempre." : string.IsNullOrWhiteSpace(artist) ? "Artista no informado" : artist;
        liveAlbum!.Text = observed?.Album ?? s?.Album ?? "";
        liveSource!.Text = title is null ? "Sin sesión · este equipo" : SourceName(s?.Source ?? observed!.Source) + " · este equipo";
        liveTime!.Text = Duration(s?.ListenedMs ?? 0) + " escuchados";
        liveState!.Text = snapshot?.Playback switch { "Playing" => "Reproduciendo", "Paused" => "En pausa", "Stopped" => "Detenido", _ => "Sin sesión" };
        liveProgress!.Maximum = Math.Max(1, duration); liveProgress.Value = Math.Min(liveProgress.Maximum, position);
        livePosition!.Text = title is null ? "— / —" : PositionText(position) + " / " + (duration > 0 ? PositionText(duration) : "—");
        var trackId = s?.TrackId ?? observed?.TrackId;
        liveFavorite!.IsEnabled = trackId is not null; liveFavorite.Content = new FontIcon { Glyph = (trackId is not null && library.Favorites.Contains(trackId)) ? "\uEB52" : "\uEB51", FontSize = 12 };
        liveDetails!.IsEnabled = trackId is not null && AllRows.Any(r => r.TrackId == trackId);
        if (displayedArtwork != (artwork ?? "")) { displayedArtwork = artwork ?? ""; liveArtwork!.Content = Artwork(artwork, title ?? "Sin sesión", 96); }
        weekTime!.Text = Duration(LibraryAnalytics.Period(AllRows, "Semana", DateTime.Today).Sum(r => r.ListenedMs));
    }
    private void OpenTrack(ListeningSession s)
    {
        var rows = library.Sessions.Where(r => r.TrackId == s.TrackId && !r.Excluded).ToList();
        if (snapshot?.Current is { } c && c.TrackId == s.TrackId) rows.Add(c);
        if (rows.Count == 0) { ShowNotice("Esta escucha está excluida de las estadísticas. Puedes consultarla y exportarla desde Actividad."); return; }
        OpenDetail(LibraryAnalytics.Group(rows, "Canciones")[0], "Canciones");
    }
    private TextBox SearchBox(string placeholder, Action<string> change) {
        var box = new TextBox { PlaceholderText = Localize(placeholder), Text = searchTerm, Width = 250, FontSize = 12, VerticalAlignment = VerticalAlignment.Center };
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(box, placeholder);
        box.TextChanged += (_, _) => { searchTerm = box.Text; visibleRows = 50; change(box.Text); }; return box;
    }
    private void Activity()
    {
        Heading("Actividad", "Cada escucha, un momento de tu historia.");
        var rowsHost = V(0);
        void Fill() {
            rowsHost.Children.Clear();
            // Activity retains excluded listens; only analytical views remove them.
            var rows = library.Sessions.Where(s => LibraryAnalytics.Period(new[] { s with { Excluded = false } }, activityPeriod, DateTime.Today).Any())
                .Where(s => (s.Title + " " + s.Artist + " " + s.Album + " " + SourceName(s.Source)).Contains(searchTerm, StringComparison.OrdinalIgnoreCase)).ToArray();
            rowsHost.Children.Add(SessionTable(rows));
        }
        Page.Children.Add(Split(Tabs(["Todo", "Hoy", "Semana", "Mes"], activityPeriod, p => { activityPeriod = p; Render(); }), SearchBox("Buscar en tu actividad…", _ => Fill())));
        Page.Children.Add(rowsHost); Fill();
        Page.Children.Add(Split(Txt("Escuchado = tiempo real. Las pausas y los saltos no suman.", 11, "#89979E"), Link("Exportar historial CSV ↗", () => _ = Export())));
    }
    private Grid TableRow(params (UIElement Content, double Width)[] cells) {
        var grid = new Grid { ColumnSpacing = 14, Padding = new Thickness(12, 9, 12, 9), MinHeight = 47 };
        for (var i = 0; i < cells.Length; i++) { grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(cells[i].Width, GridUnitType.Star) }); Grid.SetColumn((FrameworkElement)cells[i].Content, i); grid.Children.Add(cells[i].Content); } return grid;
    }
    private TextBlock Cell(string value, bool secondary = false) { var t = Txt(value, 12, secondary ? "#93A0A7" : "#DCE2E4"); t.TextWrapping = TextWrapping.NoWrap; t.TextTrimming = TextTrimming.CharacterEllipsis; ToolTipService.SetToolTip(t, value); return t; }
    private Grid ThumbLabel(string? art, string title)
    {
        var grid = new Grid { ColumnSpacing = 10 }; grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(32) }); grid.ColumnDefinitions.Add(new ColumnDefinition());
        grid.Children.Add(Artwork(art, title, 32)); var label = Cell(title); Grid.SetColumn(label, 1); grid.Children.Add(label); return grid;
    }
    private UIElement SessionTable(IReadOnlyList<ListeningSession> rows) {
        if (rows.Count == 0) return Empty("Todavía no hay escuchas aquí.", searchTerm.Length > 0 ? "Prueba con otro título, artista o aplicación." : "Cuando termine una canción, Moodm guardará su actividad en este equipo.");
        var list = V(0);
        list.Children.Add(new Border { Background = Brush("#1A2225"), Child = TableRow((Cell("Fecha", true), 1.1), (Cell("Canción", true), 2.5), (Cell("Artista", true), 1.5), (Cell("Álbum", true), 1.4), (Cell("Escuchado", true), .85), (Cell("App", true), .85), (Cell(""), .4)) });
        foreach (var s in rows.Take(visibleRows)) {
            var name = Link(s.Title, () => OpenTrack(s)); name.Content = ThumbLabel(s.ArtworkPath, s.Title); name.HorizontalAlignment = HorizontalAlignment.Stretch; name.HorizontalContentAlignment = HorizontalAlignment.Stretch;
            var menu = new MenuFlyout();
            void Item(string title, Action action) { var item = new MenuFlyoutItem { Text = title }; item.Click += (_, _) => action(); menu.Items.Add(item); }
            Item("Ver canción", () => OpenTrack(s)); Item(library.Favorites.Contains(s.TrackId) ? "Quitar de favoritos" : "Marcar favorita", () => _ = Command("favorite:" + s.TrackId));
            if (!s.Excluded) Item("Excluir de estadísticas", () => _ = Command("exclude:" + s.Id));
            var more = new Button { Content = "···", Flyout = menu, Padding = new Thickness(5), Background = Brush("#111719"), BorderThickness = new Thickness(0) }; Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(more, "Opciones de " + s.Title);
            var row = TableRow((V(2, Cell(s.StartedAt.LocalDateTime.ToString("HH:mm"), true), Txt(s.StartedAt.LocalDateTime.ToString("dd MMM", spanish), 10, "#71838C")), 1.1), (name, 2.5), (Cell(s.Artist, true), 1.5), (Cell(s.Album, true), 1.4), (V(2, Cell(PositionText(s.ListenedMs)), Txt(s.ResultText, 10, s.Excluded ? "#D7B779" : "#7E939E")), .85), (Cell(SourceName(s.Source), true), .85), (more, .4));
            list.Children.Add(new Border { BorderBrush = Brush("#20282B"), BorderThickness = new Thickness(0, 0, 0, 1), Child = row, Opacity = s.Excluded ? .6 : 1 });
        }
        if (rows.Count > visibleRows) list.Children.Add(Link($"Mostrar más · {visibleRows} de {rows.Count}", () => { visibleRows += 50; Render(); }));
        return Card(list, 0);
    }
    private void Library()
    {
        Heading("Biblioteca", "Toda tu música, en un solo lugar.");
        Page.Children.Add(Tabs(["Canciones", "Álbumes", "Artistas", "Géneros", "Favoritos"], libraryTab, p => { libraryTab = p; searchTerm = ""; visibleRows = 50; Render(); }));
        var host = V(16);
        void Fill() {
            host.Children.Clear();
            var groups = LibraryAnalytics.Group(AllRows, libraryTab).Where(g => (g.Name + " " + g.Artist + " " + g.Album).Contains(searchTerm, StringComparison.OrdinalIgnoreCase));
            if (libraryTab == "Favoritos") groups = groups.Where(g => library.Favorites.Contains(g.Id));
            groups = sort == "Nombre" ? groups.OrderBy(g => g.Name, StringComparer.CurrentCultureIgnoreCase) : sort == "Reproducciones" ? groups.OrderByDescending(g => g.Plays) : groups.OrderByDescending(g => g.ListenedMs);
            if (libraryTab == "Géneros") { host.Children.Add(GenreCards()); return; }
            var data = groups.ToArray();
            if (data.Length == 0) { host.Children.Add(Empty(libraryTab == "Favoritos" ? "Tus favoritas, elegidas por ti." : "Una biblioteca que crece al escuchar.", libraryTab == "Favoritos" ? "Marca el corazón de una canción para guardarla aquí." : "Aquí aparecerán los datos compartidos por tus reproductores. También puedes probar otra búsqueda.")); return; }
            host.Children.Add(libraryTab is "Artistas" or "Álbumes" ? GroupCards(data, libraryTab) : TrackTable(data));
        }
        var orders = new[] { "Tiempo", "Reproducciones", "Nombre" };
        var order = new ComboBox { Width = 175, ItemsSource = orders.Select(Localize).ToArray(), SelectedIndex = Math.Max(0, Array.IndexOf(orders, sort)) }; order.SelectionChanged += (_, _) => { sort = order.SelectedIndex >= 0 ? orders[order.SelectedIndex] : "Tiempo"; Fill(); };
        Page.Children.Add(Split(SearchBox("Buscar en tu biblioteca…", _ => Fill()), H(10, Txt("Ordenar por", 11, "#89979E"), order)));
        Page.Children.Add(host); Fill();
    }
    private UIElement TrackTable(IReadOnlyList<MusicGroup> groups) {
        var list = V(0); list.Children.Add(new Border { Background = Brush("#1A2225"), Child = TableRow((Cell("#", true), .3), (Cell("Título", true), 2.5), (Cell("Artista", true), 1.5), (Cell("Álbum", true), 1.5), (Cell("Duración", true), .95), (Cell("Reproducciones", true), 1), (Cell(""), .4)) });
        var rank = 0;
        foreach (var g in groups.Take(visibleRows)) {
            var title = Link(g.Name, () => OpenDetail(g, "Canciones")); title.Content = ThumbLabel(g.ArtworkPath, g.Name); title.HorizontalAlignment = HorizontalAlignment.Stretch; title.HorizontalContentAlignment = HorizontalAlignment.Stretch;
            var favorite = Btn(library.Favorites.Contains(g.Id) ? "♥" : "♡", () => _ = Command("favorite:" + g.Id)); favorite.Padding = new Thickness(5); favorite.BorderThickness = new Thickness(0); favorite.Background = Brush("#111719"); Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(favorite, "Favorita: " + g.Name);
            list.Children.Add(new Border { BorderBrush = Brush("#20282B"), BorderThickness = new Thickness(0, 0, 0, 1), Child = TableRow((Cell((++rank).ToString(), true), .3), (title, 2.5), (Cell(g.Artist, true), 1.5), (Cell(g.Album, true), 1.5), (Cell(g.Sessions.Select(s => s.DurationMs).Where(ms => ms > 0).DefaultIfEmpty().Max() is var durationMs && durationMs > 0 ? PositionText(durationMs) : "—"), .95), (Cell(g.Plays.ToString()), 1), (favorite, .4)) });
        }
        if (groups.Count > visibleRows) list.Children.Add(Link($"Mostrar más · {visibleRows} de {groups.Count}", () => { visibleRows += 50; Render(); }));
        return Card(list, 0);
    }
    private UIElement GroupCards(IReadOnlyList<MusicGroup> groups, string kind) {
        var columns = kind == "Artistas" ? 5 : 4;
        var grid = new Grid { ColumnSpacing = 14, RowSpacing = 16 }; for (var i = 0; i < columns; i++) grid.ColumnDefinitions.Add(new ColumnDefinition());
        var index = 0;
        foreach (var g in groups.Take(visibleRows)) {
            if (index % columns == 0) grid.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
            var card = V(12, Artwork(g.ArtworkPath, g.Name, kind == "Artistas" ? 104 : 128, kind == "Artistas"), Txt(g.Name, kind == "Artistas" ? 15 : 17, serif: kind != "Artistas"), Txt(kind == "Álbumes" ? g.Artist : $"{g.TrackCount} canciones", 11, "#93A0A7"), Txt(Duration(g.ListenedMs), 12, "#B8CED8"));
            var button = Btn(Card(card, 16), () => OpenDetail(g, kind)); button.Padding = new Thickness(0); button.BorderThickness = new Thickness(0); button.HorizontalAlignment = HorizontalAlignment.Stretch; button.HorizontalContentAlignment = HorizontalAlignment.Stretch;
            Grid.SetRow(button, index / columns); Grid.SetColumn(button, index % columns); grid.Children.Add(button); index++;
        }
        var host = V(16, grid); if (groups.Count > visibleRows) host.Children.Add(Link("Mostrar más", () => { visibleRows += 50; Render(); })); return host;
    }
    private UIElement GenreCards() {
        var genres = LibraryAnalytics.Genres(AllRows); if (genres.Count == 0) return Empty("Tu música encontrará sus matices.", "Los géneros aparecerán cuando el reproductor los comparta con Windows.");
        var total = genres.Sum(g => g.ListenedMs);
        var ranked = Card(V(17, Txt("Por tiempo escuchado", 14), Rankings(genres.Select(g => (g.Name, g.ListenedMs)), name => { selectedGenre = name; Navigate("Género"); })), 15);
        var evolution = Card(V(17, Txt("Evolución", 14), GenreEvolution(AllRows), Txt("Los porcentajes se calculan sobre tiempo escuchado, no cantidad de canciones.", 11, "#8A9DA7")), 15);
        var grid = Columns(ranked, evolution); grid.ColumnDefinitions[0].Width = new GridLength(1, GridUnitType.Star); grid.ColumnDefinitions[1].Width = new GridLength(1.4, GridUnitType.Star);
        var month = LibraryAnalytics.Genres(LibraryAnalytics.Period(AllRows, "Mes", DateTime.Today));
        var top = month.FirstOrDefault() ?? genres[0]; var monthTotal = month.Sum(g => g.ListenedMs);
        return V(17, grid, Card(V(8, Txt("Género principal este mes", 13), Txt(top.Name, 22, serif: true), Txt(monthTotal > 0 ? $"{top.ListenedMs / monthTotal:P0} de tu música · {Duration(top.ListenedMs)}" : "Sin tiempo registrado", 12, "#9DA7AB")), 15));
    }}

