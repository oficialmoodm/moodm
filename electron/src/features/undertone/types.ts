export type UndertoneSourceKind =
  | 'local-file'
  | 'vault-audio'
  | 'live-stream'
  | 'metadata-only'
  | 'demo';

export type UndertoneStemId = 'vocals' | 'drums' | 'bass' | 'other';

export type EstimateSource =
  | 'measured'
  | 'estimated'
  | 'documented'
  | 'user_corrected';

export interface AnalysisEstimate<T> {
  value: T;
  source: EstimateSource;
  confidence?: number;
  note?: string;
}

export interface TimedEvent<T> {
  startSec: number;
  endSec: number;
  data: T;
}

export type UndertoneModuleId =
  | 'overview'
  | 'harmony'
  | 'rhythm'
  | 'studio'
  | 'spectrum'
  | 'intelligence'
  | 'play';

export type UndertoneViewMode = 'listener' | 'studio';

export type WorkspacePresetId = 'student' | 'producer' | 'listener';

export type UndertonePipelineStage =
  | 'metadata'
  | 'waveform'
  | 'rhythm'
  | 'harmony'
  | 'spectrum'
  | 'credits'
  | 'ready';

export interface UndertoneChordEvent {
  timeSec: number;
  endSec: number;
  chord: string;
  romanNumeral: string;
  confidence: number;
  bassNote: string;
  originalChord?: string;
  inversion?: string;
  keyContext?: string;
  correctedByUser?: boolean;
}

export interface UndertonePianoNote {
  midi: number;
  noteName: string;
  pitchClass: number;
  startSec: number;
  endSec: number;
  velocity: number;
}

export interface UndertoneBeatEvent {
  timeSec: number;
  measure: number;
  beatInMeasure: number;
  isDownbeat: boolean;
  strength: number;
}

export interface UndertoneMomentFeatures {
  frameStepSec: number;
  rmsCurve: number[];
  crestCurve: number[];
  vocalActivity: number[];
  drumActivity: number[];
  bassActivity: number[];
  otherActivity: number[];
  transientDensity: number[];
}

export interface UndertoneStructureSegment {
  id: string;
  label: 'Intro' | 'Verso' | 'Pre-coro' | 'Coro' | 'Puente' | 'Instrumental' | 'Outro';
  startSec: number;
  endSec: number;
  energyPct: number;
  harmonyDensityPct: number;
  description: string;
  isSmartSegment?: boolean;
}

export interface UndertoneInstrumentationItem {
  id: 'vocals' | 'drums' | 'bass' | 'guitar' | 'piano' | 'synths';
  name: string;
  presencePct: number;
  detected: boolean;
  role: string;
  dominantRange: string;
}

export interface UndertoneFrequencyBand {
  label: string;
  rangeHz: string;
  energyPct: number;
}

export interface UndertoneStemProfile {
  id: UndertoneStemId;
  label: string;
  subtitle: string;
  energyPct: number;
  dominantRange: string;
  methodLabel: string;
}

export interface UndertoneCreditsPerson {
  name: string;
  role: string;
}

export interface UndertoneCreditsData {
  found: boolean;
  mbid?: string;
  title?: string;
  releaseTitle?: string;
  releaseDate?: string;
  label?: string;
  producers: UndertoneCreditsPerson[];
  composers: UndertoneCreditsPerson[];
  engineers: UndertoneCreditsPerson[];
  performers: UndertoneCreditsPerson[];
  genres: string[];
  tags: string[];
  source: 'musicbrainz' | 'musicbrainz+lastfm' | 'lastfm' | 'unavailable';
  note?: string;
}

export interface UndertoneSpectrogramData {
  timeFrames: number;
  freqBins: number;
  freqLabels: string[];
  /** Flattened matrix [frameIndex * freqBins + binIndex], normalized 0..1 */
  magnitudes: number[];
  /** 12 pitch classes C..B per frame [frameIndex][12], normalized 0..1 */
  chromagram: number[][];
  /** Cumulative 12-note pitch energy vector [C..B], normalized 0..1 */
  chromagramTotals: number[];
  /** Transient intensity envelope normalized 0..1 across timeFrames */
  transientEnvelope: number[];
}

export interface UndertoneOverrides {
  bpm?: number;
  keyLabel?: string;
  timeSignature?: string;
  notes?: string;
}

export interface UndertoneChordCorrection {
  timeSec: number;
  endSec: number;
  originalChord: string;
  correctedChord: string;
  inversion?: string;
  updatedAt: string;
}

export interface UndertoneCorrectionsRecord {
  trackKey: string;
  bpm?: number;
  keyLabel?: string;
  meter?: string;
  tuningHz?: number;
  chordEdits: UndertoneChordCorrection[];
  updatedAt?: string;
}

export interface UndertoneSessionNote {
  id: string;
  trackKey: string;
  timeSec: number;
  endSec?: number;
  category: 'harmony' | 'mix' | 'structure' | 'practice' | 'general';
  text: string;
  createdAt: string;
}

export interface UndertoneMixSnapshotStem {
  gain: number;
  pan: number;
  muted: boolean;
  solo: boolean;
}

export interface UndertoneMixSnapshot {
  id: string;
  trackKey: string;
  name: string;
  abOriginal: boolean;
  stems: Record<UndertoneStemId, UndertoneMixSnapshotStem>;
  createdAt: string;
}

export interface UndertonePracticeConfig {
  id?: string;
  trackKey?: string;
  name: string;
  speed: number;
  transposeSt: number;
  loopEnabled: boolean;
  loopStartSec: number;
  loopEndSec: number;
  countInBars: number;
  metronomeEnabled: boolean;
  targetSection?: string;
  createdAt?: string;
}

export interface MomentFinderMatch {
  id: string;
  timeSec: number;
  endSec: number;
  title: string;
  reason: string;
  source: EstimateSource;
  score: number;
}

export interface UndertoneFragmentIntelligenceItem {
  label: string;
  category: 'MEDIDO' | 'ESTIMADO' | 'DOCUMENTADO' | 'INTERPRETADO';
  source: EstimateSource;
  detail: string;
}

export interface UndertoneFragmentIntelligence {
  startSec: number;
  endSec: number;
  headline: string;
  items: UndertoneFragmentIntelligenceItem[];
}

export interface UndertoneAnalysisEstimatesV2 {
  bpm: AnalysisEstimate<number>;
  key: AnalysisEstimate<string>;
  meter: AnalysisEstimate<string>;
  lufsIntegrated: AnalysisEstimate<number>;
  truePeakDbtp: AnalysisEstimate<number>;
  stereoCorrelation: AnalysisEstimate<number>;
  midRmsDb: AnalysisEstimate<number>;
  sideRmsDb: AnalysisEstimate<number>;
  crestFactorDb: AnalysisEstimate<number>;
  dynamicRangeDr: AnalysisEstimate<number>;
}

export interface UndertoneAnalysis {
  schemaVersion?: 1 | 2;
  trackKey: string;
  title: string;
  artist: string;
  album: string;
  coverUrl?: string;
  analyzedAt: string;
  sourceKind: UndertoneSourceKind;
  isDemo: boolean;
  isEstimatedOnly: boolean;
  overallConfidence: number;

  theory: {
    keyLabel: string;
    rootNote: string;
    mode: 'Mayor' | 'menor';
    scaleNotes: string[];
    camelot: string;
    keyConfidence: number;
    chordsTimeline: UndertoneChordEvent[];
    topProgression: string[];
    harmonicChangeRatePct: number;
  };

  rhythm: {
    bpm: number;
    bpmConfidence: number;
    timeSignature: string;
    tempoStabilityPct: number;
    tempoVariationNote: string;
    beatTimesSec: number[];
    downbeatsSec: number[];
    transientsSec: number[];
    grooveFeel: string;
    halfTimeBpm?: number;
    doubleTimeBpm?: number;
    beatsGrid?: UndertoneBeatEvent[];
  };

  structure: UndertoneStructureSegment[];
  instrumentation: UndertoneInstrumentationItem[];

  production: {
    energyPct: number;
    dynamicRangeDb: number;
    rmsDb: number;
    peakDb: number;
    crestFactorDb: number;
    spectralCentroidHz: number;
    stereoWidthPct: number;
    brightnessPct: number;
    lufsIntegrated?: number;
    truePeakDbtp?: number;
    stereoCorrelation?: number;
    midRmsDb?: number;
    sideRmsDb?: number;
    dynamicRangeDr?: number;
    frequencyBands: UndertoneFrequencyBand[];
  };

  audio: {
    sampleRateHz: number;
    channels: number;
    durationSec: number;
    format: string;
  };

  stems: UndertoneStemProfile[];
  credits: UndertoneCreditsData;
  spectrogram: UndertoneSpectrogramData;
  overrides?: UndertoneOverrides;

  // V2 modular data
  estimates?: UndertoneAnalysisEstimatesV2;
  chordsTimed?: Array<
    TimedEvent<{
      chord: string;
      originalChord: string;
      romanNumeral: string;
      bassNote: string;
      inversion?: string;
      keyContext?: string;
      confidence: number;
      correctedByUser?: boolean;
    }>
  >;
  pianoRoll?: UndertonePianoNote[];
  momentFeatures?: UndertoneMomentFeatures;
  pipelineStagesCompleted?: UndertonePipelineStage[];
}

export type UndertoneAnalysisV2 = UndertoneAnalysis & {
  schemaVersion: 2;
  estimates: UndertoneAnalysisEstimatesV2;
  pianoRoll: UndertonePianoNote[];
  momentFeatures: UndertoneMomentFeatures;
};

export interface UndertoneSavedSummary {
  trackKey: string;
  title: string;
  artist: string;
  album: string;
  durationSec: number;
  bpm: number;
  keyLabel: string;
  energyPct: number;
  updatedAt: string;
}

export type UndertoneExplanationTopic =
  | { kind: 'chord'; chord: UndertoneChordEvent }
  | { kind: 'section'; segment: UndertoneStructureSegment }
  | { kind: 'instrument'; instrument: UndertoneInstrumentationItem }
  | { kind: 'key' }
  | { kind: 'stem'; stem: UndertoneStemProfile };
