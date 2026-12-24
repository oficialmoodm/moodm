import { create } from "zustand";
import { persist, createJSONStorage, type PersistStorage, type StorageValue } from "zustand/middleware";
import type { Track } from "@/shared/types";
import { debouncedStorage } from "@/shared/utils/storage";

export { debouncedStorage };

export type RepeatMode = "off" | "all" | "one";
export type PlayerStatus = "idle" | "loading" | "playing" | "paused" | "error";
export type MiniPlayerStyle = "default" | "rounded";
export type AudioQuality = "low" | "standard" | "high" | "lossless";
export type TrackDoubleClickBehavior = "play" | "queue";
export type DefaultPlaybackContext = "resume" | "empty";
export type AccentVariant =
  | "default"
  | "spotify"
  | "discord"
  | "telegram"
  | "aurora"
  | "sunset"
  | "midnight"
  | "forest"
  | "berry"
  | "carbon"
  | "pixel"
  | "scanlines"
  | "vhs";

export interface TransportState {
  status: PlayerStatus;
  playbackMode: "hls" | "mp3" | null;
  error: string | null;
}

export interface TimelineState {
  positionMs: number;
  durationMs: number;
}

export interface QueueState {
  queue: Track[];
  currentIndex: number;
  currentTrack: Track | null;
  playbackContext: string | null;
  playbackContextCover: string | null;
}

export interface SessionState {
  volume: number;
  repeat: RepeatMode;
  shuffle: boolean;
  audioQuality: AudioQuality;
  miniPlayerStyle: MiniPlayerStyle;
  accentVariant: AccentVariant;
  pauseOnDeviceChange: boolean;
  autoplaySimilar: boolean;
  trackDoubleClickBehavior: TrackDoubleClickBehavior;
  defaultPlaybackContext: DefaultPlaybackContext;
  fullscreen: boolean;
  playbackRate: number;
  pitchSemitones: number;
  isPitchLinked: boolean;
  keepSpeedAcrossTracks: boolean;
  isReverbEnabled: boolean;
  reverbLevel: number;
}

export type PlayerState = TransportState &
  TimelineState &
  QueueState &
  SessionState;

export type PlayerCommand =
  | {
      type: "PLAY_REQUESTED";
      track: Track;
      queue?: Track[];
      context?: string | null;
      contextCover?: string | null;
    }
  | { type: "PAUSE_REQUESTED" }
  | { type: "RESUME_REQUESTED" }
  | { type: "STOP_REQUESTED" }
  | { type: "SEEK_COMMITTED"; positionMs: number }
  | { type: "SKIP_NEXT"; isAutoEnd?: boolean }
  | { type: "SKIP_PREVIOUS" }
  | { type: "SET_VOLUME"; volume: number }
  | { type: "SET_PLAYBACK_RATE"; rate: number }
  | { type: "SET_PITCH_SEMITONES"; semitones: number }
  | { type: "SET_REVERB_ENABLED"; enabled: boolean }
  | { type: "SET_REVERB_LEVEL"; level: number }
  | { type: "TOGGLE_PLAY_PAUSE" };

export interface PlayerStore extends PlayerState {
  dispatch: (command: PlayerCommand) => void;
  setStatus: (status: PlayerStatus, error?: string | null) => void;
  setPosition: (positionMs: number) => void;
  setDuration: (durationMs: number) => void;
  setPlaybackMode: (mode: "hls" | "mp3" | null) => void;
  setRepeat: (mode: RepeatMode) => void;
  setShuffle: (shuffle: boolean) => void;
  setVolume: (volume: number) => void;
  setCurrentTrack: (track: Track | null, index: number) => void;
  setQueue: (queue: Track[]) => void;
  setPlaybackContext: (context: string | null) => void;
  setPlaybackContextCover: (cover: string | null) => void;
  setAudioQuality: (quality: AudioQuality) => void;
  setMiniPlayerStyle: (style: MiniPlayerStyle) => void;
  setAccentVariant: (variant: AccentVariant) => void;
  setPauseOnDeviceChange: (value: boolean) => void;
  setAutoplaySimilar: (value: boolean) => void;
  setTrackDoubleClickBehavior: (value: TrackDoubleClickBehavior) => void;
  setDefaultPlaybackContext: (value: DefaultPlaybackContext) => void;
  setFullscreen: (value: boolean) => void;
  setPlaybackRate: (rate: number) => void;
  setPitchSemitones: (semitones: number) => void;
  setIsPitchLinked: (linked: boolean) => void;
  setKeepSpeedAcrossTracks: (keep: boolean) => void;
  setIsReverbEnabled: (enabled: boolean) => void;
  setReverbLevel: (level: number) => void;
  resetSpeedAndPitch: () => void;
  clearQueue: () => void;
  stopPlayer: () => void;
}

const PLAYER_SESSION_STORAGE_KEY = "moodm_player_session_v2";
const POSITION_PERSIST_INTERVAL_MS = 20_000;

type PersistedPlayerSlice = {
  queue?: Track[];
  currentIndex?: number;
  currentTrack?: Track | null;
  playbackContext?: string | null;
  playbackContextCover?: string | null;
  playbackMode?: "hls" | "mp3" | null;
  positionMs?: number;
  durationMs?: number;
  repeat: RepeatMode;
  shuffle: boolean;
  volume: number;
  audioQuality: AudioQuality;
  miniPlayerStyle: MiniPlayerStyle;
  accentVariant: AccentVariant;
  pauseOnDeviceChange: boolean;
  autoplaySimilar: boolean;
  trackDoubleClickBehavior: TrackDoubleClickBehavior;
  defaultPlaybackContext: DefaultPlaybackContext;
  playbackRate: number;
  pitchSemitones: number;
  isPitchLinked: boolean;
  keepSpeedAcrossTracks: boolean;
  isReverbEnabled: boolean;
  reverbLevel: number;
};

let checkpointedPositionMs = 0;
let lastPositionCheckpointAt = 0;
let lastSeenPositionMs = 0;
let lastPersistedSlice: PersistedPlayerSlice | null = null;

function slicesShallowEqual(a: PersistedPlayerSlice, b: PersistedPlayerSlice): boolean {
  return (
    a.queue === b.queue &&
    a.currentIndex === b.currentIndex &&
    a.currentTrack === b.currentTrack &&
    a.playbackContext === b.playbackContext &&
    a.playbackContextCover === b.playbackContextCover &&
    a.playbackMode === b.playbackMode &&
    a.positionMs === b.positionMs &&
    a.durationMs === b.durationMs &&
    a.repeat === b.repeat &&
    a.shuffle === b.shuffle &&
    a.volume === b.volume &&
    a.audioQuality === b.audioQuality &&
    a.miniPlayerStyle === b.miniPlayerStyle &&
    a.accentVariant === b.accentVariant &&
    a.pauseOnDeviceChange === b.pauseOnDeviceChange &&
    a.autoplaySimilar === b.autoplaySimilar &&
    a.trackDoubleClickBehavior === b.trackDoubleClickBehavior &&
    a.defaultPlaybackContext === b.defaultPlaybackContext &&
    a.playbackRate === b.playbackRate &&
    a.pitchSemitones === b.pitchSemitones &&
    a.isPitchLinked === b.isPitchLinked &&
    a.keepSpeedAcrossTracks === b.keepSpeedAcrossTracks &&
    a.isReverbEnabled === b.isReverbEnabled &&
    a.reverbLevel === b.reverbLevel
  );
}

function partializePlayerState(state: PlayerStore): PersistedPlayerSlice {
  return {
    ...(state.defaultPlaybackContext === "resume"
      ? {
          queue: state.queue,
          currentIndex: state.currentIndex,
          currentTrack: state.currentTrack,
          playbackContext: state.playbackContext,
          playbackContextCover: state.playbackContextCover,
          playbackMode: state.playbackMode,
          positionMs: checkpointedPositionMs,
          durationMs: state.durationMs,
        }
      : {}),
    repeat: state.repeat,
    shuffle: state.shuffle,
    volume: state.volume,
    audioQuality: state.audioQuality,
    miniPlayerStyle: state.miniPlayerStyle,
    accentVariant: state.accentVariant,
    pauseOnDeviceChange: state.pauseOnDeviceChange,
    autoplaySimilar: state.autoplaySimilar,
    trackDoubleClickBehavior: state.trackDoubleClickBehavior,
    defaultPlaybackContext: state.defaultPlaybackContext,
    playbackRate: state.playbackRate,
    pitchSemitones: state.pitchSemitones,
    isPitchLinked: state.isPitchLinked,
    keepSpeedAcrossTracks: state.keepSpeedAcrossTracks,
    isReverbEnabled: state.isReverbEnabled,
    reverbLevel: state.reverbLevel,
  };
}

const baseJsonStorage = createJSONStorage<PersistedPlayerSlice>(() => debouncedStorage);

const playerSessionStorage: PersistStorage<PersistedPlayerSlice> = {
  getItem: (name) => baseJsonStorage?.getItem(name) ?? null,
  setItem: (name, value: StorageValue<PersistedPlayerSlice>) => {
    if (lastPersistedSlice && slicesShallowEqual(lastPersistedSlice, value.state)) {
      return;
    }
    lastPersistedSlice = value.state;
    return baseJsonStorage?.setItem(name, value);
  },
  removeItem: (name) => {
    lastPersistedSlice = null;
    return baseJsonStorage?.removeItem(name);
  },
};

export const usePlayerStore = create<PlayerStore>()(
  persist(
    (set, get) => ({
      // TransportSlice
      status: "idle",
      playbackMode: null,
      error: null,

      // TimelineSlice
      positionMs: 0,
      durationMs: 0,

      // QueueSlice
      queue: [],
      currentIndex: -1,
      currentTrack: null,
      playbackContext: null,
      playbackContextCover: null,

      // SessionSlice
      volume: 1,
      repeat: "off",
      shuffle: false,
      audioQuality: "high",
      miniPlayerStyle: "default",
      accentVariant: "default",
      pauseOnDeviceChange: false,
      autoplaySimilar: true,
      trackDoubleClickBehavior: "play",
      defaultPlaybackContext: "resume",
      fullscreen: false,
      playbackRate: 1,
      pitchSemitones: 0,
      isPitchLinked: true,
      keepSpeedAcrossTracks: true,
      isReverbEnabled: false,
      reverbLevel: 0.35,

      dispatch: () => {
        // Implementation injected by PlayerEngine
      },

      setStatus: (status, error = null) => {
        if (status !== "playing") {
          checkpointedPositionMs = get().positionMs;
          lastPositionCheckpointAt = Date.now();
        }
        set({ status, error });
      },
      setPosition: (positionMs) => {
        const state = get();
        const now = Date.now();
        const isJump = Math.abs(positionMs - lastSeenPositionMs) > 2500;
        const isPeriodicDue = now - lastPositionCheckpointAt >= POSITION_PERSIST_INTERVAL_MS;
        lastSeenPositionMs = positionMs;
        if (state.status !== "playing" || isJump || isPeriodicDue) {
          checkpointedPositionMs = positionMs;
          lastPositionCheckpointAt = now;
        }
        set({ positionMs });
      },
      setDuration: (durationMs) => set({ durationMs }),
      setPlaybackMode: (playbackMode) => set({ playbackMode }),
      setRepeat: (repeat) => set({ repeat }),
      setShuffle: (shuffle) => set({ shuffle }),
      setVolume: (volume) => set({ volume }),
      setCurrentTrack: (currentTrack, currentIndex) => {
        const prev = get().currentTrack;
        const isDifferent = prev?.id !== currentTrack?.id;
        if (isDifferent) {
          checkpointedPositionMs = 0;
          lastSeenPositionMs = 0;
          lastPositionCheckpointAt = Date.now();
        }
        set({
          currentTrack,
          currentIndex,
          ...(isDifferent ? { positionMs: 0 } : {}),
        });
      },
      setQueue: (queue) => set({ queue }),
      setPlaybackContext: (playbackContext) => set({ playbackContext }),
      setPlaybackContextCover: (playbackContextCover) =>
        set({ playbackContextCover }),
      setAudioQuality: (audioQuality) => set({ audioQuality }),
      setMiniPlayerStyle: (miniPlayerStyle: MiniPlayerStyle) =>
        set({ miniPlayerStyle }),
      setAccentVariant: (accentVariant: AccentVariant) =>
        set({ accentVariant }),
      setPauseOnDeviceChange: (pauseOnDeviceChange: boolean) =>
        set({ pauseOnDeviceChange }),
      setAutoplaySimilar: (autoplaySimilar: boolean) =>
        set({ autoplaySimilar }),
      setTrackDoubleClickBehavior: (trackDoubleClickBehavior: TrackDoubleClickBehavior) =>
        set({ trackDoubleClickBehavior }),
      setDefaultPlaybackContext: (defaultPlaybackContext: DefaultPlaybackContext) =>
        set({ defaultPlaybackContext }),
      setFullscreen: (fullscreen: boolean) => {
        if (get().fullscreen === fullscreen) return;
        set({ fullscreen });
      },
      setPlaybackRate: (playbackRate: number) => set({ playbackRate }),
      setPitchSemitones: (pitchSemitones: number) => set({ pitchSemitones }),
      setIsPitchLinked: (isPitchLinked: boolean) => set({ isPitchLinked }),
      setKeepSpeedAcrossTracks: (keepSpeedAcrossTracks: boolean) =>
        set({ keepSpeedAcrossTracks }),
      setIsReverbEnabled: (isReverbEnabled: boolean) => set({ isReverbEnabled }),
      setReverbLevel: (reverbLevel: number) =>
        set({ reverbLevel: Math.max(0, Math.min(1, reverbLevel)) }),
      resetSpeedAndPitch: () => set({ playbackRate: 1, pitchSemitones: 0 }),
      clearQueue: () => {
        const state = get();
        if (state.currentTrack) {
          set({
            queue: [state.currentTrack],
            currentIndex: 0,
            playbackContext: null,
            playbackContextCover: null,
          });
        } else {
          checkpointedPositionMs = 0;
          lastSeenPositionMs = 0;
          set({
            queue: [],
            currentIndex: -1,
            currentTrack: null,
            playbackContext: null,
            playbackContextCover: null,
            fullscreen: false,
          });
        }
      },
      stopPlayer: () => {
        checkpointedPositionMs = 0;
        lastSeenPositionMs = 0;
        lastPositionCheckpointAt = Date.now();
        set({
          status: "idle",
          currentTrack: null,
          currentIndex: -1,
          positionMs: 0,
          durationMs: 0,
          playbackMode: null,
          error: null,
          fullscreen: false,
        });
      },
    }),
    {
      name: PLAYER_SESSION_STORAGE_KEY,
      storage: playerSessionStorage,
      onRehydrateStorage: () => (state) => {
        // After hydration, if a track was saved, restore as paused so the UI
        // shows the track and position without auto-playing.
        if (state?.currentTrack) {
          state.status = "paused";
        }
        checkpointedPositionMs = state?.positionMs ?? 0;
        lastSeenPositionMs = checkpointedPositionMs;
        lastPositionCheckpointAt = Date.now();
        // Guard against a persisted accent variant that no longer exists.
        const validVariants: AccentVariant[] = [
          "default",
          "spotify",
          "discord",
          "telegram",
          "aurora",
          "sunset",
          "midnight",
          "forest",
          "berry",
          "carbon",
          "pixel",
          "scanlines",
          "vhs",
        ];
        if (state && !validVariants.includes(state.accentVariant)) {
          state.accentVariant = "default";
        }
        if (state) {
          if (typeof state.playbackRate !== "number" || isNaN(state.playbackRate)) {
            state.playbackRate = 1;
          }
          if (typeof state.pitchSemitones !== "number" || isNaN(state.pitchSemitones)) {
            state.pitchSemitones = 0;
          }
          if (typeof state.isPitchLinked !== "boolean") {
            state.isPitchLinked = true;
          }
          if (typeof state.keepSpeedAcrossTracks !== "boolean") {
            state.keepSpeedAcrossTracks = true;
          }
          if (typeof state.isReverbEnabled !== "boolean") {
            state.isReverbEnabled = false;
          }
          if (typeof state.reverbLevel !== "number" || isNaN(state.reverbLevel)) {
            state.reverbLevel = 0.35;
          }
        }
      },
      partialize: partializePlayerState,
    },
  ),
);

function flushCurrentPlaybackPosition() {
  const s = usePlayerStore.getState();
  if (s.defaultPlaybackContext !== "resume" || !s.currentTrack) return;
  if (s.positionMs !== checkpointedPositionMs) {
    checkpointedPositionMs = s.positionMs;
    lastPositionCheckpointAt = Date.now();
    playerSessionStorage.setItem(PLAYER_SESSION_STORAGE_KEY, {
      state: partializePlayerState(s),
      version: 0,
    });
  }
  debouncedStorage.flush();
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", flushCurrentPlaybackPosition);
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") {
        flushCurrentPlaybackPosition();
      }
    });
  }
}
