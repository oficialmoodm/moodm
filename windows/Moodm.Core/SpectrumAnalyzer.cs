using System.Numerics;

namespace Moodm.Core;

public sealed record SpectrumFrame(float[] Bins, float Rms, float Peak, float Bass, float Mids, float Highs)
{
    public static SpectrumFrame Silence => new(new float[96], 0, 0, 0, 0, 0);
}

// Short-lived PCM remains inside the audio pipeline; only this result reaches the UI.
public sealed class SpectrumAnalyzer
{
    public const int Size = 2048;
    private readonly Complex[] fft = new Complex[Size];
    private readonly float[] previous = new float[96];
    public SpectrumFrame Analyze(ReadOnlySpan<float> samples, int sampleRate)
    {
        if (samples.Length != Size || sampleRate < 8000) throw new ArgumentException("Invalid audio frame.");
        double sum = 0; float peak = 0;
        for (int i = 0; i < Size; i++) {
            float s = float.IsFinite(samples[i]) ? Math.Clamp(samples[i], -1, 1) : 0;
            sum += s * s; peak = Math.Max(peak, Math.Abs(s));
            fft[i] = new Complex(s * (.5 - .5 * Math.Cos(2 * Math.PI * i / (Size - 1))), 0);
        }
        for (int i = 1, j = 0; i < Size; i++) {
            int bit = Size >> 1;
            for (; (j & bit) != 0; bit >>= 1) j ^= bit;
            j ^= bit;
            if (i < j) (fft[i], fft[j]) = (fft[j], fft[i]);
        }
        for (int length = 2; length <= Size; length <<= 1) {
            var step = Complex.FromPolarCoordinates(1, -2 * Math.PI / length);
            for (int start = 0; start < Size; start += length) {
                Complex phase = Complex.One;
                for (int j = 0; j < length / 2; j++) {
                    var a = fft[start + j]; var b = fft[start + j + length / 2] * phase;
                    fft[start + j] = a + b; fft[start + j + length / 2] = a - b; phase *= step;
                }
            }
        }
        float Energy(double low, double high) {
            int from = Math.Clamp((int)Math.Floor(low * Size / sampleRate), 1, Size / 2 - 1);
            int to = Math.Clamp((int)Math.Ceiling(high * Size / sampleRate), from + 1, Size / 2);
            double max = 0;
            for (int k = from; k < to; k++) max = Math.Max(max, fft[k].Magnitude * 4 / Size);
            return (float)Math.Clamp((20 * Math.Log10(Math.Max(max, 1e-6)) + 72) / 72, 0, 1);
        }
        double upper = Math.Min(16000, sampleRate / 2.0);
        for (int i = 0; i < previous.Length; i++) {
            float target = Energy(20 * Math.Pow(upper / 20, i / 96.0), 20 * Math.Pow(upper / 20, (i + 1) / 96.0));
            previous[i] += (target - previous[i]) * (target > previous[i] ? .55f : .14f);
        }
        var result = new SpectrumFrame((float[])previous.Clone(), (float)Math.Sqrt(sum / Size), peak,
            Energy(20, 180), Energy(180, 2500), Energy(2500, upper));
        Array.Clear(fft);
        return result;
    }
}
