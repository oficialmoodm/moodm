using Moodm.Core;
using Moodm.Data;
using Xunit;

namespace Moodm.Tests;

public class ListeningTests
{
    private readonly PlaybackTracker tracker = new();
    private double clock;
    private long position;
    private readonly DateTimeOffset start = DateTimeOffset.Parse("2026-09-23T00:00:00Z");
    private TrackerUpdate Sample(string title = "A", PlaybackState state = PlaybackState.Playing, long duration = 300000, string source = "app") =>
        tracker.Observe(new(source, source, title, "Artist", "Album", state, position, duration, start.AddMilliseconds(clock), clock), start.AddMilliseconds(clock), clock);
    private void Advance(int seconds, PlaybackState state = PlaybackState.Playing, string title = "A", long duration = 300000)
    { for (var i = 0; i < seconds; i++) { clock += 1000; if (state == PlaybackState.Playing) position += 1000; Sample(title, state, duration); } }
    [Fact] public void PauseAndSeekCountExactly95Seconds()
    {
        Sample(); Advance(45); Sample(state: PlaybackState.Paused); Advance(30, PlaybackState.Paused);
        Sample(); Advance(20); position += 90000; Sample(); Advance(30);
        var result = Sample("B"); Assert.Equal(95000, result.Finished.Single().ListenedMs); Assert.True(result.Finished[0].Qualified);
    }
    [Fact] public void ShortListenIsNotQualifiedAndIsSkipped()
    { Sample(); Advance(3); var r = Sample("B"); Assert.False(r.Finished[0].Qualified); Assert.True(r.Finished[0].Skipped); }
    [Fact] public void SeekToEndDoesNotMeanCompletion()
    { Sample(); Advance(4); position = 299000; Sample(); Assert.False(tracker.Current!.Completed); Assert.Equal(4000, tracker.Current.ListenedMs); }
    [Fact] public void SuspendGapIsExcluded()
    { Sample(); Advance(10); clock += 3600000; var r = Sample(); Assert.Equal(10000, tracker.Current!.ListenedMs); Assert.Contains(r.Events, e => e.Type == "OBSERVATION_GAP"); }
    [Fact] public void RepeatedTrackCreatesThreeSessionsWithTwoCandidates()
    {
        var all = new List<ListeningSession>(); Sample(duration:60000);
        for (var i = 0; i < 2; i++) { Advance(59, duration:60000); position = 0; all.AddRange(Sample(duration:60000).Finished); }
        Advance(59, duration:60000); all.AddRange(Sample("B", duration:60000).Finished);
        Assert.Equal(3, all.Count); Assert.Equal(2, all.Count(s => s.RepeatCandidate));
    }
    [Fact] public void ReturnToSongIsNotDirectRepeat()
    { Sample(); Advance(40); Sample("B"); Advance(40, title:"B"); Sample("A"); Assert.False(tracker.Current!.RepeatCandidate); }
    [Fact] public void ConcurrentSourceSwitchClosesPreviousSession()
    { Sample(); Advance(10); var r = Sample(source:"other"); Assert.Single(r.Finished); Assert.NotEqual(r.Finished[0].Id, r.Current!.Id); }
    [Fact] public void EphemeralNativeSessionIdentityDoesNotFragmentSameTrack()
    {
        tracker.Observe(new("app", "native-1", "A", "Artist", "Album", PlaybackState.Playing, 0, 300000, start, 0), start, 0);
        var r = tracker.Observe(new("app", "native-2", "A", "Artist", "Album", PlaybackState.Playing, 1000, 300000,
            start.AddSeconds(1), 1000), start.AddSeconds(1), 1000);
        Assert.Empty(r.Finished);
        Assert.Equal(1000, r.Current!.ListenedMs);
    }
    [Fact] public void CompletionRequiresActualListenedTime()
    { Sample(duration:50000); Advance(40,duration:50000); Assert.True(tracker.Current!.Completed); }
    [Fact] public void PausedMetadataDoesNotCreatePlay()
    { Sample(state:PlaybackState.Paused); Assert.Null(tracker.Current); }
    [Fact] public void DatabaseRecoveryOutboxAndExclusionAreDurable()
    {
        var root = Path.Combine(Path.GetTempPath(), "moodm-tests-" + Guid.NewGuid());
        try
        {
            var repo = new ListeningRepository(Path.Combine(root,"test.db")); repo.Save(Sample()); Advance(40); repo.Save(Sample());
            repo.RecoverInterrupted(); repo.RecoverInterrupted();
            var snapshot = repo.Snapshot(true,"","",null);
            Assert.Single(snapshot.History); Assert.Equal(40000,snapshot.TotalListenedMs); Assert.Equal(1,snapshot.PendingSync);
            Assert.Equal("Interrupted",snapshot.History[0].EndReason);
            repo.Exclude(snapshot.History[0].Id); snapshot = repo.Snapshot(true,"","",null);
            Assert.Equal(0,snapshot.TotalListenedMs); Assert.Equal(0,snapshot.QualifiedPlays); Assert.Equal(0,snapshot.PendingSync);
            Assert.True(snapshot.History[0].Excluded);
        }
        finally { Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools(); Directory.Delete(root,true); }
    }

    [Fact]
    public void SubTenSecondPhantomSessionsAreNeverPersisted()
    {
        var root = Path.Combine(Path.GetTempPath(), "moodm-tests-phantom-" + Guid.NewGuid());
        try
        {
            var repo = new ListeningRepository(Path.Combine(root, "test.db"));
            repo.Save(Sample("Phantom1"));
            Advance(4, title: "Phantom1");
            repo.Save(Sample("Phantom2"));
            var snapshot = repo.Snapshot(true, "", "", null);
            Assert.Empty(snapshot.History);
            Assert.Equal(0, snapshot.PendingSync);
        }
        finally
        {
            Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
            Directory.Delete(root, true);
        }
    }

    [Fact]
    public void RunawayOpenSessionCapsAtMaxDuration()
    {
        Sample("LongLoop", duration: 200_000);
        // Max for 200s track is Clamp(200s * 1.5 = 300s, 900s, 2700s) = 900s (15 min)
        for (var i = 0; i < 190; i++)
        {
            clock += 5000;
            position += 5000;
            var r = Sample("LongLoop", duration: 200_000);
            if (r.Finished.Count > 0)
            {
                Assert.Equal("MaxDurationReached", r.Finished[0].EndReason);
                Assert.Equal(900_000, r.Finished[0].ListenedMs);
                return;
            }
        }
        Assert.Fail("Expected runaway session to close at MaxDurationReached");
    }
}
