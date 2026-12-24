using Moodm.Core;
using Xunit;

public class PlaybackPositionTests
{
    [Fact] public void AdvancesFromActualTimelineTimestamp()
    { var now = DateTimeOffset.UtcNow; Assert.Equal(12500, PlaybackPosition.At(10000, 20000, true, now.AddMilliseconds(-2500), now)); }
    [Fact] public void PauseDoesNotAdvance()
    { var now = DateTimeOffset.UtcNow; Assert.Equal(10000, PlaybackPosition.At(10000, 20000, false, now.AddSeconds(-3), now)); }
    [Fact] public void ClampsAtEndAndIgnoresInvalidTimestamp()
    { var now = DateTimeOffset.UtcNow; Assert.Equal(20000, PlaybackPosition.At(19000, 20000, true, now.AddSeconds(-3), now)); Assert.Equal(1000, PlaybackPosition.At(1000, 20000, true, DateTimeOffset.MinValue, now)); }
    [Fact] public void UsesPlaybackRate()
    { var now = DateTimeOffset.UtcNow; Assert.Equal(12000, PlaybackPosition.At(10000, 20000, true, now.AddSeconds(-1), now, 2)); }
}
