export type LyricsSyncType = "none" | "line" | "word";

export interface LyricWord {
  text: string;
  startMs: number;
  endMs: number;
}

export interface LyricLine {
  id: string;
  startMs: number;
  endMs: number;
  text: string;
  words?: LyricWord[];
}

export interface LyricsDocument {
  trackId: string;
  title: string;
  artist: string;
  album?: string;
  durationMs: number;
  language?: string;
  source: string;
  syncType: LyricsSyncType;
  instrumental?: boolean;
  plainText?: string;
  lines: LyricLine[];
}

export interface PlaybackState {
  status: "playing" | "paused" | "stopped";
  positionMs: number;
  durationMs: number;
  baseClock: number; // timestamp from performance.now() when positionMs was set
  offsetMs: number;  // user calibration offset
}

export interface LyricsSyncPosition {
  lineIndex: number;
  wordIndex: number;
  effectivePositionMs: number;
}
