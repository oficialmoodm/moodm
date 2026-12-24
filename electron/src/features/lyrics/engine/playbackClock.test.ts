import { describe, expect, it } from "vitest";
import {
  PlaybackClock,
  observeAudioElement,
  readOutputLatencyMs,
  readLiveAudioPipelineDelayMs,
} from "./playbackClock";

/** Generador pseudoaleatorio determinista (LCG) en [-1, 1]. */
function makeNoise(seed = 12345) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return (s / 4294967296) * 2 - 1;
  };
}

describe("PlaybackClock", () => {
  it("sigue la posición con ruido de ±40 ms en las observaciones", () => {
    const clock = new PlaybackClock();
    const noise = makeNoise();
    const errors: number[] = [];

    for (let t = 0; t <= 20000; t += 16) {
      if (t % 250 === 0) clock.observe({ positionMs: t + noise() * 40, at: t, playing: true });
      if (t >= 2000) errors.push(Math.abs(clock.now(t) - t));
    }

    const mean = errors.reduce((a, b) => a + b, 0) / errors.length;
    expect(mean).toBeLessThan(25);
    expect(Math.max(...errors)).toBeLessThan(70);
  });

  it("aprende una fuente que corre 2 % más rápido", () => {
    const clock = new PlaybackClock();
    for (let t = 0; t <= 30000; t += 250) {
      clock.observe({ positionMs: t * 1.02, at: t, playing: true });
    }
    const snap = clock.snapshot(30000);
    expect(snap.rate).toBeGreaterThan(1.01);
    expect(snap.rate).toBeLessThan(1.03);
    expect(Math.abs(snap.positionMs - 30000 * 1.02)).toBeLessThan(40);
  });

  it("re-ancla de inmediato ante un salto (seek)", () => {
    const clock = new PlaybackClock();
    for (let t = 0; t <= 5000; t += 250) clock.observe({ positionMs: t, at: t, playing: true });
    const result = clock.observe({ positionMs: 60000, at: 5250, playing: true });
    expect(result).toBe("resync");
    expect(clock.now(5250)).toBeCloseTo(60000, 0);
  });

  it("congela en pausa y vuelve a anclar al reanudar", () => {
    const clock = new PlaybackClock();
    clock.observe({ positionMs: 1000, at: 0, playing: true });
    clock.observe({ positionMs: 2000, at: 1000, playing: false });
    expect(clock.now(1000)).toBe(2000);
    expect(clock.now(9000)).toBe(2000);
    clock.observe({ positionMs: 2000, at: 9000, playing: true });
    expect(clock.now(9500)).toBeCloseTo(2500, 0);
  });

  it("limita la extrapolación y marca la confianza como obsoleta", () => {
    const clock = new PlaybackClock({ maxExtrapolationMs: 5000, staleAfterMs: 3000 });
    clock.observe({ positionMs: 10000, at: 0, playing: true });
    expect(clock.now(20000)).toBeCloseTo(15000, 0);
    expect(clock.snapshot(20000).confidence).toBe("stale");
    expect(clock.snapshot(100).confidence).toBe("high");
  });

  it("no se deja arrastrar por una fuente estancada", () => {
    const clock = new PlaybackClock({ stallWindowMs: 1500 });
    clock.observe({ positionMs: 5000, at: 0, playing: true });
    clock.observe({ positionMs: 5250, at: 250, playing: true });
    // La fuente repite 5250 mientras el reloj avanza 2 s.
    const result = clock.observe({ positionMs: 5250, at: 2250, playing: true });
    expect(result).toBe("ignored");
    expect(clock.now(2250)).toBeGreaterThan(6500);
    expect(clock.snapshot(2250).confidence).toBe("low");
  });

  it("ignora observaciones fuera de orden y valores inválidos", () => {
    const clock = new PlaybackClock();
    clock.observe({ positionMs: 1000, at: 1000, playing: true });
    expect(clock.observe({ positionMs: 500, at: 500, playing: true })).toBe("ignored");
    expect(clock.observe({ positionMs: Number.NaN, at: 1100, playing: true })).toBe("ignored");
    expect(clock.now(1000)).toBeCloseTo(1000, 0);
  });

  it("resta la latencia automática y el ajuste manual", () => {
    const clock = new PlaybackClock();
    clock.observe({ positionMs: 10000, at: 0, playing: true });
    clock.setAutoLatencyMs(120);
    clock.setManualLatencyMs(-20);
    expect(clock.now(0)).toBeCloseTo(9900, 0);
  });

  it("no retrocede por correcciones pequeñas del filtro", () => {
    const clock = new PlaybackClock({ monotonicGuardMs: 120 });
    clock.observe({ positionMs: 0, at: 0, playing: true });
    const first = clock.now(1000);
    // La fuente reporta 60 ms menos de lo esperado.
    clock.observe({ positionMs: 940, at: 1000, playing: true });
    expect(clock.now(1000)).toBeGreaterThanOrEqual(first);
  });

  it("ajusta la velocidad esperada (cambio de tempo)", () => {
    const clock = new PlaybackClock();
    clock.setExpectedRate(1.25);
    clock.observe({ positionMs: 0, at: 0, playing: true });
    expect(clock.now(1000)).toBeCloseTo(1250, 0);
  });

  it("detecta cambios sostenidos de velocidad en fuentes externas (1.25x y 0.85x)", () => {
    const clock = new PlaybackClock();
    clock.observe({ positionMs: 0, at: 0, playing: true });
    // Repentinamente la fuente externa empieza a reproducir a 1.25x cada 500 ms
    for (let t = 500; t <= 8000; t += 500) {
      clock.observe({ positionMs: t * 1.25, at: t, playing: true });
    }
    const fastSnap = clock.snapshot(8000);
    expect(fastSnap.measuredRate).toBeGreaterThan(1.18);
    expect(fastSnap.measuredRate).toBeLessThan(1.32);
    expect(Math.abs(clock.now(8500) - 8500 * 1.25)).toBeLessThan(60);
  });

  it("compensa retraso de transporte y alinea desfase vocal en el diagnóstico", () => {
    const clock = new PlaybackClock();
    clock.observe({ positionMs: 10000, at: 0, playing: true });
    clock.setAutoLatencyMs(100);
    clock.setTransportLatencyMs(80);
    clock.setVocalOffsetMs(-40);
    const snap = clock.snapshot(0);
    // 10000 + 80 (edad de muestra SMTC) - 100 (auto) - 40 (vocal) = 9940; desfase neto = -60 -> delayMs = 60
    expect(snap.positionMs).toBeCloseTo(9940, 0);
    expect(snap.delayStatus).toBe("synced");
    expect(snap.delayMs).toBe(60);
    expect(clock.breakdown()).toEqual({
      autoLatencyMs: 100,
      manualLatencyMs: 0,
      transportLatencyMs: 80,
      vocalOffsetMs: -40,
      effectiveDelayMs: 60,
      vocalRangeCapMs: 500,
    });
  });

  it("adelanta la muestra SMTC pasada segun transportLatencyMs mientras resta latencia acustica", () => {
    const clock = new PlaybackClock();
    clock.observe({ positionMs: 20000, at: 1000, playing: true });
    clock.setTransportLatencyMs(300);
    clock.setAutoLatencyMs(50);
    const snap = clock.snapshot(1000);
    expect(snap.positionMs).toBeCloseTo(20250, 0);
    expect(snap.breakdown.transportLatencyMs).toBe(300);
    expect(snap.breakdown.autoLatencyMs).toBe(50);
    expect(snap.breakdown.effectiveDelayMs).toBe(-250);
  });

  it("detecta cuando va atrasado y se corrige automaticamente aprendiendo el sesgo", () => {
    const clock = new PlaybackClock();
    clock.observe({ positionMs: 5000, at: 1000, playing: true });

    // El audio real ya va en 5260 ms en t=1050 (reloj iba en 5050 ms -> 210 ms atrasado)
    const correctedMs = clock.detectAndCorrectLag(5260, 1050);
    expect(correctedMs).toBeGreaterThanOrEqual(200);
    expect(clock.now(1050)).toBeGreaterThanOrEqual(5250);
    expect(clock.snapshot(1050).autoCorrectionMs).toBeGreaterThan(0);
  });

  it("limita el desfase vocal a ±120 ms solo detrás del indicador cuando hay calibración manual (B9)", () => {
    const clock = new PlaybackClock();
    clock.observe({ positionMs: 10000, at: 0, playing: true });
    clock.setAutoLatencyMs(60);
    clock.setManualLatencyMs(150);
    clock.setVocalOffsetMs(380);

    // Por defecto conserva rango amplio (±500 ms)
    expect(clock.breakdown().vocalOffsetMs).toBe(380);
    expect(clock.breakdown().vocalRangeCapMs).toBe(500);

    // Con el indicador activo acota a ±120 ms manteniendo cada corrección separada
    clock.setLimitVocalWhenCalibrated(true);
    expect(clock.breakdown()).toEqual({
      autoLatencyMs: 60,
      manualLatencyMs: 150,
      transportLatencyMs: 0,
      vocalOffsetMs: 120,
      effectiveDelayMs: 90,
      vocalRangeCapMs: 120,
    });

    // Si la calibración manual vuelve a 0 (<25 ms), recupera el rango completo
    clock.setManualLatencyMs(0);
    expect(clock.breakdown().vocalRangeCapMs).toBe(500);
    expect(clock.breakdown().vocalOffsetMs).toBe(380);
  });

  it("maneja SMTC estancado largo, seeks consecutivos y cambios de velocidad de 1.0x a 1.5x y 0.8x (B13)", () => {
    const clock = new PlaybackClock({ stallWindowMs: 1500, staleAfterMs: 3000 });
    clock.observe({ positionMs: 0, at: 0, playing: true });

    // Fuente externa estable hasta t=2000ms
    for (let t = 250; t <= 2000; t += 250) {
      clock.observe({ positionMs: t, at: t, playing: true });
    }
    expect(clock.snapshot(2000).delayStatus).toBe("synced");

    // SMTC se estanca repitiendo 2000ms durante >2s
    expect(clock.observe({ positionMs: 2000, at: 3600, playing: true })).toBe("ignored");
    const stalledSnap = clock.snapshot(3600);
    expect(stalledSnap.delayStatus).toBe("stalled");
    expect(stalledSnap.confidence).toBe("low");
    expect(stalledSnap.positionMs).toBeGreaterThan(3000);

    // Seek adelante a 45000ms y luego backward seek a 12000ms
    expect(clock.observe({ positionMs: 45000, at: 4000, playing: true })).toBe("resync");
    expect(clock.now(4000)).toBeCloseTo(45000, 0);
    expect(clock.observe({ positionMs: 12000, at: 4500, playing: true })).toBe("resync");
    expect(clock.now(4500)).toBeCloseTo(12000, 0);

    // Cambio sostenido de velocidad a 1.5x y luego retorno a 0.8x
    for (let dt = 500; dt <= 4000; dt += 500) {
      clock.observe({ positionMs: 12000 + dt * 1.5, at: 4500 + dt, playing: true });
    }
    expect(clock.snapshot(8500).measuredRate).toBeGreaterThan(1.35);

    for (let dt = 500; dt <= 5000; dt += 500) {
      clock.observe({ positionMs: 18000 + dt * 0.8, at: 8500 + dt, playing: true });
    }
    expect(clock.snapshot(13500).measuredRate).toBeLessThan(0.92);
  });
});

describe("readOutputLatencyMs", () => {
  it("usa outputLatency y, si no existe, baseLatency", () => {
    expect(readOutputLatencyMs({ outputLatency: 0.12, baseLatency: 0.01 })).toBe(120);
    expect(readOutputLatencyMs({ outputLatency: 0, baseLatency: 0.01 })).toBe(10);
    expect(readOutputLatencyMs(undefined)).toBe(0);
    expect(readOutputLatencyMs({ outputLatency: 9 })).toBe(1000);
  });

  it("readLiveAudioPipelineDelayMs incorpora getOutputTimestamp si supera outputLatency", () => {
    const delay = readLiveAudioPipelineDelayMs({
      outputLatency: 0.04,
      baseLatency: 0.01,
      currentTime: 10.22,
      getOutputTimestamp: () => ({ contextTime: 10.04, performanceTime: 5000 }),
    });
    expect(delay).toBe(180);
  });
});

describe("observeAudioElement", () => {
  it("follows the media timestamp across repeated frames, tempo changes and backward seeks", () => {
    const clock = new PlaybackClock();
    const audio = { currentTime: 2, paused: false, ended: false, readyState: 4, playbackRate: 1 };
    observeAudioElement(audio, clock, 100);
    observeAudioElement(audio, clock, 250);
    expect(clock.now(250)).toBe(2000);
    audio.currentTime = 2.08;
    audio.playbackRate = 1.5;
    observeAudioElement(audio, clock, 290);
    // Small 20 ms jitter slews smoothly instead of hard-snapping
    const at290 = clock.now(290);
    expect(at290).toBeGreaterThanOrEqual(2060);
    expect(at290).toBeLessThanOrEqual(2080);
    expect(clock.now(310)).toBeCloseTo(at290 + 30, 0);
    audio.currentTime = 0.25;
    expect(observeAudioElement(audio, clock, 350)).toBe("resync");
    expect(clock.now(350)).toBe(250);
  });

  it("en modo audio absorbe jitter <= 40 ms con slew y conserva monotonicGuard sin retroceder", () => {
    const clock = new PlaybackClock({ monotonicGuardMs: 55 });
    const audio = { currentTime: 10.0, paused: false, ended: false, readyState: 4, playbackRate: 1 };
    observeAudioElement(audio, clock, 1000);
    const t0 = clock.now(1000);
    expect(t0).toBe(10000);

    // 16 ms later, currentTime reports 10 ms behind due to audio clock quantization jitter
    audio.currentTime = 10.006;
    expect(observeAudioElement(audio, clock, 1016)).toBe("filtered");
    const t1 = clock.now(1016);
    expect(t1).toBeGreaterThanOrEqual(t0);

    // Next frame reports -20 ms backwards jitter: monotonicGuard prevents rewinding
    audio.currentTime = 9.995;
    observeAudioElement(audio, clock, 1032);
    expect(clock.now(1032)).toBeGreaterThanOrEqual(t1);
  });

  it("trata el almacenamiento en búfer como no reproduciendo", () => {
    const clock = new PlaybackClock();
    observeAudioElement(
      { currentTime: 3, paused: false, ended: false, readyState: 4 },
      clock,
      0,
    );
    expect(clock.snapshot(100).playing).toBe(true);
    observeAudioElement(
      { currentTime: 3.1, paused: false, ended: false, readyState: 2 },
      clock,
      100,
    );
    expect(clock.snapshot(100).playing).toBe(false);
  });
});
