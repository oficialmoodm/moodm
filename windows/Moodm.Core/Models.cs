using System.Security.Cryptography;
using System.Text;

namespace Moodm.Core;

public enum PlaybackState { Stopped, Paused, Playing }
public record MediaSample(string Source, string SessionKey, string Title, string Artist, string Album,
    PlaybackState State, long PositionMs, long DurationMs, DateTimeOffset Utc, double ClockMs)
{
    public string? ArtworkPath { get; init; }
    public string[] Genres { get; init; } = [];
    // A local identity, deliberately not claimed to be a canonical MusicBrainz/Spotify ID.
    public string TrackId => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(
        string.Join('\u001f', Title.Trim().ToUpperInvariant(), Artist.Trim().ToUpperInvariant(), Album.Trim().ToUpperInvariant()))));
}
public record ListeningEvent(string Id, string SessionId, string Type, DateTimeOffset At, long PositionMs, string? Detail = null);
public record ListeningSession
{
    public string? ArtworkPath { get; set; }
    public string[] Genres { get; set; } = [];
    public string Id { get; init; } = Guid.NewGuid().ToString("N");
    public required string TrackId { get; init; }
    public required string Title { get; init; }
    public required string Artist { get; init; }
    public required string Album { get; init; }
    public required string Source { get; init; }
    public DateTimeOffset StartedAt { get; init; }
    public DateTimeOffset LastObservedAt { get; set; }
    public DateTimeOffset? EndedAt { get; set; }
    public long DurationMs { get; set; }
    public double ListenedMs { get; set; }
    public long PositionStartMs { get; init; }
    public long PositionEndMs { get; set; }
    public bool Qualified { get; set; }
    public bool Completed { get; set; }
    public bool Skipped { get; set; }
    public bool RepeatCandidate { get; init; }
    public bool Excluded { get; set; }
    public string? EndReason { get; set; }
    public string TimeText => TimeSpan.FromMilliseconds(ListenedMs).ToString(@"hh\:mm\:ss");
    public string StartText => StartedAt.ToLocalTime().ToString("dd MMM · HH:mm");
    public string ResultText => Excluded ? "Excluida" : EndReason == "Interrupted" ? "Interrumpida" : Completed ? "Completa" : Qualified ? "Válida" : Skipped ? "Omitida" : "Breve";
}
public record TrackerUpdate(ListeningSession? Current, IReadOnlyList<ListeningSession> Finished, IReadOnlyList<ListeningEvent> Events);
public record DashboardSnapshot(bool Tracking, string Status, string Playback, ListeningSession? Current,
    IReadOnlyList<ListeningSession> History, long TotalListenedMs, int QualifiedPlays, int PendingSync, string DatabasePath)
{
    public MediaSample? Observed { get; init; }
}

public static class IpcNames
{
    public static string Pipe => "Moodm-WinUI-MVP-" + Environment.UserName + "-v1";
}

public record LibrarySnapshot(IReadOnlyList<ListeningSession> Sessions, IReadOnlyList<string> Favorites);
