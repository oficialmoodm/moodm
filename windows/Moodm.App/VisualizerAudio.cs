using Moodm.Core;
using NAudio.Wave;

namespace Moodm_App;

internal sealed class VisualizerAudio : IDisposable
{
    private WasapiLoopbackCapture? capture;
    private SpectrumAnalyzer[] analyzers = [];
    private float[][] samples = [];
    private int count;
    private SpectrumFrame latest = SpectrumFrame.Silence;
    private long lastFrame;
    public string? Error { get; private set; }
    public SpectrumFrame Latest => Environment.TickCount64 - Interlocked.Read(ref lastFrame) < 250 ? Volatile.Read(ref latest) : SpectrumFrame.Silence;
    public void Start()
    {
        try {
            capture = new WasapiLoopbackCapture();
            // Ask WASAPI for a known PCM representation; its rate is the actual device rate.
            capture.WaveFormat = WaveFormat.CreateIeeeFloatWaveFormat(capture.WaveFormat.SampleRate, capture.WaveFormat.Channels);
            analyzers = Enumerable.Range(0, capture.WaveFormat.Channels).Select(_ => new SpectrumAnalyzer()).ToArray();
            samples = analyzers.Select(_ => new float[SpectrumAnalyzer.Size]).ToArray();
            capture.DataAvailable += OnData;
            capture.RecordingStopped += (_, e) => { if (e.Exception is not null) Error = "La salida de audio cambió. Cierra y vuelve a abrir el visualizador."; };
            capture.StartRecording();
        } catch { Error = "No se pudo abrir la salida de audio. Comprueba tu dispositivo y vuelve a intentarlo."; Dispose(); }
    }
    private void OnData(object? sender, WaveInEventArgs e)
    {
        var format = capture!.WaveFormat;
        for (int offset = 0; offset + format.BlockAlign <= e.BytesRecorded; offset += format.BlockAlign) {
            for (int channel = 0; channel < format.Channels; channel++) {
                samples[channel][count] = BitConverter.ToSingle(e.Buffer, offset + channel * 4);
            }
            if (++count == SpectrumAnalyzer.Size) {
                // Analyze each channel separately so phase cancellation cannot erase the spectrum.
                var frames = analyzers.Select((analyzer, channel) => analyzer.Analyze(samples[channel], format.SampleRate)).ToArray();
                var bins = Enumerable.Range(0, 96).Select(i => frames.Max(f => f.Bins[i])).ToArray();
                Volatile.Write(ref latest, new SpectrumFrame(bins, (float)Math.Sqrt(frames.Average(f => f.Rms * f.Rms)),
                    frames.Max(f => f.Peak), frames.Max(f => f.Bass), frames.Max(f => f.Mids), frames.Max(f => f.Highs)));
                Interlocked.Exchange(ref lastFrame, Environment.TickCount64);
                int hop = Math.Min(SpectrumAnalyzer.Size, format.SampleRate / 30);
                count = SpectrumAnalyzer.Size - hop;
                foreach (var channel in samples) { Array.Copy(channel, hop, channel, 0, count); Array.Clear(channel, count, hop); }
            }
        }
        Array.Clear(e.Buffer, 0, e.BytesRecorded);
    }
    public void Dispose()
    {
        if (capture is { } c) { c.StopRecording(); c.DataAvailable -= OnData; c.Dispose(); capture = null; }
        foreach (var channel in samples) Array.Clear(channel); latest = SpectrumFrame.Silence;
    }
}
