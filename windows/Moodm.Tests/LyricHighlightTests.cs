using Moodm.Core;
using Xunit;
public class LyricHighlightTests
{
    [Fact] public void LineTimestampsHighlightOnCueWithoutInventedWordTiming()
    { var line = new LyricLine("1", 1000, 4000, "Hola mundo"); Assert.Equal(0, LyricsEngine.HighlightProgress(line, 999)); Assert.Equal(1, LyricsEngine.HighlightProgress(line, 1000)); }
    [Fact] public void WordTimestampsControlProgress()
    { var line = new LyricLine("1", 1000, 4000, "Hola mundo", [new("Hola", 1000, 2000), new("mundo", 3000, 4000)]); Assert.Equal(.2, LyricsEngine.HighlightProgress(line, 1500), 3); Assert.Equal(.4, LyricsEngine.HighlightProgress(line, 2500), 3); Assert.Equal(1, LyricsEngine.HighlightProgress(line, 4000)); }
}
