export type PulseMoodId =
  | 'melancolia'
  | 'euforia'
  | 'calma'
  | 'tension'
  | 'alegria'
  | 'enfoque';

export interface PulseMoodMeta {
  id: PulseMoodId;
  label: string;
  subtitle: string;
  color: string;
  accentSoft: string;
}

export type PulseScoresMap = Record<PulseMoodId, number>;

export interface PulseTrackClassification {
  trackKey: string;
  title: string;
  artist: string;
  album: string;
  artwork?: string;
  scores: PulseScoresMap;
  dominantMood: PulseMoodId;
  secondaryMoods: PulseMoodId[];
  confidencePct: number;
  sourceMethod: 'undertone-dsp' | 'audio+metadata' | 'metadata' | 'neutral-fallback';
  reasons: string[];
}

export interface PulseMoodMetric {
  id: PulseMoodId;
  label: string;
  subtitle: string;
  color: string;
  rawScore: number; // S_m in [0, 1]
  normalizedPct: number; // Normalized to 100% across categories
  weightedHours: number;
}

export interface PulseDistributionResult {
  periodLabel: string;
  isDemo: boolean;
  isNormalized: boolean;
  totalHours: number;
  weightedMinutes: number;
  trackCount: number;
  confidencePct: number;
  nightRatioPct: number;
  items: PulseMoodMetric[];
  observation: string;
  disclaimer: string;
}

export interface PulseTimelinePoint {
  bucketKey: string;
  label: string;
  totalHours: number;
  nightHours: number;
  dominantMood: PulseMoodId;
  percentages: PulseScoresMap;
}

export type MoodShiftStrategy = 'continuar' | 'transicion';

export interface MoodShiftTrackItem {
  trackKey: string;
  title: string;
  artist: string;
  album: string;
  coverUrl?: string;
  durationMs: number;
  targetMatchPct: number;
  bridgeRole: string;
  dominantMood: PulseMoodId;
  scores: PulseScoresMap;
}

export interface MoodShiftPlaylistResult {
  title: string;
  subtitle: string;
  targetMood: PulseMoodId;
  strategy: MoodShiftStrategy;
  tracks: MoodShiftTrackItem[];
}

export interface PulseReplayChapter {
  id: string;
  title: string;
  kicker: string;
  summary: string;
  moodId: PulseMoodId;
  statLabel: string;
}

export interface PulseJournalEntry {
  id: string;
  createdAt: string;
  declaredMood: string;
  note: string;
  musicSummary: string;
}

export interface PulseSettingsState {
  enabled: boolean;
  publicPortrait: boolean;
  ollamaModel: string;
}

export interface PulseUndertoneHint {
  bpm?: number;
  keyLabel?: string;
  mode?: 'Mayor' | 'menor';
  energyPct?: number;
  dynamicRangeDb?: number;
  spectralCentroidHz?: number;
  brightnessPct?: number;
}
