import type {
  UndertoneAnalysis,
  UndertoneBeatEvent,
  UndertoneCreditsData,
  UndertoneMomentFeatures,
  UndertonePianoNote,
} from './types';
import { buildScaleNotes } from './musicTheory';

const LOG_LABELS = ['40Hz', '65Hz', '95Hz', '140Hz', '210Hz', '310Hz', '460Hz', '680Hz', '1kHz', '1.5k', '2.2k', '3.3k', '4.8k', '7.1k', '10.5k', '15k'];
const PITCH_LABELS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/**
 * Builds the illustrative demonstration dataset ("Untitled Session · 92 BPM · La menor · Am F C G")
 * clearly marked as synthetic/conceptual demo data until the user loads real audio.
 */
export function createDemoUndertoneAnalysis(): UndertoneAnalysis {
  const durationSec = 222; // 03:42
  const timeFrames = 56;
  const freqBins = LOG_LABELS.length;
  const magnitudes: number[] = [];
  const chromagram: number[][] = [];
  const transientEnvelope: number[] = [];
  const rmsCurve: number[] = [];
  const crestCurve: number[] = [];
  const vocalActivity: number[] = [];
  const drumActivity: number[] = [];
  const bassActivity: number[] = [];
  const otherActivity: number[] = [];
  const transientDensity: number[] = [];

  for (let f = 0; f < timeFrames; f++) {
    const progress = f / timeFrames;
    const isBridge = progress >= 156 / durationSec && progress <= 190 / durationSec;
    const isChorus = progress >= 72 / durationSec && progress < 118 / durationSec;
    const sectionBoost = isBridge ? 0.56 : isChorus ? 1 : 0.78;
    for (let b = 0; b < freqBins; b++) {
      const shape = Math.exp(-Math.pow((b - 6) / 6.5, 2)) * (0.45 + 0.45 * Math.sin(f * 0.4 + b * 0.5)) * sectionBoost;
      magnitudes.push(Math.round(Math.max(0.08, Math.min(1, shape)) * 1000) / 1000);
    }
    const chordPhase = Math.floor((f / timeFrames) * 16) % 4;
    const vec = new Array<number>(12).fill(0.14);
    const activeNotes =
      chordPhase === 0 ? [9, 0, 4] : chordPhase === 1 ? [5, 9, 0] : chordPhase === 2 ? [0, 4, 7] : [7, 11, 2];
    for (const n of activeNotes) vec[n] = 0.92;
    chromagram.push(vec);
    const tr = isBridge ? 0.14 : Math.round((0.35 + 0.55 * Math.abs(Math.sin(f * 1.4))) * 1000) / 1000;
    transientEnvelope.push(tr);

    rmsCurve.push(isBridge ? 0.42 : isChorus ? 0.88 : 0.68);
    crestCurve.push(isBridge ? 0.76 : isChorus ? 0.48 : 0.62);
    // Bridge intentionally showcases vocals solo / drum drop for Moment Finder demonstration
    vocalActivity.push(isBridge ? 0.9 : isChorus ? 0.86 : progress > 0.1 ? 0.72 : 0.18);
    drumActivity.push(isBridge || progress < 0.1 || progress > 0.9 ? 0.08 : isChorus ? 0.92 : 0.74);
    bassActivity.push(isBridge ? 0.25 : progress < 0.1 ? 0.22 : isChorus ? 0.9 : 0.78);
    otherActivity.push(isBridge ? 0.66 : isChorus ? 0.85 : 0.62);
    transientDensity.push(tr);
  }

  const chordsTimeline = [
    { timeSec: 0, endSec: 18, chord: 'Am', originalChord: 'Am', romanNumeral: 'i', confidence: 92, bassNote: 'A', keyContext: 'La menor' },
    { timeSec: 18, endSec: 36, chord: 'F', originalChord: 'F', romanNumeral: 'VI', confidence: 89, bassNote: 'F', keyContext: 'La menor' },
    { timeSec: 36, endSec: 54, chord: 'C', originalChord: 'C', romanNumeral: 'III', confidence: 90, bassNote: 'C', keyContext: 'La menor' },
    { timeSec: 54, endSec: 74, chord: 'G', originalChord: 'G', romanNumeral: 'VII', confidence: 88, bassNote: 'G', keyContext: 'La menor' },
    { timeSec: 74, endSec: 96, chord: 'Am', originalChord: 'Am', romanNumeral: 'i', confidence: 93, bassNote: 'A', keyContext: 'La menor' },
    { timeSec: 96, endSec: 118, chord: 'F', originalChord: 'F', romanNumeral: 'VI', confidence: 90, bassNote: 'F', keyContext: 'La menor' },
    { timeSec: 118, endSec: 142, chord: 'C', originalChord: 'C', romanNumeral: 'III', confidence: 91, bassNote: 'C', keyContext: 'La menor' },
    { timeSec: 142, endSec: 168, chord: 'G', originalChord: 'G', romanNumeral: 'VII', confidence: 87, bassNote: 'G', keyContext: 'La menor' },
    { timeSec: 168, endSec: 196, chord: 'F', originalChord: 'F', romanNumeral: 'VI', confidence: 88, bassNote: 'F', keyContext: 'La menor' },
    { timeSec: 196, endSec: 222, chord: 'Am', originalChord: 'Am', romanNumeral: 'i', confidence: 92, bassNote: 'A', keyContext: 'La menor' },
  ];

  const beatStep = 60 / 92;
  const beatTimesSec = Array.from({ length: 64 }, (_, i) => Math.round(i * beatStep * 100) / 100);
  const downbeatsSec = Array.from({ length: 16 }, (_, i) => Math.round(i * 4 * beatStep * 100) / 100);
  const beatsGrid: UndertoneBeatEvent[] = beatTimesSec.map((t, i) => ({
    timeSec: t,
    measure: Math.floor(i / 4) + 1,
    beatInMeasure: (i % 4) + 1,
    isDownbeat: i % 4 === 0,
    strength: i % 4 === 0 ? 1 : i % 2 === 0 ? 0.72 : 0.45,
  }));

  const pianoRoll: UndertonePianoNote[] = [];
  for (const ch of chordsTimeline) {
    const bassPc = PITCH_LABELS.indexOf(ch.bassNote);
    const rootPc = bassPc >= 0 ? bassPc : 9;
    const isMinor = ch.chord.includes('m') && !ch.chord.includes('maj');
    const tones = [rootPc, (rootPc + (isMinor ? 3 : 4)) % 12, (rootPc + 7) % 12];
    pianoRoll.push({
      midi: 36 + rootPc,
      noteName: `${PITCH_LABELS[rootPc]}2`,
      pitchClass: rootPc,
      startSec: ch.timeSec,
      endSec: ch.endSec - 0.1,
      velocity: 92,
    });
    for (const pc of tones) {
      pianoRoll.push({
        midi: 60 + pc,
        noteName: `${PITCH_LABELS[pc]}4`,
        pitchClass: pc,
        startSec: ch.timeSec,
        endSec: Math.min(ch.endSec - 0.15, ch.timeSec + 6.5),
        velocity: 78,
      });
    }
  }

  const momentFeatures: UndertoneMomentFeatures = {
    frameStepSec: Math.round((durationSec / timeFrames) * 100) / 100,
    rmsCurve,
    crestCurve,
    vocalActivity,
    drumActivity,
    bassActivity,
    otherActivity,
    transientDensity,
  };

  return {
    schemaVersion: 2,
    trackKey: 'demo:untitled-session',
    title: 'Untitled Session',
    artist: 'Pista de demostración · Análisis completo',
    album: 'Moodm UNDERTONE Lab',
    analyzedAt: new Date().toISOString(),
    sourceKind: 'demo',
    isDemo: true,
    isEstimatedOnly: false,
    overallConfidence: 91,
    theory: {
      keyLabel: 'La menor',
      rootNote: 'A',
      mode: 'menor',
      scaleNotes: buildScaleNotes(9, 'menor'),
      camelot: '8A',
      keyConfidence: 91,
      chordsTimeline,
      topProgression: ['Am', 'F', 'C', 'G'],
      harmonicChangeRatePct: 64,
    },
    chordsTimed: chordsTimeline.map((c) => ({
      startSec: c.timeSec,
      endSec: c.endSec,
      data: {
        chord: c.chord,
        originalChord: c.chord,
        romanNumeral: c.romanNumeral,
        bassNote: c.bassNote,
        keyContext: c.keyContext,
        confidence: c.confidence,
      },
    })),
    rhythm: {
      bpm: 92,
      bpmConfidence: 94,
      timeSignature: '4/4',
      tempoStabilityPct: 95,
      tempoVariationNote: 'Ejemplo conceptual cuantizado a 92 BPM',
      beatTimesSec,
      downbeatsSec,
      transientsSec: [0.65, 1.3, 1.95, 2.6, 5.2, 10.4, 18.1, 36.2, 72.0, 156.0],
      grooveFeel: 'Mid-tempo con balance rítmico firme',
      halfTimeBpm: 46,
      doubleTimeBpm: 184,
      beatsGrid,
    },
    structure: [
      { id: 'd0', label: 'Intro', startSec: 0, endSec: 22, energyPct: 42, harmonyDensityPct: 48, description: 'Textura ambiental introductoria con acorde tónico Am sostenido.', isSmartSegment: true },
      { id: 'd1', label: 'Verso', startSec: 22, endSec: 72, energyPct: 68, harmonyDensityPct: 62, description: 'Entrada de batería ligera, bajo melódico y voz principal al frente.', isSmartSegment: true },
      { id: 'd2', label: 'Coro', startSec: 72, endSec: 118, energyPct: 91, harmonyDensityPct: 86, description: 'Apertura completa del espectro con doblajes vocales y sintetizadores.', isSmartSegment: true },
      { id: 'd3', label: 'Verso', startSec: 118, endSec: 156, energyPct: 71, harmonyDensityPct: 65, description: 'Variación percusiva con detalle de guitarra en estéreo.', isSmartSegment: true },
      { id: 'd4', label: 'Puente', startSec: 156, endSec: 190, energyPct: 46, harmonyDensityPct: 74, description: 'Break vocal: la batería se detiene y queda protagonismo vocal con pads.', isSmartSegment: true },
      { id: 'd5', label: 'Outro', startSec: 190, endSec: 222, energyPct: 44, harmonyDensityPct: 50, description: 'Cierre progresivo sobre Am con reverberación larga.', isSmartSegment: true },
    ],
    instrumentation: [
      { id: 'vocals', name: 'Voz principal', presencePct: 84, detected: true, role: 'Centro melódico en mezcla Mid (L+R).', dominantRange: '280 Hz – 4.6 kHz' },
      { id: 'drums', name: 'Batería', presencePct: 78, detected: true, role: 'Bombo seco en 60–110 Hz y caja presente en 2.5–6 kHz.', dominantRange: '55 Hz – 14 kHz' },
      { id: 'bass', name: 'Bajo', presencePct: 82, detected: true, role: 'Línea grave marcando fundamentales Am · F · C · G.', dominantRange: '28 Hz – 210 Hz' },
      { id: 'piano', name: 'Piano / Teclados', presencePct: 66, detected: true, role: 'Pads cálidos y voicing abierto en medios.', dominantRange: '220 Hz – 3.5 kHz' },
      { id: 'guitar', name: 'Guitarra', presencePct: 58, detected: true, role: 'Arpegios laterales en panorama estéreo Side.', dominantRange: '180 Hz – 4.2 kHz' },
      { id: 'synths', name: 'Sintetizadores', presencePct: 62, detected: true, role: 'Sub-armónicos y aire en octavas altas.', dominantRange: '400 Hz – 12 kHz' },
    ],
    production: {
      energyPct: 74,
      dynamicRangeDb: 9.2,
      rmsDb: -11.4,
      peakDb: -0.6,
      crestFactorDb: 10.8,
      spectralCentroidHz: 1480,
      stereoWidthPct: 64,
      brightnessPct: 61,
      lufsIntegrated: -9.8,
      truePeakDbtp: -0.4,
      stereoCorrelation: 0.74,
      midRmsDb: -10.1,
      sideRmsDb: -17.6,
      dynamicRangeDr: 9,
      frequencyBands: [
        { label: 'Sub-graves', rangeHz: '20–90 Hz', energyPct: 76 },
        { label: 'Graves', rangeHz: '90–250 Hz', energyPct: 84 },
        { label: 'Medios-graves', rangeHz: '250–700 Hz', energyPct: 68 },
        { label: 'Medios', rangeHz: '700–2.4 kHz', energyPct: 79 },
        { label: 'Presencia vocal', rangeHz: '2.4–6 kHz', energyPct: 86 },
        { label: 'Aire / Brillo', rangeHz: '6–16 kHz', energyPct: 58 },
      ],
    },
    audio: {
      sampleRateHz: 44100,
      channels: 2,
      durationSec,
      format: 'DEMO CONCEPTUAL',
    },
    stems: [
      { id: 'vocals', label: 'Voz principal', subtitle: 'Demostración visual de aislamiento vocal central', energyPct: 84, dominantRange: '260 Hz – 4.6 kHz', methodLabel: 'Vista conceptual' },
      { id: 'drums', label: 'Batería', subtitle: 'Demostración de pista percusiva', energyPct: 78, dominantRange: '50–130 Hz + 4.8–14 kHz', methodLabel: 'Vista conceptual' },
      { id: 'bass', label: 'Bajo', subtitle: 'Demostración de línea de sub-graves y bajo', energyPct: 82, dominantRange: '20 Hz – 215 Hz', methodLabel: 'Vista conceptual' },
      { id: 'other', label: 'Instrumental', subtitle: 'Demostración de armonía estéreo y acompañamientos', energyPct: 64, dominantRange: 'Side L-R + 220 Hz–5 kHz', methodLabel: 'Vista conceptual' },
    ],
    credits: {
      found: false,
      releaseTitle: 'Moodm Anatomy Demo',
      producers: [{ name: 'Moodm Anatomy Engine', role: 'Ejemplo conceptual' }],
      composers: [],
      engineers: [],
      performers: [],
      genres: ['Demo Educativa'],
      tags: ['conceptual', 'harmony', 'studio'],
      source: 'unavailable',
      note: 'Demostración conceptual con datos ficticios. Carga un archivo de audio local o pista de tu Bóveda para obtener análisis DSP y créditos reales.',
    },
    estimates: {
      bpm: { value: 92, source: 'estimated', confidence: 94, note: 'Autocorrelación temporal conceptual' },
      key: { value: 'La menor', source: 'estimated', confidence: 91 },
      meter: { value: '4/4', source: 'estimated', confidence: 92 },
      lufsIntegrated: { value: -9.8, source: 'measured', note: 'Integrado K-weighted (demo)' },
      truePeakDbtp: { value: -0.4, source: 'measured' },
      stereoCorrelation: { value: 0.74, source: 'measured' },
      midRmsDb: { value: -10.1, source: 'measured' },
      sideRmsDb: { value: -17.6, source: 'measured' },
      crestFactorDb: { value: 10.8, source: 'measured' },
      dynamicRangeDr: { value: 9, source: 'measured' },
    },
    pianoRoll,
    momentFeatures,
    pipelineStagesCompleted: ['metadata', 'waveform', 'rhythm', 'harmony', 'spectrum', 'credits', 'ready'],
    spectrogram: {
      timeFrames,
      freqBins,
      freqLabels: LOG_LABELS,
      magnitudes,
      chromagram,
      chromagramTotals: [0.85, 0.2, 0.45, 0.18, 0.9, 0.82, 0.22, 0.88, 0.24, 1.0, 0.28, 0.72],
      transientEnvelope,
    },
  };
}

/**
 * Builds an honest metadata-first inspection card when inspecting an active external track
 * whose raw audio signal hasn't been supplied locally yet.
 */
export function createMetadataPendingAnalysis(params: {
  trackKey: string;
  title: string;
  artist: string;
  album?: string;
  durationSec: number;
  coverUrl?: string;
  credits?: UndertoneCreditsData;
}): UndertoneAnalysis {
  const base = createDemoUndertoneAnalysis();
  const dur = params.durationSec > 10 ? Math.round(params.durationSec) : 200;
  return {
    ...base,
    trackKey: params.trackKey,
    title: params.title,
    artist: params.artist,
    album: params.album || '',
    coverUrl: params.coverUrl,
    analyzedAt: new Date().toISOString(),
    sourceKind: 'metadata-only',
    isDemo: false,
    isEstimatedOnly: true,
    overallConfidence: 45,
    audio: {
      sampleRateHz: 44100,
      channels: 2,
      durationSec: dur,
      format: 'Solo metadatos (sin PCM local)',
    },
    credits: params.credits || {
      ...base.credits,
      note: 'Sin archivo PCM local: carga el archivo de audio o elige la pista desde tu Bóveda para calcular BPM, acordes, espectrograma y stems reales.',
    },
  };
}
