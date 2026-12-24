using Moodm.Core;
using Xunit;

namespace Moodm.Tests;
public class SpectrumAnalyzerTests
{
    [Theory]
    [InlineData(48000, 90, 0)]
    [InlineData(44100, 1000, 1)]
    [InlineData(48000, 6000, 2)]
    public void ToneAppearsInCorrectFrequencyRange(int rate, int frequency, int region)
    {
        var samples = Enumerable.Range(0, SpectrumAnalyzer.Size).Select(i => (float)(.5 * Math.Sin(2 * Math.PI * frequency * i / rate))).ToArray();
        var frame = new SpectrumAnalyzer().Analyze(samples, rate);
        var energies = new[] { frame.Bass, frame.Mids, frame.Highs };
        Assert.Equal(region, Array.IndexOf(energies, energies.Max()));
        Assert.InRange(frame.Rms, .34f, .37f);
        Assert.All(frame.Bins, bin => Assert.InRange(bin, 0, 1));
    }
    [Fact] public void SilenceSettlesAfterToneAndNeverProducesInvalidNumbers()
    {
        var analyzer = new SpectrumAnalyzer();
        analyzer.Analyze(Enumerable.Repeat(.5f, SpectrumAnalyzer.Size).ToArray(), 48000);
        SpectrumFrame frame = SpectrumFrame.Silence;
        for (int i = 0; i < 100; i++) frame = analyzer.Analyze(new float[SpectrumAnalyzer.Size], 48000);
        Assert.Equal(0, frame.Rms);
        Assert.All(frame.Bins, bin => Assert.InRange(bin, 0, .00001f));
        frame = analyzer.Analyze(Enumerable.Repeat(float.NaN, SpectrumAnalyzer.Size).ToArray(), 48000);
        Assert.True(float.IsFinite(frame.Rms));
    }
}
