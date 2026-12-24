using Moodm.Core;
using Xunit;

public class ArtworkIdentityTests
{
    [Fact] public void FastSkipsWithinNewAlbumStillRejectPreviousAlbum()
    {
        var art = new ArtworkIdentity();
        art.Select("a", "album-a"); art.Accept("cover-a");
        art.Select("b", "album-b"); art.Select("c", "album-b");
        Assert.False(art.Accept("cover-a")); Assert.True(art.Accept("cover-b"));
    }
    [Fact] public void DelayedPreviousCoverIsRejectedAndNewCoverAccepted()
    {
        var art = new ArtworkIdentity();
        art.Select("a", "artist|album-a"); Assert.True(art.Accept("cover-a"));
        art.Select("b", "artist|album-b"); Assert.False(art.Accept("cover-a"));
        Assert.True(art.Accept("cover-b"));
    }
    [Fact] public void TracksFromSameAlbumMayShareCover()
    {
        var art = new ArtworkIdentity();
        art.Select("a", "artist|album"); Assert.True(art.Accept("shared"));
        art.Select("b", "artist|album"); Assert.True(art.Accept("shared"));
    }
    [Fact] public void MultipleFastSkipsDoNotLosePreviousCoverGuard()
    {
        var art = new ArtworkIdentity();
        art.Select("a", "album-a"); art.Accept("cover-a");
        art.Select("b", "album-b"); art.Select("c", "album-c");
        Assert.False(art.Accept("cover-a")); Assert.True(art.Accept("cover-c"));
    }
}
