using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using Windows.Media.Control;
using Moodm.Core;

namespace Moodm.Agent;

public sealed class MediaWatcher : IDisposable
{
    private readonly string? artworkDirectory;
    private string? artworkKey;
    private string? artworkPath;
    private int artworkReadAttempts;
    private const int MaxArtworkReadAttemptsPerTrack = 3;
    private readonly ArtworkIdentity artworkIdentity = new();
    private double nextArtworkRead;
    private int mediaRevision;

    public MediaWatcher(string? artworkDirectory = null)
    {
        this.artworkDirectory = artworkDirectory;
        if (!string.IsNullOrWhiteSpace(artworkDirectory))
        {
            try
            {
                Directory.CreateDirectory(artworkDirectory);
            }
            catch
            {
                // Directory creation will be retried lazily if needed.
            }
        }
    }

    private GlobalSystemMediaTransportControlsSessionManager? manager;
    private readonly Dictionary<nint, (GlobalSystemMediaTransportControlsSession Session, string Id)> sessions = [];
    private GlobalSystemMediaTransportControlsSession? selected;
    public event Action? Changed;

    public async Task<bool> ControlAsync(string action)
    {
        var current = selected;
        if (current is null) return false;
        try
        {
            return action switch
            {
                "toggle" => await current.TryTogglePlayPauseAsync(),
                "next" => await current.TrySkipNextAsync(),
                "previous" => await current.TrySkipPreviousAsync(),
                _ => false
            };
        }
        catch (COMException)
        {
            selected = null;
            return false;
        }
    }

    public async Task InitializeAsync()
    {
        DisposeManagerAndSessions();
        manager = await GlobalSystemMediaTransportControlsSessionManager.RequestAsync();
        if (manager is not null)
        {
            manager.SessionsChanged += SessionsChanged;
            manager.CurrentSessionChanged += CurrentChanged;
        }
    }

    public async Task ResetManagerAsync()
    {
        DisposeManagerAndSessions();
        manager = await GlobalSystemMediaTransportControlsSessionManager.RequestAsync();
        if (manager is not null)
        {
            manager.SessionsChanged += SessionsChanged;
            manager.CurrentSessionChanged += CurrentChanged;
        }
    }

    private void SessionsChanged(GlobalSystemMediaTransportControlsSessionManager s, SessionsChangedEventArgs e) => Changed?.Invoke();
    private void CurrentChanged(GlobalSystemMediaTransportControlsSessionManager s, CurrentSessionChangedEventArgs e) => Changed?.Invoke();
    private void MediaChanged(GlobalSystemMediaTransportControlsSession s, MediaPropertiesChangedEventArgs e)
    {
        Interlocked.Increment(ref mediaRevision);
        Changed?.Invoke();
    }
    private void PlaybackChanged(GlobalSystemMediaTransportControlsSession s, PlaybackInfoChangedEventArgs e) => Changed?.Invoke();

    private static bool TryGetKey(GlobalSystemMediaTransportControlsSession? session, out nint key)
    {
        key = 0;
        if (session is null) return false;
        try
        {
            key = ((WinRT.IWinRTObject)session).NativeObject.ThisPtr;
            return key != 0;
        }
        catch
        {
            return false;
        }
    }

    private static GlobalSystemMediaTransportControlsSessionPlaybackStatus? TryGetPlaybackStatus(
        GlobalSystemMediaTransportControlsSession session)
    {
        try
        {
            var info = session.GetPlaybackInfo();
            return info?.PlaybackStatus;
        }
        catch
        {
            return null;
        }
    }

    // Called only on the serialized agent loop. Multiple sources never double-count wall time.
    public async Task<MediaSample?> ReadAsync()
    {
        if (manager is null)
        {
            await InitializeAsync();
            if (manager is null) return null;
        }

        IReadOnlyList<GlobalSystemMediaTransportControlsSession> rawSessions;
        try
        {
            rawSessions = manager.GetSessions();
        }
        catch (COMException)
        {
            DisposeManagerAndSessions();
            throw;
        }

        var validSessions = new List<(nint Key, GlobalSystemMediaTransportControlsSession Session, GlobalSystemMediaTransportControlsSessionPlaybackStatus Status)>();
        if (rawSessions is not null)
        {
            foreach (var s in rawSessions)
            {
                if (!TryGetKey(s, out var k)) continue;
                var status = TryGetPlaybackStatus(s);
                if (status is null) continue;
                validSessions.Add((k, s, status.Value));
            }
        }

        var activeKeys = validSessions.Select(v => v.Key).ToHashSet();
        foreach (var stale in sessions.Keys.Where(k => !activeKeys.Contains(k)).ToArray())
        {
            SafeUnsubscribe(sessions[stale].Session);
            sessions.Remove(stale);
        }

        foreach (var entry in validSessions)
        {
            bool needsSubscribe = !sessions.TryGetValue(entry.Key, out var existing)
                || !ReferenceEquals(existing.Session, entry.Session);

            if (needsSubscribe)
            {
                if (existing.Session is not null)
                {
                    SafeUnsubscribe(existing.Session);
                    sessions.Remove(entry.Key);
                }
                try
                {
                    entry.Session.MediaPropertiesChanged += MediaChanged;
                    entry.Session.PlaybackInfoChanged += PlaybackChanged;
                    sessions[entry.Key] = (entry.Session, Guid.NewGuid().ToString("N"));
                }
                catch
                {
                    // Stale COM object died during event subscription; skip safely.
                }
            }
        }

        nint focusedKey = 0;
        try
        {
            var focused = manager.GetCurrentSession();
            TryGetKey(focused, out focusedKey);
        }
        catch
        {
            focusedKey = 0;
        }

        TryGetKey(selected, out var prevSelectedKey);
        var playing = validSessions
            .Where(v => v.Status == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing)
            .ToArray();

        var chosen =
            (focusedKey != 0 ? playing.FirstOrDefault(v => v.Key == focusedKey) : default) is { Session: not null } fPlay ? fPlay :
            (prevSelectedKey != 0 ? playing.FirstOrDefault(v => v.Key == prevSelectedKey) : default) is { Session: not null } sPlay ? sPlay :
            playing.FirstOrDefault() is { Session: not null } anyPlay ? anyPlay :
            (prevSelectedKey != 0 ? validSessions.FirstOrDefault(v => v.Key == prevSelectedKey) : default) is { Session: not null } sAny ? sAny :
            validSessions.FirstOrDefault();

        selected = chosen.Session;
        if (selected is null) return null;

        int revision = Volatile.Read(ref mediaRevision);
        GlobalSystemMediaTransportControlsSessionMediaProperties? media;
        GlobalSystemMediaTransportControlsSessionPlaybackInfo? info;
        GlobalSystemMediaTransportControlsSessionTimelineProperties? timeline;
        string sourceAppId;

        try
        {
            media = await selected.TryGetMediaPropertiesAsync();
            info = selected.GetPlaybackInfo();
            timeline = selected.GetTimelineProperties();
            sourceAppId = selected.SourceAppUserModelId ?? "";
        }
        catch (COMException)
        {
            if (sessions.Remove(chosen.Key, out var dead))
            {
                SafeUnsubscribe(dead.Session);
            }
            selected = null;
            return null;
        }

        if (media is null || info is null) return null;

        var state = info.PlaybackStatus switch
        {
            GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing => PlaybackState.Playing,
            GlobalSystemMediaTransportControlsSessionPlaybackStatus.Paused => PlaybackState.Paused,
            _ => PlaybackState.Stopped
        };

        var logicalSessionKey = string.IsNullOrWhiteSpace(sourceAppId)
            ? (sessions.TryGetValue(chosen.Key, out var tracked) ? tracked.Id : Guid.NewGuid().ToString("N"))
            : sourceAppId;

        long posMs = 0;
        long durMs = 0;
        DateTimeOffset lastUpdated = DateTimeOffset.UtcNow;
        if (timeline is not null)
        {
            posMs = (long)(timeline.Position - timeline.StartTime).TotalMilliseconds;
            durMs = Math.Max(0, (long)(timeline.EndTime - timeline.StartTime).TotalMilliseconds);
            lastUpdated = timeline.LastUpdatedTime;
        }

        var sample = new MediaSample(
            sourceAppId,
            logicalSessionKey,
            media.Title ?? "",
            media.Artist ?? "",
            media.AlbumTitle ?? "",
            state,
            PlaybackPosition.At(posMs, durMs, state == PlaybackState.Playing, lastUpdated, DateTimeOffset.UtcNow, info.PlaybackRate ?? 1),
            durMs,
            DateTimeOffset.UtcNow,
            ClockMs);

        if (artworkDirectory is not null && !string.IsNullOrWhiteSpace(sample.Title))
        {
            if (artworkKey != sample.TrackId)
            {
                artworkKey = sample.TrackId;
                artworkPath = null;
                artworkReadAttempts = 0;
                nextArtworkRead = 0;
            }
            artworkIdentity.Select(sample.TrackId, (sample.Artist + "|" + (string.IsNullOrWhiteSpace(sample.Album) ? sample.Title : sample.Album)).Trim().ToUpperInvariant());
            if (artworkPath is null && artworkReadAttempts < MaxArtworkReadAttemptsPerTrack && ClockMs >= nextArtworkRead)
            {
                artworkReadAttempts++;
                nextArtworkRead = ClockMs + 3000;
                try
                {
                    if (media.Thumbnail is not null)
                    {
                        using var stream = await media.Thumbnail.OpenReadAsync();
                        if (stream is not null && stream.Size > 0 && stream.Size <= 2_000_000)
                        {
                            using var reader = new Windows.Storage.Streams.DataReader(stream);
                            var length = await reader.LoadAsync((uint)stream.Size);
                            var bytes = new byte[length];
                            reader.ReadBytes(bytes);
                            var hash = Convert.ToHexString(SHA256.HashData(bytes));
                            if (revision == Volatile.Read(ref mediaRevision) && artworkIdentity.Accept(hash))
                            {
                                var path = System.IO.Path.Combine(artworkDirectory, sample.TrackId + "-" + hash + ".img");
                                if (!File.Exists(path)) await File.WriteAllBytesAsync(path, bytes);
                                artworkPath = path;
                            }
                            else
                            {
                                artworkPath = null;
                                nextArtworkRead = ClockMs + 1500;
                            }
                        }
                    }
                }
                catch
                {
                    /* Artwork is optional and must never stop listening detection. */
                }
            }
        }

        string[] genres = [];
        try
        {
            genres = media.Genres?.ToArray() ?? [];
        }
        catch
        {
            genres = [];
        }

        return sample with { ArtworkPath = artworkPath, Genres = genres };
    }

    public static double ClockMs => Stopwatch.GetTimestamp() * 1000d / Stopwatch.Frequency;

    private void SafeUnsubscribe(GlobalSystemMediaTransportControlsSession s)
    {
        try { s.MediaPropertiesChanged -= MediaChanged; } catch { }
        try { s.PlaybackInfoChanged -= PlaybackChanged; } catch { }
    }

    private void DisposeManagerAndSessions()
    {
        if (manager is not null)
        {
            try { manager.SessionsChanged -= SessionsChanged; } catch { }
            try { manager.CurrentSessionChanged -= CurrentChanged; } catch { }
            manager = null;
        }
        foreach (var s in sessions.Values) SafeUnsubscribe(s.Session);
        sessions.Clear();
        selected = null;
    }

    public void Dispose() => DisposeManagerAndSessions();
}
