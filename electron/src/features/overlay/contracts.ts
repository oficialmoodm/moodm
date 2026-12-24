export type OverlayPosition = "top-left" | "top-center" | "top-right";

export type OverlayWidgetStyle =
  | "moodm-archive"
  | "original"
  | "capsule-base"
  | "capsule-mini"
  | "capsule-wave"
  | "capsule-controls"
  | "window-mini"
  | "window-expanded";

export type OverlayWidgetTheme = "dark" | "light";

export interface OverlaySettings {
  enabled: boolean;
  position: OverlayPosition;
  shortcut: string;
  autoShowOnMinimize: boolean;
  alwaysOnTop: boolean;
  widgetStyle?: OverlayWidgetStyle;
  widgetTheme?: OverlayWidgetTheme;
}

export interface OverlayTrackInfo {
  id?: string;
  title: string;
  artist: string;
  album?: string;
  cover?: string | null;
  coverUrl?: string;
  durationMs?: number;
}

export interface OverlayLyricLine {
  timeMs: number;
  text: string;
  translation?: string;
  pronunciation?: string;
}

export interface OverlayStatePayload {
  status: "playing" | "paused" | "loading" | "buffering" | "idle" | "error";
  track: OverlayTrackInfo | null;
  positionMs: number;
  playbackValidUntilMs?: number;
  durationMs: number;
  volume: number;
  /** True when active audio stream (Moodm or external Windows app via WASAPI) can be adjusted. */
  volumeControllable?: boolean;
  volumeTarget?: string;
  accentPrimary?: string;
  accentSecondary?: string;
  translationEnabled?: boolean;
  translationSource?: string;
  translationTarget?: string;
  showPronunciation?: boolean;
  isLiked: boolean;
  lyricsLines?: OverlayLyricLine[];
  plainLyrics?: string;
  activeLineIndex?: number | null;
  queue?: OverlayTrackInfo[];
  history?: any[];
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

export interface OverlayAction {
  type:
    | "togglePlay"
    | "play"
    | "pause"
    | "next"
    | "prev"
    | "seek"
    | "like"
    | "volumeUp"
    | "volumeDown"
    | "setVolume"
    | "focusMainWindow"
    | "closeOverlay"
    | "toggleShuffle"
    | "toggleRepeat"
    | "playTrackIndex"
    | "playTrack";
  payload?: any;
}
