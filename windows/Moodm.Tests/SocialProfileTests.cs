using Moodm.Core;
using System.Text.Json;
using Xunit;

namespace Moodm.Tests;

public class SocialProfileTests
{
    private static ListeningSession Row(string id, double ms, bool excluded = false) => new() {
        TrackId = id, Title = id, Artist = "Artista", Album = "Álbum", Source = "Spotify",
        StartedAt = DateTimeOffset.Parse("2026-09-24T23:00:00Z"), EndedAt = DateTimeOffset.Parse("2026-09-25T00:00:00Z"),
        ListenedMs = ms, Qualified = true, Excluded = excluded, Genres = ["Indie"]
    };

    [Fact] public void PrivateByDefaultProducesNoPublicProfile()
    {
        Assert.Null(SocialProfileBuilder.Build("Alex", "alex", "bio", "México", [Row("a", 3_600_000)], ["a"], new ProfilePrivacy()));
    }

    [Fact] public void PublicOptInsDoNotExposeRawSessionsOrHiddenFields()
    {
        var profile = SocialProfileBuilder.Build("Alex", "alex", "bio", null,
            [Row("a", 3_600_000), Row("b", 3_600_000, true)], ["a"],
            new ProfilePrivacy { Visibility = "Público", ShowStats = true, ShowListeningTime = true, ShowArtists = true });
        Assert.NotNull(profile);
        Assert.Equal(60, profile.ListeningMinutes);
        Assert.Equal(1, profile.Artists);
        Assert.Null(profile.Tracks);
        Assert.Null(profile.Favorites);
        var json = JsonSerializer.Serialize(profile);
        Assert.DoesNotContain("Spotify", json);
        Assert.DoesNotContain("2026-", json);
        Assert.DoesNotContain("\"a\"", json);
    }

    [Fact] public void AchievementsIgnoreExcludedAndOpenSessions()
    {
        var badges = Achievements.Evaluate([Row("a", 2 * 3_600_000), Row("b", 10 * 3_600_000, true), Row("c", 10 * 3_600_000) with { EndedAt = null }]);
        Assert.True(badges.Single(a => a.Name == "Primer ritmo").Unlocked);
        Assert.False(badges.Single(a => a.Name == "Sesión amplia").Unlocked);
    }
}
