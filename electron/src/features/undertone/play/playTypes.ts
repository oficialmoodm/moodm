export type PlayInstrumentId = 'guitar' | 'piano' | 'bass' | 'drums';

export type PlayInputSource = 'microphone' | 'midi' | 'simulated';

export type PlayModeId = 'learn' | 'practice' | 'performance';

export type DrumPieceId = 'kick' | 'snare' | 'hihat' | 'tom' | 'crash' | 'ride';

export type PlayScoreOrigin =
  | 'demo-conceptual'
  | 'score-imported'
  | 'audio-estimated';

export type NoteEvaluationStatus =
  | 'correct'
  | 'early'
  | 'late'
  | 'wrong_pitch'
  | 'missing'
  | 'uncertain';

export interface PlayedNote {
  timestampMs: number;
  songTimeSec: number;
  midiNote: number;
  frequencyHz: number;
  velocity: number;
  confidence: number;
  durationMs?: number;
  drumPiece?: DrumPieceId;
  strumDirection?: 'down' | 'up' | 'unknown';
  inputSource: PlayInputSource;
  /** Optional 12-pitch-class chroma energy vector C..B normalized 0..1 */
  chroma?: number[];
}

export interface ExpectedNote {
  id: string;
  startSec: number;
  endSec: number;
  measure: number;
  beat: number;
  midiNotes: number[];
  label: string;
  chordSymbol?: string;
  hand?: 'left' | 'right' | 'both';
  stringFrets?: Array<{ string: number; fret: number; finger?: number }>;
  drumPieces?: DrumPieceId[];
  strumDirection?: 'down' | 'up';
  technique?: string;
}

export interface NoteFeedback {
  expectedId: string;
  measure: number;
  status: NoteEvaluationStatus;
  timingErrorMs: number;
  pitchErrorCents: number;
  expectedMidi: number[];
  detectedMidi: number[];
  chordSymbol?: string;
  missingIntervalLabels?: string[];
  message: string;
  confidence: number;
  timestampMs: number;
}

export interface PlayGuitarChordShape {
  symbol: string;
  displayName: string;
  rootMidi: number;
  /** 6-element array from low E (string 6, index 0) to high e (string 1, index 5); -1 = muted */
  frets: number[];
  /** Suggested left-hand finger numbers matching frets (0/null = open/muted, 1..4) */
  fingers: Array<number | null>;
  barres: Array<{ fret: number; fromString: number; toString: number }>;
  baseFret: number;
  intervalNotes: Array<{ midi: number; label: string; role: string }>;
}

export interface PlayScoreTrackInfo {
  index: number;
  name: string;
  channel: number;
  isPercussion: boolean;
}

export interface PlayScoreExercise {
  id: string;
  title: string;
  artist: string;
  subtitle: string;
  instrument: PlayInstrumentId;
  origin: PlayScoreOrigin;
  originLabel: string;
  bpm: number;
  timeSignature: string;
  keyLabel: string;
  capoFret?: number;
  tuningMidi: number[];
  strumPattern?: string[];
  alphaTex: string;
  rawScoreBytes?: Uint8Array;
  rawScoreExt?: string;
  expectedEvents: ExpectedNote[];
  durationSec: number;
  measuresCount: number;
  tracks?: PlayScoreTrackInfo[];
  selectedTrackIndex?: number;
  disclaimer: string;
}

export interface PlaySmartLoop {
  id: string;
  label: string;
  startMeasure: number;
  endMeasure: number;
  startSec: number;
  endSec: number;
  recommendedTempoScale: number;
  reason: string;
}

export interface PlaySessionSummary {
  id?: string;
  trackKey: string;
  title: string;
  instrument: PlayInstrumentId;
  mode: PlayModeId;
  inputSource: PlayInputSource;
  scorePct: number;
  pitchAccuracyPct: number;
  rhythmAccuracyPct: number;
  earlyCount: number;
  lateCount: number;
  wrongPitchCount: number;
  missingCount: number;
  uncertainCount: number;
  durationPracticedSec: number;
  tempoScale: number;
  problemMeasures: number[];
  feedbackList?: NoteFeedback[];
  smartLoops: PlaySmartLoop[];
  createdAt: string;
}

export interface PlayCalibrationConfig {
  deviceKey: string;
  inputSource: PlayInputSource;
  noiseFloorDb: number;
  latencyMs: number;
  referenceHz: number;
  updatedAt?: string;
}

export interface PlayDetectedFrame {
  timeSec: number;
  frequencyHz: number;
  midiFloat: number;
  midiRounded: number;
  noteName: string;
  centsOff: number;
  rmsDb: number;
  confidence: number;
  onsetDetected: boolean;
  chordGuess?: string;
  activePitchClasses: number[];
  drumPiece?: DrumPieceId;
}

export interface PlayMilestone {
  id: string;
  title: string;
  description: string;
  unlocked: boolean;
  progressText: string;
}

export interface PlayLiveDiagnosticFeedItem {
  id: string;
  timestampMs: number;
  noteLabel: string;
  frequencyHz: number;
  centsOff: number;
  timingErrorMs: number;
  status: NoteEvaluationStatus;
  hint: string;
}
