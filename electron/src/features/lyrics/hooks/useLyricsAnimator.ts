import { useEffect, useRef, useCallback } from "react";
import {
  PlaybackClock,
  observeAudioElement,
  readLiveAudioPipelineDelayMs,
  type ClockConfidence,
  type ClockOffsetBreakdown,
  type DelayStatus,
} from "../engine/playbackClock";
import { MAX_AUTO_OUTPUT_LATENCY_MS, sharedLyricsClock } from "../engine/lyricsClock";
import {
  VocalSyncEngine,
  analyzeVocalSpectrum,
} from "../engine/vocalSyncEngine";

export interface LyricsWord {
  timeMs: number;
  endMs: number;
  text: string;
}

export interface SyncedLine {
  timeMs: number;
  durationMs?: number;
  text: string;
  words?: LyricsWord[];
}

export interface LyricsSyncTelemetry {
  confidence: ClockConfidence;
  delayStatus: DelayStatus;
  delayMs: number;
  driftMs: number;
  jitterMs: number;
  measuredRate: number;
  vocalOffsetMs: number;
  voiceActive: boolean;
  autoCorrectionMs?: number;
  breakdown?: ClockOffsetBreakdown;
}

export function boundedPlaybackElapsed(
  now: number,
  anchor: number,
  wallNow: number,
  validUntil?: number,
) {
  const elapsed = Math.max(0, now - anchor);
  return validUntil === undefined
    ? elapsed
    : Number.isFinite(validUntil)
      ? Math.max(0, Math.min(elapsed, elapsed + validUntil - wallNow))
      : 0;
}

/**
 * Curva prosódica suave (Hermite smoothstep mezclada 65/35 con lineal):
 * - En 0.0 devuelve 0%
 * - En 0.5 devuelve exactamente 50%
 * - En 1.0 devuelve 100%
 * Da ataque y cierre vocal orgánico sin saltos robóticos.
 */
export function computeProsodicWordProgress(
  estimatedMs: number,
  word: { timeMs: number; endMs: number },
): number {
  if (word.endMs <= word.timeMs) {
    return estimatedMs >= word.timeMs ? 100 : 0;
  }
  if (estimatedMs >= word.endMs) return 100;
  if (estimatedMs <= word.timeMs) return 0;

  const t = Math.max(0, Math.min(1, (estimatedMs - word.timeMs) / (word.endMs - word.timeMs)));
  const smooth = t * t * (3 - 2 * t);
  const blended = t * 0.35 + smooth * 0.65;
  return Math.max(0, Math.min(100, blended * 100));
}

interface MoodmAudioGlobals {
  __moodm_audio?: HTMLAudioElement;
  __moodm_audio_context?: AudioContext;
  __moodm_vocal_analyser?: AnalyserNode;
}

function getLiveAudioElement(): HTMLAudioElement | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as MoodmAudioGlobals;
  if (win.__moodm_audio) return win.__moodm_audio;
  if (typeof document !== "undefined") {
    return document.getElementById("moodm-audio") as HTMLAudioElement | null;
  }
  return null;
}

function getLiveAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  return (window as unknown as MoodmAudioGlobals).__moodm_audio_context ?? null;
}

function getLiveVocalAnalyser(): AnalyserNode | null {
  if (typeof window === "undefined") return null;
  return (window as unknown as MoodmAudioGlobals).__moodm_vocal_analyser ?? null;
}

export function useLyricsAnimator({
  syncedLines,
  isActuallySynced,
  isPlaying,
  positionMs,
  durationMs,
  offsetMs = 0,
  onActiveLineChange,
  playbackValidUntilMs,
  leadMs = 0,
  wordLeadMs = 0,
  usePllClock = true,
  sharedClock = false,
  manualLatencyMs = 0,
  playbackRate = 1,
  useLocalAudio = true,
  observedAtMonoMs,
  transportDelayMs = 0,
  voiceSyncEnabled = false,
  limitVocalWhenCalibrated = false,
  onClockConfidenceChange,
  onSyncTelemetryChange,
}: {
  syncedLines: SyncedLine[];
  isActuallySynced: boolean;
  isPlaying: boolean;
  positionMs: number;
  durationMs: number;
  offsetMs?: number;
  onActiveLineChange: (indices: number[]) => void;
  playbackValidUntilMs?: number;
  leadMs?: number;
  wordLeadMs?: number;
  usePllClock?: boolean;
  sharedClock?: boolean;
  manualLatencyMs?: number;
  playbackRate?: number;
  useLocalAudio?: boolean;
  observedAtMonoMs?: number;
  transportDelayMs?: number;
  voiceSyncEnabled?: boolean;
  limitVocalWhenCalibrated?: boolean;
  onClockConfidenceChange?: (confidence: ClockConfidence) => void;
  onSyncTelemetryChange?: (telemetry: LyricsSyncTelemetry) => void;
}) {
  const isPlayingRef = useRef(isPlaying);
  const positionMsRef = useRef(positionMs);
  const durationMsRef = useRef(durationMs);
  const offsetMsRef = useRef(offsetMs);
  const syncedLinesRef = useRef(syncedLines);
  const tagLinesRef = useRef<boolean[]>([]);
  const useLocalAudioRef = useRef(useLocalAudio);
  const isActuallySyncedRef = useRef(isActuallySynced);
  const onActiveLineChangeRef = useRef(onActiveLineChange);
  const playbackValidUntilRef = useRef(playbackValidUntilMs);
  const leadMsRef = useRef(leadMs);
  const wordLeadMsRef = useRef(wordLeadMs);
  const usePllClockRef = useRef(usePllClock);
  const sharedClockRef = useRef(sharedClock);
  const manualLatencyMsRef = useRef(manualLatencyMs);
  const playbackRateRef = useRef(playbackRate);
  const transportDelayMsRef = useRef(transportDelayMs);
  const voiceSyncEnabledRef = useRef(voiceSyncEnabled);
  const onClockConfidenceChangeRef = useRef(onClockConfidenceChange);
  const onSyncTelemetryChangeRef = useRef(onSyncTelemetryChange);
  const lastConfidenceRef = useRef<ClockConfidence | null>(null);
  const lastTelemetryEmitAtRef = useRef(0);
  const lastTelemetryKeyRef = useRef("");
  const slewedVocalOffsetRef = useRef(0);
  const lastVocalSlewAtRef = useRef(0);

  const clockRef = useRef<PlaybackClock | null>(null);
  if (!clockRef.current) {
    clockRef.current = sharedClock ? sharedLyricsClock.clock : new PlaybackClock();
  }
  const vocalEngineRef = useRef<VocalSyncEngine | null>(null);
  if (!vocalEngineRef.current) {
    vocalEngineRef.current = new VocalSyncEngine();
  }
  const freqBufferRef = useRef<Uint8Array<ArrayBuffer> | null>(null);

  const anchorPosRef = useRef(positionMs);
  const anchorTimeRef = useRef(performance.now());
  const activeLineIndicesRef = useRef<number[]>([]);
  const lastEstimatedMsRef = useRef<number | null>(null);
  const lastIsStaleRef = useRef(false);
  const syncAndScheduleRef = useRef<(() => void) | null>(null);
  const syncOnceRef = useRef<(() => void) | null>(null);

  const wordSpansByLine = useRef<Map<number, HTMLElement[]>>(new Map());
  const pronunciationSpansByLine = useRef<Map<number, HTMLElement[]>>(new Map());
  const pronunciationDataByLine = useRef<Map<number, { timeMs: number; endMs: number }[]>>(new Map());
  const translationSpansByLine = useRef<Map<number, HTMLElement[]>>(new Map());
  const translationDataByLine = useRef<Map<number, { timeMs: number; endMs: number }[]>>(new Map());
  const wordDataByLine = useRef<
    Map<number, { timeMs: number; endMs: number }[]>
  >(new Map());
  const lastBgPctBySpanRef = useRef<WeakMap<HTMLElement, number>>(new WeakMap());
  const paintedLinesRef = useRef<Set<number>>(new Set());
  const unfinishedLinesRef = useRef<Set<number>>(new Set());
  const lastWordPaintAtRef = useRef<number>(0);
  const lastSmtcLagCheckPosRef = useRef<number>(-1);

  const paintLineWords = useCallback(
    (lineIndex: number, estimated: number, isStale: boolean) => {
      const spans = wordSpansByLine.current.get(lineIndex);
      const words = wordDataByLine.current.get(lineIndex);
      if (!spans || !words || spans.length !== words.length || words.length === 0) return;

      let anyNonZero = false;
      const firstStart = words[0].timeMs;
      const lastEnd = words[words.length - 1].endMs;

      // Fast-path for lines completely in the past or future
      const allZero = isStale || estimated <= firstStart;
      const allFull = !isStale && estimated >= lastEnd && lastEnd > firstStart;

      for (let wi = 0; wi < words.length; wi++) {
        const span = spans[wi];
        if (!span) continue;

        let quantized: number;
        if (allZero) {
          quantized = 0;
        } else if (allFull) {
          quantized = 100;
        } else {
          const rawPct = computeProsodicWordProgress(estimated, words[wi]);
          quantized = rawPct <= 0 ? 0 : rawPct >= 100 ? 100 : Math.round(rawPct / 2) * 2;
        }

        if (quantized > 0) anyNonZero = true;
        if (lastBgPctBySpanRef.current.get(span) === quantized) {
          continue;
        }
        lastBgPctBySpanRef.current.set(span, quantized);

        const pctStr = quantized.toFixed(1);
        const bg = `linear-gradient(to right, var(--color-text-primary) ${pctStr}%, var(--color-text-tertiary) ${pctStr}%)`;

        if (span.style.backgroundImage !== bg) {
          span.style.backgroundImage = bg;
        }
      }

      const pronunciationSpans = pronunciationSpansByLine.current.get(lineIndex);
      const pronunciationWords = pronunciationDataByLine.current.get(lineIndex);
      if (pronunciationSpans && pronunciationWords && pronunciationSpans.length === pronunciationWords.length) {
        for (let wi = 0; wi < pronunciationWords.length; wi++) {
          const span = pronunciationSpans[wi];
          if (!span) continue;
          const progress = isStale ? 0 : Math.round(computeProsodicWordProgress(estimated, pronunciationWords[wi]) / 2) * 2;
          if (span.dataset.progress !== String(progress)) {
            span.dataset.progress = String(progress);
            span.style.setProperty('--pronunciation-progress', `${progress}%`);
          }
        }
      }

      const translationSpans = translationSpansByLine.current.get(lineIndex);
      const translationSyls = translationDataByLine.current.get(lineIndex);
      if (translationSpans && translationSyls && translationSpans.length === translationSyls.length) {
        for (let ti = 0; ti < translationSyls.length; ti++) {
          const span = translationSpans[ti];
          if (!span) continue;
          const progress = isStale ? 0 : Math.round(computeProsodicWordProgress(estimated, translationSyls[ti]) / 2) * 2;
          if (span.dataset.progress !== String(progress)) {
            span.dataset.progress = String(progress);
            span.style.setProperty('--translation-progress', `${progress}%`);
          }
        }
      }

      if (anyNonZero) {
        paintedLinesRef.current.add(lineIndex);
      } else {
        paintedLinesRef.current.delete(lineIndex);
      }
      if (anyNonZero && !allFull) unfinishedLinesRef.current.add(lineIndex);
      else unfinishedLinesRef.current.delete(lineIndex);
    },
    [],
  );

  useEffect(() => {
    useLocalAudioRef.current = useLocalAudio;
    if (sharedClockRef.current) {
      sharedLyricsClock.setSource(useLocalAudio ? "audio" : "smtc");
    } else {
      clockRef.current?.reset();
    }
    vocalEngineRef.current?.reset(false);
    slewedVocalOffsetRef.current = 0;
    lastVocalSlewAtRef.current = 0;
    lastSmtcLagCheckPosRef.current = -1;
  }, [useLocalAudio]);

  useEffect(() => {
    const prevPlaying = isPlayingRef.current;
    isPlayingRef.current = isPlaying;

    const now = performance.now();
    clockRef.current?.observe({
      positionMs: Math.max(0, positionMsRef.current),
      at: now,
      playing: isPlaying,
    });

    if (!prevPlaying && isPlaying) {
      anchorPosRef.current = positionMsRef.current;
      anchorTimeRef.current = now;
    } else if (!isPlaying) {
      anchorPosRef.current = positionMsRef.current;
      anchorTimeRef.current = now;
    }
    syncAndScheduleRef.current?.();
  }, [isPlaying]);

  useEffect(() => {
    offsetMsRef.current = offsetMs;
    syncOnceRef.current?.();
  }, [offsetMs]);

  const observeExternalSample = useCallback(
    (sample: {
      positionMs: number;
      observedAtMonoMs?: number;
      transportDelayMs?: number;
      playbackValidUntilMs?: number;
    }) => {
      const prevPos = positionMsRef.current;
      positionMsRef.current = sample.positionMs;
      if (sample.transportDelayMs !== undefined) {
        transportDelayMsRef.current = sample.transportDelayMs;
        clockRef.current?.setTransportLatencyMs(sample.transportDelayMs);
      }
      if (sample.playbackValidUntilMs !== undefined) {
        playbackValidUntilRef.current = sample.playbackValidUntilMs;
      }

      const now = performance.now();
      const audio = useLocalAudioRef.current ? getLiveAudioElement() : null;
      const internalPlaying =
        audio && !audio.paused && !audio.ended && audio.readyState >= 3;
      if (!internalPlaying && clockRef.current) {
        clockRef.current.setTransportLatencyMs(transportDelayMsRef.current);
        const obsAt =
          typeof sample.observedAtMonoMs === "number" &&
          Number.isFinite(sample.observedAtMonoMs)
            ? sample.observedAtMonoMs
            : now;
        const res = clockRef.current.observe({
          positionMs: Math.max(0, sample.positionMs),
          at: obsAt,
          playing: isPlayingRef.current,
          source: "smtc",
        });
        if (res === "resync" && Math.abs(sample.positionMs - prevPos) > 1200) {
          vocalEngineRef.current?.reset(false);
          clockRef.current.setVocalOffsetMs(0);
        }
      }

      if (!isPlayingRef.current) {
        anchorPosRef.current = sample.positionMs;
        anchorTimeRef.current = now;
        syncOnceRef.current?.();
      } else {
        const currentExtrapolated =
          anchorPosRef.current + (now - anchorTimeRef.current);
        const drift = sample.positionMs - currentExtrapolated;
        if (Math.abs(drift) > 260) {
          anchorPosRef.current = sample.positionMs;
          anchorTimeRef.current = now;
        } else if (Math.abs(drift) > 20) {
          anchorPosRef.current = currentExtrapolated + drift * 0.45;
          anchorTimeRef.current = now;
        }
      }
    },
    [],
  );

  useEffect(() => {
    observeExternalSample({
      positionMs,
      observedAtMonoMs,
    });
  }, [positionMs, observedAtMonoMs, useLocalAudio, observeExternalSample]);

  useEffect(() => {
    durationMsRef.current = durationMs;
  }, [durationMs]);

  useEffect(() => {
    syncedLinesRef.current = syncedLines;
    tagLinesRef.current = syncedLines.map((line) => /^\s*<[^>]+>/.test(line.text));
    activeLineIndicesRef.current = [];
    paintedLinesRef.current.clear();
    unfinishedLinesRef.current.clear();
    vocalEngineRef.current?.reset(false);
    clockRef.current?.setVocalOffsetMs(0);
    syncAndScheduleRef.current?.();
  }, [syncedLines]);

  useEffect(() => {
    isActuallySyncedRef.current = isActuallySynced;
    syncAndScheduleRef.current?.();
  }, [isActuallySynced]);

  useEffect(() => {
    onActiveLineChangeRef.current = onActiveLineChange;
  }, [onActiveLineChange]);

  useEffect(() => {
    playbackValidUntilRef.current = playbackValidUntilMs;
  }, [playbackValidUntilMs]);

  useEffect(() => {
    leadMsRef.current = leadMs;
  }, [leadMs]);

  useEffect(() => {
    wordLeadMsRef.current = wordLeadMs;
  }, [wordLeadMs]);

  useEffect(() => {
    usePllClockRef.current = usePllClock;
  }, [usePllClock]);

  useEffect(() => {
    manualLatencyMsRef.current = manualLatencyMs;
    clockRef.current?.setManualLatencyMs(manualLatencyMs);
    syncOnceRef.current?.();
  }, [manualLatencyMs]);

  useEffect(() => {
    playbackRateRef.current = playbackRate;
    if (playbackRate > 0) {
      clockRef.current?.setExpectedRate(playbackRate);
    }
  }, [playbackRate]);

  useEffect(() => {
    transportDelayMsRef.current = transportDelayMs;
    clockRef.current?.setTransportLatencyMs(transportDelayMs);
  }, [transportDelayMs]);

  useEffect(() => {
    voiceSyncEnabledRef.current = voiceSyncEnabled;
    if (!voiceSyncEnabled) {
      vocalEngineRef.current?.reset(false);
      clockRef.current?.setVocalOffsetMs(0);
    }
  }, [voiceSyncEnabled]);

  useEffect(() => {
    clockRef.current?.setLimitVocalWhenCalibrated(limitVocalWhenCalibrated);
  }, [limitVocalWhenCalibrated]);

  useEffect(() => {
    onClockConfidenceChangeRef.current = onClockConfidenceChange;
  }, [onClockConfidenceChange]);

  useEffect(() => {
    onSyncTelemetryChangeRef.current = onSyncTelemetryChange;
  }, [onSyncTelemetryChange]);

  const setWordSpans = useCallback(
    (lineIndex: number, spans: HTMLElement[]) => {
      wordSpansByLine.current.set(lineIndex, spans);
    },
    [],
  );

  const setWordData = useCallback(
    (
      lineIndex: number,
      words: { timeMs: number; endMs: number }[],
    ) => {
      if (wordDataByLine.current.get(lineIndex) === words) return;
      wordDataByLine.current.set(lineIndex, words);
      if (lastEstimatedMsRef.current !== null) {
        paintLineWords(lineIndex, lastEstimatedMsRef.current, lastIsStaleRef.current);
      }
    },
    [paintLineWords],
  );

  const clearWordSpans = useCallback((lineIndex: number) => {
    wordSpansByLine.current.delete(lineIndex);
    pronunciationSpansByLine.current.delete(lineIndex);
    pronunciationDataByLine.current.delete(lineIndex);
    translationSpansByLine.current.delete(lineIndex);
    translationDataByLine.current.delete(lineIndex);
    wordDataByLine.current.delete(lineIndex);
    paintedLinesRef.current.delete(lineIndex);
    unfinishedLinesRef.current.delete(lineIndex);
  }, []);

  const registerWordSpan = useCallback(
    (
      lineIndex: number,
      wordIndex: number,
      totalWords: number,
      el: HTMLElement | null,
    ) => {
      if (!el) return;
      let lineSpans = wordSpansByLine.current.get(lineIndex);
      if (!lineSpans || lineSpans.length !== totalWords) {
        lineSpans = new Array(totalWords);
        wordSpansByLine.current.set(lineIndex, lineSpans);
      }
      lineSpans[wordIndex] = el;
    },
    [],
  );

  const registerPronunciationSpan = useCallback((lineIndex: number, wordIndex: number, totalWords: number, el: HTMLElement | null) => {
    if (!el) return;
    let spans = pronunciationSpansByLine.current.get(lineIndex);
    if (!spans || spans.length !== totalWords) {
      spans = new Array(totalWords);
      pronunciationSpansByLine.current.set(lineIndex, spans);
    }
    spans[wordIndex] = el;
    const words = pronunciationDataByLine.current.get(lineIndex);
    if (words && words.length === totalWords && lastEstimatedMsRef.current !== null) {
      el.style.setProperty('--pronunciation-progress', `${computeProsodicWordProgress(lastEstimatedMsRef.current, words[wordIndex])}%`);
    }
  }, []);

  const setPronunciationData = useCallback((lineIndex: number, words: { timeMs: number; endMs: number }[]) => {
    if (pronunciationDataByLine.current.get(lineIndex) === words) return;
    pronunciationDataByLine.current.set(lineIndex, words);
    if (lastEstimatedMsRef.current !== null) paintLineWords(lineIndex, lastEstimatedMsRef.current, lastIsStaleRef.current);
  }, [paintLineWords]);

  const registerTranslationSpan = useCallback((lineIndex: number, sylIndex: number, totalSyls: number, el: HTMLElement | null) => {
    if (!el) return;
    let spans = translationSpansByLine.current.get(lineIndex);
    if (!spans || spans.length !== totalSyls) {
      spans = new Array(totalSyls);
      translationSpansByLine.current.set(lineIndex, spans);
    }
    spans[sylIndex] = el;
    const syls = translationDataByLine.current.get(lineIndex);
    if (syls && syls.length === totalSyls && lastEstimatedMsRef.current !== null) {
      el.style.setProperty('--translation-progress', `${computeProsodicWordProgress(lastEstimatedMsRef.current, syls[sylIndex])}%`);
    }
  }, []);

  const setTranslationData = useCallback((lineIndex: number, syls: { timeMs: number; endMs: number }[]) => {
    if (translationDataByLine.current.get(lineIndex) === syls) return;
    translationDataByLine.current.set(lineIndex, syls);
    if (lastEstimatedMsRef.current !== null) paintLineWords(lineIndex, lastEstimatedMsRef.current, lastIsStaleRef.current);
  }, [paintLineWords]);

  useEffect(() => {
    let rafId = 0;

    const isHidden = () =>
      typeof document !== "undefined" && document.visibilityState === "hidden";

    const shouldRunLoop = () =>
      isPlayingRef.current &&
      isActuallySyncedRef.current &&
      syncedLinesRef.current.length > 0 &&
      !isHidden();

    const stopLoop = () => {
      if (rafId !== 0) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const runTick = (scheduleNext: boolean) => {
      rafId = 0;
      const lines = syncedLinesRef.current;
      const tagFlags = tagLinesRef.current;
      const isSynced = isActuallySyncedRef.current;
      const playing = isPlayingRef.current;
      const now = performance.now();

      let estimated: number;
      let wordEstimated: number;
      let isStale = false;

      if (usePllClockRef.current && clockRef.current) {
        const clock = clockRef.current;
        const audioCtx = useLocalAudioRef.current ? getLiveAudioContext() : null;
        if (sharedClockRef.current) {
          sharedLyricsClock.syncAutoLatency(audioCtx, now);
        } else {
          clock.setAutoLatencyMs(Math.min(MAX_AUTO_OUTPUT_LATENCY_MS, readLiveAudioPipelineDelayMs(audioCtx)));
        }
        clock.setManualLatencyMs(manualLatencyMsRef.current);

        let voiceActive = false;
        const audio = useLocalAudioRef.current ? getLiveAudioElement() : null;
        if (audio && playing && !audio.paused && !audio.ended) {
          clock.setTransportLatencyMs(0);
          const liveAudioPosMs = Math.max(0, audio.currentTime * 1000 + offsetMsRef.current);
          const obsRes = sharedClockRef.current
            ? sharedLyricsClock.observeAudio(audio, now, offsetMsRef.current, audioCtx)
            : observeAudioElement(audio, clock, now, offsetMsRef.current);
          if (obsRes === "resync") {
            vocalEngineRef.current?.reset(false);
            slewedVocalOffsetRef.current = 0;
            clock.setVocalOffsetMs(0);
          }

          if (voiceSyncEnabledRef.current && vocalEngineRef.current && isSynced && lines.length > 0) {
            const analyser = getLiveVocalAnalyser();
            if (analyser && analyser.frequencyBinCount > 0) {
              const binCount = analyser.frequencyBinCount;
              if (!freqBufferRef.current || freqBufferRef.current.length !== binCount) {
                freqBufferRef.current = new Uint8Array(binCount);
              }
              analyser.getByteFrequencyData(freqBufferRef.current);
              const prevBins = vocalEngineRef.current.ensurePrevBuffer(binCount);
              const sampleRate = audioCtx?.sampleRate ?? 48000;
              const features = analyzeVocalSpectrum(
                freqBufferRef.current,
                sampleRate,
                analyser.fftSize || binCount * 2,
                prevBins,
              );
              const vocalState = vocalEngineRef.current.processFrame({
                features,
                rawTrackPosMs: liveAudioPosMs,
                atMs: now,
                playing: !audio.paused && !audio.ended && audio.readyState >= 3,
                lines,
              });
              voiceActive = vocalState.isVoiceActive;
              // Rate-limit vocal sync adjustments to <= 20 ms/s so it never jerks lyrics
              const dtSec = lastVocalSlewAtRef.current > 0 ? Math.min(0.25, Math.max(0, (now - lastVocalSlewAtRef.current) / 1000)) : 0.016;
              lastVocalSlewAtRef.current = now;
              const maxStep = 20 * dtSec;
              const delta = vocalState.vocalOffsetMs - slewedVocalOffsetRef.current;
              slewedVocalOffsetRef.current += Math.max(-maxStep, Math.min(maxStep, delta));
              clock.setVocalOffsetMs(slewedVocalOffsetRef.current);
            } else {
              clock.setVocalOffsetMs(0);
            }
          } else {
            slewedVocalOffsetRef.current = 0;
            clock.setVocalOffsetMs(0);
          }
        } else {
          clock.setTransportLatencyMs(transportDelayMsRef.current);
          clock.setVocalOffsetMs(0);
        }

        const snap = clock.snapshot(now);
        if (lastConfidenceRef.current !== snap.confidence) {
          lastConfidenceRef.current = snap.confidence;
          onClockConfidenceChangeRef.current?.(snap.confidence);
        }

        if (onSyncTelemetryChangeRef.current && now - lastTelemetryEmitAtRef.current >= 850) {
          const roundedDelay = Math.round(snap.delayMs / 10) * 10;
          const roundedRate = Math.round(snap.measuredRate * 50) / 50;
          const roundedVocal = Math.round(snap.vocalOffsetMs / 10) * 10;
          const roundedAuto = Math.round((snap.autoCorrectionMs ?? 0) / 10) * 10;
          const roundedCap = snap.breakdown.vocalRangeCapMs;
          const key = `${snap.confidence}|${snap.delayStatus}|${roundedDelay}|${roundedRate}|${roundedVocal}|${roundedAuto}|${roundedCap}|${voiceActive ? 1 : 0}`;
          if (key !== lastTelemetryKeyRef.current) {
            lastTelemetryKeyRef.current = key;
            lastTelemetryEmitAtRef.current = now;
            onSyncTelemetryChangeRef.current({
              confidence: snap.confidence,
              delayStatus: snap.delayStatus,
              delayMs: snap.delayMs,
              driftMs: snap.driftMs,
              jitterMs: snap.jitterMs,
              measuredRate: snap.measuredRate,
              vocalOffsetMs: snap.vocalOffsetMs,
              voiceActive,
              autoCorrectionMs: snap.autoCorrectionMs,
              breakdown: snap.breakdown,
            });
          }
        }

        isStale = snap.playing && snap.confidence === "stale";

        estimated = Math.min(
          durationMsRef.current || Infinity,
          Math.max(0, snap.positionMs + (snap.playing ? leadMsRef.current : 0)),
        );
        wordEstimated = Math.min(
          durationMsRef.current || Infinity,
          Math.max(0, snap.positionMs + (snap.playing ? wordLeadMsRef.current : 0)),
        );
      } else {
        const baseEstimated = playing
          ? Math.min(
              durationMsRef.current || Infinity,
              Math.max(
                0,
                anchorPosRef.current +
                  boundedPlaybackElapsed(
                    now,
                    anchorTimeRef.current,
                    Date.now(),
                    playbackValidUntilRef.current,
                  ),
              ),
            )
          : anchorPosRef.current;
        estimated = Math.min(
          durationMsRef.current || Infinity,
          Math.max(0, baseEstimated + (playing ? leadMsRef.current : 0)),
        );
        wordEstimated = Math.min(
          durationMsRef.current || Infinity,
          Math.max(0, baseEstimated + (playing ? wordLeadMsRef.current : 0)),
        );
      }

      let newMainLineIndex = -1;
      if (isSynced && lines.length > 0) {
        let low = 0;
        let high = lines.length - 1;
        while (low <= high) {
          const mid = (low + high) >>> 1;
          if (lines[mid].timeMs <= estimated) {
            newMainLineIndex = mid;
            low = mid + 1;
          } else {
            high = mid - 1;
          }
        }
        while (newMainLineIndex >= 0 && tagFlags[newMainLineIndex]) {
          newMainLineIndex--;
        }
      }

      const newActiveIndices: number[] = [];
      if (newMainLineIndex >= 0) {
        newActiveIndices.push(newMainLineIndex);
        for (let i = newMainLineIndex + 1; i < lines.length; i++) {
          if (tagFlags[i]) {
            if (estimated >= lines[i].timeMs) {
              newActiveIndices.push(i);
            }
          } else {
            break;
          }
        }
      }

      let changed =
        newActiveIndices.length !== activeLineIndicesRef.current.length;
      if (!changed) {
        for (let k = 0; k < newActiveIndices.length; k++) {
          if (newActiveIndices[k] !== activeLineIndicesRef.current[k]) {
            changed = true;
            break;
          }
        }
      }

      const previousIndices = activeLineIndicesRef.current;
      const movedBack = wordEstimated < (lastEstimatedMsRef.current ?? wordEstimated);
      if (changed) {
        activeLineIndicesRef.current = newActiveIndices;
        onActiveLineChangeRef.current(newActiveIndices);
      }

      lastEstimatedMsRef.current = wordEstimated;
      lastIsStaleRef.current = isStale;

      if (changed) {
        lastWordPaintAtRef.current = now;
        const toUpdate = new Set(movedBack || isStale ? paintedLinesRef.current : unfinishedLinesRef.current);
        for (const idx of previousIndices) toUpdate.add(idx);
        for (const idx of newActiveIndices) {
          toUpdate.add(idx);
        }
        for (const idx of toUpdate) {
          paintLineWords(idx, wordEstimated, isStale);
        }
      } else if (!isStale && now - lastWordPaintAtRef.current >= 32) {
        lastWordPaintAtRef.current = now;
        for (const idx of newActiveIndices) {
          paintLineWords(idx, wordEstimated, false);
        }
      }

      if (scheduleNext && shouldRunLoop() && rafId === 0) {
        rafId = requestAnimationFrame(onFrame);
      }
    };

    const onFrame = () => {
      runTick(true);
    };

    const syncAndSchedule = () => {
      stopLoop();
      runTick(true);
    };

    const syncOnce = () => {
      if (rafId === 0) {
        runTick(false);
      }
    };

    syncAndScheduleRef.current = syncAndSchedule;
    syncOnceRef.current = syncOnce;

    const handleVisibilityChange = () => {
      if (isHidden()) {
        stopLoop();
      } else if (shouldRunLoop()) {
        const now = performance.now();
        anchorPosRef.current = positionMsRef.current;
        anchorTimeRef.current = now;
        const audio = useLocalAudioRef.current ? getLiveAudioElement() : null;
        const internalPlaying =
          audio && !audio.paused && !audio.ended && audio.readyState >= 3;
        if (!internalPlaying && clockRef.current) {
          clockRef.current.observe({
            positionMs: Math.max(0, positionMsRef.current),
            at: now,
            playing: isPlayingRef.current,
          });
        }
        syncAndSchedule();
      }
    };

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", handleVisibilityChange);
    }

    const unsubSeek = sharedClockRef.current
      ? sharedLyricsClock.subscribeSeek(() => {
          syncOnce();
        })
      : undefined;

    syncAndSchedule();

    return () => {
      stopLoop();
      syncAndScheduleRef.current = null;
      syncOnceRef.current = null;
      unsubSeek?.();
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", handleVisibilityChange);
      }
    };
  }, []);

  return {
    setWordSpans,
    setWordData,
    setPronunciationData,
    setTranslationData,
    clearWordSpans,
    registerWordSpan,
    registerPronunciationSpan,
    registerTranslationSpan,
    observeExternalSample,
  };
}
