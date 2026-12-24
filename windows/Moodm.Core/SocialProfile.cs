namespace Moodm.Core;

public sealed record ProfilePrivacy
{
    public string Visibility { get; init; } = "Privado";
    public bool ShowStats { get; init; }
    public bool ShowListeningTime { get; init; }
    public bool ShowTracks { get; init; }
    public bool ShowArtists { get; init; }
    public bool ShowAlbums { get; init; }
    public bool ShowGenres { get; init; }
    public bool ShowFavorites { get; init; }
    public bool ShowAchievements { get; init; }
    public bool ShowActivity { get; init; }
    public bool ShowCurrentMusic { get; init; }
}

public sealed record PublicProfile(string DisplayName, string Username, string Bio, string? Country,
    long? ListeningMinutes, int? Tracks, int? Artists, int? Albums,
    IReadOnlyList<string>? TopArtists, IReadOnlyList<string>? TopAlbums,
    IReadOnlyList<string>? TopTracks, IReadOnlyList<string>? TopGenres,
    IReadOnlyList<string>? Favorites, IReadOnlyList<string>? Achievements);

public static class SocialProfileBuilder
{
    public static PublicProfile? Build(string name, string username, string bio, string? country,
        IEnumerable<ListeningSession> sessions, IEnumerable<string> favoriteIds, ProfilePrivacy privacy)
    {
        if (privacy.Visibility == "Privado") return null;
        var rows = sessions.Where(s => !s.Excluded && s.EndedAt.HasValue).ToArray();
        var artists = LibraryAnalytics.Group(rows, "Artistas");
        var albums = LibraryAnalytics.Group(rows, "Álbumes");
        var tracks = LibraryAnalytics.Group(rows, "Canciones");
        var favorites = favoriteIds.ToHashSet(StringComparer.OrdinalIgnoreCase);
        return new PublicProfile(name, username, bio, country,
            privacy.ShowStats && privacy.ShowListeningTime ? (long)Math.Floor(rows.Sum(s => s.ListenedMs) / 60000) : null,
            privacy.ShowStats && privacy.ShowTracks ? tracks.Count : null,
            privacy.ShowStats && privacy.ShowArtists ? artists.Count : null,
            privacy.ShowStats && privacy.ShowAlbums ? albums.Count : null,
            privacy.ShowArtists ? artists.Take(5).Select(g => g.Name).ToArray() : null,
            privacy.ShowAlbums ? albums.Take(5).Select(g => g.Name).ToArray() : null,
            privacy.ShowTracks ? tracks.Take(5).Select(g => g.Name).ToArray() : null,
            privacy.ShowGenres ? LibraryAnalytics.Genres(rows).Take(5).Select(g => g.Name).ToArray() : null,
            privacy.ShowFavorites ? tracks.Where(g => favorites.Contains(g.Id)).Select(g => g.Name).ToArray() : null,
            privacy.ShowAchievements ? Achievements.Evaluate(rows).Where(a => a.Unlocked).Select(a => a.Name).ToArray() : null);
    }
}

public sealed record Achievement(
    string Name,
    string Subtitle,
    string Symbol,
    double Progress,
    double Target,
    string Tier = "Bronce",
    string Category = "Escucha",
    string Color = "#CD7F32",
    string IconGlyph = "\uE735",
    string Description = ""
)
{
    public bool Unlocked => Progress >= Target;
}

public static class Achievements
{
    public static IReadOnlyList<Achievement> Evaluate(IEnumerable<ListeningSession> sessions)
    {
        var rows = sessions.Where(s => !s.Excluded && s.EndedAt.HasValue).ToArray();
        var hours = rows.Sum(s => s.ListenedMs) / 3_600_000d;
        var tracks = rows.Select(s => s.TrackId).Distinct().Count();
        var artists = rows.Select(s => s.Artist).Where(s => !string.IsNullOrWhiteSpace(s)).Distinct(StringComparer.OrdinalIgnoreCase).Count();
        var albums = rows.Select(s => (s.Artist, s.Album)).Where(x => !string.IsNullOrWhiteSpace(x.Album)).Distinct().Count();
        var genres = rows.SelectMany(s => s.Genres).Distinct(StringComparer.OrdinalIgnoreCase).Count();
        var days = rows.Select(s => s.StartedAt.LocalDateTime.Date).Distinct().Count();
        var repeats = rows.Count(s => s.RepeatCandidate);
        var night = rows.Where(s => s.StartedAt.LocalDateTime.Hour >= 22 || s.StartedAt.LocalDateTime.Hour < 5).Sum(s => s.ListenedMs) / 3_600_000d;

        return [
            new("Primer ritmo", "2 horas", "I", hours, 2, "Bronce", "Escucha", "#9E6038", "\uE768", "Tus primeros pasos en el universo musical de Moodm."),
            new("Sesión amplia", "8 horas", "II", hours, 8, "Bronce", "Escucha", "#9E6038", "\uE8D6", "Ocho horas de música acompañando tu día a día."),
            new("En sintonía", "20 horas", "III", hours, 20, "Plata", "Escucha", "#8E9CA6", "\uE93C", "La música ya forma parte esencial de tu rutina diaria."),
            new("Ritmo constante", "40 horas", "IV", hours, 40, "Plata", "Escucha", "#8E9CA6", "\uE8D4", "Cuarenta horas de escucha registradas localmente con precisión."),
            new("Oyente firme", "75 horas", "V", hours, 75, "Oro", "Escucha", "#C5A046", "\uE776", "Dedicación y constancia musical ejemplares."),
            new("Huella sonora", "150 horas", "VI", hours, 150, "Oro", "Escucha", "#C5A046", "\uE735", "Una biblioteca vibrante de memorias y melodías."),
            new("Memoria musical", "300 horas", "VII", hours, 300, "Platino", "Escucha", "#728994", "\uEC15", "Trescientos episodios sonoros marcando tu historia."),
            new("Archivo vivo", "750 horas", "VIII", hours, 750, "Diamante", "Escucha", "#8A78A5", "\uE7BE", "Maestría y leyenda auditiva: un archivo personal legendario."),
            new("Descubrimiento inicial", "25 canciones", "IX", tracks, 25, "Bronce", "Exploración", "#9E6038", "\uE721", "Comenzando a catalogar diferentes piezas sonoras."),
            new("Explorador", "50 canciones distintas", "X", tracks, 50, "Plata", "Exploración", "#8E9CA6", "\uE721", "Curiosidad activa y oído abierto a nuevas melodías."),
            new("Voces nuevas", "50 artistas", "XI", artists, 50, "Oro", "Exploración", "#C5A046", "\uE77B", "Medio centenar de talentos e intérpretes en tu biblioteca."),
            new("Colección creciente", "25 álbumes", "XII", albums, 25, "Plata", "Colección", "#8E9CA6", "\uE8F1", "Apreciación de obras completas y conceptos de disco."),
            new("Mapa sonoro", "8 géneros", "XIII", genres, 8, "Platino", "Exploración", "#728994", "\uE9D9", "Diversidad y apertura a múltiples paisajes sonoros."),
            new("Constancia", "14 días", "XIV", days, 14, "Oro", "Constancia", "#C5A046", "\uE787", "Dos semanas de ritmo ininterrumpido en Moodm."),
            new("En rotación", "25 repeticiones estimadas", "XV", repeats, 25, "Bronce", "Fidelidad", "#9E6038", "\uE72C", "Esas canciones magnéticas que no puedes dejar de repetir."),
            new("Nocturno", "20 horas nocturnas", "XVI", night, 20, "Diamante", "Nocturno", "#8A78A5", "\uE708", "Música en la quietud de la noche y madrugadas mágicas.")
        ];
    }
}
