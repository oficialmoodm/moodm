import { describe, expect, it } from "vitest";
import { analyzeVocalSpectrum, VocalSyncEngine } from "./vocalSyncEngine";

function makeVocalBins(options: {
  fftSize?: number;
  sampleRate?: number;
  vocalLevel: number;
  bassLevel: number;
}): Uint8Array {
  const fftSize = options.fftSize ?? 1024;
  const sampleRate = options.sampleRate ?? 48000;
  const bins = new Uint8Array(fftSize / 2);
  const hzPerBin = sampleRate / fftSize;

  for (let i = 0; i < bins.length; i++) {
    const hz = i * hzPerBin;
    if (hz >= 40 && hz <= 180) {
      bins[i] = Math.round(options.bassLevel * 255);
    } else if (hz >= 260 && hz <= 3200) {
      bins[i] = Math.round(options.vocalLevel * 255);
    }
  }
  return bins;
}

describe("analyzeVocalSpectrum", () => {
  it("distingue banda vocal dominante frente a graves puros", () => {
    const prev = new Float32Array(512);
    const vocalBins = makeVocalBins({ vocalLevel: 0.78, bassLevel: 0.12 });
    const res = analyzeVocalSpectrum(vocalBins, 48000, 1024, prev);

    expect(res.vocalEnergy).toBeGreaterThan(0.7);
    expect(res.dominance).toBeGreaterThan(0.8);
    expect(res.flux).toBeGreaterThan(0.5);

    const bassOnly = makeVocalBins({ vocalLevel: 0.08, bassLevel: 0.9 });
    const bassRes = analyzeVocalSpectrum(bassOnly, 48000, 1024);
    expect(bassRes.dominance).toBeLessThan(0.2);
  });
});

describe("VocalSyncEngine", () => {
  const lines = [
    { timeMs: 2000, text: "Primera frase" },
    { timeMs: 6000, text: "Segunda frase" },
    { timeMs: 10000, text: "Tercera frase" },
  ];

  it("detecta cuando la voz entra 220 ms tarde que el LRC y ajusta vocalOffsetMs en sentido negativo", () => {
    const engine = new VocalSyncEngine();
    let offset = 0;
    let lastPos = 0;

    // Piso instrumental previo al primer verso
    for (let t = 0; t < 2000; t += 16) {
      engine.processFrame({
        features: { vocalEnergy: 0.08, bassEnergy: 0.35, dominance: 0.25, flux: 0.02 },
        rawTrackPosMs: t,
        atMs: t,
        playing: true,
        lines,
      });
    }

    // Repite un patrón realista donde cada frase vocal entra ~220ms después de la marca LRC
    for (let idx = 0; idx < lines.length; idx++) {
      const onsetMs = lines[idx].timeMs + 220;
      for (let t = onsetMs; t < onsetMs + 1500; t += 16) {
        const isAttack = t - onsetMs < 64;
        const state = engine.processFrame({
          features: {
            vocalEnergy: 0.78,
            bassEnergy: 0.16,
            dominance: 0.85,
            flux: isAttack ? 0.65 : 0.12,
          },
          rawTrackPosMs: t,
          atMs: t,
          playing: true,
          lines,
        });
        offset = state.vocalOffsetMs;
        lastPos = t;
      }
      // Silencio entre frases
      for (let t = onsetMs + 1500; t < onsetMs + 2500; t += 16) {
        engine.processFrame({
          features: { vocalEnergy: 0.07, bassEnergy: 0.3, dominance: 0.2, flux: 0.01 },
          rawTrackPosMs: t,
          atMs: t,
          playing: true,
          lines,
        });
      }
    }

    expect(lastPos).toBeGreaterThan(10000);
    expect(offset).toBeLessThan(-60);
    expect(offset).toBeGreaterThan(-300);
  });

  it("restablece el desfase vocal al cambiar o reiniciar canción", () => {
    const engine = new VocalSyncEngine();
    engine.processFrame({
      features: { vocalEnergy: 0.8, bassEnergy: 0.1, dominance: 0.9, flux: 0.6 },
      rawTrackPosMs: 1850,
      atMs: 500,
      playing: true,
      lines,
    });
    engine.reset(false);
    const cleared = engine.processFrame({
      features: { vocalEnergy: 0.05, bassEnergy: 0.1, dominance: 0.2, flux: 0 },
      rawTrackPosMs: 0,
      atMs: 600,
      playing: false,
      lines,
    });
    expect(cleared.vocalOffsetMs).toBe(0);
    expect(cleared.isVoiceActive).toBe(false);
  });
});
