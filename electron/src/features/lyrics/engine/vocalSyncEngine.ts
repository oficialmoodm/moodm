/**
 * Motor de Alineación Vocal Prosódica en Tiempo Real (v2).
 *
 * Analiza la banda de formantes vocales (260 Hz – 3,200 Hz) frente a la energía
 * de subgraves/percusión (40 Hz – 180 Hz) y el flujo espectral positivo ("onset flux")
 * para detectar inicios reales de frase cantada y ajustar suavemente el desfase.
 */

export interface VocalSpectralFeatures {
  /** Energía normalizada en la banda vocal (260–3200 Hz), 0..1. */
  vocalEnergy: number;
  /** Energía normalizada en subgraves/bombo (40–180 Hz), 0..1. */
  bassEnergy: number;
  /** Predominio vocal respecto a graves/fondo, 0..1. */
  dominance: number;
  /** Flujo espectral positivo en la banda vocal (ataque de sílaba/frase), 0..1. */
  flux: number;
}

export interface VocalSyncLineRef {
  timeMs: number;
  text: string;
}

export interface VocalSyncState {
  voiceActivity: number;
  isVoiceActive: boolean;
  onsetDetected: boolean;
  vocalOffsetMs: number;
  confidence: number;
  lastVocalOnsetTrackMs: number | null;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Extrae rasgos vocales a partir de bins FFT de frecuencia (Uint8Array 0..255 o Float32Array 0..1).
 */
export function analyzeVocalSpectrum(
  bins: Uint8Array | Float32Array,
  sampleRate: number,
  fftSize: number,
  prevVocalBins?: Float32Array | null,
): VocalSpectralFeatures {
  const len = bins.length;
  if (!len || !sampleRate || !fftSize) {
    return { vocalEnergy: 0, bassEnergy: 0, dominance: 0, flux: 0 };
  }

  const isByte = bins instanceof Uint8Array;
  const hzPerBin = sampleRate / fftSize;

  const bassStart = Math.max(1, Math.floor(40 / hzPerBin));
  const bassEnd = Math.min(len - 1, Math.ceil(180 / hzPerBin));
  const vocalStart = Math.max(bassEnd + 1, Math.floor(260 / hzPerBin));
  const vocalEnd = Math.min(len - 1, Math.ceil(3200 / hzPerBin));

  let bassSum = 0;
  let bassCount = 0;
  for (let i = bassStart; i <= bassEnd; i++) {
    const val = isByte ? bins[i] / 255 : clamp(bins[i], 0, 1);
    bassSum += val;
    bassCount++;
  }

  let vocalSum = 0;
  let vocalCount = 0;
  let fluxSum = 0;
  for (let i = vocalStart; i <= vocalEnd; i++) {
    const val = isByte ? bins[i] / 255 : clamp(bins[i], 0, 1);
    vocalSum += val;
    vocalCount++;

    if (prevVocalBins && i < prevVocalBins.length) {
      const diff = val - prevVocalBins[i];
      if (diff > 0) fluxSum += diff;
      prevVocalBins[i] = val;
    }
  }

  const bassEnergy = bassCount > 0 ? bassSum / bassCount : 0;
  const vocalEnergy = vocalCount > 0 ? vocalSum / vocalCount : 0;
  const rawFlux = vocalCount > 0 ? fluxSum / vocalCount : 0;
  const flux = clamp(rawFlux * 4.2, 0, 1);
  const dominance =
    vocalEnergy + bassEnergy > 0.01
      ? clamp(vocalEnergy / (vocalEnergy + bassEnergy * 0.72), 0, 1)
      : 0;

  return { vocalEnergy, bassEnergy, dominance, flux };
}

export class VocalSyncEngine {
  private readonly maxOffsetMs: number;
  private readonly lockWindowMs: number;
  private readonly minPhraseGapMs: number;
  private readonly onsetCooldownMs: number;

  private prevBins: Float32Array | null = null;
  private floorEma = 0.08;
  private voiceActivity = 0;
  private prevVoiceActivity = 0;
  private lastOnsetAt = -Infinity;
  private lastAlignedLineTimeMs: number | null = null;
  private vocalOffsetMs = 0;
  private targetOffsetMs = 0;
  private confidence = 0;
  private lastVocalOnsetTrackMs: number | null = null;
  private lastUpdateAt = 0;

  constructor(options?: {
    maxOffsetMs?: number;
    lockWindowMs?: number;
    minPhraseGapMs?: number;
    onsetCooldownMs?: number;
  }) {
    this.maxOffsetMs = options?.maxOffsetMs ?? 360;
    this.lockWindowMs = options?.lockWindowMs ?? 360;
    this.minPhraseGapMs = options?.minPhraseGapMs ?? 280;
    this.onsetCooldownMs = options?.onsetCooldownMs ?? 340;
  }

  reset(preserveOffset = false): void {
    this.floorEma = 0.08;
    this.voiceActivity = 0;
    this.prevVoiceActivity = 0;
    this.lastOnsetAt = -Infinity;
    this.lastAlignedLineTimeMs = null;
    this.lastVocalOnsetTrackMs = null;
    this.lastUpdateAt = 0;
    if (this.prevBins) this.prevBins.fill(0);
    if (!preserveOffset) {
      this.vocalOffsetMs = 0;
      this.targetOffsetMs = 0;
      this.confidence = 0;
    }
  }

  ensurePrevBuffer(binCount: number): Float32Array {
    if (!this.prevBins || this.prevBins.length !== binCount) {
      this.prevBins = new Float32Array(binCount);
    }
    return this.prevBins;
  }

  processFrame(input: {
    features: VocalSpectralFeatures;
    rawTrackPosMs: number;
    atMs: number;
    playing: boolean;
    lines: readonly VocalSyncLineRef[];
  }): VocalSyncState {
    const { features, rawTrackPosMs, atMs, playing, lines } = input;
    const dt = this.lastUpdateAt > 0 ? clamp(atMs - this.lastUpdateAt, 0, 120) : 16;
    this.lastUpdateAt = atMs;

    if (!playing) {
      this.voiceActivity *= 0.75;
      return {
        voiceActivity: this.voiceActivity,
        isVoiceActive: false,
        onsetDetected: false,
        vocalOffsetMs: this.vocalOffsetMs,
        confidence: this.confidence,
        lastVocalOnsetTrackMs: this.lastVocalOnsetTrackMs,
      };
    }

    const rawScore = clamp(
      features.vocalEnergy * 0.56 + features.flux * 0.28 + features.dominance * 0.16,
      0,
      1,
    );

    if (rawScore < this.floorEma + 0.05) {
      this.floorEma = this.floorEma * 0.96 + rawScore * 0.04;
    } else {
      this.floorEma = this.floorEma * 0.992 + rawScore * 0.008;
    }

    const aboveFloor = clamp(
      (rawScore - this.floorEma * 1.14) / Math.max(0.12, 1 - this.floorEma),
      0,
      1,
    );
    this.prevVoiceActivity = this.voiceActivity;
    this.voiceActivity = this.voiceActivity * 0.6 + aboveFloor * 0.4;

    const isVoiceActive = this.voiceActivity >= 0.26 && features.dominance >= 0.42;
    const risingEdge =
      this.voiceActivity - this.prevVoiceActivity >= 0.08 && features.flux >= 0.15;
    const onsetDetected =
      isVoiceActive && risingEdge && atMs - this.lastOnsetAt >= this.onsetCooldownMs;

    if (onsetDetected) {
      this.lastOnsetAt = atMs;
      this.lastVocalOnsetTrackMs = rawTrackPosMs;
      this.alignNearestPhrase(rawTrackPosMs, lines);
    }

    const maxStep = (dt / 1000) * 85;
    const diff = this.targetOffsetMs - this.vocalOffsetMs;
    if (Math.abs(diff) <= maxStep) {
      this.vocalOffsetMs = this.targetOffsetMs;
    } else {
      this.vocalOffsetMs += Math.sign(diff) * maxStep;
    }

    return {
      voiceActivity: this.voiceActivity,
      isVoiceActive,
      onsetDetected,
      vocalOffsetMs: this.vocalOffsetMs,
      confidence: this.confidence,
      lastVocalOnsetTrackMs: this.lastVocalOnsetTrackMs,
    };
  }

  private alignNearestPhrase(rawTrackPosMs: number, lines: readonly VocalSyncLineRef[]): void {
    if (!lines.length) return;
    const predictedPos = rawTrackPosMs + this.vocalOffsetMs;

    let candidateIdx = -1;
    let bestDist = Infinity;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line || !line.text || /^\s*<[^>]+>/.test(line.text)) continue;
      const dist = Math.abs(line.timeMs - predictedPos);
      if (dist <= this.lockWindowMs && dist < bestDist) {
        bestDist = dist;
        candidateIdx = i;
      }
    }

    if (candidateIdx < 0) return;
    const candidate = lines[candidateIdx];
    if (this.lastAlignedLineTimeMs === candidate.timeMs) return;

    const prev = candidateIdx > 0 ? lines[candidateIdx - 1] : null;
    const isPhraseStart = !prev || candidate.timeMs - prev.timeMs >= this.minPhraseGapMs;
    if (!isPhraseStart) return;

    const desiredOffset = clamp(
      candidate.timeMs - rawTrackPosMs,
      -this.maxOffsetMs,
      this.maxOffsetMs,
    );
    const errorDelta = Math.abs(desiredOffset - this.targetOffsetMs);

    if (errorDelta < 28) {
      this.lastAlignedLineTimeMs = candidate.timeMs;
      this.confidence = clamp(this.confidence + 0.15, 0, 1);
      return;
    }

    const gain = this.confidence < 0.35 ? 0.3 : 0.18;
    this.targetOffsetMs = clamp(
      this.targetOffsetMs + (desiredOffset - this.targetOffsetMs) * gain,
      -this.maxOffsetMs,
      this.maxOffsetMs,
    );
    this.lastAlignedLineTimeMs = candidate.timeMs;
    this.confidence = clamp(this.confidence + 0.2, 0, 1);
  }
}
