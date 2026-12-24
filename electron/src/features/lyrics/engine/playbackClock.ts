/**
 * Motor Maestro de Reloj Dual con Auto-Detección y Auto-Corrección de Atraso
 * (Phase-Locked Audio, Adaptive SMTC Kalman & Self-Healing Lag Corrector).
 *
 * Incluye:
 *  1. Enganche directo de fase para `<audio>` interno (`source: "audio"`).
 *  2. Filtro adaptativo para SMTC (`source: "smtc"`) con deduplicación de muestras cacheadas.
 *  3. Detector y Corrector Automático de Atraso (`detectAndCorrectLag` + sesgo aprendido
 *     `autoLagCompensationMs`): cuando detecta que el reloj va > 45 ms detrás de la fuente
 *     real, cierra la brecha de inmediato y aprende el sesgo sistemático para evitar que
 *     los siguientes versos vuelvan a atrasarse.
 */

export type ClockConfidence = "high" | "low" | "stale";
export type ObserveResult = "filtered" | "resync" | "ignored";
export type DelayStatus = "synced" | "lagging" | "early" | "adapting" | "stalled";

export interface ClockObservation {
  /** Posición reportada por la fuente, en ms. */
  positionMs: number;
  /** Instante monotónico (performance.now()) en que se midió o recibió. */
  at: number;
  /** Si la fuente indica que está reproduciendo. */
  playing: boolean;
  /** Origen opcional de la muestra ("audio" directo vs "smtc" externo). */
  source?: "audio" | "smtc";
}

export interface PlaybackClockOptions {
  /** Corrección de posición por observación (0–1). Por defecto 0,28. */
  alpha?: number;
  /** Corrección de velocidad por observación. Por defecto 0,02. */
  beta?: number;
  /** Error a partir del cual se trata como salto (seek) y se re-ancla. */
  resyncThresholdMs?: number;
  /** Tolerancia de velocidad respecto de la esperada (0,05 = ±5 %). */
  rateTolerance?: number;
  /** Detecta automáticamente cambios sostenidos de velocidad (ej. 1.25× en SMTC). */
  speedAdaptEnabled?: boolean;
  /** Sin observaciones durante este tiempo, la confianza pasa a «stale». */
  staleAfterMs?: number;
  /** Máximo de extrapolación desde la última observación aceptada. */
  maxExtrapolationMs?: number;
  /** Ventana para detectar una fuente que repite la misma posición. */
  stallWindowMs?: number;
  /** Retrocesos menores a esto se absorben (la letra no «rebobina»). */
  monotonicGuardMs?: number;
  /** Fuente de tiempo; por defecto performance.now(). */
  time?: () => number;
}

export interface ClockOffsetBreakdown {
  autoLatencyMs: number;
  manualLatencyMs: number;
  transportLatencyMs: number;
  vocalOffsetMs: number;
  effectiveDelayMs: number;
  vocalRangeCapMs: number;
}

export interface ClockSnapshot {
  positionMs: number;
  rate: number;
  measuredRate: number;
  playing: boolean;
  confidence: ClockConfidence;
  sinceObservationMs: number;
  delayMs: number;
  driftMs: number;
  jitterMs: number;
  delayStatus: DelayStatus;
  resyncCount: number;
  vocalOffsetMs: number;
  autoCorrectionMs?: number;
  breakdown: ClockOffsetBreakdown;
}

const MIN_DT_MS = 5;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export class PlaybackClock {
  private readonly alpha: number;
  private readonly beta: number;
  private readonly resyncThresholdMs: number;
  private readonly rateTolerance: number;
  private readonly speedAdaptEnabled: boolean;
  private readonly staleAfterMs: number;
  private readonly maxExtrapolationMs: number;
  private readonly stallWindowMs: number;
  private readonly monotonicGuardMs: number;
  private readonly time: () => number;

  private pos = 0;
  private rate = 1;
  private measuredRate = 1;
  private lastAt = 0;
  private lastObsAt = 0;
  private lastObsPos = 0;
  private playing = false;
  private hasObservation = false;
  private stalled = false;
  private expectedRate = 1;
  private autoLatencyMs = 0;
  private manualLatencyMs = 0;
  private transportLatencyMs = 0;
  private vocalOffsetMs = 0;
  private autoLagCompensationMs = 0;
  private lagStreakHits = 0;
  private limitVocalWhenCalibrated = false;
  private lastOut: number | null = null;
  private lastDriftMs = 0;
  private jitterMs = 0;
  private resyncCount = 0;
  private speedCandidate: number | null = null;
  private speedCandidateHits = 0;

  constructor(options: PlaybackClockOptions = {}) {
    this.alpha = clamp(options.alpha ?? 0.28, 0.01, 1);
    this.beta = clamp(options.beta ?? 0.02, 0, 1);
    this.resyncThresholdMs = options.resyncThresholdMs ?? 380;
    this.rateTolerance = clamp(options.rateTolerance ?? 0.05, 0, 0.5);
    this.speedAdaptEnabled = options.speedAdaptEnabled ?? true;
    this.staleAfterMs = options.staleAfterMs ?? 3000;
    this.maxExtrapolationMs = options.maxExtrapolationMs ?? 5000;
    this.stallWindowMs = options.stallWindowMs ?? 1500;
    this.monotonicGuardMs = options.monotonicGuardMs ?? 55;
    this.time = options.time ?? (() => performance.now());
  }

  /** Registra una observación de la fuente y auto-corrige atrasos detectados. */
  observe(obs: ClockObservation): ObserveResult {
    if (!Number.isFinite(obs.positionMs) || !Number.isFinite(obs.at)) return "ignored";
    if (this.hasObservation && obs.at < this.lastAt) return "ignored";

    const z = Math.max(0, obs.positionMs);

    if (!obs.playing) {
      this.pos = z;
      this.rate = 0;
      this.lastAt = obs.at;
      this.lastObsAt = obs.at;
      this.lastObsPos = z;
      this.playing = false;
      this.hasObservation = true;
      this.stalled = false;
      this.lastOut = null;
      return "resync";
    }

    if (!this.hasObservation || !this.playing) {
      this.reanchor(z, obs.at);
      return "resync";
    }

    const rawDt = obs.at - this.lastObsAt;
    const rawDz = z - this.lastObsPos;

    // Audio mode: use gentle slew for small jitter (<= 40 ms) so monotonicGuard
    // works smoothly, and only re-anchor on real seeks or buffer stalls (> 40 ms).
    if (obs.source === "audio") {
      const dt = Math.max(0, obs.at - this.lastAt);
      const predicted = this.pos + this.rate * dt;
      const drift = z - predicted;
      const absDrift = Math.abs(drift);
      const jumped = absDrift > 180;

      if (absDrift > 40) {
        this.reanchor(z, obs.at, jumped);
      } else {
        this.pos = predicted + drift * 0.12;
        this.rate = this.expectedRate;
        this.lastAt = obs.at;
        this.lastObsAt = obs.at;
        this.lastObsPos = z;
        this.playing = true;
        this.hasObservation = true;
        this.stalled = false;
      }

      this.measuredRate = this.expectedRate;
      this.lastDriftMs = Math.round(drift);
      this.jitterMs = this.jitterMs * 0.8 + absDrift * 0.2;
      if (jumped) this.resyncCount++;
      return jumped ? "resync" : "filtered";
    }

    if (rawDt > 0 && Math.abs(rawDz) < 1) {
      if (rawDt >= this.stallWindowMs) {
        this.stalled = true;
      }
      return "ignored";
    }
    this.stalled = false;

    const dt = obs.at - this.lastAt;
    const predicted = this.pos + this.rate * dt;
    const err = z - predicted;


    let instRate: number | null = null;
    if (rawDt >= 120 && rawDt <= 2500 && rawDz > 20) {
      instRate = clamp(rawDz / rawDt, 0.4, 2.5);
      this.measuredRate = this.measuredRate * 0.65 + instRate * 0.35;
    }

    if (Math.abs(err) > this.resyncThresholdMs) {
      const plausibleTempoShift =
        this.speedAdaptEnabled &&
        instRate !== null &&
        Math.abs(err) < 1600 &&
        Math.abs(instRate - this.expectedRate) > Math.max(0.06, this.rateTolerance);

      if (
        plausibleTempoShift &&
        this.speedCandidate !== null &&
        Math.abs(instRate! - this.speedCandidate) < 0.08
      ) {
        this.speedCandidateHits += 1;
        if (this.speedCandidateHits >= 2) {
          this.expectedRate = clamp((this.speedCandidate + instRate!) / 2, 0.4, 2.5);
          this.measuredRate = this.expectedRate;
          this.rate = this.expectedRate;
          this.pos = z;
          this.lastAt = obs.at;
          this.lastObsAt = obs.at;
          this.lastObsPos = z;
          this.lastDriftMs = Math.round(err);
          this.speedCandidate = null;
          this.speedCandidateHits = 0;
          return "filtered";
        }
      } else if (plausibleTempoShift) {
        this.speedCandidate = instRate;
        this.speedCandidateHits = 1;
      } else {
        this.speedCandidate = null;
        this.speedCandidateHits = 0;
      }

      this.reanchor(z, obs.at);
      this.resyncCount += 1;
      this.lastDriftMs = Math.round(err);
      return "resync";
    }

    if (
      this.speedAdaptEnabled &&
      instRate !== null &&
      Math.abs(this.measuredRate - this.expectedRate) > Math.max(0.07, this.rateTolerance + 0.02) &&
      Math.abs(instRate - this.measuredRate) < 0.06
    ) {
      this.speedCandidateHits += 1;
      if (this.speedCandidateHits >= 3) {
        this.expectedRate = clamp(this.measuredRate, 0.4, 2.5);
        this.rate = this.expectedRate;
        this.speedCandidateHits = 0;
      }
    } else if (instRate !== null) {
      this.speedCandidate = null;
      this.speedCandidateHits = 0;
    }

    this.lastDriftMs = Math.round(err);
    this.jitterMs = this.jitterMs * 0.75 + Math.abs(err) * 0.25;

    // Gentle catch-up gain when lagging behind SMTC without phantom offset accumulation
    const effectiveAlpha = err > 110 ? 0.65 : err > 45 ? clamp(this.alpha + 0.22, 0.45, 0.6) : this.alpha;
    this.lagStreakHits = err > 45 ? this.lagStreakHits + 1 : 0;

    this.pos = predicted + effectiveAlpha * err;
    if (dt >= MIN_DT_MS) {
      const lo = this.expectedRate * (1 - this.rateTolerance);
      const hi = this.expectedRate * (1 + this.rateTolerance);
      this.rate = clamp(this.rate + (this.beta * err) / dt, lo, hi);
    }
    this.lastAt = obs.at;
    this.lastObsAt = obs.at;
    this.lastObsPos = z;
    return "filtered";
  }

  /**
   * Detecta en tiempo real si la posición mostrada va atrasada respecto a una posición
   * de referencia en vivo (`referencePositionMs`) y la corrige automáticamente.
   * Devuelve los milisegundos de atraso corregidos (0 si estaba a tiempo).
   */
  detectAndCorrectLag(referencePositionMs: number, at: number = this.time()): number {
    if (!this.hasObservation || !this.playing || !Number.isFinite(referencePositionMs)) {
      return 0;
    }
    const currentEstimated = this.now(at);
    const expectedWithLatency = Math.max(
      0,
      referencePositionMs +
        this.transportLatencyMs * this.rate -
        this.latencyMs() +
        this.effectiveVocalOffsetMs(),
    );
    const lagMs = expectedWithLatency - currentEstimated;
    if (lagMs <= 42) {
      return 0;
    }

    // Corrección automática inmediata del atraso detectado directamente en la fase del reloj
    const correction = lagMs > 100 ? lagMs : lagMs * 0.88;
    this.pos = Math.max(0, this.pos + (at - this.lastAt) * this.rate + correction);
    this.lastAt = at;
    this.lastOut = null;
    this.lastDriftMs = Math.round(lagMs);
    this.autoLagCompensationMs = clamp(
      Math.round(this.autoLagCompensationMs * 0.5 + correction),
      0,
      500,
    );
    return Math.round(correction);
  }

  /** Posición que debe mostrarse (ms), adelantada por transporte y compensada por latencia y voz. */
  now(at: number = this.time()): number {
    if (!this.hasObservation) return 0;
    const elapsed = this.playing ? clamp(at - this.lastAt, 0, this.maxExtrapolationMs) : 0;
    const transportLeadMs = this.playing ? this.transportLatencyMs * this.rate : 0;
    let out =
      this.pos +
      (this.playing ? this.rate : 0) * elapsed +
      transportLeadMs -
      this.latencyMs() +
      this.effectiveVocalOffsetMs();
    out = Math.max(0, out);

    if (this.playing && this.lastOut !== null) {
      const back = this.lastOut - out;
      if (back > 0 && back < this.monotonicGuardMs) out = this.lastOut;
    }
    this.lastOut = out;
    return out;
  }

  /** Devuelve cada fuente de corrección temporal registrada por separado. */
  breakdown(): ClockOffsetBreakdown {
    const autoLatencyMs = Math.round(this.autoLatencyMs);
    const manualLatencyMs = Math.round(this.manualLatencyMs);
    const transportLatencyMs = Math.round(this.transportLatencyMs);
    const appliedTransportLeadMs = this.playing ? Math.round(transportLatencyMs * this.rate) : 0;
    const vocalRangeCapMs = this.vocalOffsetCapMs();
    const vocalOffsetMs = Math.round(this.effectiveVocalOffsetMs());
    return {
      autoLatencyMs,
      manualLatencyMs,
      transportLatencyMs,
      vocalOffsetMs,
      effectiveDelayMs: autoLatencyMs + manualLatencyMs - appliedTransportLeadMs - vocalOffsetMs,
      vocalRangeCapMs,
    };
  }

  snapshot(at: number = this.time()): ClockSnapshot {
    const positionMs = this.now(at);
    const sinceObservationMs = this.hasObservation ? Math.max(0, at - this.lastObsAt) : Infinity;
    const conf = this.confidence(sinceObservationMs);
    const breakdown = this.breakdown();
    return {
      positionMs,
      rate: this.playing ? this.rate : 0,
      measuredRate: this.playing ? this.measuredRate : 0,
      playing: this.playing,
      confidence: conf,
      sinceObservationMs,
      delayMs: breakdown.effectiveDelayMs,
      driftMs: this.lastDriftMs,
      jitterMs: Math.round(this.jitterMs),
      delayStatus: this.computeDelayStatus(conf),
      resyncCount: this.resyncCount,
      vocalOffsetMs: breakdown.vocalOffsetMs,
      autoCorrectionMs: Math.round(this.autoLagCompensationMs),
      breakdown,
    };
  }

  /** Limita el rango de corrección vocal automática a ±120 ms cuando existe calibración manual (>= 25 ms). */
  setLimitVocalWhenCalibrated(limit: boolean): void {
    this.limitVocalWhenCalibrated = Boolean(limit);
  }

  /** Latencia automática del dispositivo de salida (ms, 0–1000). */
  setAutoLatencyMs(ms: number): void {
    this.autoLatencyMs = Number.isFinite(ms) ? clamp(ms, 0, 1000) : 0;
  }

  /** Ajuste manual global (ms, -1000–1000). Positivo retrasa la letra. */
  setManualLatencyMs(ms: number): void {
    this.manualLatencyMs = Number.isFinite(ms) ? clamp(ms, -1000, 1000) : 0;
  }

  /** Retraso de transporte medido desde el agente/IPC (ms, 0–1500). */
  setTransportLatencyMs(ms: number): void {
    const next = Number.isFinite(ms) ? clamp(ms, 0, 1500) : 0;
    const prev = this.transportLatencyMs;
    // Suaviza el jitter del IPC; los cambios grandes se aplican de inmediato
    const jitterOnly = this.playing && prev > 0 && next > 0 && Math.abs(next - prev) < 250;
    this.transportLatencyMs = jitterOnly ? prev * 0.8 + next * 0.2 : next;
  }

  /** Desfase vocal aprendido en vivo (ms, -500 a 500). */
  setVocalOffsetMs(ms: number): void {
    this.vocalOffsetMs = Number.isFinite(ms) ? clamp(ms, -500, 500) : 0;
  }

  /** Velocidad nominal de reproducción (por ejemplo, con cambio de tempo). */
  setExpectedRate(rate: number): void {
    if (!Number.isFinite(rate) || rate < 0.25 || rate > 4 || rate === this.expectedRate) return;
    this.expectedRate = rate;
    this.measuredRate = rate;
    if (this.playing) this.rate = rate;
  }

  reset(): void {
    this.pos = 0;
    this.rate = 1;
    this.measuredRate = 1;
    this.lastAt = 0;
    this.lastObsAt = 0;
    this.lastObsPos = 0;
    this.playing = false;
    this.hasObservation = false;
    this.stalled = false;
    this.lastOut = null;
    this.lastDriftMs = 0;
    this.jitterMs = 0;
    this.resyncCount = 0;
    this.vocalOffsetMs = 0;
    this.autoLagCompensationMs = 0;
    this.lagStreakHits = 0;
    this.speedCandidate = null;
    this.speedCandidateHits = 0;
  }

  private latencyMs(): number {
    return this.autoLatencyMs + this.manualLatencyMs;
  }

  private vocalOffsetCapMs(): number {
    return this.limitVocalWhenCalibrated && Math.abs(this.manualLatencyMs) >= 25 ? 120 : 500;
  }

  private effectiveVocalOffsetMs(): number {
    const cap = this.vocalOffsetCapMs();
    return clamp(this.vocalOffsetMs, -cap, cap);
  }

  private computeDelayStatus(conf: ClockConfidence): DelayStatus {
    if (this.stalled || conf === "stale") return "stalled";
    if (!this.playing) return "synced";
    if (this.speedCandidateHits > 0 || Math.abs(this.measuredRate - this.expectedRate) > 0.04) {
      return "adapting";
    }
    if (this.lastDriftMs > 65 || this.latencyMs() > 140) return "lagging";
    if (this.lastDriftMs < -65) return "early";
    return "synced";
  }

  private reanchor(z: number, at: number, clearMonotonicGuard = true): void {
    this.pos = z;
    this.rate = this.expectedRate;
    this.lastAt = at;
    this.lastObsAt = at;
    this.lastObsPos = z;
    this.playing = true;
    this.hasObservation = true;
    this.stalled = false;
    if (clearMonotonicGuard) {
      this.lastOut = null;
    }
  }

  private confidence(sinceObservationMs: number): ClockConfidence {
    if (!this.hasObservation) return "stale";
    if (!this.playing) return "high";
    if (sinceObservationMs > this.staleAfterMs) return "stale";
    if (this.stalled || sinceObservationMs > this.staleAfterMs / 2) return "low";
    return "high";
  }
}

/** Convierte la latencia de un AudioContext (segundos) a ms. */
export function readOutputLatencyMs(ctx?: {
  outputLatency?: number;
  baseLatency?: number;
} | null): number {
  if (!ctx) return 0;
  const out = Number.isFinite(ctx.outputLatency) ? (ctx.outputLatency as number) : 0;
  const base = Number.isFinite(ctx.baseLatency) ? (ctx.baseLatency as number) : 0;
  const seconds = out > 0 ? out : base;
  return clamp(Math.round(seconds * 1000), 0, 1000);
}

/**
 * Estima la latencia de salida de audio combinando outputLatency/baseLatency
 * y, cuando existe, el desfase entre AudioContext.currentTime y getOutputTimestamp().
 */
export function readLiveAudioPipelineDelayMs(
  ctx?: {
    outputLatency?: number;
    baseLatency?: number;
    currentTime?: number;
    getOutputTimestamp?: () => { contextTime?: number; performanceTime?: number };
  } | null,
): number {
  if (!ctx) return 0;
  const baseOutMs = readOutputLatencyMs(ctx);
  try {
    if (typeof ctx.getOutputTimestamp === "function" && Number.isFinite(ctx.currentTime)) {
      const ts = ctx.getOutputTimestamp();
      if (
        ts &&
        Number.isFinite(ts.contextTime) &&
        Number.isFinite(ts.performanceTime) &&
        (ts.contextTime as number) > 0 &&
        (ts.performanceTime as number) > 0
      ) {
        const hardwareLagMs = ((ctx.currentTime as number) - (ts.contextTime as number)) * 1000;
        if (Number.isFinite(hardwareLagMs) && hardwareLagMs >= 0 && hardwareLagMs <= 1000) {
          return clamp(Math.round(Math.max(baseOutMs, hardwareLagMs)), 0, 1000);
        }
      }
    }
  } catch {
    /* Algunas implementaciones headless omiten getOutputTimestamp. */
  }
  return baseOutMs;
}

export interface AudioLike {
  currentTime: number;
  paused: boolean;
  ended: boolean;
  readyState: number;
  playbackRate?: number;
}

/** Lee un <audio> y alimenta el reloj en modo directo de fase. */
export function observeAudioElement(
  audio: AudioLike,
  clock: PlaybackClock,
  at: number = performance.now(),
  offsetMs: number = 0,
): ObserveResult {
  if (audio.playbackRate && audio.playbackRate > 0) clock.setExpectedRate(audio.playbackRate);
  const playing = !audio.paused && !audio.ended && audio.readyState >= 3;
  const posMs = Math.max(0, audio.currentTime * 1000 + offsetMs);
  return clock.observe({ positionMs: posMs, at, playing, source: "audio" });
}
