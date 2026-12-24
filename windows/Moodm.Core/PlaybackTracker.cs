namespace Moodm.Core;

/// <summary>Elapsed monotonic time, never timeline distance. A heartbeat only checkpoints time.
/// Gaps over twelve seconds are unobserved (suspend/stall) and conservatively excluded.
/// Single sessions are capped at max(15 min, min(duration * 1.5, 45 min)) to prevent runaway open sessions.</summary>
public sealed class PlaybackTracker
{
    public const double MaxObservedStepMs = 12_000;
    public const double MinCapSessionMs = 900_000;   // 15 minutes floor for short tracks
    public const double HardCapSessionMs = 2_700_000; // 45 minutes absolute ceiling

    private MediaSample? previous;
    public ListeningSession? Current { get; private set; }
    private readonly List<ListeningSession> finished = [];
    private readonly List<ListeningEvent> events = [];

    private static double GetMaxSessionDurationMs(long trackDurationMs)
    {
        if (trackDurationMs <= 0) return HardCapSessionMs;
        return Math.Clamp(trackDurationMs * 1.5, MinCapSessionMs, HardCapSessionMs);
    }

    public TrackerUpdate Observe(MediaSample? sample, DateTimeOffset utc, double clockMs, string stopReason = "SourceClosed")
    {
        finished.Clear();
        events.Clear();

        if (Current is not null && previous is not null)
        {
            var elapsed = clockMs - previous.ClockMs;
            if (previous.State == PlaybackState.Playing && elapsed >= 0 && elapsed <= MaxObservedStepMs)
            {
                var maxAllowed = GetMaxSessionDurationMs(Current.DurationMs);
                Current.ListenedMs = Math.Min(maxAllowed, Current.ListenedMs + elapsed);
            }
            else if (elapsed > MaxObservedStepMs)
            {
                Emit("OBSERVATION_GAP", utc, previous.PositionMs, "Unobserved interval excluded");
            }

            Current.LastObservedAt = utc;
            Qualify(utc);

            if (Current.ListenedMs >= GetMaxSessionDurationMs(Current.DurationMs))
            {
                Close(utc, "MaxDurationReached", false);
            }
        }

        if (sample is null || string.IsNullOrWhiteSpace(sample.Title))
        {
            Close(utc, stopReason, false);
            previous = null;
            return Result();
        }

        var changed = previous is not null &&
            (previous.TrackId != sample.TrackId || previous.Source != sample.Source);
        if (changed) Close(utc, "TrackChanged", true);

        var restart = Current is not null && previous is not null && !changed &&
            sample.PositionMs < 3000 && previous.PositionMs - sample.PositionMs > 10000 &&
            sample.State == PlaybackState.Playing;
        var repeatCandidate = restart && Current!.Qualified && sample.DurationMs > 0 &&
            previous!.PositionMs >= sample.DurationMs * .8;
        if (restart) Close(utc, repeatCandidate ? "PossibleRepeat" : "Restart", false);

        if (Current is null && sample.State == PlaybackState.Playing)
        {
            Current = new ListeningSession
            {
                TrackId = sample.TrackId,
                Title = sample.Title.Trim(),
                Artist = sample.Artist.Trim(),
                Album = sample.Album.Trim(),
                Source = sample.Source,
                StartedAt = utc,
                LastObservedAt = utc,
                DurationMs = sample.DurationMs,
                PositionStartMs = sample.PositionMs,
                PositionEndMs = sample.PositionMs,
                RepeatCandidate = repeatCandidate
            };
            Emit("PLAY_START", utc, sample.PositionMs);
            if (repeatCandidate) Emit("REPEAT_CANDIDATE", utc, sample.PositionMs, "GSMTC cannot prove whether this was a manual seek");
        }
        else if (Current is not null && previous is not null)
        {
            if (sample.State != previous.State)
                Emit(sample.State == PlaybackState.Playing ? "RESUME" : sample.State == PlaybackState.Paused ? "PAUSE" : "STOP", utc, sample.PositionMs);
            var expectedDelta = previous.State == PlaybackState.Playing ? Math.Max(0, clockMs - previous.ClockMs) : 0;
            if (sample.PositionMs != previous.PositionMs && Math.Abs(sample.PositionMs - previous.PositionMs - expectedDelta) > 4000)
                Emit("SEEK_OR_TIMELINE_CORRECTION", utc, sample.PositionMs);
        }

        if (Current is not null)
        {
            Current.ArtworkPath = sample.ArtworkPath;
            Current.Genres = sample.Genres;
            Current.DurationMs = sample.DurationMs;
            Current.PositionEndMs = sample.PositionMs;
            Current.LastObservedAt = utc;
            Qualify(utc);
            if (sample.State == PlaybackState.Stopped) Close(utc, "Stopped", false);
        }

        previous = sample;
        return Result();
    }

    private void Qualify(DateTimeOffset utc)
    {
        if (Current is null) return;
        if (!Current.Qualified && Current.ListenedMs >= 30000)
        {
            Current.Qualified = true;
            Emit("PLAY_QUALIFIED", utc, Current.PositionEndMs);
        }
        if (!Current.Completed && Current.DurationMs > 0 && Current.ListenedMs >= Current.DurationMs * .8)
        {
            Current.Completed = true;
            Emit("PLAY_COMPLETED", utc, Current.PositionEndMs);
        }
    }

    private void Close(DateTimeOffset utc, string reason, bool trackChanged)
    {
        if (Current is null) return;
        Current.EndedAt = utc;
        Current.EndReason = reason;
        Current.Skipped = trackChanged && Current.DurationMs > 0 && Current.ListenedMs < Current.DurationMs * .3;
        if (Current.Skipped) Emit("SKIP", utc, Current.PositionEndMs);
        Emit("END", utc, Current.PositionEndMs, reason);
        finished.Add(Current with { });
        Current = null;
    }

    private void Emit(string type, DateTimeOffset utc, long position, string? detail = null) =>
        events.Add(new(Guid.NewGuid().ToString("N"), Current!.Id, type, utc, position, detail));

    private TrackerUpdate Result() => new(Current is null ? null : Current with { }, finished.ToArray(), events.ToArray());
}
