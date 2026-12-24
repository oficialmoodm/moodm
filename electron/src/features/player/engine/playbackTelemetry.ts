import {
  api,
  type PlaybackContext,
  type RecordPlaybackEventRequest,
} from "@/shared/api";
import { log } from "@/shared/utils/logger";
import type { Track } from "@/shared/types";

export function shuffleArray<T>(array: T[]): T[] {
  const result = [...array];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function restoreOriginalRelativeOrder<T>(currentUpcoming: T[], referenceList: T[]): T[] {
  if (referenceList.length === 0) return currentUpcoming;
  const originalPosMap = new Map<unknown, number>();
  referenceList.forEach((item: unknown, idx) => {
    const key = (item as { id?: string })?.id ?? item;
    if (!originalPosMap.has(key)) {
      originalPosMap.set(key, idx);
    }
  });

  return [...currentUpcoming].sort((a: unknown, b: unknown) => {
    const keyA = (a as { id?: string })?.id ?? a;
    const keyB = (b as { id?: string })?.id ?? b;
    const posA = originalPosMap.has(keyA) ? originalPosMap.get(keyA)! : Number.MAX_SAFE_INTEGER;
    const posB = originalPosMap.has(keyB) ? originalPosMap.get(keyB)! : Number.MAX_SAFE_INTEGER;
    return posA - posB;
  });
}

export function parsePlaybackContext(context: string | null): PlaybackContext | undefined {
  if (!context) return undefined;
  if (context.includes(":")) {
    const [type, ...rest] = context.split(":");
    return { type, id: rest.join(":") };
  }
  return { type: context };
}

export function newRadioWaveId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `wave-${Date.now().toString(36)}-${Math.floor(Math.random() * 0xffffffff).toString(36)}`;
}

export class PlaybackTelemetryTracker {
  private activeTrackId: string | null = null;
  private playbackSessionId = "";
  private listeningSessionId = "";
  private lastActivityTime = 0;
  private trackDurationMs = 0;
  private playedDurationMs = 0;
  private lastTickTime: number | null = null;
  private completed = false;
  private loopCount = 0;
  private hasSeekBackward = false;
  private context?: PlaybackContext;
  private readonly SESSION_TIMEOUT_MS = 30 * 60 * 1000;

  private getOrCreateListeningSession(): string {
    const now = Date.now();
    if (!this.listeningSessionId || now - this.lastActivityTime > this.SESSION_TIMEOUT_MS) {
      this.listeningSessionId =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `ls_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    }
    this.lastActivityTime = now;
    return this.listeningSessionId;
  }

  private generatePlaybackSessionId(): string {
    return typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `ps_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  }

  public startTrack(track: Track, contextStr: string | null) {
    this.flushCurrentTrack();
    this.playbackSessionId = this.generatePlaybackSessionId();
    this.activeTrackId = track.id;
    this.trackDurationMs = track.durationMs ?? 0;
    this.playedDurationMs = 0;
    this.lastTickTime = null;
    this.completed = false;
    this.loopCount = 0;
    this.hasSeekBackward = false;
    this.context = parsePlaybackContext(contextStr);
    this.getOrCreateListeningSession();
  }

  public onPlaying() {
    const now = Date.now();
    this.lastTickTime = now;
    this.lastActivityTime = now;
  }

  public onPausedOrStopped() {
    const now = Date.now();
    this.lastActivityTime = now;
    if (this.lastTickTime !== null) {
      const delta = now - this.lastTickTime;
      if (delta > 0 && delta < 10000) {
        this.playedDurationMs += delta;
      }
      this.lastTickTime = null;
    }
  }

  public onTick(isPlaying: boolean) {
    if (!this.activeTrackId) return;
    const now = Date.now();
    this.lastActivityTime = now;

    if (isPlaying) {
      if (this.lastTickTime !== null) {
        const delta = now - this.lastTickTime;
        if (delta > 0 && delta < 5000) {
          this.playedDurationMs += delta;
        }
      }
      this.lastTickTime = now;
    } else {
      this.lastTickTime = null;
    }
  }

  public recordSeekBackward() {
    this.hasSeekBackward = true;
    this.lastActivityTime = Date.now();
  }

  public onTrackCompleted(isRepeatOne = false) {
    if (!this.activeTrackId) return;
    this.onPausedOrStopped();
    this.completed = true;
    if (isRepeatOne) {
      this.loopCount += 1;
    }
  }

  public flushCurrentTrack() {
    if (!this.activeTrackId) return;
    this.onPausedOrStopped();

    const durationMs = this.trackDurationMs > 0 ? this.trackDurationMs : this.playedDurationMs;
    const rawRate = durationMs > 0 ? this.playedDurationMs / durationMs : this.completed ? 1.0 : 0.0;
    const completionRate = Math.min(1.0, Math.max(0.0, rawRate));
    const isSkipped = !this.completed && this.playedDurationMs < 30000;

    if (this.playedDurationMs >= 3000 || this.completed) {
      this.sendEvent({
        playbackSessionId: this.playbackSessionId,
        listeningSessionId: this.getOrCreateListeningSession(),
        trackId: this.activeTrackId,
        playedDurationMs: Math.round(this.playedDurationMs),
        trackDurationMs: this.trackDurationMs > 0 ? this.trackDurationMs : undefined,
        completionRate: Number(completionRate.toFixed(4)),
        completed: this.completed,
        skipped: isSkipped,
        loopCount: this.loopCount,
        hasSeekBackward: this.hasSeekBackward,
        context: this.context,
      });
    }

    this.activeTrackId = null;
    this.playbackSessionId = "";
    this.lastTickTime = null;
    this.playedDurationMs = 0;
    this.completed = false;
    this.loopCount = 0;
    this.hasSeekBackward = false;
  }

  private sendEvent(payload: RecordPlaybackEventRequest) {
    void api.recordPlaybackEvent(payload).catch((err) => {
      log(
        "yellow",
        "telemetry",
        `playback event report failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    });
  }
}
