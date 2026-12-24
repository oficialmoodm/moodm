import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SyncedLine, LyricsSyncTelemetry } from "./hooks/useLyricsAnimator";
import type {
  NemotronEnhanceLyricsResult,
  NemotronPublicConfig,
  NemotronSyncRecommendation,
} from "../../../electron/nemotron-lyrics";
import { useMoodmLyricOffsets } from "../moodm/lyricOffsets";

export interface NemotronLiveReport {
  updatedAt: number;
  kind: "enhance" | "sync" | "test" | "error";
  message: string;
  deltaMs?: number;
  confidence?: number;
  cached?: boolean;
}

export interface UseNemotronLyricsParams {
  trackKey: string;
  trackId?: string;
  title: string;
  artist: string;
  source?: string;
  audioMode: "audio" | "smtc";
  durationMs?: number;
  playing: boolean;
  lines: SyncedLine[];
  currentOffsetMs: number;
  syncTelemetry: LyricsSyncTelemetry | null;
}

function getNemotronApi() {
  return window.moodmElectron?.moodmNemotron ?? null;
}

/**
 * Applies Nemotron 4 structural / cleaning / tempo patches to parsed SyncedLine[].
 * Never drops all lines; keeps timestamps monotonic and safe.
 */
export function applyNemotronPatches(
  lines: SyncedLine[],
  enhancement: NemotronEnhanceLyricsResult | null,
): SyncedLine[] {
  if (!enhancement || !enhancement.ok || !enhancement.patches.length || !lines.length) {
    return lines;
  }
  const patchByIdx = new Map(enhancement.patches.map((p) => [p.index, p]));
  const result: SyncedLine[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const patch = patchByIdx.get(i);
    if (!patch) {
      result.push(line);
      continue;
    }
    if (patch.drop) continue;

    const nextText = patch.cleanText && patch.cleanText.trim() ? patch.cleanText.trim() : line.text;
    let nextWords = line.words;
    if (patch.tempoFactor && patch.tempoFactor !== 1 && line.words && line.words.length > 0) {
      const startBase = line.timeMs;
      nextWords = line.words.map((w) => {
        const relStart = (w.timeMs - startBase) / patch.tempoFactor!;
        const relEnd = (w.endMs - startBase) / patch.tempoFactor!;
        return {
          ...w,
          timeMs: Math.round(startBase + relStart),
          endMs: Math.max(Math.round(startBase + relStart + 40), Math.round(startBase + relEnd)),
        };
      });
    }

    result.push({
      ...line,
      text: nextText,
      words: nextWords,
    });
  }

  return result.length >= 2 ? result : lines;
}

export function useNemotronLyricsEngine(params: UseNemotronLyricsParams) {
  const {
    trackKey,
    trackId,
    title,
    artist,
    source,
    audioMode,
    durationMs,
    playing,
    lines,
    currentOffsetMs,
    syncTelemetry,
  } = params;

  const setTrackOffset = useMoodmLyricOffsets((s) => s.setOffset);
  const [config, setConfig] = useState<NemotronPublicConfig | null>(null);
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<NemotronLiveReport | null>(null);
  const [enhancementByTrack, setEnhancementByTrack] = useState<Record<string, NemotronEnhanceLyricsResult>>({});

  const enhancedRequestedRef = useRef<Set<string>>(new Set());
  const syncCountByTrackRef = useRef<Map<string, number>>(new Map());
  const lastSyncAttemptAtRef = useRef<number>(0);
  const latestTelemetryRef = useRef<LyricsSyncTelemetry | null>(syncTelemetry);
  const latestOffsetRef = useRef<number>(currentOffsetMs);

  latestTelemetryRef.current = syncTelemetry;
  latestOffsetRef.current = currentOffsetMs;

  const refreshConfig = useCallback(async () => {
    const api = getNemotronApi();
    if (!api) return null;
    const cfg = await api.getConfig().catch(() => null);
    if (cfg) setConfig(cfg);
    return cfg;
  }, []);

  useEffect(() => {
    void refreshConfig();
  }, [refreshConfig]);

  const saveConfig = useCallback(
    async (patch: Parameters<NonNullable<ReturnType<typeof getNemotronApi>>["saveConfig"]>[0]) => {
      const api = getNemotronApi();
      if (!api) return null;
      const updated = await api.saveConfig(patch).catch(() => null);
      if (updated) setConfig(updated);
      return updated;
    },
    [],
  );

  const testConnection = useCallback(async () => {
    const api = getNemotronApi();
    if (!api) return { ok: false, message: "Disponible solo en la app de escritorio." };
    setBusy(true);
    try {
      const res = await api.testConnection();
      setReport({
        updatedAt: Date.now(),
        kind: res.ok ? "test" : "error",
        message: res.message || res.error || (res.ok ? "Conectado a Nemotron 4" : "Error de conexión"),
      });
      await refreshConfig();
      return res;
    } finally {
      setBusy(false);
    }
  }, [refreshConfig]);

  const runEnhanceLyrics = useCallback(
    async (force = false) => {
      const api = getNemotronApi();
      if (!api || !config?.enabled || !config.hasApiKey || !trackKey || lines.length < 3) return null;
      if (!force && enhancedRequestedRef.current.has(trackKey)) return null;
      enhancedRequestedRef.current.add(trackKey);

      setBusy(true);
      try {
        const res = await api.enhanceLyrics({
          trackKey,
          title,
          artist,
          durationMs,
          lines: lines.slice(0, 90).map((l) => ({ timeMs: l.timeMs, text: l.text })),
          force,
        });
        if (res.ok) {
          setEnhancementByTrack((prev) => ({ ...prev, [trackKey]: res }));
          if (
            trackId &&
            res.confidence >= 0.65 &&
            Math.abs(res.globalOffsetAdjustMs) >= 40 &&
            latestOffsetRef.current === 0
          ) {
            setTrackOffset(trackId, res.globalOffsetAdjustMs);
          }
          setReport({
            updatedAt: Date.now(),
            kind: "enhance",
            message: res.summary,
            deltaMs: res.globalOffsetAdjustMs,
            confidence: res.confidence,
            cached: res.cached,
          });
        } else if (res.error) {
          setReport({ updatedAt: Date.now(), kind: "error", message: res.error });
        }
        return res;
      } finally {
        setBusy(false);
      }
    },
    [artist, config?.enabled, config?.hasApiKey, durationMs, lines, setTrackOffset, title, trackId, trackKey],
  );

  const runSyncAnalysis = useCallback(
    async (manual = false): Promise<NemotronSyncRecommendation | null> => {
      const api = getNemotronApi();
      if (!api || !config?.enabled || !config.hasApiKey || !trackKey || !title) return null;
      const telemetry = latestTelemetryRef.current;
      const now = Date.now();
      if (!manual && now - lastSyncAttemptAtRef.current < 25_000) return null;

      const count = syncCountByTrackRef.current.get(trackKey) ?? 0;
      if (!manual && count >= 3) return null;

      lastSyncAttemptAtRef.current = now;
      syncCountByTrackRef.current.set(trackKey, count + 1);
      setBusy(true);

      try {
        const res = await api.analyzeSync({
          trackKey,
          title,
          artist,
          source,
          audioMode,
          durationMs,
          currentOffsetMs: latestOffsetRef.current,
          driftMs: telemetry?.delayMs ?? 0,
          measuredRate: telemetry?.measuredRate ?? 1,
          autoLatencyMs: telemetry?.breakdown?.autoLatencyMs ?? 0,
          manualLatencyMs: telemetry?.breakdown?.manualLatencyMs ?? 0,
          transportLatencyMs: telemetry?.breakdown?.transportLatencyMs ?? 0,
          sampleLines: lines.slice(0, 10).map((l) => ({ timeMs: l.timeMs, text: l.text })),
        });

        if (res.ok) {
          let appliedDelta = 0;
          if (trackId && res.confidence >= 0.62 && Math.abs(res.recommendedOffsetDeltaMs) >= 25) {
            // Smooth 50% incremental slew capped to ±250ms per cycle so lyrics never jump abruptly
            appliedDelta = Math.max(-250, Math.min(250, Math.round(res.recommendedOffsetDeltaMs * 0.5)));
            setTrackOffset(trackId, latestOffsetRef.current + appliedDelta);
          }
          setReport({
            updatedAt: Date.now(),
            kind: "sync",
            message: res.reason,
            deltaMs: appliedDelta,
            confidence: res.confidence,
          });
        } else if (res.error) {
          setReport({ updatedAt: Date.now(), kind: "error", message: res.error });
        }
        return res;
      } finally {
        setBusy(false);
      }
    },
    [artist, audioMode, config?.enabled, config?.hasApiKey, durationMs, lines, setTrackOffset, source, title, trackId, trackKey],
  );

  // Automatic background lyrics enhancement on track change
  useEffect(() => {
    if (!config?.enabled || !config.hasApiKey || !config.autoEnhanceLyrics) return;
    if (!trackKey || lines.length < 3) return;
    const timer = window.setTimeout(() => {
      void runEnhanceLyrics(false);
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [config?.autoEnhanceLyrics, config?.enabled, config?.hasApiKey, lines.length, runEnhanceLyrics, trackKey]);

  // Continuous background sync monitoring while playing
  useEffect(() => {
    if (!config?.enabled || !config.hasApiKey || !config.continuousSync || !playing || !trackKey) return;
    const interval = window.setInterval(() => {
      const tel = latestTelemetryRef.current;
      if (!tel) return;
      const drift = Math.abs(tel.delayMs || 0);
      const count = syncCountByTrackRef.current.get(trackKey) ?? 0;
      if (count === 0 || drift >= 55) {
        void runSyncAnalysis(false);
      }
    }, 18_000);
    return () => window.clearInterval(interval);
  }, [config?.continuousSync, config?.enabled, config?.hasApiKey, playing, runSyncAnalysis, trackKey]);

  const activeEnhancement = trackKey ? enhancementByTrack[trackKey] ?? null : null;
  const enhancedLines = useMemo(
    () => applyNemotronPatches(lines, activeEnhancement),
    [lines, activeEnhancement],
  );

  return {
    config,
    busy,
    report,
    enhancedLines,
    activeEnhancement,
    saveConfig,
    testConnection,
    runEnhanceLyrics,
    runSyncAnalysis,
  };
}
