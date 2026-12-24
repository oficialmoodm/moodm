namespace Moodm.Core;

public static class LibraryAnalytics
{
    public static IEnumerable<ListeningSession> Period(IEnumerable<ListeningSession> rows, string period, DateTime today)
    {
        var start = period switch {
            "Hoy" => today.Date,
            "Semana" => today.Date.AddDays(-((7 + (int)today.DayOfWeek - 1) % 7)),
            "Mes" => new DateTime(today.Year, today.Month, 1),
            "Año" => new DateTime(today.Year, 1, 1),
            _ => DateTime.MinValue
        };
        return rows.Where(s => !s.Excluded && s.StartedAt.LocalDateTime >= start && s.StartedAt.LocalDateTime < today.Date.AddDays(1));
    }
    public static IReadOnlyList<MusicGroup> Group(IEnumerable<ListeningSession> rows, string kind)
    {
        var source = rows.Where(s => !s.Excluded);
        if (kind == "Artistas") source = source.Where(s => !string.IsNullOrWhiteSpace(s.Artist));
        if (kind == "Álbumes") source = source.Where(s => !string.IsNullOrWhiteSpace(s.Album));
        return source.GroupBy(s => kind switch {
            "Artistas" => s.Artist.Trim().ToUpperInvariant(),
            "Álbumes" => s.Artist.Trim().ToUpperInvariant() + "\u001f" + s.Album.Trim().ToUpperInvariant(),
            _ => s.TrackId
        }).Select(g => {
            var last = g.OrderByDescending(s => s.StartedAt).First();
            return new MusicGroup(g.Key, kind == "Artistas" ? last.Artist : kind == "Álbumes" ? last.Album : last.Title,
                last.Artist, last.Album, g.Sum(s => s.ListenedMs), g.Count(s => s.Qualified),
                g.Select(s => s.TrackId).Distinct().Count(), g.OrderByDescending(s => s.StartedAt).ToArray(),
                g.FirstOrDefault(s => !string.IsNullOrEmpty(s.ArtworkPath))?.ArtworkPath);
        }).OrderByDescending(g => g.ListenedMs).ToArray();
    }
    // Split a listen equally among the genres actually supplied by Windows, or infer using the classification algorithm.
    public static IReadOnlyList<GenreTotal> Genres(IEnumerable<ListeningSession> rows)
    {
        var totals = new Dictionary<string, double>(StringComparer.OrdinalIgnoreCase);
        foreach (var s in rows.Where(s => !s.Excluded)) {
            var names = s.Genres.Where(g => !string.IsNullOrWhiteSpace(g)).Select(g => g.Trim()).Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
            if (names.Length == 0) {
                var inferred = GenreClassifier.Infer(s.Artist, s.Title, s.Album);
                names = string.IsNullOrEmpty(inferred) ? ["Sin clasificar"] : [inferred];
            }
            foreach (var name in names) totals[name] = totals.GetValueOrDefault(name) + s.ListenedMs / names.Length;
        }
        return totals.Select(p => new GenreTotal(p.Key, p.Value)).OrderByDescending(g => g.ListenedMs).ToArray();
    }
}

public static class GenreClassifier
{
    private static readonly (string Genre, string[] Artists)[] ArtistTaxonomy = [
        ("Urbano Latino", ["Bad Bunny", "Daddy Yankee", "Feid", "Rauw Alejandro", "J Balvin", "Karol G", "Maluma", "Ozuna", "Myke Towers", "Anuel AA", "Bizarrap", "Quevedo", "Mora", "Duki", "Rosalía", "Cazzu", "Nicki Nicole", "Manuel Turizo", "Sebastian Yatra", "Camilo", "Peso Pluma", "Natanael Cano", "Fuerza Regida", "Junior H"]),
        ("Pop", ["Taylor Swift", "Dua Lipa", "Billie Eilish", "Ariana Grande", "Olivia Rodrigo", "Harry Styles", "Ed Sheeran", "Justin Bieber", "Sabrina Carpenter", "Katy Perry", "Bruno Mars", "Adele", "Shawn Mendes", "Lady Gaga", "Rihanna", "Selena Gomez", "Chappell Roan", "Charli XCX", "Sia", "Lorde", "Carly Rae Jepsen", "Miley Cyrus"]),
        ("Rock & Alternativo", ["Queen", "The Beatles", "Pink Floyd", "Arctic Monkeys", "Radiohead", "Nirvana", "Foo Fighters", "Coldplay", "Imagine Dragons", "Muse", "The Strokes", "Red Hot Chili Peppers", "Linkin Park", "Green Day", "The Killers", "Oasis", "Paramore", "Soda Stereo", "Caifanes", "Zoé", "Enanitos Verdes", "Gorillaz", "The Smiths", "The Cure"]),
        ("Hip Hop & Rap", ["Drake", "Kendrick Lamar", "Kanye West", "Travis Scott", "Eminem", "J. Cole", "Post Malone", "21 Savage", "Future", "A$AP Rocky", "Tyler, The Creator", "Lil Nas X", "Mac Miller", "Metro Boomin", "Snoop Dogg", "Jay-Z", "50 Cent", "Kid Cudi", "Playboi Carti", "Lil Uzi Vert"]),
        ("R&B & Soul", ["The Weeknd", "SZA", "Frank Ocean", "Beyoncé", "Steve Lacy", "Daniel Caesar", "Alicia Keys", "Brent Faiyaz", "Giveon", "Miguel", "Khalid", "H.E.R.", "Kali Uchis", "Anderson .Paak", "Leon Bridges"]),
        ("Electrónica & Dance", ["Daft Punk", "Calvin Harris", "David Guetta", "Avicii", "Martin Garrix", "Skrillex", "Kygo", "Fred again..", "Disclosure", "Swedish House Mafia", "Tiësto", "Deadmau5", "Peggy Gou", "Rufus Du Sol", "Flume", "ODESZA", "Justice", "Marshmello", "Alok", "Zedd"]),
        ("Indie & Lo-Fi", ["Phoebe Bridgers", "Clairo", "Tame Impala", "Mitski", "Mac DeMarco", "Boygenius", "The 1975", "Wallows", "Beach House", "Lana Del Rey", "Men I Trust", "Cuco", "Cavetown", "Boy Pablo", "Cigarettes After Sex", "Lofi Girl", "Kudasai", "Jinsang", "Potsu"]),
        ("Metal", ["Metallica", "Iron Maiden", "Slipknot", "Rammstein", "Avenged Sevenfold", "Megadeth", "System of a Down", "Bring Me The Horizon", "Korn", "Judas Priest", "Black Sabbath", "Pantera", "Ghost"]),
        ("K-Pop", ["BTS", "BLACKPINK", "NewJeans", "Stray Kids", "TWICE", "TXT", "SEVENTEEN", "LE SSERAFIM", "ENHYPEN", "Aespa", "Red Velvet", "EXO", "ITZY"]),
        ("Jazz & Clásica", ["Miles Davis", "John Coltrane", "Norah Jones", "Frank Sinatra", "Louis Armstrong", "Chet Baker", "Nina Simone", "Amy Winehouse", "Laufey", "Ludovico Einaudi", "Hans Zimmer", "Max Richter", "Beethoven", "Mozart", "Bach", "Chopin"])
    ];

    public static string? Infer(string? artist, string? title, string? album)
    {
        if (!string.IsNullOrWhiteSpace(artist)) {
            var art = artist.Trim();
            foreach (var (genre, artists) in ArtistTaxonomy) {
                if (artists.Any(a => art.Contains(a, StringComparison.OrdinalIgnoreCase) || a.Contains(art, StringComparison.OrdinalIgnoreCase)))
                    return genre;
            }
        }
        var combined = $"{title} {album}";
        if (combined.Contains("remix", StringComparison.OrdinalIgnoreCase) || combined.Contains("club mix", StringComparison.OrdinalIgnoreCase) || combined.Contains("extended mix", StringComparison.OrdinalIgnoreCase)) return "Electrónica & Dance";
        if (combined.Contains("lo-fi", StringComparison.OrdinalIgnoreCase) || combined.Contains("lofi", StringComparison.OrdinalIgnoreCase) || combined.Contains("chillhop", StringComparison.OrdinalIgnoreCase)) return "Indie & Lo-Fi";
        if (combined.Contains("acoustic", StringComparison.OrdinalIgnoreCase) || combined.Contains("acústico", StringComparison.OrdinalIgnoreCase) || combined.Contains("unplugged", StringComparison.OrdinalIgnoreCase)) return "Acústico & Folk";
        return null;
    }
}

public static class GenreAnalytics
{
    private static readonly string[] Palette = ["#8ACEA3", "#38BDF8", "#F59E0B", "#A855F7", "#F43F5E", "#10B981", "#EAB308", "#6366F1"];

    public static GenreAnalyticsReport Compute(IEnumerable<ListeningSession> sessions)
    {
        var rows = sessions.Where(s => !s.Excluded).ToArray();
        var totals = LibraryAnalytics.Genres(rows);
        var totalMs = totals.Sum(g => g.ListenedMs);

        var items = new List<GenreMetricItem>();
        for (int i = 0; i < totals.Count; i++) {
            var g = totals[i];
            var pct = totalMs > 0 ? g.ListenedMs / totalMs : 0;
            var trend = i == 0 ? "★ Dominante" : pct > 0.15 ? "↗ En auge" : "→ Estable";
            var color = Palette[i % Palette.Length];
            var trackCount = rows.Count(r => (r.Genres.Contains(g.Name, StringComparer.OrdinalIgnoreCase)) || (r.Genres.Length == 0 && (GenreClassifier.Infer(r.Artist, r.Title, r.Album) == g.Name || (g.Name == "Sin clasificar" && GenreClassifier.Infer(r.Artist, r.Title, r.Album) == null))));
            items.Add(new GenreMetricItem(g.Name, g.ListenedMs, pct, trackCount, trend, color));
        }

        double diversity = 0;
        if (items.Count > 1 && totalMs > 0) {
            double entropy = 0;
            foreach (var item in items) {
                if (item.Percentage > 0) entropy -= item.Percentage * Math.Log(item.Percentage);
            }
            diversity = Math.Clamp(entropy / Math.Log(items.Count), 0.0, 1.0);
        }

        var (archetype, desc) = diversity switch {
            >= 0.80 => ("Explorador Ecléctico", "Escuchas una amplia variedad de géneros musicales con curiosidad sonora constante."),
            >= 0.60 => ("Mente Abierta", "Tienes géneros favoritos bien definidos, pero con espacio para descubrir nuevas corrientes."),
            >= 0.35 => ("Equilibrado", "Mantienes una rotación balanceada alrededor de tus géneros de confianza."),
            _ => ("Especialista Fiel", "Alta lealtad y concentración hacia un sonido insignia particular.")
        };

        var dominant = items.FirstOrDefault()?.Name ?? "Sin datos";
        var dominantPct = items.FirstOrDefault()?.Percentage ?? 0;

        return new GenreAnalyticsReport(items, diversity, archetype, desc, dominant, dominantPct, items.Count, totalMs);
    }
}

public sealed record GenreMetricItem(string Name, double ListenedMs, double Percentage, int TrackCount, string Trend, string Color);
public sealed record GenreAnalyticsReport(
    IReadOnlyList<GenreMetricItem> TopGenres,
    double DiversityScore,
    string Archetype,
    string ArchetypeDescription,
    string DominantGenre,
    double DominantPercentage,
    int TotalUniqueGenres,
    double TotalListenedMs
);

public record MusicGroup(string Id, string Name, string Artist, string Album, double ListenedMs, int Plays,
    int TrackCount, IReadOnlyList<ListeningSession> Sessions, string? ArtworkPath);
public record GenreTotal(string Name, double ListenedMs);

