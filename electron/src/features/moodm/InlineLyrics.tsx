import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { useInRouterContext, useLocation } from 'react-router-dom';
import { useLyricsAnimator, type SyncedLine } from '@/features/lyrics/hooks/useLyricsAnimator';
import { parseRawLyrics } from '@/features/lyrics/engine/lyricsParser';
import {
  fetchLyricsUnified,
  findActiveLyricIndex,
  getCachedLyricsEntry,
  LYRICS_LEAD_MS,
  makeLyricsKey,
  setActiveLyricsTrackContext,
  subscribeLyricsService,
  type UnifiedLyricsEntry,
} from '@/features/lyrics/lyricsService';
import { useLyricsStore } from '@/features/lyrics/store/lyricsStore';
import { useLyricTranslations } from '@/features/lyrics/translations';
import { positionOf, useMoodm, useSmtcSyncSample, type Snapshot } from './state';
import { useMoodmLyricOffsets, usePlaybackClockSettings } from './lyricOffsets';
import { usePlayerStore } from '@/features/player/store/playerStore';

const EMPTY: SyncedLine[] = [];

const InlineLyricsClockBridge = memo(function InlineLyricsClockBridge({
  snapshot,
  own,
  isPlayingNow,
  offset,
  trackKey,
  observeExternalSample,
}: {
  snapshot: Snapshot | null;
  own: boolean;
  isPlayingNow: boolean;
  offset: number;
  trackKey: string;
  observeExternalSample: (sample: {
    positionMs: number;
    observedAtMonoMs?: number;
    transportDelayMs?: number;
    playbackValidUntilMs?: number;
  }) => void;
}) {
  const smtcSample = useSmtcSyncSample(own ? null : snapshot);

  useEffect(() => {
    if (!own) return;
    const pushLocal = (posMs: number) => {
      observeExternalSample({
        positionMs: Math.max(0, posMs + offset),
        transportDelayMs: 0,
        playbackValidUntilMs: isPlayingNow ? Date.now() + 5000 : 0,
      });
    };
    pushLocal(usePlayerStore.getState().positionMs);
    let lastPos = usePlayerStore.getState().positionMs;
    return usePlayerStore.subscribe((state) => {
      if (state.positionMs !== lastPos) {
        lastPos = state.positionMs;
        pushLocal(state.positionMs);
      }
    });
  }, [own, isPlayingNow, offset, trackKey, observeExternalSample]);

  useEffect(() => {
    if (own) return;
    const hasMono = typeof smtcSample.atMonoMs === 'number' && Number.isFinite(smtcSample.atMonoMs);
    const validUntil = !isPlayingNow
      ? 0
      : hasMono
        ? Date.now() - Math.max(0, performance.now() - smtcSample.atMonoMs!) + 5000
        : undefined;
    observeExternalSample({
      positionMs: Math.max(0, smtcSample.positionMs + offset),
      observedAtMonoMs: smtcSample.atMonoMs,
      transportDelayMs: smtcSample.transportDelayMs,
      playbackValidUntilMs: validUntil,
    });
  }, [
    own,
    isPlayingNow,
    offset,
    smtcSample.positionMs,
    smtcSample.atMonoMs,
    smtcSample.transportDelayMs,
    observeExternalSample,
  ]);

  return null;
});

function useOptionalPathname(): string {
  const inRouter = useInRouterContext();
  if (!inRouter) return '/';
  // eslint-disable-next-line react-hooks/rules-of-hooks
  return useLocation().pathname;
}

export const InlineLyrics = memo(function InlineLyrics() {
  const { snapshot, nativeSnapshot, isLocalPlayback, error } = useMoodm();
  const reduce = useReducedMotion();
  const pathname = useOptionalPathname();
  const suppressForFullLyrics = pathname === '/lyrics' || pathname === '/player';

  const track = snapshot?.Observed || snapshot?.Current;
  const localTrack = usePlayerStore(s => s.currentTrack);
  const localStatus = usePlayerStore(s => s.status);
  const localPlaybackRate = usePlayerStore(s => s.playbackRate);
  const isNativePlaying = nativeSnapshot?.Playback === 'Playing';
  const isLocalPlaying = localStatus === 'playing' || localStatus === 'loading';
  const own = Boolean(isLocalPlayback && localTrack && (isLocalPlaying || (localStatus === 'paused' && !isNativePlaying)));
  const offset = useMoodmLyricOffsets(s => (track?.TrackId ? s.offsets[track.TrackId] ?? 0 : 0));
  const pllEnabled = usePlaybackClockSettings(s => s.enabled);
  const voiceSyncEnabled = usePlaybackClockSettings(s => s.voiceSyncEnabled);
  const limitVocalWhenCalibrated = usePlaybackClockSettings(s => s.limitVocalWhenCalibrated);
  const activeDeviceId = usePlaybackClockSettings(s => s.activeDeviceId);
  const deviceLatencyMs = usePlaybackClockSettings(s => s.deviceLatenciesMs[activeDeviceId] ?? 0);

  const storeSyncedLines = useLyricsStore(s => s.syncedLines);
  const storePlainLyrics = useLyricsStore(s => s.plainLyrics);
  const storeTrackId = useLyricsStore(s => s.currentLyricsTrackId);

  const key = track ? makeLyricsKey(track.Title, track.Artist) : '';
  const trackIdentifier = track?.TrackId || key;

  const [entry, setEntry] = useState<UnifiedLyricsEntry | null>(() =>
    track && key ? getCachedLyricsEntry(track.Title, track.Artist) : null
  );
  const [active, setActive] = useState<number[]>([]);

  const isPlayingNow = !suppressForFullLyrics && !error && (own ? localStatus === 'playing' : snapshot?.Playback === 'Playing');
  const initialPosMs = useMemo(() => {
    const base = own ? usePlayerStore.getState().positionMs : positionOf(snapshot);
    return Math.max(0, base + offset);
  }, [own, snapshot, offset, key]);

  const [showTranslation, setShowTranslation] = useState(() => {
    try {
      return localStorage.getItem('moodm_translate_lyrics') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const handleSettings = () => {
      try {
        setShowTranslation(localStorage.getItem('moodm_translate_lyrics') === 'true');
      } catch {}
    };
    window.addEventListener('storage', handleSettings);
    window.addEventListener('moodm:settings-changed', handleSettings);
    return () => {
      window.removeEventListener('storage', handleSettings);
      window.removeEventListener('moodm:settings-changed', handleSettings);
    };
  }, []);

  useEffect(() => {
    setActive([]);
    if (!track || !key) {
      setActiveLyricsTrackContext(null, null);
      setEntry(null);
      return;
    }

    setActiveLyricsTrackContext(track.Title, track.Artist);
    const cached = getCachedLyricsEntry(track.Title, track.Artist);
    setEntry(cached);

    const controller = new AbortController();
    const unsub = subscribeLyricsService((updatedKey, updatedEntry) => {
      if (updatedKey === key && !controller.signal.aborted) {
        setEntry(updatedEntry);
      }
    });

    void fetchLyricsUnified({
      title: track.Title,
      artist: track.Artist,
      durationMs: track.DurationMs || 0,
      trackId: trackIdentifier,
      signal: controller.signal,
      publishToStore: true,
    })
      .then(value => {
        if (!controller.signal.aborted) {
          setEntry(value);
        }
      })
      .catch(() => {});

    return () => {
      controller.abort();
      unsub();
    };
  }, [key]);

  const loaded = entry?.key === key ? entry : track && key ? getCachedLyricsEntry(track.Title, track.Artist) : null;
  const storeMatchesTrack = Boolean(
    trackIdentifier &&
    (storeTrackId === trackIdentifier || storeTrackId === key) &&
    (storeSyncedLines.length > 0 || storePlainLyrics)
  );

  const lines = useMemo(() => {
    if (storeMatchesTrack && storeSyncedLines.length > 0) {
      return storeSyncedLines;
    }
    return loaded?.syncedLyrics
      ? parseRawLyrics(loaded.syncedLyrics, 'lrc', track?.DurationMs).syncedLines
      : EMPTY;
  }, [storeMatchesTrack, storeSyncedLines, loaded, track?.DurationMs]);

  const lineTexts = useMemo(() => lines.map(l => l.text), [lines]);
  const effectivePlain = storeMatchesTrack ? storePlainLyrics : loaded?.plainLyrics ?? null;
  const onActive = useCallback(
    (indices: number[]) =>
      setActive(old =>
        old.length === indices.length && old.every((n, i) => n === indices[i]) ? old : indices
      ),
    []
  );

  const { observeExternalSample } = useLyricsAnimator({
    syncedLines: lines,
    isActuallySynced: !suppressForFullLyrics && lines.length > 0,
    isPlaying: isPlayingNow,
    positionMs: initialPosMs,
    durationMs: track?.DurationMs || 0,
    offsetMs: offset,
    leadMs: LYRICS_LEAD_MS,
    wordLeadMs: 0,
    playbackValidUntilMs: isPlayingNow ? Date.now() + 5000 : 0,
    usePllClock: pllEnabled,
    sharedClock: true,
    manualLatencyMs: deviceLatencyMs,
    playbackRate: own ? localPlaybackRate : undefined,
    useLocalAudio: own,
    voiceSyncEnabled,
    limitVocalWhenCalibrated,
    onActiveLineChange: onActive,
  });

  const computedIdx = useMemo(() => {
    if (active.length > 0) return active[0];
    if (lines.length === 0) return -1;
    const pos = Math.max(0, (own ? usePlayerStore.getState().positionMs : positionOf(snapshot)) + offset + LYRICS_LEAD_MS);
    return Math.max(0, findActiveLyricIndex(lines, pos));
  }, [active, lines, own, snapshot, offset]);

  const line = computedIdx >= 0 ? lines[computedIdx]?.text : '';
  const plainSnippet = useMemo(() => {
    if (!effectivePlain) return '';
    const nonEmpty = effectivePlain
      .split(/\r?\n/)
      .map(s => s.trim())
      .filter(Boolean);
    return nonEmpty.slice(0, 2).join(' · ');
  }, [effectivePlain]);

  const translations = useLyricTranslations(
    lineTexts,
    showTranslation,
    computedIdx >= 0 ? computedIdx : 0
  );
  const translated = line ? translations.get(line) : null;

  return (
    <div className="moodm-inline-lyrics">
      {!suppressForFullLyrics && (
        <InlineLyricsClockBridge
          snapshot={snapshot}
          own={own}
          isPlayingNow={isPlayingNow}
          offset={offset}
          trackKey={key}
          observeExternalSample={observeExternalSample}
        />
      )}
      <motion.p
        key={`${key}-${computedIdx}`}
        initial={reduce ? false : { opacity: 0, y: 3 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reduce ? 0 : 0.2 }}
      >
        {!track
          ? 'Reproduce una pista para sincronizar la letra en tiempo real.'
          : !loaded && !storeMatchesTrack
          ? 'Sincronizando letra…'
          : loaded?.status === 'unavailable' && !storeMatchesTrack
          ? 'Motor de letras no disponible.'
          : loaded?.status === 'network' && !storeMatchesTrack
          ? 'No se pudo consultar la letra en este momento.'
          : loaded?.instrumental && !storeMatchesTrack
          ? '♪ Pieza instrumental'
          : lines.length
          ? line || lines[0]?.text || '♪ Intro instrumental…'
          : plainSnippet
          ? plainSnippet
          : 'Letra no disponible en catálogo para esta pista.'}
      </motion.p>
      {showTranslation && translations.error && <small role="status">{translations.error}</small>}
      {translated && <small className="moodm-inline-translation">{translated}</small>}
      {!translated && computedIdx >= 0 && lines[computedIdx + 1]?.text && (
        <small>{lines[computedIdx + 1].text}</small>
      )}
    </div>
  );
});
