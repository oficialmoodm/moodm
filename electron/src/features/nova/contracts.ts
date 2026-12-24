export type NovaPosition =
  | "left"
  | "before-apps"
  | "between-apps"
  | "center"
  | "after-apps"
  | "right"
  | "manual";

export type NovaSize = "compact" | "standard" | "wide";
export const NOVA_WIDTHS: Record<NovaSize, number> = { compact: 194, standard: 348, wide: 398 };
export type NovaTheme = "obsidian" | "pure-black" | "graphite" | "titanium" | "frost";

export interface NovaSettings {
  enabled: boolean;
  position: NovaPosition;
  size: NovaSize;
  theme: NovaTheme;
  solidBackground: boolean;
  shortcut: string;
  autoShowOnPlay: boolean;
  alwaysOnTop: boolean;
  offsetX?: number;
  manualCenter?: number;
  betweenSlot?: number;
}

export interface NovaTrackInfo {
  id: string;
  title: string;
  artist: string;
  album?: string;
  cover?: string | null;
  coverUrl?: string | null;
  durationMs: number;
  isExplicit?: boolean;
}

export interface NovaLyricLine {
  timeMs: number;
  text: string;
  translation?: string;
  pronunciation?: string;
}

export interface NovaHistoryItem {
  id: string;
  title: string;
  artist: string;
  album?: string;
  coverUrl?: string;
  startedAt?: string;
  durationMs?: number;
}

export interface NovaTaskbarItemInfo {
  index: number;
  id: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface NovaTaskbarFreeInterval {
  x: number;
  width: number;
}

export interface NovaTaskbarCollisionInfo {
  hasCollision: boolean;
  adjusted: boolean;
  requestedX: number;
  resolvedX: number;
  requestedWidth: number;
  resolvedWidth: number;
  collidingItems: string[];
}

export interface NovaTaskbarLayout {
  ok: boolean;
  dpiScale?: number;
  alignment?: "left" | "center";
  taskbarMode?: string;
  taskbarRect?: { x: number; y: number; width: number; height: number };
  startRight?: number;
  widgetsRight?: number;
  appsLeft?: number;
  appsRight?: number;
  trayLeft?: number;
  items?: NovaTaskbarItemInfo[];
  systemRects?: Array<{ id?: string; name?: string; x: number; y?: number; width: number; height?: number }>;
  freeIntervals?: NovaTaskbarFreeInterval[];
  collision?: NovaTaskbarCollisionInfo;
  snapshotDataUrl?: string;
  previewBounds?: { x: number; y: number; width: number; height: number };
  screenSize?: { width: number; height: number };
  error?: string;
}

export interface NovaStatePayload {
  status: "idle" | "playing" | "paused" | "buffering";
  track: NovaTrackInfo | null;
  positionMs: number;
  durationMs: number;
  playbackValidUntilMs?: number;
  volume: number;
  volumeControllable?: boolean;
  volumeTarget?: string;
  accentPrimary?: string;
  accentSecondary?: string;
  translationEnabled?: boolean;
  translationSource?: string;
  translationTarget?: string;
  showPronunciation?: boolean;
  isLiked: boolean;
  lyricsLines?: NovaLyricLine[];
  plainLyrics?: string;
  activeLineIndex?: number | null;
  queue?: NovaTrackInfo[];
  history?: NovaHistoryItem[];
  currentIndex?: number;
  shuffle?: boolean;
  repeat?: "off" | "all" | "one";
  undertone?: {
    bpm?: number;
    keyLabel?: string;
    meter?: string;
    activeChord?: string;
    energyPct?: number;
  } | null;
}

export interface NovaAction {
  type:
    | "play"
    | "pause"
    | "togglePlay"
    | "next"
    | "prev"
    | "seek"
    | "like"
    | "volumeUp"
    | "volumeDown"
    | "setVolume"
    | "focusMainWindow"
    | "closeNova"
    | "toggleShuffle"
    | "toggleRepeat"
    | "playTrackIndex"
    | "playTrack"
    | "setLanguagePrefs";
  payload?: any;
}
