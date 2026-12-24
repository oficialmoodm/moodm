/**
 * Single shared LyricsClock singleton for Moodm.
 *
 * Unifies playback timing across SyncedLyricsView (Apple Sync), classic
 * useLyricsAnimator, InlineLyrics, and RightDrawer so every surface reads from
 * the exact same PLL/Kalman PlaybackClock with real output latency (up to 400 ms)
 * and SMTC transport latency compensation.
 */

import {
  PlaybackClock,
  observeAudioElement,
  readLiveAudioPipelineDelayMs,
  type AudioLike,
  type ClockSnapshot,
  type ObserveResult,
} from "./playbackClock";

export const MAX_AUTO_OUTPUT_LATENCY_MS = 400;

interface MoodmAudioGlobals {
  __moodm_audio?: HTMLAudioElement;
  __moodm_audio_context?: AudioContext;
}

export function getLiveMoodmAudioElement(): HTMLAudioElement | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as MoodmAudioGlobals;
  if (win.__moodm_audio) return win.__moodm_audio;
  if (typeof document !== "undefined") {
    return document.getElementById("moodm-audio") as HTMLAudioElement | null;
  }
  return null;
}

export function getLiveMoodmAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  return (window as unknown as MoodmAudioGlobals).__moodm_audio_context ?? null;
}

type SeekListener = (positionMs: number) => void;

export class SharedLyricsClock {
  readonly clock: PlaybackClock;
  private seekListeners = new Set<SeekListener>();
  private lastAudioSampleAt = -Infinity;
  private lastLatencyReadAt = -Infinity;
  private cachedAutoLatencyMs = 0;
  private activeSource: "audio" | "smtc" = "smtc";

  constructor() {
    this.clock = new PlaybackClock();
  }

  getSource(): "audio" | "smtc" {
    return this.activeSource;
  }

  setSource(source: "audio" | "smtc"): void {
    if (this.activeSource !== source) {
      this.activeSource = source;
      this.lastAudioSampleAt = -Infinity;
      this.clock.reset();
      // Las latencias de la fuente anterior no aplican a la nueva
      this.lastLatencyReadAt = -Infinity;
      this.cachedAutoLatencyMs = 0;
      this.clock.setAutoLatencyMs(0);
      this.clock.setTransportLatencyMs(0);
      this.clock.setExpectedRate(1);
    }
  }

  syncAutoLatency(audioCtx?: AudioContext | null, at: number = performance.now()): number {
    if (!audioCtx) {
      this.cachedAutoLatencyMs = 0;
      this.clock.setAutoLatencyMs(0);
      return 0;
    }
    // Re-read audio pipeline latency at most every 500 ms to avoid extra AudioContext calls per frame
    if (at - this.lastLatencyReadAt >= 500 || this.lastLatencyReadAt === -Infinity) {
      this.lastLatencyReadAt = at;
      const raw = readLiveAudioPipelineDelayMs(audioCtx);
      this.cachedAutoLatencyMs = Math.min(MAX_AUTO_OUTPUT_LATENCY_MS, Math.max(0, raw));
    }
    this.clock.setAutoLatencyMs(this.cachedAutoLatencyMs);
    return this.cachedAutoLatencyMs;
  }

  setManualLatencyMs(ms: number): void {
    this.clock.setManualLatencyMs(ms);
  }

  setTransportLatencyMs(ms: number): void {
    this.clock.setTransportLatencyMs(ms);
  }

  setExpectedRate(rate: number): void {
    if (Number.isFinite(rate) && rate > 0) {
      this.clock.setExpectedRate(rate);
    }
  }

  setVocalOffsetMs(ms: number): void {
    this.clock.setVocalOffsetMs(ms);
  }

  setLimitVocalWhenCalibrated(limit: boolean): void {
    this.clock.setLimitVocalWhenCalibrated(limit);
  }

  /**
   * Feeds the live <audio> element into the shared PLL clock (deduped within 4 ms
   * so multiple views reading in the same animation frame share one sample).
   */
  observeAudio(
    audio: AudioLike,
    at: number = performance.now(),
    offsetMs: number = 0,
    audioCtx?: AudioContext | null,
  ): ObserveResult {
    this.activeSource = "audio";
    this.clock.setTransportLatencyMs(0);
    this.syncAutoLatency(audioCtx ?? getLiveMoodmAudioContext(), at);

    if (at - this.lastAudioSampleAt < 4) {
      return "filtered";
    }
    this.lastAudioSampleAt = at;
    return observeAudioElement(audio, this.clock, at, offsetMs);
  }

  /**
   * Feeds an SMTC / external timeline sample into the shared Kalman clock.
   */
  observeSmtc(sample: {
    positionMs: number;
    atMonoMs?: number;
    transportDelayMs?: number;
    playing: boolean;
  }): ObserveResult {
    this.activeSource = "smtc";
    if (sample.transportDelayMs !== undefined) {
      this.clock.setTransportLatencyMs(sample.transportDelayMs);
    }
    const at =
      typeof sample.atMonoMs === "number" && Number.isFinite(sample.atMonoMs)
        ? sample.atMonoMs
        : performance.now();
    return this.clock.observe({
      positionMs: Math.max(0, sample.positionMs),
      at,
      playing: sample.playing,
      source: "smtc",
    });
  }

  /**
   * Immediate seek / pause re-sync: re-anchors the clock and notifies all
   * subscribers so paused views update immediately without waiting for play().
   */
  notifySeek(positionMs: number, playing: boolean, at: number = performance.now()): void {
    const pos = Math.max(0, Number.isFinite(positionMs) ? positionMs : 0);
    this.lastAudioSampleAt = -Infinity;
    this.clock.observe({
      positionMs: pos,
      at,
      playing,
      source: this.activeSource,
    });
    for (const listener of this.seekListeners) {
      try {
        listener(pos);
      } catch {}
    }
  }

  subscribeSeek(listener: SeekListener): () => void {
    this.seekListeners.add(listener);
    return () => {
      this.seekListeners.delete(listener);
    };
  }

  /**
   * Reads the unified PLL clock position in milliseconds.
   * When `useLocalAudio` is true and an active <audio> element exists, samples it once per frame.
   */
  nowMs(options?: { useLocalAudio?: boolean; offsetMs?: number; at?: number }): number {
    const at = options?.at ?? performance.now();
    if (options?.useLocalAudio) {
      const audio = getLiveMoodmAudioElement();
      if (audio && Number.isFinite(audio.currentTime) && (audio.currentTime > 0 || !audio.paused)) {
        this.observeAudio(audio, at, options.offsetMs ?? 0);
      }
    }
    return this.clock.now(at);
  }

  nowSec(options?: { useLocalAudio?: boolean; offsetMs?: number; at?: number }): number {
    return this.nowMs(options) / 1000;
  }

  snapshot(at: number = performance.now()): ClockSnapshot {
    return this.clock.snapshot(at);
  }

  reset(): void {
    this.lastAudioSampleAt = -Infinity;
    this.lastLatencyReadAt = -Infinity;
    this.cachedAutoLatencyMs = 0;
    this.clock.reset();
  }
}

export const sharedLyricsClock = new SharedLyricsClock();
