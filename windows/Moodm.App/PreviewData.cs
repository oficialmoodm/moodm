using Moodm.Core;
namespace Moodm_App;
public sealed partial class MainWindow
{
    private bool IsPreview => Environment.GetCommandLineArgs().Contains("--preview");
    private void LoadPreview()
    {
        localName = "Demo Moodm"; ProfileName.Text = localName; ProfileAvatar.Content = Txt("m.", 20, "#D9E4DF");
        var demoArt = System.IO.Path.GetFullPath(System.IO.Path.Combine(AppContext.BaseDirectory, "..", "..", "web", "public", "images", "moodm-listening-room-74.png"));
        var songs = new[] { "Luz de madrugada", "Horizonte", "Después de la lluvia", "Órbita", "Mar adentro", "Una señal", "Todo vuelve", "La última luz" };
        var artists = new[] { "Luna Norte", "Atlas", "Niebla", "Casa Azul" };
        var rows = new List<ListeningSession>();
        for(int d=0; d<14; d++) for(int i=0; i<4+(d*7)%16; i++) {
            var start = DateTimeOffset.Now.Date.AddDays(-d).AddHours((i*2+d)%24);
            rows.Add(new ListeningSession { ArtworkPath = System.IO.File.Exists(demoArt) ? demoArt : null, TrackId = "demo-" + i%8, Title = songs[i%8], Artist = artists[i%4], Album = "Paisajes " + (i%3+1), Source = "Reproductor", StartedAt = start, LastObservedAt = start.AddMinutes(4), DurationMs = 240000, ListenedMs = (90 + (d*17+i*29)%150)*1000, Qualified = true, Genres = [new[] { "Alternative", "Indie", "Ambient", "Soul" }[i%4]] });
        }
        library = new LibrarySnapshot(rows, []);
        var current = rows[0];
        snapshot = new DashboardSnapshot(true, "Demostración", "Paused", current, rows.Take(5).ToArray(), (long)rows.Sum(r=>r.ListenedMs), rows.Count, 0, "") {
            Observed = new MediaSample("Reproductor", "demo", current.Title, current.Artist, current.Album, PlaybackState.Paused, 22000, 240000, DateTimeOffset.UtcNow, 0) { ArtworkPath = current.ArtworkPath }
        };
        activeLyricsDoc = new LyricsDocument("demo", current.Title, current.Artist, 240000, LyricsSyncType.Line, "Texto de demostración", [new("1", 0, 10000, "La ciudad despierta despacio"), new("2", 10000, 20000, "Una luz recorre el cristal"), new("3", 20000, 30000, "Hoy la música nos acompaña"), new("4", 30000, 40000, "Y el camino vuelve a empezar"), new("5", 40000, 50000, "Guardamos un instante más")]);
        lastLoadedTrackKey = current.Title + "::" + current.Artist; currentPlaybackClockMs = 22000;
        TrackingStatus.Text = "●  Datos de demostración";
        string target = Environment.GetCommandLineArgs().FirstOrDefault(a => a.StartsWith("--page="))?.Substring(7) ?? "Inicio";
        Navigate(target); lyricsClock.Start();
    }
}
