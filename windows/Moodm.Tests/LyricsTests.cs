using Moodm.Core;
using Xunit;

namespace Moodm.Tests;

public class LyricsTests
{
    [Fact]
    public void FindActiveLine_ReturnsCorrectLine_BinarySearch()
    {
        var lines = LyricsEngine.SampleNightsLyrics.Lines;

        // Before any lyrics start
        Assert.Equal(-1, LyricsEngine.FindActiveLine(lines, 5000));

        // Line 1: 14200 - 18100
        Assert.Equal(0, LyricsEngine.FindActiveLine(lines, 14200));
        Assert.Equal(0, LyricsEngine.FindActiveLine(lines, 16000));

        // Line 3: 21450 - 24700 ("I thought I saw you somewhere")
        Assert.Equal(2, LyricsEngine.FindActiveLine(lines, 21450));
        Assert.Equal(2, LyricsEngine.FindActiveLine(lines, 23000));

        // Line 4: 24900 - 28400 ("But I was only looking at myself")
        Assert.Equal(3, LyricsEngine.FindActiveLine(lines, 25000));
    }

    [Fact]
    public void FindActiveWord_And_WordProgress_WordSync()
    {
        var line3 = LyricsEngine.SampleNightsLyrics.Lines[2];
        var words = line3.Words;
        Assert.NotNull(words);

        // Word 0: "I" (21450 - 21710)
        Assert.Equal(0, LyricsEngine.FindActiveWord(words, 21500));
        var progress0 = LyricsEngine.GetWordProgress(words[0], 21580);
        Assert.True(progress0 > 0.0 && progress0 < 1.0);

        // Word 1: "thought" (21710 - 22030)
        Assert.Equal(1, LyricsEngine.FindActiveWord(words, 21800));

        // Word 3: "saw" (22210 - 22520)
        Assert.Equal(3, LyricsEngine.FindActiveWord(words, 22300));
    }

    [Fact]
    public void ParseLrc_ParsesStandardAndWordTimestamps()
    {
        string lrc = @"
[00:10.50] Primera línea de prueba
[00:15.20] <00:15.20> Segunda <00:16.10> línea <00:17.00> con palabras
[00:22.00] Tercera línea
";
        var parsed = LyricsEngine.ParseLrc(lrc, 60000);
        Assert.Equal(3, parsed.Count);

        Assert.Equal(10500, parsed[0].StartMs);
        Assert.Equal("Primera línea de prueba", parsed[0].Text);

        Assert.Equal(15200, parsed[1].StartMs);
        Assert.NotNull(parsed[1].Words);
        Assert.Equal(3, parsed[1].Words!.Count);
        Assert.Equal("Segunda", parsed[1].Words[0].Text);
        Assert.Equal(15200, parsed[1].Words[0].StartMs);
        Assert.Equal("línea", parsed[1].Words[1].Text);
        Assert.Equal(16100, parsed[1].Words[1].StartMs);

        Assert.Equal(22000, parsed[2].StartMs);
        Assert.Equal("Tercera línea", parsed[2].Text);
    }

    [Fact]
    public void LineOpacity_DecreasesWithDistance()
    {
        Assert.Equal(1.0, LyricsEngine.GetLineOpacity(5, 5));
        Assert.Equal(0.64, LyricsEngine.GetLineOpacity(4, 5));
        Assert.Equal(0.64, LyricsEngine.GetLineOpacity(6, 5));
        Assert.Equal(0.48, LyricsEngine.GetLineOpacity(3, 5));
        Assert.Equal(0.34, LyricsEngine.GetLineOpacity(2, 5));
        Assert.Equal(0.24, LyricsEngine.GetLineOpacity(0, 5));
    }
}
