import {
  usePlayerStore,
  type PlayerCommand,
  type PlayerStatus,
  type RepeatMode,
  type PlayerState,
} from "../store/playerStore";
import { playerRuntime } from "./playerRuntime";
import { pitchShifter } from "./pitchShifter";
import {
  api,
  type ApiRadioTrack,
  type LyricsCandidate,
  type LyricsSyncLevel,
  type PlaybackContext,
  type RecordPlaybackEventRequest,
} from "@/shared/api";
import { toClientTrack } from "@/shared/api/track";
import { log } from "@/shared/utils/logger";
import {
  parseRawLyrics,
  useLyricsStore,
  lyricsCache,
  shouldCacheLyricsCandidate,
  compareLyricsCandidates,
  isBetterLyricsCandidate,
  selectOptimalLyricsProvider,
  type CachedLyricsItem,
} from "@/features/lyrics";
import { preloadCoverArt } from "@/features/covers";
import { fetchLyricsUnified, getCachedLyricsEntry, setActiveLyricsTrackContext } from "@/features/lyrics/lyricsService";
import { moodmDb, type CachedLyricsRecord } from "@/shared/storage";
import { showToast } from "@/shared/ui";
import { createTranslatorSync, getStoredLocale } from "@/languages";
import type { Track } from "@/shared/types";

const MAX_CONSECUTIVE_AUTO_SKIPS = 3;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export { usePlayerStore, type PlayerStatus, type RepeatMode, type PlayerState };

import { shuffleArray, restoreOriginalRelativeOrder, newRadioWaveId, PlaybackTelemetryTracker } from "./playbackTelemetry";

class PlayerEngine {
  private sessionId = 0;
  private lyricsLoadToken = 0;
  private lyricsAbort: AbortController | null = null;
  private currentLyricsTrackId: string | null = null;
  private masterPlaylist: Track[] = [];
  private originalUpcomingQueue: Track[] = [];
  private telemetry = new PlaybackTelemetryTracker();
  private radioAppendTimeout: ReturnType<typeof setTimeout> | null = null;
  private radioWaveId: string | null = null;
  private consecutiveAutoSkips = 0;
  private lastPreloadKey: string | null = null;
  private lastLyricsPreloadKey: string | null = null;
  private inFlightLyricsPrefetches = new Map<string, Promise<void>>();

  constructor() {
    usePlayerStore.setState({
      dispatch: this.dispatch.bind(this),
    });

    if (playerRuntime) {
      playerRuntime.onEnded = () => {
        const isRepeatOne = usePlayerStore.getState().repeat === "one";
        this.telemetry.onTrackCompleted(isRepeatOne);
      };
      playerRuntime.onError = (info) => this.handlePlaybackError(info);
    }

    if (typeof window !== "undefined") {
      const g = window as any;
      if (g.__playerEngineUnsub) {
        g.__playerEngineUnsub();
      }

      window.addEventListener("beforeunload", () => {
        this.telemetry.flushCurrentTrack();
      });

      let prevTrackId: string | null =
        usePlayerStore.getState().currentTrack?.id || null;
      let prevStatus: string = "idle";
      let newTrack = false;
      const unsub = usePlayerStore.subscribe((state) => {
        const trackId = state.currentTrack?.id || null;
        if (trackId !== prevTrackId) {
          prevTrackId = trackId;
          newTrack = true;
          this.lastPreloadKey = null;
          this.lastLyricsPreloadKey = null;
          if (state.currentTrack) {
            this.telemetry.startTrack(state.currentTrack, state.playbackContext);
          } else {
            this.telemetry.flushCurrentTrack();
          }
          void this.fetchLyricsForTrack(state.currentTrack);
          this.preloadNextTrack(state);
        }

        if (state.status === "playing") {
          this.telemetry.onTick(true);
          const totalMs = state.durationMs || state.currentTrack?.durationMs || 0;
          if (state.currentTrack && totalMs > 0 && state.positionMs / totalMs >= 0.7) {
            this.preloadNextTrackLyrics(state);
          }
        } else {
          this.telemetry.onTick(false);
        }

        if (state.status !== prevStatus || newTrack) {
          if (state.status === "playing") {
            this.telemetry.onPlaying();
            this.consecutiveAutoSkips = 0;
          } else if (state.status === "paused" || state.status === "idle") {
            this.telemetry.onPausedOrStopped();
          }
          prevStatus = state.status;
          void this.syncDiscordPresence(state, newTrack);
          newTrack = false;
        }
      });

      g.__playerEngineUnsub = unsub;

      const restoreLyricsForHydratedTrack = () => {
        const state = usePlayerStore.getState();
        const restoredTrack = state.currentTrack;
        if (restoredTrack) {
          prevTrackId = restoredTrack.id;
          void this.fetchLyricsForTrack(restoredTrack);
          this.preloadNextTrack(state);
        }
      };

      if (usePlayerStore.persist.hasHydrated()) {
        restoreLyricsForHydratedTrack();
      } else {
        usePlayerStore.persist.onFinishHydration(restoreLyricsForHydratedTrack);
      }
    }
  }

  public subscribe(listener: () => void): () => void {
    return usePlayerStore.subscribe(listener);
  }

  public getSnapshot(): PlayerState {
    return usePlayerStore.getState();
  }

  public primeUserGesture(): void {
    // Intentionally a no-op placeholder for gesture priming
  }

  public dispatch(command: PlayerCommand): void {
    switch (command.type) {
      case "PLAY_REQUESTED":
        void this.playTrack(
          command.track,
          command.queue,
          command.context,
          command.contextCover,
        );
        break;
      case "PAUSE_REQUESTED":
        this.pause();
        break;
      case "RESUME_REQUESTED":
        this.resume();
        break;
      case "STOP_REQUESTED":
        this.stop();
        break;
      case "SEEK_COMMITTED":
        this.seek(command.positionMs);
        break;
      case "SKIP_NEXT":
        void this.skipNext(command.isAutoEnd);
        break;
      case "SKIP_PREVIOUS":
        void this.skipPrevious();
        break;
      case "SET_VOLUME":
        this.setVolume(command.volume);
        break;
      case "SET_PLAYBACK_RATE":
        this.setPlaybackRate(command.rate);
        break;
      case "SET_PITCH_SEMITONES":
        this.setPitchSemitones(command.semitones);
        break;
      case "TOGGLE_PLAY_PAUSE":
        this.togglePlayPause();
        break;
    }
  }

  public async playTrack(
    track: Track,
    queue?: Track[],
    context?: string | null,
    contextCover?: string | null,
    queueIndex?: number,
    preserveQueue?: boolean,
  ): Promise<void> {
    const store = usePlayerStore.getState();
    const nextQueue = this.normalizeQueue(queue ?? [track], track);
    const nextIndex =
      queueIndex !== undefined
        ? queueIndex
        : Math.max(
            0,
            nextQueue.findIndex((item) => item.id === track.id),
          );

    this.sessionId += 1;
    const mySession = this.sessionId;
    this.radioWaveId = newRadioWaveId();

    if (context !== undefined) {
      store.setPlaybackContext(context);
    }
    if (contextCover !== undefined) {
      store.setPlaybackContextCover(contextCover);
    }
    let finalQueue = nextQueue;
    let finalIndex = nextIndex;

    const isSelectingFromCurrentQueue =
      preserveQueue === true ||
      (queueIndex !== undefined &&
        store.queue.length > 0 &&
        store.queue.length === nextQueue.length &&
        store.queue[queueIndex]?.id === track.id);

    if (!isSelectingFromCurrentQueue) {
      this.masterPlaylist = [...nextQueue];
    }

    if (!isSelectingFromCurrentQueue && store.shuffle && nextQueue.length > 1) {
      const played = nextQueue.slice(0, nextIndex);
      const selectedTrackItem = nextQueue[nextIndex] ?? track;
      const upcoming = nextQueue.slice(nextIndex + 1);

      this.originalUpcomingQueue = [...upcoming];
      const shuffledUpcoming = shuffleArray(upcoming);

      finalQueue = [...played, selectedTrackItem, ...shuffledUpcoming];
      finalIndex = nextIndex;
    } else if (!isSelectingFromCurrentQueue) {
      this.originalUpcomingQueue = [];
    }

    store.setQueue(finalQueue);

    const selectedTrack = finalQueue[finalIndex] ?? track;
    store.setCurrentTrack(selectedTrack, finalIndex);
    store.setPosition(0);
    store.setDuration(selectedTrack.durationMs ?? 0);
    store.setStatus("loading", null);

    if (playerRuntime) {
      void playerRuntime.loadAndPlay(selectedTrack);
    }

    if (finalIndex === finalQueue.length - 1) {
      this.scheduleAppendSimilarTracks(mySession, selectedTrack.id);
    }
  }

  public async playShuffled(
    tracks: Track[],
    context?: string | null,
    contextCover?: string | null,
    startIndex?: number,
  ): Promise<void> {
    if (!tracks || tracks.length === 0) return;
    const store = usePlayerStore.getState();
    const seedIndex =
      startIndex !== undefined && startIndex >= 0 && startIndex < tracks.length
        ? startIndex
        : Math.floor(Math.random() * tracks.length);
    const seedTrack = tracks[seedIndex];
    const remaining = [
      ...tracks.slice(0, seedIndex),
      ...tracks.slice(seedIndex + 1),
    ];
    const shuffledRemaining = shuffleArray(remaining);
    const finalQueue = [seedTrack, ...shuffledRemaining];

    this.masterPlaylist = [...tracks];
    this.originalUpcomingQueue = [...remaining];

    store.setShuffle(true);
    if (context !== undefined) {
      store.setPlaybackContext(context);
    }
    if (contextCover !== undefined) {
      store.setPlaybackContextCover(contextCover);
    }

    this.sessionId += 1;
    const mySession = this.sessionId;
    this.radioWaveId = newRadioWaveId();

    store.setQueue(finalQueue);
    store.setCurrentTrack(seedTrack, 0);
    store.setPosition(0);
    store.setDuration(seedTrack.durationMs ?? 0);
    store.setStatus("loading", null);

    if (playerRuntime) {
      void playerRuntime.loadAndPlay(seedTrack);
    }

    if (finalQueue.length === 1) {
      this.scheduleAppendSimilarTracks(mySession, seedTrack.id);
    }
  }

  public async startRadioStation(track: Track): Promise<void> {
    const store = usePlayerStore.getState();
    this.sessionId += 1;
    const mySession = this.sessionId;
    // new station, new wave instance
    this.radioWaveId = newRadioWaveId();
    const waveId = this.radioWaveId;

    store.setPlaybackContext(`radio:${track.id}`);
    store.setPlaybackContextCover(track.coverUrl ?? null);
    store.setQueue([track]);
    this.originalUpcomingQueue = [];

    store.setCurrentTrack(track, 0);
    store.setPosition(0);
    store.setDuration(track.durationMs ?? 0);
    store.setStatus("loading", null);

    if (playerRuntime) {
      void playerRuntime.loadAndPlay(track);
    }

    try {
      const response = await api.getRadio(track.id, { k: 20, wave_id: waveId });
      if (mySession !== this.sessionId) return;
      const additions = response.items
        .map(toClientTrack)
        .filter((item) => item.id !== track.id);

      if (additions.length > 0) {
        const latestStore = usePlayerStore.getState();
        const updatedQueue = [track, ...additions];
        latestStore.setQueue(updatedQueue);
        if (latestStore.shuffle) {
          const upcoming = additions;
          this.originalUpcomingQueue = [...upcoming];
          const shuffledUpcoming = shuffleArray(upcoming);
          latestStore.setQueue([track, ...shuffledUpcoming]);
        }
        const sample = additions.slice(0, 3).map((t) => `"${t.title}" by ${t.artists || 'Unknown'}`).join(', ');
        log(
          "green",
          "radio",
          `started station for "${track.title}" with ${additions.length} tracks from Radio Wave engine: [${sample}]`,
        );
      }
    } catch (error) {
      log(
        "yellow",
        "radio",
        `radio fetch failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  public pause(): void {
    const store = usePlayerStore.getState();
    const wasLoading = store.status === "loading";
    if (wasLoading) {
      playerRuntime?.cancelPendingLoad();
    }
    const audioEl = document.getElementById("moodm-audio") as HTMLAudioElement | null;
    if (audioEl && !Number.isNaN(audioEl.currentTime)) {
      store.setPosition(Math.round(audioEl.currentTime * 1000));
    }
    store.setStatus("paused");
    if (playerRuntime && !wasLoading) {
      playerRuntime.pause();
    }
  }

  public resume(): void {
    const store = usePlayerStore.getState();
    if (playerRuntime) {
      if (
        store.currentTrack &&
        !playerRuntime.hasLoadedSourceFor(store.currentTrack.id)
      ) {
        void playerRuntime.loadAndPlay(store.currentTrack, store.positionMs);
      } else {
        store.setStatus("playing");
        playerRuntime.resume();
      }
    }
  }

  public togglePlayPause(): void {
    const store = usePlayerStore.getState();
    if (store.status === "playing" || store.status === "loading") {
      this.pause();
    } else {
      this.resume();
    }
  }

  public stop(): void {
    this.stopPlayback();
    if (playerRuntime) {
      playerRuntime.stop();
    }
    usePlayerStore.getState().stopPlayer();
    this.masterPlaylist = [];
    this.originalUpcomingQueue = [];
    this.telemetry.onPausedOrStopped();
  }

  public async skipNext(isAutoEnd: boolean = false): Promise<void> {
    const store = usePlayerStore.getState();
    const nextIndex = this.computeNextIndex(isAutoEnd);

    if (nextIndex === null) {
      this.stopPlayback();
      store.setStatus("idle");
      store.setPosition(0);
      store.setDuration(0);
      store.setCurrentTrack(null, -1);
      store.setFullscreen(false);
      return;
    }

    this.sessionId += 1;
    const mySession = this.sessionId;
    const nextTrack = store.queue[nextIndex];
    if (nextTrack) {
      // Optimistic synchronous UI update
      store.setCurrentTrack(nextTrack, nextIndex);
      store.setPosition(0);
      store.setDuration(nextTrack.durationMs ?? 0);
      store.setStatus("loading", null);

      if (playerRuntime) {
        void playerRuntime.loadAndPlay(nextTrack);
      }
      if (nextIndex === store.queue.length - 1) {
        this.scheduleAppendSimilarTracks(mySession, nextTrack.id);
      }
    }
  }

  public async skipPrevious(): Promise<void> {
    const store = usePlayerStore.getState();
    if (store.queue.length === 0) return;

    // If playback is > 3 seconds, standard player behavior restarts the track
    if (store.positionMs > 3000) {
      this.seek(0);
      return;
    }

    const prevIndex =
      store.currentIndex > 0
        ? store.currentIndex - 1
        : store.repeat === "all"
          ? store.queue.length - 1
          : 0;

    this.sessionId += 1;
    const mySession = this.sessionId;
    const prevTrack = store.queue[prevIndex];
    if (prevTrack) {
      // Optimistic synchronous UI update
      store.setCurrentTrack(prevTrack, prevIndex);
      store.setPosition(0);
      store.setDuration(prevTrack.durationMs ?? 0);
      store.setStatus("loading", null);

      if (playerRuntime) {
        void playerRuntime.loadAndPlay(prevTrack);
      }
      if (prevIndex === store.queue.length - 1) {
        this.scheduleAppendSimilarTracks(mySession, prevTrack.id);
      }
    }
  }

  public setVolume(volume: number): void {
    usePlayerStore.getState().setVolume(Math.min(1, Math.max(0, volume)));
  }

  public setVolumeSmooth(volume: number): void {
    this.setVolume(volume);
  }

  public setPlaybackRate(rate: number): void {
    pitchShifter.resumeContext();
    const clampedRate = Math.min(2.0, Math.max(0.5, Number(rate.toFixed(2))));
    const store = usePlayerStore.getState();
    if (store.isPitchLinked) {
      const semitones = Number((12 * Math.log2(clampedRate)).toFixed(1));
      store.setPitchSemitones(semitones);
    }
    store.setPlaybackRate(clampedRate);
  }

  public setPitchSemitones(semitones: number): void {
    pitchShifter.resumeContext();
    const clampedSemitones = Math.min(12, Math.max(-12, Number(semitones.toFixed(1))));
    const store = usePlayerStore.getState();
    if (store.isPitchLinked) {
      const rate = Number(Math.pow(2, clampedSemitones / 12).toFixed(2));
      const clampedRate = Math.min(2.0, Math.max(0.5, rate));
      store.setPlaybackRate(clampedRate);
    }
    store.setPitchSemitones(clampedSemitones);
  }

  public setIsPitchLinked(linked: boolean): void {
    pitchShifter.resumeContext();
    const store = usePlayerStore.getState();
    store.setIsPitchLinked(linked);
    if (linked) {
      const rate = store.playbackRate ?? 1;
      const semitones = Number((12 * Math.log2(rate)).toFixed(1));
      store.setPitchSemitones(semitones);
    }
  }

  public setKeepSpeedAcrossTracks(keep: boolean): void {
    usePlayerStore.getState().setKeepSpeedAcrossTracks(keep);
  }

  public setIsReverbEnabled(enabled: boolean): void {
    pitchShifter.resumeContext();
    usePlayerStore.getState().setIsReverbEnabled(enabled);
  }

  public setReverbLevel(level: number): void {
    pitchShifter.resumeContext();
    usePlayerStore.getState().setReverbLevel(level);
  }

  public resetSpeedAndPitch(): void {
    usePlayerStore.getState().resetSpeedAndPitch();
  }

  public setRepeat(mode: RepeatMode): void {
    usePlayerStore.getState().setRepeat(mode);
  }

  public setShuffle(enabled: boolean): void {
    const store = usePlayerStore.getState();
    if (store.shuffle === enabled) return;
    store.setShuffle(enabled);

    const { queue, currentIndex } = store;
    if (queue.length > 0 && currentIndex >= 0) {
      const played = queue.slice(0, currentIndex);
      const current = queue[currentIndex];
      const upcoming = queue.slice(currentIndex + 1);

      if (enabled) {
        this.originalUpcomingQueue = [...upcoming];
        const shuffledUpcoming = shuffleArray(upcoming);
        store.setQueue([...played, current, ...shuffledUpcoming]);
      } else {
        const referenceList =
          this.masterPlaylist.length > 0
            ? this.masterPlaylist
            : this.originalUpcomingQueue;
        const unshuffledUpcoming = restoreOriginalRelativeOrder(
          upcoming,
          referenceList,
        );
        store.setQueue([...played, current, ...unshuffledUpcoming]);
        this.originalUpcomingQueue = [];
      }
    }
  }

  public seek(positionMs: number, autoPlay: boolean = false): void {
    const store = usePlayerStore.getState();
    const currentMs = store.positionMs;
    const durationMs = store.durationMs || store.currentTrack?.durationMs || 0;
    const nextMs = Math.round(
      Math.max(0, Math.min(durationMs || positionMs, positionMs)),
    );

    if (nextMs < currentMs - 3000) {
      this.telemetry.recordSeekBackward();
    }

    store.setPosition(nextMs);
    if (playerRuntime) {
      if (
        store.currentTrack &&
        !playerRuntime.hasLoadedSourceFor(store.currentTrack.id)
      ) {
        if (
          playerRuntime.getCurrentTrackId() === store.currentTrack.id &&
          store.status === "loading"
        ) {
          playerRuntime.setPendingSeek(nextMs);
          return;
        }
        if (autoPlay || store.status === "playing") {
          void playerRuntime.loadAndPlay(store.currentTrack, nextMs);
        }
        return;
      }
      playerRuntime.seek(nextMs);
      if (autoPlay && store.status !== "playing") {
        this.resume();
      }
    }
  }

  public seekAndPlay(positionMs: number): void {
    this.seek(positionMs, true);
  }

  public addToQueue(track: Track): void {
    const store = usePlayerStore.getState();
    const newQueue = [...store.queue, track];
    store.setQueue(newQueue);
    if (this.masterPlaylist.length > 0) {
      this.masterPlaylist.push(track);
    }
    if (store.shuffle) {
      this.originalUpcomingQueue.push(track);
    }
    this.preloadNextTrack(store);
  }

  public playNext(track: Track): void {
    const store = usePlayerStore.getState();
    const currentQueue = store.queue;
    const currentIndex = store.currentIndex;

    if (currentQueue.length === 0) {
      void this.playTrack(track, [track]);
      return;
    }

    const nextQueue = [
      ...currentQueue.slice(0, currentIndex + 1),
      track,
      ...currentQueue.slice(currentIndex + 1),
    ];
    store.setQueue(nextQueue);
    if (this.masterPlaylist.length > 0) {
      const currentTrack = store.currentTrack;
      const masterIdx = currentTrack
        ? this.masterPlaylist.findIndex((t) => t.id === currentTrack.id)
        : -1;
      if (masterIdx >= 0) {
        this.masterPlaylist.splice(masterIdx + 1, 0, track);
      } else {
        this.masterPlaylist.push(track);
      }
    }
    if (store.shuffle) {
      this.originalUpcomingQueue.unshift(track);
    }
    this.preloadNextTrack(store);
  }

  public clearQueue(): void {
    usePlayerStore.getState().clearQueue();
    this.masterPlaylist = [];
    this.originalUpcomingQueue = [];
  }

  public reorderQueue(fromIndex: number, toIndex: number): void {
    const store = usePlayerStore.getState();
    const queue = [...store.queue];
    if (
      fromIndex < 0 ||
      fromIndex >= queue.length ||
      toIndex < 0 ||
      toIndex >= queue.length ||
      fromIndex === toIndex
    ) {
      return;
    }

    const [movedItem] = queue.splice(fromIndex, 1);
    queue.splice(toIndex, 0, movedItem);

    let newCurrentIndex = store.currentIndex;
    if (store.currentIndex === fromIndex) {
      newCurrentIndex = toIndex;
    } else if (fromIndex < store.currentIndex && toIndex >= store.currentIndex) {
      newCurrentIndex -= 1;
    } else if (fromIndex > store.currentIndex && toIndex <= store.currentIndex) {
      newCurrentIndex += 1;
    }

    store.setQueue(queue);
    if (newCurrentIndex !== store.currentIndex) {
      store.setCurrentTrack(store.currentTrack, newCurrentIndex);
    }
    this.preloadNextTrack(store);
  }

  public snapshotQueue(): Track[] {
    return [...usePlayerStore.getState().queue];
  }

  private stopPlayback(): void {
    if (playerRuntime) {
      playerRuntime.pause();
    }
  }

  private normalizeQueue(queue: Track[], selected: Track): Track[] {
    if (queue.length === 0) return [selected];
    return queue.map((item) => ({
      ...item,
      coverUrl: item.coverUrl || selected.coverUrl,
      durationMs: item.durationMs ?? 0,
    }));
  }

  private handlePlaybackError(info: { trackId: string; message: string }): void {
    const store = usePlayerStore.getState();
    if (!store.currentTrack || store.currentTrack.id !== info.trackId) return;

    const track = store.currentTrack;
    const translate = createTranslatorSync(getStoredLocale());
    this.consecutiveAutoSkips += 1;

    if (this.consecutiveAutoSkips > MAX_CONSECUTIVE_AUTO_SKIPS) {
      log(
        "red",
        "playback",
        `${this.consecutiveAutoSkips} consecutive tracks failed to play — stopping instead of skipping further`,
      );
      showToast(translate("player.playback_stopped_too_many_errors"), "error");
      this.consecutiveAutoSkips = 0;
      this.stopPlayback();
      store.setStatus("idle");
      store.setPosition(0);
      store.setDuration(0);
      store.setCurrentTrack(null, -1);
      return;
    }

    console.error("[PlaybackError]", info.trackId, info.message);
    log("yellow", "playback", `"${track.title}" failed (${info.message}) — skipping to next`);
    showToast(translate("player.track_unavailable_title"), "error", {
      description: track.artists ? `${track.title} — ${track.artists}` : track.title,
    });
    void this.skipNext(false);
  }

  private computeNextIndex(isAutoEnd: boolean = false): number | null {
    const store = usePlayerStore.getState();
    const queueSize = store.queue.length;
    if (queueSize === 0 || store.currentIndex < 0) return null;
    if (isAutoEnd && store.repeat === "one") return store.currentIndex;

    if (store.currentIndex + 1 < queueSize) return store.currentIndex + 1;
    if (store.repeat === "all" || store.repeat === "one") return 0;
    return null;
  }

  private scheduleAppendSimilarTracks(
    session: number,
    seedTrackId: string,
  ): void {
    if (this.radioAppendTimeout) {
      clearTimeout(this.radioAppendTimeout);
      this.radioAppendTimeout = null;
    }

    this.radioAppendTimeout = setTimeout(() => {
      void this.appendSimilarTracksForSeed(session, seedTrackId);
    }, 400);
  }

  private async appendSimilarTracksForSeed(
    session: number,
    seedTrackId: string,
  ): Promise<void> {
    const currentState = usePlayerStore.getState();
    if (!currentState.autoplaySimilar) return;

    const historyIds = currentState.queue.map((track) => track.id);
    // keep paginating the same wave instance across queue generations
    if (!this.radioWaveId) this.radioWaveId = newRadioWaveId();
    const waveId = this.radioWaveId;

    let items: ApiRadioTrack[];
    try {
      const response = await api.getRadio(seedTrackId, {
        history: historyIds.slice(-20),
        k: 20,
        wave_id: waveId,
      });
      items = response.items;
    } catch (error) {
      log(
        "yellow",
        "radio",
        `similar tracks fetch failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return;
    }

    const state = usePlayerStore.getState();
    if (session !== this.sessionId) return;
    if (!state.autoplaySimilar) return;

    const queuedIds = new Set(state.queue.map((track) => track.id));
    const additions = items
      .map(toClientTrack)
      .filter((track) => !queuedIds.has(track.id));
    if (additions.length === 0) return;

    const sample = additions.slice(0, 3).map((t) => `"${t.title}" by ${t.artists || 'Unknown'}`).join(', ');
    log(
      "green",
      "radio",
      `appending ${additions.length} tracks from Radio Wave engine (wave=${waveId.slice(0, 8)} history=${historyIds.length}): [${sample}]`,
    );
    state.setQueue([...state.queue, ...additions]);
    this.preloadNextTrack(state);
  }

  private async syncDiscordPresence(
    _state: PlayerState,
    _trackChanged: boolean = false,
  ): Promise<void> {
  }

  private getNextQueueTrack(state: PlayerState): Track | null {
    if (state.repeat === "one") return null;
    const queue = state.queue;
    const currentIndex = state.currentIndex;
    if (currentIndex >= 0 && currentIndex < queue.length - 1) {
      return queue[currentIndex + 1];
    }
    if (state.repeat === "all" && queue.length > 0) {
      return queue[0];
    }
    return null;
  }

  private preloadNextTrack(state: PlayerState): void {
    const nextTrack = this.getNextQueueTrack(state);

    if (!nextTrack) {
      this.lastPreloadKey = null;
      return;
    }

    const currentId = state.currentTrack?.id || "none";
    const preloadKey = `${currentId}->${nextTrack.id}`;
    if (this.lastPreloadKey === preloadKey) {
      return;
    }
    this.lastPreloadKey = preloadKey;

    if (nextTrack.coverUrl) {
      void preloadCoverArt(nextTrack.coverUrl);
    }

    if (!lyricsCache.has(nextTrack.id)) {
      void this.prefetchLyrics(nextTrack.id);
    }

    void moodmDb.putTrack(nextTrack);

    if (playerRuntime) {
      void playerRuntime.preloadTrack(nextTrack);
    }
  }

  private preloadNextTrackLyrics(state: PlayerState): void {
    const nextTrack = this.getNextQueueTrack(state);
    if (!nextTrack?.title) return;

    const currentId = state.currentTrack?.id || "none";
    const preloadKey = `${currentId}->${nextTrack.id}`;
    if (this.lastLyricsPreloadKey === preloadKey) return;
    this.lastLyricsPreloadKey = preloadKey;

    const artistStr = typeof nextTrack.artists === "string" ? nextTrack.artists : "";
    if (!getCachedLyricsEntry(nextTrack.title, artistStr)) {
      void fetchLyricsUnified({
        title: nextTrack.title,
        artist: artistStr,
        durationMs: nextTrack.durationMs || 0,
        trackId: nextTrack.id,
        publishToStore: false,
      }).catch(() => {});
    }
  }

  private async prefetchLyrics(trackId: string): Promise<void> {
    if (!trackId) return;

    if (lyricsCache.has(trackId)) return;
    if (this.inFlightLyricsPrefetches.has(trackId)) {
      return this.inFlightLyricsPrefetches.get(trackId);
    }

    const prefetchPromise = (async () => {
      try {
        const existing = await moodmDb.getLyrics(trackId);
        if (existing) {
          const lastChecked = existing.lastCheckedAt || 0;
          if (Date.now() - lastChecked < SEVEN_DAYS_MS) {
            return;
          }
        }

        let bestCandidate: LyricsCandidate | null = null;
        const providers: {
          provider: string;
          syncLevel: LyricsSyncLevel;
          quality: number;
          candidate: LyricsCandidate;
        }[] = [];
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 8000);
        for await (const event of api.streamLyrics(trackId, controller.signal)) {
          if (event.type === "provider" && event.status === "found") {
            const candidate = event.candidate;
            if (shouldCacheLyricsCandidate(candidate)) {
              lyricsCache.setProvider(trackId, candidate);
            }
            providers.push({
              provider: candidate.provider,
              syncLevel: candidate.syncLevel,
              quality: candidate.quality.total,
              candidate,
            });
            if (!bestCandidate || isBetterLyricsCandidate(candidate, bestCandidate)) {
              bestCandidate = candidate;
            }
          } else if (event.type === "done") {
            break;
          }
        }
        clearTimeout(timeout);

        if (bestCandidate && shouldCacheLyricsCandidate(bestCandidate)) {
          lyricsCache.set(trackId, bestCandidate, providers);
          void moodmDb.putLyrics({
            trackId,
            syncLevel: bestCandidate.syncLevel,
            quality: bestCandidate.quality.total,
            activeProvider: bestCandidate.provider,
            availableProviders: providers,
            rawLyrics: bestCandidate.lyrics.content,
            rawFormat: bestCandidate.lyrics.format,
            candidate: bestCandidate,
            lastCheckedAt: Date.now(),
            updatedAt: Date.now(),
          });
        }
      } catch {
      } finally {
        this.inFlightLyricsPrefetches.delete(trackId);
      }
    })();

    this.inFlightLyricsPrefetches.set(trackId, prefetchPromise);
    return prefetchPromise;
  }

  public refreshCurrentTrackLyrics(): void {
    const track = usePlayerStore.getState().currentTrack;
    this.currentLyricsTrackId = null;
    useLyricsStore.getState().setLyricsState({ currentLyricsTrackId: null });
    void this.fetchLyricsForTrack(track);
  }

  private async fetchLyricsForTrack(track: Track | null): Promise<void> {
    const lyricsStore = useLyricsStore.getState();

    if (!track) {
      this.currentLyricsTrackId = null;
      lyricsStore.reset();
      return;
    }

    const trackId = track.id;
    if (
      this.currentLyricsTrackId === trackId &&
      lyricsStore.currentLyricsTrackId === trackId
    ) {
      return;
    }

    this.currentLyricsTrackId = trackId;
    const token = ++this.lyricsLoadToken;
    this.lyricsAbort?.abort();
    const controller = new AbortController();
    this.lyricsAbort = controller;
    let bestCandidate: LyricsCandidate | null = null;

    // Check manual/custom overrides first (from ImportTrackModal / custom overrides store)
    let customLyricsText = track.lyricsText?.trim() || "";
    if (!customLyricsText && typeof window !== "undefined") {
      try {
        const rawOverrides = localStorage.getItem("moodm_track_overrides_v10");
        if (rawOverrides) {
          const parsedOverrides = JSON.parse(rawOverrides);
          if (parsedOverrides?.[trackId]?.lyricsText?.trim()) {
            customLyricsText = parsedOverrides[trackId].lyricsText.trim();
          }
        }
      } catch {}
    }

    if (customLyricsText) {
      const parsed = parseRawLyrics(customLyricsText, "lrc", track.durationMs);
      lyricsStore.setLyricsState({
        lyricsLoading: false,
        lyricsError: null,
        rawLyrics: customLyricsText,
        rawFormat: "lrc",
        braccatoLyrics: parsed.braccatoLyrics,
        syncedLines: parsed.syncedLines,
        plainLyrics: parsed.plainLyrics,
        lyricsQuality: parsed.syncedLines.length ? 100 : 75,
        currentLyricsTrackId: trackId,
        activeProvider: "manual" as any,
        availableProviders: [],
      });
      return;
    }

    const resolveFallbackLrcLib = async (): Promise<boolean> => {
      try {
        const durationMs =
          typeof track.durationMs === "number" && Number.isFinite(track.durationMs) && track.durationMs > 0
            ? Math.round(track.durationMs)
            : 0;

        setActiveLyricsTrackContext(track.title, track.artists || "");

        let syncedLyrics: string | null = null;
        let plainLyrics: string | null = null;

        const lookupRes = await fetchLyricsUnified({
          title: track.title,
          artist: track.artists || "",
          durationMs,
          publishToStore: true,
        }).catch(() => null);
        if (lookupRes) {
          syncedLyrics = lookupRes.syncedLyrics || null;
          plainLyrics = lookupRes.plainLyrics || null;
        }

        if (token !== this.lyricsLoadToken || controller.signal.aborted) return false;
        const content = (syncedLyrics || plainLyrics || "").trim();
        if (!content) return false;

        const parsed = parseRawLyrics(content, "lrc", track.durationMs);
        useLyricsStore.getState().setLyricsState({
          lyricsLoading: false,
          lyricsError: null,
          rawLyrics: content,
          rawFormat: "lrc",
          braccatoLyrics: parsed.braccatoLyrics,
          syncedLines: parsed.syncedLines,
          plainLyrics: parsed.plainLyrics || plainLyrics,
          lyricsQuality: syncedLyrics ? 92 : 65,
          currentLyricsTrackId: trackId,
          activeProvider: "lrclib" as any,
          availableProviders: [],
        });
        return true;
      } catch {
        return false;
      }
    };

    if (track.localPath || track.sourceUrl) {
      lyricsStore.setLyricsState({
        lyricsLoading: true,
        lyricsError: null,
        rawLyrics: null,
        rawFormat: null,
        braccatoLyrics: [],
        syncedLines: [],
        plainLyrics: null,
        lyricsQuality: 0,
        currentLyricsTrackId: trackId,
        activeProvider: null,
        availableProviders: [],
      });
      await resolveFallbackLrcLib();
      if (token === this.lyricsLoadToken) {
        useLyricsStore.getState().setLyricsState({ lyricsLoading: false });
      }
      return;
    }

    const memoryCached = lyricsCache.get(trackId);
    let cached: CachedLyricsItem | CachedLyricsRecord | null = memoryCached || null;
    if (!cached) {
      try {
        cached = await moodmDb.getLyrics(trackId);
      } catch {
        cached = null;
      }
    }

    if (cached && cached.candidate) {
      const optimalCached =
        !(cached as any).userLocked && cached.availableProviders && cached.availableProviders.length > 1
          ? selectOptimalLyricsProvider(cached.availableProviders, track.durationMs)?.candidate
          : null;
      const initialCandidate = optimalCached || cached.candidate;
      bestCandidate = initialCandidate;
      const parsed = parseRawLyrics(
        initialCandidate.lyrics.content,
        initialCandidate.lyrics.format,
        track.durationMs,
      );
      lyricsStore.setLyricsState({
        lyricsLoading: false,
        lyricsError: null,
        rawLyrics: initialCandidate.lyrics.content,
        rawFormat: initialCandidate.lyrics.format,
        braccatoLyrics: parsed.braccatoLyrics,
        syncedLines: parsed.syncedLines,
        plainLyrics: parsed.plainLyrics,
        lyricsQuality: initialCandidate.quality.total,
        currentLyricsTrackId: trackId,
        activeProvider: initialCandidate.provider,
        availableProviders: cached.availableProviders || [
          {
            provider: initialCandidate.provider,
            syncLevel: initialCandidate.syncLevel,
            quality: initialCandidate.quality.total,
            candidate: initialCandidate,
          },
        ],
      });

      const lastChecked = (cached as any).lastCheckedAt || (cached as any).timestamp || 0;
      log("cyan", "lyrics", `cache hit for "${track.title}" (age: ${Math.round((Date.now() - lastChecked) / 1000)}s)`);
      const isStale = Date.now() - lastChecked >= SEVEN_DAYS_MS;
      if (!isStale || (cached as any).userLocked) {
        return;
      }

      void moodmDb.updateLyricsChecked(trackId);
    } else {
      lyricsStore.setLyricsState({
        lyricsLoading: true,
        lyricsError: null,
        rawLyrics: null,
        rawFormat: null,
        braccatoLyrics: [],
        syncedLines: [],
        plainLyrics: null,
        lyricsQuality: 0,
        currentLyricsTrackId: trackId,
        activeProvider: null,
        availableProviders: [],
      });
    }

    if (this.inFlightLyricsPrefetches.has(trackId)) {
      try {
        await this.inFlightLyricsPrefetches.get(trackId);
        if (token !== this.lyricsLoadToken || controller.signal.aborted) return;
        const freshCached = lyricsCache.get(trackId) || (await moodmDb.getLyrics(trackId));
        if (freshCached && freshCached.candidate) {
          const optimalFresh =
            !(freshCached as any).userLocked &&
            freshCached.availableProviders &&
            freshCached.availableProviders.length > 1
              ? selectOptimalLyricsProvider(freshCached.availableProviders, track.durationMs)?.candidate
              : null;
          const freshCandidate = optimalFresh || freshCached.candidate;
          const parsed = parseRawLyrics(
            freshCandidate.lyrics.content,
            freshCandidate.lyrics.format,
            track.durationMs,
          );
          lyricsStore.setLyricsState({
            lyricsLoading: false,
            lyricsError: null,
            rawLyrics: freshCandidate.lyrics.content,
            rawFormat: freshCandidate.lyrics.format,
            braccatoLyrics: parsed.braccatoLyrics,
            syncedLines: parsed.syncedLines,
            plainLyrics: parsed.plainLyrics,
            lyricsQuality: freshCandidate.quality.total,
            currentLyricsTrackId: trackId,
            activeProvider: freshCandidate.provider,
            availableProviders: freshCached.availableProviders || [],
          });
          return;
        }
      } catch {}
    }

    log("cyan", "lyrics", `fetching for "${track.title}"`);

    try {
      for await (const event of api.streamLyrics(trackId, controller.signal)) {
        if (token !== this.lyricsLoadToken || controller.signal.aborted) break;

        if (event.type === "provider" && event.status === "found") {
          const candidate = event.candidate;
          const currentStore = useLyricsStore.getState();
          const option = {
            provider: candidate.provider,
            syncLevel: candidate.syncLevel,
            quality: candidate.quality.total,
            candidate,
          };
          const updatedProviders = [
            ...currentStore.availableProviders.filter(
              (p) => p.provider !== candidate.provider,
            ),
            option,
          ].sort((a, b) => compareLyricsCandidates(a.candidate, b.candidate));

          if (shouldCacheLyricsCandidate(candidate)) {
            lyricsCache.setProvider(trackId, candidate);
          }

          const optimalOption = selectOptimalLyricsProvider(updatedProviders, track.durationMs);
          const nextBest = optimalOption?.candidate || candidate;
          const shouldPromote =
            !bestCandidate ||
            nextBest.provider !== bestCandidate.provider ||
            (candidate.provider === bestCandidate.provider &&
              isBetterLyricsCandidate(candidate, bestCandidate));

          if (shouldPromote) {
            bestCandidate = nextBest;

            const parsed = parseRawLyrics(
              nextBest.lyrics.content,
              nextBest.lyrics.format,
              track.durationMs,
            );
            if (token !== this.lyricsLoadToken || controller.signal.aborted) break;

            useLyricsStore.getState().setLyricsState({
              activeProvider: nextBest.provider,
              availableProviders: updatedProviders,
              rawLyrics: nextBest.lyrics.content,
              rawFormat: nextBest.lyrics.format,
              braccatoLyrics: parsed.braccatoLyrics,
              syncedLines: parsed.syncedLines,
              plainLyrics: parsed.plainLyrics,
              lyricsQuality: nextBest.quality.total,
            });
            if (shouldCacheLyricsCandidate(nextBest)) {
              lyricsCache.set(trackId, nextBest, updatedProviders);
              void moodmDb.putLyrics({
                trackId,
                syncLevel: nextBest.syncLevel,
                quality: nextBest.quality.total,
                activeProvider: nextBest.provider,
                availableProviders: updatedProviders,
                rawLyrics: nextBest.lyrics.content,
                rawFormat: nextBest.lyrics.format,
                candidate: nextBest,
                lastCheckedAt: Date.now(),
                updatedAt: Date.now(),
              });
            }
          } else {
            useLyricsStore.getState().setLyricsState({
              availableProviders: updatedProviders,
            });
          }
        } else if (event.type === "done") {
          break;
        }
      }
      if (!bestCandidate && !cached && token === this.lyricsLoadToken && !controller.signal.aborted) {
        await resolveFallbackLrcLib();
      }
    } catch (error) {
      if (token !== this.lyricsLoadToken || controller.signal.aborted) return;
      log(
        "yellow",
        "lyrics",
        `stream failed, falling back to LRCLIB: ${error instanceof Error ? error.message : String(error)}`,
      );
      if (!cached) {
        const resolved = await resolveFallbackLrcLib();
        if (!resolved && token === this.lyricsLoadToken) {
          useLyricsStore.getState().setLyricsState({
            lyricsError: null,
          });
        }
      }
    } finally {
      if (token === this.lyricsLoadToken) {
        useLyricsStore.getState().setLyricsState({ lyricsLoading: false });
      }
    }
  }
}

export const playerEngine = new PlayerEngine();
