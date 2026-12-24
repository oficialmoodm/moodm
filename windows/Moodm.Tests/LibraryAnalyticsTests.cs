using Moodm.Core;
using Moodm.Data;
using Xunit;
namespace Moodm.Tests;
public class LibraryAnalyticsTests
{
    private static ListeningSession Row(string id, string artist, string album, double ms, bool excluded = false) => new() {
        TrackId = id, Title = id, Artist = artist, Album = album, Source = "test", ListenedMs = ms, Excluded = excluded,
        Qualified = ms >= 30000, StartedAt = new DateTimeOffset(DateTime.Today.AddHours(10)), EndedAt = new DateTimeOffset(DateTime.Today.AddHours(11))
    };
    [Fact] public void AlbumsKeepDifferentArtistsSeparateAndIgnoreExcludedRows() {
        var rows = new[] { Row("a", "A", "Live", 45000), Row("b", "B", "Live", 60000), Row("c", "A", "Live", 90000, true) };
        var albums = LibraryAnalytics.Group(rows, "Álbumes");
        Assert.Equal(2, albums.Count); Assert.Equal(105000, albums.Sum(g => g.ListenedMs));
    }
    [Fact] public void GenresConserveListeningTimeWithoutDuplicateTags() {
        var a = Row("a", "A", "X", 60000) with { Genres = ["Rock", "Indie", "rock"] };
        var b = Row("b", "B", "Y", 30000);
        var genres = LibraryAnalytics.Genres(new[] { a, b });
        Assert.Equal(90000, genres.Sum(g => g.ListenedMs)); Assert.All(genres, g => Assert.Equal(30000, g.ListenedMs));
    }
    [Fact] public void WeekStartsMondayAndExclusionsNeverEnterTotals() {
        var monday = new DateTime(2026, 9, 21);
        var rows = new[] { Row("a", "A", "X", 1000) with { StartedAt = new DateTimeOffset(monday.AddDays(-1)) }, Row("b", "B", "X", 2000) with { StartedAt = new DateTimeOffset(monday) }, Row("c", "C", "X", 4000, true) with { StartedAt = new DateTimeOffset(monday) } };
        Assert.Equal(2000, LibraryAnalytics.Period(rows, "Semana", monday.AddDays(2)).Sum(s => s.ListenedMs));
    }
    [Fact] public void LibraryIncludesMoreThan100ListensAndFavoritesPersist() {
        var root = Path.Combine(Path.GetTempPath(), "moodm-library-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(root); var path = Path.Combine(root, "test.db");
        try {
            var repo = new ListeningRepository(path); var rows = Enumerable.Range(0, 135).Select(i => Row(i.ToString(), "A", "Album", 45000)).ToArray();
            repo.Save(new(null, rows, [])); repo.ToggleFavorite("17"); repo.Exclude(rows[0].Id);
            var reopened = new ListeningRepository(path).Library();
            Assert.Equal(135, reopened.Sessions.Count); Assert.Contains("17", reopened.Favorites); Assert.Single(reopened.Sessions, s => s.Excluded);
            repo.ToggleFavorite("17"); Assert.Empty(repo.Library().Favorites);
        } finally { Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools(); Directory.Delete(root, true); }
    }
}

