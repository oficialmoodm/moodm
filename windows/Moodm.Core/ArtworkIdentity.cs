namespace Moodm.Core;

// Media properties and thumbnails may arrive in separate Windows notifications.
// Never assign the previous album's bytes to a newly announced album.
public sealed class ArtworkIdentity
{
    private string track = "", album = "", acceptedAlbum = "", acceptedHash = "", rejectedHash = "";
    public void Select(string trackId, string albumIdentity)
    {
        if (trackId == track) return;
        rejectedHash = albumIdentity != acceptedAlbum ? acceptedHash : "";
        track = trackId; album = albumIdentity;
    }
    public bool Accept(string hash)
    {
        if (string.IsNullOrEmpty(hash) || hash == rejectedHash) return false;
        acceptedHash = hash;
        acceptedAlbum = album;
        return true;
    }
}
