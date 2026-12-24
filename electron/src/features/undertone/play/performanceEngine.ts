import type {
  ExpectedNote,
  NoteEvaluationStatus,
  NoteFeedback,
  PlayedNote,
  PlayScoreExercise,
  PlaySessionSummary,
  PlaySmartLoop,
} from './playTypes';
import { midiDrumToPiece, midiToNoteName } from './playInstruments';

export function freqToMidiFloat(freqHz: number, referenceHz = 440): number {
  if (!Number.isFinite(freqHz) || freqHz <= 0 || !Number.isFinite(referenceHz) || referenceHz <= 0) {
    return 0;
  }
  return 69 + 12 * Math.log2(freqHz / referenceHz);
}

export function midiToFreqHz(midi: number, referenceHz = 440): number {
  return referenceHz * Math.pow(2, (midi - 69) / 12);
}

export function centsDifference(detectedFreqHz: number, expectedFreqHz: number): number {
  if (!Number.isFinite(detectedFreqHz) || detectedFreqHz <= 0 || !Number.isFinite(expectedFreqHz) || expectedFreqHz <= 0) {
    return 0;
  }
  return 1200 * Math.log2(detectedFreqHz / expectedFreqHz);
}

export function computeRmsDb(samples: Float32Array): number {
  if (!samples || samples.length === 0) return -96;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i++) {
    sumSq += samples[i] * samples[i];
  }
  const rms = Math.sqrt(sumSq / samples.length);
  if (rms <= 1e-6) return -96;
  return 20 * Math.log10(rms);
}

/**
 * Monophonic YIN fundamental frequency detector (de Cheveigné & Kawahara).
 * Works reliably for acoustic guitar, piano single lines, voice, and bass down to ~40 Hz.
 */
export function detectPitchYin(
  samples: Float32Array,
  sampleRate: number,
  options?: { minFreqHz?: number; maxFreqHz?: number; threshold?: number },
): { frequencyHz: number; confidence: number } {
  const n = samples.length;
  if (n < 512 || !Number.isFinite(sampleRate) || sampleRate <= 0) {
    return { frequencyHz: 0, confidence: 0 };
  }

  const minFreq = options?.minFreqHz ?? 38;
  const maxFreq = options?.maxFreqHz ?? 1400;
  const threshold = options?.threshold ?? 0.16;

  const minTau = Math.max(2, Math.floor(sampleRate / maxFreq));
  const maxTau = Math.min(Math.floor(n / 2) - 1, Math.floor(sampleRate / minFreq));
  if (maxTau <= minTau + 2) return { frequencyHz: 0, confidence: 0 };

  const diff = new Float32Array(maxTau + 1);
  const cmndf = new Float32Array(maxTau + 1);

  for (let tau = 1; tau <= maxTau; tau++) {
    let sum = 0;
    const limit = n - maxTau;
    for (let i = 0; i < limit; i++) {
      const delta = samples[i] - samples[i + tau];
      sum += delta * delta;
    }
    diff[tau] = sum;
  }

  cmndf[0] = 1;
  let runningSum = 0;
  for (let tau = 1; tau <= maxTau; tau++) {
    runningSum += diff[tau];
    cmndf[tau] = runningSum > 0 ? (diff[tau] * tau) / runningSum : 1;
  }

  let tauEstimate = -1;
  for (let tau = minTau; tau < maxTau; tau++) {
    if (cmndf[tau] < threshold) {
      while (tau + 1 <= maxTau && cmndf[tau + 1] < cmndf[tau]) {
        tau++;
      }
      tauEstimate = tau;
      break;
    }
  }

  if (tauEstimate === -1) {
    // Soft fallback to minimum in range with lower confidence
    let minVal = 1;
    let bestTau = -1;
    for (let tau = minTau; tau <= maxTau; tau++) {
      if (cmndf[tau] < minVal) {
        minVal = cmndf[tau];
        bestTau = tau;
      }
    }
    if (bestTau === -1 || minVal > 0.45) {
      return { frequencyHz: 0, confidence: 0 };
    }
    tauEstimate = bestTau;
  }

  // Parabolic interpolation around tauEstimate
  let betterTau = tauEstimate;
  if (tauEstimate > 1 && tauEstimate < maxTau) {
    const s0 = cmndf[tauEstimate - 1];
    const s1 = cmndf[tauEstimate];
    const s2 = cmndf[tauEstimate + 1];
    const denom = 2 * s1 - s2 - s0;
    if (Math.abs(denom) > 1e-8) {
      betterTau = tauEstimate + (s2 - s0) / (2 * denom);
    }
  }

  const frequencyHz = betterTau > 0 ? sampleRate / betterTau : 0;
  const confidence = Math.max(0, Math.min(1, 1 - cmndf[tauEstimate]));
  return {
    frequencyHz: Number.isFinite(frequencyHz) ? frequencyHz : 0,
    confidence: Number(confidence.toFixed(3)),
  };
}

/**
 * Simple zero-allocation energy + high-frequency transient onset detector.
 */
export function detectOnset(
  samples: Float32Array,
  prevRmsLinear: number,
  noiseFloorDb = -52,
): { onsetDetected: boolean; rmsLinear: number; rmsDb: number } {
  let sumSq = 0;
  for (let i = 0; i < samples.length; i++) {
    sumSq += samples[i] * samples[i];
  }
  const rmsLinear = Math.sqrt(sumSq / Math.max(1, samples.length));
  const rmsDb = rmsLinear > 1e-6 ? 20 * Math.log10(rmsLinear) : -96;
  const aboveNoise = rmsDb > noiseFloorDb + 7;
  const onsetDetected = aboveNoise && rmsLinear > Math.max(0.012, prevRmsLinear * 1.48);
  return { onsetDetected, rmsLinear, rmsDb };
}

/**
 * Goertzel-based 12-pitch-class polyphonic chromagram estimator across octaves 2..6.
 * Used for recognizing chords (e.g., Am vs F vs C vs G) even when multiple strings sound together.
 */
export function computeChromaFromSamples(
  samples: Float32Array,
  sampleRate: number,
  referenceHz = 440,
): number[] {
  const chroma = new Array<number>(12).fill(0);
  if (!samples || samples.length < 256 || sampleRate <= 0) return chroma;

  const n = samples.length;
  // Evaluates C2 (36) to B5 (83) -> 48 pitch bins mapped modulo 12
  for (let midi = 36; midi <= 83; midi++) {
    const freq = midiToFreqHz(midi, referenceHz);
    if (freq >= sampleRate * 0.45) continue;
    const omega = (2 * Math.PI * freq) / sampleRate;
    const coeff = 2 * Math.cos(omega);
    let q0 = 0;
    let q1 = 0;
    let q2 = 0;
    for (let i = 0; i < n; i++) {
      // Hann taper approximated on-the-fly keeps leakage low without extra buffers
      const win = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (n - 1)));
      q0 = coeff * q1 - q2 + samples[i] * win;
      q2 = q1;
      q1 = q0;
    }
    const power = Math.max(0, q1 * q1 + q2 * q2 - q1 * q2 * coeff);
    chroma[((midi % 12) + 12) % 12] += Math.sqrt(power);
  }

  const maxVal = Math.max(...chroma, 1e-9);
  for (let pc = 0; pc < 12; pc++) {
    chroma[pc] = Number((chroma[pc] / maxVal).toFixed(3));
  }
  return chroma;
}

const CHORD_TEMPLATES: Array<{ suffix: string; intervals: number[] }> = [
  { suffix: '', intervals: [0, 4, 7] },
  { suffix: 'm', intervals: [0, 3, 7] },
  { suffix: '7', intervals: [0, 4, 7, 10] },
  { suffix: 'maj7', intervals: [0, 4, 7, 11] },
  { suffix: 'm7', intervals: [0, 3, 7, 10] },
];

const PC_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export function detectChordFromSamples(
  samples: Float32Array,
  sampleRate: number,
  referenceHz = 440,
): { chord: string; confidence: number; chroma: number[]; activePitchClasses: number[] } {
  const chroma = computeChromaFromSamples(samples, sampleRate, referenceHz);
  const activePitchClasses = chroma
    .map((v, idx) => ({ v, idx }))
    .filter((item) => item.v >= 0.42)
    .map((item) => item.idx);

  if (activePitchClasses.length === 0) {
    return { chord: '--', confidence: 0, chroma, activePitchClasses };
  }

  let bestChord = 'C';
  let bestScore = -1;
  let secondScore = -1;

  for (let root = 0; root < 12; root++) {
    for (const tpl of CHORD_TEMPLATES) {
      let inSum = 0;
      let outSum = 0;
      const inSet = new Set(tpl.intervals.map((iv) => (root + iv) % 12));
      for (let pc = 0; pc < 12; pc++) {
        if (inSet.has(pc)) inSum += chroma[pc];
        else outSum += chroma[pc];
      }
      const score = inSum / tpl.intervals.length - 0.35 * (outSum / (12 - tpl.intervals.length));
      if (score > bestScore) {
        secondScore = bestScore;
        bestScore = score;
        bestChord = `${PC_NAMES[root]}${tpl.suffix}`;
      } else if (score > secondScore) {
        secondScore = score;
      }
    }
  }

  const margin = Math.max(0, bestScore - Math.max(0, secondScore));
  const confidence = Math.max(0, Math.min(1, bestScore * 0.72 + margin * 0.8));
  return {
    chord: bestChord,
    confidence: Number(confidence.toFixed(3)),
    chroma,
    activePitchClasses,
  };
}

function getMissingChordIntervalLabels(
  expectedMidi: number[],
  detectedPitchClasses: Set<number>,
): string[] {
  if (expectedMidi.length < 2) return [];
  const rootPc = ((expectedMidi[0] % 12) + 12) % 12;
  const missing: string[] = [];
  for (let i = 1; i < expectedMidi.length; i++) {
    const pc = ((expectedMidi[i] % 12) + 12) % 12;
    if (!detectedPitchClasses.has(pc)) {
      const semitones = (pc - rootPc + 12) % 12;
      if (semitones === 3 || semitones === 4) {
        missing.push('Falta la tercera del acorde');
      } else if (semitones === 7) {
        missing.push('Falta la quinta del acorde');
      } else if (semitones === 10 || semitones === 11) {
        missing.push('Falta la séptima');
      }
    }
  }
  return Array.from(new Set(missing));
}

export interface EvaluateEventOptions {
  rhythmOnly?: boolean;
  referenceHz?: number;
  earlyToleranceMs?: number;
  lateToleranceMs?: number;
  tuningToleranceCents?: number;
}

/**
 * Evaluates a single expected musical event against detected notes (from microphone, MIDI, or simulation).
 * Follows the strict rule: low confidence acoustic captures return 'uncertain' instead of penalizing harshly.
 */
export function evaluatePerformanceEvent(
  expected: ExpectedNote,
  playedCandidates: PlayedNote[],
  options: EvaluateEventOptions = {},
): NoteFeedback {
  const referenceHz = options.referenceHz ?? 440;
  const earlyTolMs = options.earlyToleranceMs ?? 120;
  const lateTolMs = options.lateToleranceMs ?? 140;
  const centsTol = options.tuningToleranceCents ?? 42;
  const expectedStartMs = expected.startSec * 1000;

  if (!playedCandidates || playedCandidates.length === 0) {
    return {
      expectedId: expected.id,
      measure: expected.measure,
      status: 'missing',
      timingErrorMs: 0,
      pitchErrorCents: 0,
      expectedMidi: expected.midiNotes,
      detectedMidi: [],
      chordSymbol: expected.chordSymbol,
      message: `No detectamos ${expected.chordSymbol || expected.label} en el compás ${expected.measure}.`,
      confidence: 1,
      timestampMs: expectedStartMs,
    };
  }

  // Pick closest candidate in time to expected.startSec
  const sortedByTime = [...playedCandidates].sort(
    (a, b) => Math.abs(a.songTimeSec - expected.startSec) - Math.abs(b.songTimeSec - expected.startSec),
  );
  const primary = sortedByTime[0];
  const timingErrorMs = Math.round((primary.songTimeSec - expected.startSec) * 1000);

  if (primary.inputSource === 'microphone' && primary.confidence < 0.35 && !options.rhythmOnly) {
    return {
      expectedId: expected.id,
      measure: expected.measure,
      status: 'uncertain',
      timingErrorMs,
      pitchErrorCents: 0,
      expectedMidi: expected.midiNotes,
      detectedMidi: primary.midiNote > 0 ? [primary.midiNote] : [],
      chordSymbol: expected.chordSymbol,
      message: `Lectura ambigua por ruido/sala en compás ${expected.measure} (no se penaliza como error).`,
      confidence: primary.confidence,
      timestampMs: primary.timestampMs,
    };
  }

  // Drum evaluation compares drumPiece / rhythm without harmonic cents error
  if (expected.drumPieces && expected.drumPieces.length > 0) {
    const matchedPiece = playedCandidates.some((c) => {
      const piece = c.drumPiece ?? (c.midiNote > 0 ? midiDrumToPiece(c.midiNote) : undefined);
      return Boolean(piece && expected.drumPieces?.includes(piece));
    });

    if (!options.rhythmOnly && !matchedPiece && primary.inputSource === 'midi') {
      return {
        expectedId: expected.id,
        measure: expected.measure,
        status: 'wrong_pitch',
        timingErrorMs,
        pitchErrorCents: 0,
        expectedMidi: expected.midiNotes,
        detectedMidi: playedCandidates.map((p) => p.midiNote),
        message: `Golpe en pieza distinta: esperábamos ${expected.label}.`,
        confidence: primary.confidence,
        timestampMs: primary.timestampMs,
      };
    }

    const status: NoteEvaluationStatus =
      timingErrorMs < -earlyTolMs ? 'early' : timingErrorMs > lateTolMs ? 'late' : 'correct';
    const message =
      status === 'correct'
        ? `Golpe firme en ${expected.label} (${timingErrorMs >= 0 ? '+' : ''}${timingErrorMs} ms).`
        : status === 'early'
          ? `Te adelantaste ${Math.abs(timingErrorMs)} ms en ${expected.label}.`
          : `Llegaste ${timingErrorMs} ms tarde en ${expected.label}.`;
    return {
      expectedId: expected.id,
      measure: expected.measure,
      status,
      timingErrorMs,
      pitchErrorCents: 0,
      expectedMidi: expected.midiNotes,
      detectedMidi: playedCandidates.map((p) => p.midiNote),
      message,
      confidence: primary.confidence,
      timestampMs: primary.timestampMs,
    };
  }

  if (options.rhythmOnly) {
    const status: NoteEvaluationStatus =
      timingErrorMs < -earlyTolMs ? 'early' : timingErrorMs > lateTolMs ? 'late' : 'correct';
    const message =
      status === 'correct'
        ? `Ataque rítmico preciso en ${expected.chordSymbol || expected.label} (${timingErrorMs >= 0 ? '+' : ''}${timingErrorMs} ms).`
        : status === 'early'
          ? `Rasgueo o ataque adelantado (${Math.abs(timingErrorMs)} ms antes del pulso).`
          : `Rasgueo o ataque atrasado (+${timingErrorMs} ms después del pulso).`;
    return {
      expectedId: expected.id,
      measure: expected.measure,
      status,
      timingErrorMs,
      pitchErrorCents: 0,
      expectedMidi: expected.midiNotes,
      detectedMidi: playedCandidates.map((p) => p.midiNote).filter((n) => n > 0),
      chordSymbol: expected.chordSymbol,
      message,
      confidence: primary.confidence,
      timestampMs: primary.timestampMs,
    };
  }

  // Pitched note & polyphonic chord evaluation
  const expectedPitchClasses = new Set(expected.midiNotes.map((m) => ((m % 12) + 12) % 12));
  const detectedMidis = playedCandidates.map((p) => p.midiNote).filter((n) => n > 0);
  const detectedPitchClasses = new Set<number>(detectedMidis.map((m) => ((m % 12) + 12) % 12));

  // Augment pitch classes from chroma if acoustic guitar/piano mic supplied chroma
  if (primary.chroma && primary.chroma.length === 12) {
    primary.chroma.forEach((v, pc) => {
      if (v >= 0.48) detectedPitchClasses.add(pc);
    });
  }

  // Find closest expected MIDI for cents measurement
  const primaryMidi = primary.midiNote || expected.midiNotes[0] || 60;
  let nearestExpectedMidi = expected.midiNotes[0] ?? 60;
  let minSemiDist = Infinity;
  for (const expMidi of expected.midiNotes) {
    const semiDist = Math.abs(expMidi - primaryMidi);
    const pcMatch = ((expMidi % 12) + 12) % 12 === ((primaryMidi % 12) + 12) % 12;
    const effective = pcMatch ? 0 : semiDist;
    if (effective < minSemiDist) {
      minSemiDist = effective;
      nearestExpectedMidi = expMidi;
    }
  }

  const expectedFreq = midiToFreqHz(nearestExpectedMidi, referenceHz);
  const rawCents =
    primary.frequencyHz > 0
      ? Math.round(centsDifference(primary.frequencyHz, expectedFreq))
      : (primaryMidi - nearestExpectedMidi) * 100;

  // Allow octave equivalence when chroma confirms expected chord tones (common in guitar mic!)
  const matchedPitchCount = Array.from(expectedPitchClasses).filter((pc) => detectedPitchClasses.has(pc)).length;
  const chordToneRatio = expectedPitchClasses.size > 0 ? matchedPitchCount / expectedPitchClasses.size : 0;
  const pitchOk =
    expected.midiNotes.length > 1
      ? chordToneRatio >= 0.5 || detectedPitchClasses.has(((nearestExpectedMidi % 12) + 12) % 12)
      : Math.abs(rawCents) <= centsTol || (minSemiDist % 12 === 0 && primary.inputSource === 'microphone');

  // Fold octave offset when pitch class matched via harmonic resonance on mic
  const pitchErrorCents =
    Math.abs(rawCents) > 600 && chordToneRatio >= 0.5
      ? Math.round(((rawCents % 1200) + 1800) % 1200 - 600)
      : rawCents;

  const missingIntervals =
    expected.midiNotes.length >= 3 && chordToneRatio < 0.99
      ? getMissingChordIntervalLabels(expected.midiNotes, detectedPitchClasses)
      : [];

  if (!pitchOk) {
    return {
      expectedId: expected.id,
      measure: expected.measure,
      status: 'wrong_pitch',
      timingErrorMs,
      pitchErrorCents,
      expectedMidi: expected.midiNotes,
      detectedMidi: detectedMidis,
      chordSymbol: expected.chordSymbol,
      missingIntervalLabels: missingIntervals,
      message: expected.chordSymbol
        ? `Detectamos ${midiToNoteName(primaryMidi)} en lugar de ${expected.chordSymbol}${missingIntervals[0] ? ` (${missingIntervals[0]})` : ''}.`
        : `Nota ${midiToNoteName(primaryMidi)} en lugar de ${midiToNoteName(nearestExpectedMidi)} (${pitchErrorCents >= 0 ? '+' : ''}${pitchErrorCents} cents).`,
      confidence: primary.confidence,
      timestampMs: primary.timestampMs,
    };
  }

  if (timingErrorMs < -earlyTolMs) {
    return {
      expectedId: expected.id,
      measure: expected.measure,
      status: 'early',
      timingErrorMs,
      pitchErrorCents,
      expectedMidi: expected.midiNotes,
      detectedMidi: detectedMidis,
      chordSymbol: expected.chordSymbol,
      missingIntervalLabels: missingIntervals,
      message: `Tocaste ${expected.chordSymbol || expected.label} correctamente, pero te adelantaste ${Math.abs(timingErrorMs)} ms al pulso.`,
      confidence: primary.confidence,
      timestampMs: primary.timestampMs,
    };
  }

  if (timingErrorMs > lateTolMs) {
    return {
      expectedId: expected.id,
      measure: expected.measure,
      status: 'late',
      timingErrorMs,
      pitchErrorCents,
      expectedMidi: expected.midiNotes,
      detectedMidi: detectedMidis,
      chordSymbol: expected.chordSymbol,
      missingIntervalLabels: missingIntervals,
      message: `Afinación correcta en ${expected.chordSymbol || expected.label}, pero llegaste ${timingErrorMs} ms tarde al cambio.`,
      confidence: primary.confidence,
      timestampMs: primary.timestampMs,
    };
  }

  const missingHint = missingIntervals.length > 0 ? ` · ${missingIntervals[0]}` : '';
  return {
    expectedId: expected.id,
    measure: expected.measure,
    status: 'correct',
    timingErrorMs,
    pitchErrorCents,
    expectedMidi: expected.midiNotes,
    detectedMidi: detectedMidis,
    chordSymbol: expected.chordSymbol,
    missingIntervalLabels: missingIntervals,
    message: `${expected.chordSymbol || midiToNoteName(nearestExpectedMidi)} preciso (${timingErrorMs >= 0 ? '+' : ''}${timingErrorMs} ms)${missingHint}.`,
    confidence: primary.confidence,
    timestampMs: primary.timestampMs,
  };
}

/**
 * Dynamic Time Warping (DTW) alignment for full or fragment performance review.
 * Pairs expected musical events with performed notes allowing slight rubato/tempo drift.
 */
export function computeDtwAlignment(
  expected: ExpectedNote[],
  played: PlayedNote[],
  tempoScale = 1,
): Array<{ expected: ExpectedNote; matched: PlayedNote[]; dtwCost: number }> {
  const n = expected.length;
  const m = played.length;
  if (n === 0) return [];
  if (m === 0) {
    return expected.map((exp) => ({ expected: exp, matched: [], dtwCost: 1 }));
  }

  const safeScale = Math.max(0.25, tempoScale);
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(Infinity));
  const back: Array<Array<[number, number] | null>> = Array.from({ length: n + 1 }, () =>
    new Array(m + 1).fill(null),
  );
  dp[0][0] = 0;

  const eventCost = (exp: ExpectedNote, p: PlayedNote): number => {
    const scaledStart = exp.startSec / safeScale;
    const timeDiffSec = Math.abs(p.songTimeSec - scaledStart);
    const expPcs = new Set(exp.midiNotes.map((x) => ((x % 12) + 12) % 12));
    const pPc = ((p.midiNote % 12) + 12) % 12;
    const pitchPenalty = exp.drumPieces?.length
      ? p.drumPiece && exp.drumPieces.includes(p.drumPiece)
        ? 0
        : 0.7
      : expPcs.has(pPc)
        ? 0
        : 1.1;
    return timeDiffSec * 1.4 + pitchPenalty;
  };

  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const cost = eventCost(expected[i - 1], played[j - 1]);
      const candidates: Array<{ prev: [number, number]; val: number }> = [
        { prev: [i - 1, j - 1], val: dp[i - 1][j - 1] + cost },
        { prev: [i - 1, j], val: dp[i - 1][j] + 1.35 },
        { prev: [i, j - 1], val: dp[i][j - 1] + 0.45 },
      ];
      candidates.sort((a, b) => a.val - b.val);
      dp[i][j] = candidates[0].val;
      back[i][j] = candidates[0].prev;
    }
  }

  const buckets = new Map<number, PlayedNote[]>();
  const costs = new Map<number, number>();
  let i = n;
  let j = m;
  while (i > 0 || j > 0) {
    const prev = back[i]?.[j];
    if (!prev) {
      if (i > 0) i--;
      else j--;
      continue;
    }
    const [pi, pj] = prev;
    if (pi === i - 1 && pj === j - 1) {
      const list = buckets.get(i - 1) ?? [];
      list.unshift(played[j - 1]);
      buckets.set(i - 1, list);
      costs.set(i - 1, eventCost(expected[i - 1], played[j - 1]));
    } else if (pi === i && pj === j - 1 && i > 0) {
      const list = buckets.get(i - 1) ?? [];
      list.unshift(played[j - 1]);
      buckets.set(i - 1, list);
    }
    i = pi;
    j = pj;
  }

  return expected.map((exp, idx) => ({
    expected: exp,
    matched: buckets.get(idx) ?? [],
    dtwCost: Number((costs.get(idx) ?? 1).toFixed(3)),
  }));
}

export function buildSmartPracticeLoops(
  exercise: PlayScoreExercise,
  feedbackList: NoteFeedback[],
): PlaySmartLoop[] {
  const errorsByMeasure = new Map<number, { count: number; reasons: Set<string>; startSec: number; endSec: number }>();

  for (const fb of feedbackList) {
    if (fb.status === 'correct' || fb.status === 'uncertain') continue;
    const exp = exercise.expectedEvents.find((e) => e.id === fb.expectedId);
    const prev = errorsByMeasure.get(fb.measure) ?? {
      count: 0,
      reasons: new Set<string>(),
      startSec: exp?.startSec ?? 0,
      endSec: exp?.endSec ?? 2,
    };
    prev.count += 1;
    if (fb.status === 'early') prev.reasons.add('entradas adelantadas');
    if (fb.status === 'late') prev.reasons.add('cambios atrasados');
    if (fb.status === 'wrong_pitch') prev.reasons.add('digitación o afinación');
    if (fb.status === 'missing') prev.reasons.add('notas omitidas');
    if (exp) {
      prev.startSec = Math.min(prev.startSec, exp.startSec);
      prev.endSec = Math.max(prev.endSec, exp.endSec);
    }
    errorsByMeasure.set(fb.measure, prev);
  }

  const rankedMeasures = Array.from(errorsByMeasure.entries()).sort((a, b) => b[1].count - a[1].count);
  const loops: PlaySmartLoop[] = [];
  const usedStarts = new Set<number>();

  for (const [measure, info] of rankedMeasures) {
    if (loops.length >= 3) break;
    const startMeasure = Math.max(1, measure - 1);
    if (usedStarts.has(startMeasure)) continue;
    usedStarts.add(startMeasure);
    const endMeasure = Math.min(exercise.measuresCount, measure + 1);
    const measureEvents = exercise.expectedEvents.filter(
      (e) => e.measure >= startMeasure && e.measure <= endMeasure,
    );
    const startSec = measureEvents[0]?.startSec ?? Math.max(0, info.startSec - 1);
    const endSec = measureEvents[measureEvents.length - 1]?.endSec ?? info.endSec + 1;
    const chordPath = Array.from(
      new Set(measureEvents.map((e) => e.chordSymbol).filter(Boolean) as string[]),
    ).join(' → ');

    loops.push({
      id: `smart-loop-${startMeasure}-${endMeasure}`,
      label: chordPath
        ? `Compases ${startMeasure}-${endMeasure} (${chordPath})`
        : `Compases ${startMeasure}-${endMeasure}`,
      startMeasure,
      endMeasure,
      startSec: Number(startSec.toFixed(3)),
      endSec: Number((endSec + 0.15).toFixed(3)),
      recommendedTempoScale: 0.75,
      reason: `${info.count} ajuste${info.count === 1 ? '' : 's'} por ${Array.from(info.reasons).join(', ')}`,
    });
  }

  return loops;
}

export function evaluateSessionSummary(
  exercise: PlayScoreExercise,
  played: PlayedNote[],
  params: {
    trackKey: string;
    mode: PlaySessionSummary['mode'];
    inputSource: PlaySessionSummary['inputSource'];
    tempoScale: number;
    durationPracticedSec: number;
    rhythmOnly?: boolean;
    referenceHz?: number;
  },
): PlaySessionSummary {
  const safeScale = Math.max(0.25, params.tempoScale || 1);
  // Rescale played timestamps back into canonical score timeline when tempo != 1x
  const normalizedPlayed: PlayedNote[] = played.map((p) => ({
    ...p,
    songTimeSec: p.songTimeSec * safeScale,
  }));

  const aligned = computeDtwAlignment(exercise.expectedEvents, normalizedPlayed, 1);
  const feedbackList: NoteFeedback[] = aligned.map(({ expected, matched }) =>
    evaluatePerformanceEvent(expected, matched, {
      rhythmOnly: params.rhythmOnly,
      referenceHz: params.referenceHz ?? 440,
    }),
  );

  let earlyCount = 0;
  let lateCount = 0;
  let wrongPitchCount = 0;
  let missingCount = 0;
  let uncertainCount = 0;
  let pitchScoreSum = 0;
  let rhythmScoreSum = 0;
  let scoredCount = 0;
  const problemSet = new Set<number>();

  for (const fb of feedbackList) {
    if (fb.status === 'uncertain') {
      uncertainCount++;
      continue;
    }
    scoredCount++;
    if (fb.status === 'correct') {
      pitchScoreSum += 100;
      rhythmScoreSum += 100;
    } else if (fb.status === 'early') {
      earlyCount++;
      pitchScoreSum += 100;
      rhythmScoreSum += 68;
      problemSet.add(fb.measure);
    } else if (fb.status === 'late') {
      lateCount++;
      pitchScoreSum += 100;
      rhythmScoreSum += 68;
      problemSet.add(fb.measure);
    } else if (fb.status === 'wrong_pitch') {
      wrongPitchCount++;
      pitchScoreSum += 20;
      rhythmScoreSum += 85;
      problemSet.add(fb.measure);
    } else if (fb.status === 'missing') {
      missingCount++;
      problemSet.add(fb.measure);
    }
  }

  const denom = Math.max(1, scoredCount);
  const pitchAccuracyPct = Math.round(pitchScoreSum / denom);
  const rhythmAccuracyPct = Math.round(rhythmScoreSum / denom);
  const scorePct = Math.round(pitchAccuracyPct * 0.55 + rhythmAccuracyPct * 0.45);
  const smartLoops = buildSmartPracticeLoops(exercise, feedbackList);

  return {
    trackKey: params.trackKey,
    title: exercise.title,
    instrument: exercise.instrument,
    mode: params.mode,
    inputSource: params.inputSource,
    scorePct,
    pitchAccuracyPct,
    rhythmAccuracyPct,
    earlyCount,
    lateCount,
    wrongPitchCount,
    missingCount,
    uncertainCount,
    durationPracticedSec: Math.round(params.durationPracticedSec),
    tempoScale: safeScale,
    problemMeasures: Array.from(problemSet).sort((a, b) => a - b),
    feedbackList,
    smartLoops,
    createdAt: new Date().toISOString(),
  };
}
