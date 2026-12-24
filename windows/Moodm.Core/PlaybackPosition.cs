namespace Moodm.Core;

public static class PlaybackPosition
{
    public static long At(long position, long duration, bool playing, DateTimeOffset updated, DateTimeOffset now, double rate = 1)
    {
        var elapsed = updated > DateTimeOffset.UnixEpoch && updated <= now ? (now - updated).TotalMilliseconds : 0;
        var value = Math.Max(0, position + (playing && double.IsFinite(rate) && rate > 0 ? (long)(elapsed * rate) : 0));
        return duration > 0 ? Math.Min(duration, value) : value;
    }
}
