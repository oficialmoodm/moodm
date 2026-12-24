using Moodm.Core;
using Xunit;
public class MusicCatalogTests
{
    [Theory] [InlineData("Héroes del Silencio", "heroes")] [InlineData("Álbum", "ALBUM")]
    public void SearchIgnoresAccentAndCase(string value, string query) => Assert.True(MusicCatalog.Matches(value, query));
    [Fact] public void QueryIsEncodedAndCategoryIsExplicit() { var uri = MusicCatalog.SearchUri("AC/DC & Sol", "Artistas"); Assert.Equal("itunes.apple.com", uri.Host); Assert.Contains("entity=musicArtist", uri.Query); Assert.Contains("%26", uri.Query); }
    [Theory] [InlineData("https://music.apple.com/mx/album/123", true)] [InlineData("https://music.apple.com.evil.test/a", false)] [InlineData("file:///C:/x.exe", false)]
    public void OnlyTrustedCatalogLinksOpen(string url, bool allowed) => Assert.Equal(allowed, MusicCatalog.IsStoreUrl(url));
}
