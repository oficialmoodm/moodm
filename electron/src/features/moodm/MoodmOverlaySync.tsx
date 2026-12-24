import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { positionOf, useArtwork, useMoodm } from './state';
import type { OverlayStatePayload, OverlayLyricLine, OverlayTrackInfo } from '@/features/overlay/contracts';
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
import {
  setTranslationLanguage,
  useLyricTranslations,
  useTranslationPreferences,
} from '@/features/lyrics/translations';
import { usePlayerStore } from '@/features/player/store/playerStore';
import { playerEngine } from '@/features/player/engine/playerEngine';
import { artworkPalette } from './atmosphere';
import { useAppVolume } from './volumeControl';
import { useLyricsPersonalization } from './lyricsPersonalization';
import { useMoodmLyricOffsets } from './lyricOffsets';
import { usePulseStore } from '@/features/pulse/pulseStore';
import { normalizeUndertoneIdentity, useUndertoneBridgeStore } from '@/features/undertone/undertoneStore';
import { useMeshBridge, type MeshPlaybackSnapshot } from './useMeshBridge';

const HISTORY_ART_CACHE_MAX = 120;
const HEARTBEAT_INTERVAL_MS = 1200;

function computeMeshPositionMs(meshSnap: MeshPlaybackSnapshot | null): number {
  if (!meshSnap) return 0;
  const basePos = meshSnap.positionMs ?? 0;
  if (meshSnap.state !== 'Playing') return Math.round(basePos);
  const baseTime = meshSnap.observedAtUnixMs || Date.now();
  const rate = meshSnap.playbackRate > 0 ? meshSnap.playbackRate : 1;
  const duration = meshSnap.durationMs || 0;
  const elapsed = Math.max(0, Date.now() - baseTime) * rate;
  const next = basePos + elapsed;
  return Math.round(duration > 0 ? Math.min(duration, next) : next);
}

/** Connect desktop Overlay and Nova taskbar widget to Moodm session, colors, volume, history covers, queue, and synced lyrics. */
export function MoodmOverlaySync() {
  const { snapshot, sessions, favorites, toggleFavorite, error } = useMoodm();
  const { meshStatus, isMeshAuthoritative, sendMeshControl } = useMeshBridge();
  const meshSnap = isMeshAuthoritative ? meshStatus?.snapshot ?? null : null;
  const moodmTrack = usePlayerStore((state) => state.currentTrack);
  const playerStatus = usePlayerStore((state) => state.status);
  const moodmDurationMs = usePlayerStore((state) => state.durationMs);
  const queue = usePlayerStore((state) => state.queue);
  const currentIndex = usePlayerStore((state) => state.currentIndex);
  const isShuffle = usePlayerStore((state) => state.shuffle);
  const repeatMode = usePlayerStore((state) => state.repeat);
  const isNativePlaying = meshSnap ? meshSnap.state === 'Playing' : snapshot?.Playback === 'Playing';
  const isLocalPlaying = playerStatus === 'playing' || playerStatus === 'loading';
  const ownPlayback = Boolean(moodmTrack && (isLocalPlaying || (playerStatus === 'paused' && !isNativePlaying)));
  const legacyNativeTrack = snapshot?.Observed || snapshot?.Current;
  const nativeTrack = useMemo(() => {
    if (meshSnap) {
      return {
        TrackId: meshSnap.trackId,
        Title: meshSnap.title,
        Artist: meshSnap.artist,
        Album: meshSnap.album,
        ArtworkPath: meshSnap.artworkPath || legacyNativeTrack?.ArtworkPath || '',
        DurationMs: meshSnap.durationMs,
        Source: meshSnap.sourceId,
      };
    }
    return legacyNativeTrack;
  }, [meshSnap, legacyNativeTrack]);
  const track = useMemo(() => {
    if (ownPlayback && moodmTrack) {
      const artistStr =
        typeof moodmTrack.artists === 'string'
          ? moodmTrack.artists
          : Array.isArray((moodmTrack as any).artists)
            ? (moodmTrack as any).artists.map((a: any) => (typeof a === 'string' ? a : a?.name || '')).filter(Boolean).join(', ')
            : (moodmTrack as any).artist || '';
      const albumTitle =
        typeof moodmTrack.album === 'string'
          ? moodmTrack.album
          : (moodmTrack.album as any)?.title || '';
      return {
        TrackId: moodmTrack.id,
        Title: moodmTrack.title || '',
        Artist: artistStr,
        Album: albumTitle,
        ArtworkPath: moodmTrack.coverUrl || nativeTrack?.ArtworkPath || '',
        DurationMs: moodmDurationMs || moodmTrack.durationMs || nativeTrack?.DurationMs || 0,
        Source: 'Moodm',
      };
    }
    return nativeTrack;
  }, [ownPlayback, moodmTrack, moodmDurationMs, nativeTrack]);

  const artwork = useArtwork(track?.ArtworkPath, track?.Title || '', track?.Artist || '', track?.Album || '');
  const lyricOffsetMs = useMoodmLyricOffsets((s) => (track?.TrackId ? s.offsets[track.TrackId] ?? 0 : 0));
  const volumeControllable = !!moodmTrack && ['playing', 'paused', 'loading'].includes(playerStatus);

  const volumeCtrl = useAppVolume(track?.Source, volumeControllable);
  const [lyricsFx, setLyricsFx] = useLyricsPersonalization();
  const utLiveMap = useUndertoneBridgeStore((s) => s.liveInfoByTrack);
  const { undertoneHints } = usePulseStore();
  const utIdentity = track?.Title ? normalizeUndertoneIdentity(track.Title, track.Artist || '') : '';
  const utLive = utIdentity ? utLiveMap[utIdentity] : undefined;
  const utHint = utIdentity ? undertoneHints[utIdentity] : undefined;

  // Read live playback position on demand without subscribing the sync root to 4-15Hz positionMs ticks
  const getCurrentPositionMs = useCallback((): number => {
    if (ownPlayback) {
      if (isLocalPlaying && typeof window !== 'undefined') {
        const audioEl = (window as unknown as { __moodm_audio?: HTMLAudioElement }).__moodm_audio;
        if (audioEl && !audioEl.paused && Number.isFinite(audioEl.currentTime) && audioEl.currentTime > 0) {
          return Math.round(audioEl.currentTime * 1000);
        }
      }
      return usePlayerStore.getState().positionMs;
    }
    if (meshSnap) {
      return computeMeshPositionMs(meshSnap);
    }
    return positionOf(snapshot);
  }, [ownPlayback, isLocalPlaying, meshSnap, snapshot]);

  // Dynamic song color palette extracted from active cover art
  const [palette, setPalette] = useState<{ primary: string; secondary: string }>({
    primary: '92 128 210',
    secondary: '22 28 46',
  });
  useEffect(() => {
    let cancelled = false;
    if (!artwork) {
      setPalette({ primary: '92 128 210', secondary: '22 28 46' });
      return;
    }
    void artworkPalette(artwork).then((pal) => {
      if (!cancelled && pal) {
        setPalette({
          primary: pal.primary.join(' '),
          secondary: pal.secondary.join(' '),
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [artwork]);

  // Cache resolved artwork URLs for recent listening history items (bounded + batched)
  const historyArtCacheRef = useRef<Map<string, string>>(new Map());
  const pendingArtRef = useRef<Set<string>>(new Set());
  const [historyArtTick, setHistoryArtTick] = useState(0);

  useEffect(() => {
    const paths = [...new Set((sessions || []).slice(0, 30).map((s: any) => s?.ArtworkPath).filter(Boolean))] as string[];
    const resolver = window.moodmElectron?.moodmArtwork;
    if (!resolver) return;
    let mounted = true;
    const toFetch: string[] = [];
    for (const p of paths) {
      if (p.startsWith('http') || p.startsWith('data:') || p.startsWith('blob:') || p.startsWith('/')) continue;
      if (historyArtCacheRef.current.has(p) || pendingArtRef.current.has(p)) continue;
      pendingArtRef.current.add(p);
      toFetch.push(p);
    }
    if (toFetch.length === 0) return;

    void Promise.allSettled(
      toFetch.map(async (p) => {
        try {
          const resolved = await resolver(p);
          if (resolved) {
            if (historyArtCacheRef.current.size >= HISTORY_ART_CACHE_MAX) {
              const oldest = historyArtCacheRef.current.keys().next().value;
              if (oldest !== undefined) historyArtCacheRef.current.delete(oldest);
            }
            historyArtCacheRef.current.set(p, resolved);
            return true;
          }
        } catch {} finally {
          pendingArtRef.current.delete(p);
        }
        return false;
      }),
    ).then((results) => {
      if (mounted && results.some((r) => r.status === 'fulfilled' && r.value)) {
        setHistoryArtTick((t) => t + 1);
      }
    });

    return () => {
      mounted = false;
    };
  }, [sessions]);

  const current = useRef({ snapshot, track, toggleFavorite, volumeControllable, volumeCtrl, setLyricsFx, meshStatus, isMeshAuthoritative, sendMeshControl });
  current.current = { snapshot, track, toggleFavorite, volumeControllable, volumeCtrl, setLyricsFx, meshStatus, isMeshAuthoritative, sendMeshControl };

  const [serviceEntry, setServiceEntry] = useState<UnifiedLyricsEntry | null>(null);
  const pronunciationCacheRef = useRef<Map<string, string>>(new Map());
  const [pronTick, setPronTick] = useState(0);

  const storeSyncedLines = useLyricsStore((s) => s.syncedLines);
  const storePlainLyrics = useLyricsStore((s) => s.plainLyrics);
  const storeTrackId = useLyricsStore((s) => s.currentLyricsTrackId);

  const lyricsKey = track?.Title ? makeLyricsKey(track.Title, track.Artist || '') : '';
  const trackIdentifier = track?.TrackId || lyricsKey;

  // Fetch and sync lyrics via unified lyricsService (deduplicated & connected to useLyricsStore)
  useEffect(() => {
    if (!track?.Title || !lyricsKey) {
      setActiveLyricsTrackContext(null, null);
      setServiceEntry(null);
      return;
    }

    setActiveLyricsTrackContext(track.Title, track.Artist || '');
    const cached = getCachedLyricsEntry(track.Title, track.Artist || '');
    setServiceEntry(cached);

    const controller = new AbortController();
    const unsub = subscribeLyricsService((updatedKey, updatedEntry) => {
      if (updatedKey === lyricsKey && !controller.signal.aborted) {
        setServiceEntry(updatedEntry);
      }
    });

    const storeAlreadyLoaded = Boolean(
      trackIdentifier &&
      (storeTrackId === trackIdentifier || storeTrackId === lyricsKey) &&
      (useLyricsStore.getState().syncedLines.length > 0 || useLyricsStore.getState().plainLyrics),
    );

    if (!storeAlreadyLoaded && !cached) {
      void fetchLyricsUnified({
        title: track.Title,
        artist: track.Artist || '',
        durationMs: track.DurationMs || 0,
        trackId: trackIdentifier,
        signal: controller.signal,
        publishToStore: true,
      })
        .then((res) => {
          if (!controller.signal.aborted) {
            setServiceEntry(res);
          }
        })
        .catch(() => {});
    }

    return () => {
      controller.abort();
      unsub();
    };
  }, [lyricsKey, trackIdentifier]);

  const storeMatchesTrack = Boolean(
    trackIdentifier &&
    (storeTrackId === trackIdentifier || storeTrackId === lyricsKey) &&
    (storeSyncedLines.length > 0 || storePlainLyrics),
  );

  const { lyricsLines, plainLyrics } = useMemo<{
    lyricsLines: OverlayLyricLine[];
    plainLyrics: string | undefined;
  }>(() => {
    if (storeMatchesTrack) {
      return {
        lyricsLines: storeSyncedLines.map((l) => ({ timeMs: l.timeMs, text: l.text })),
        plainLyrics: storePlainLyrics || undefined,
      };
    }
    const activeEntry =
      serviceEntry?.key === lyricsKey
        ? serviceEntry
        : track?.Title && lyricsKey
          ? getCachedLyricsEntry(track.Title, track.Artist || '')
          : null;
    if (activeEntry?.syncedLyrics) {
      const parsed = parseRawLyrics(activeEntry.syncedLyrics, 'lrc', track?.DurationMs);
      return {
        lyricsLines: (parsed.syncedLines || []).map((l) => ({ timeMs: l.timeMs, text: l.text })),
        plainLyrics: activeEntry.plainLyrics || undefined,
      };
    }
    if (activeEntry?.plainLyrics) {
      return { lyricsLines: [], plainLyrics: activeEntry.plainLyrics };
    }
    return { lyricsLines: [], plainLyrics: undefined };
  }, [storeMatchesTrack, storeSyncedLines, storePlainLyrics, serviceEntry, lyricsKey, track?.Title, track?.Artist, track?.DurationMs]);

  // Track widget window visibility so closed widgets don't cause periodic lyric/position polling
  const [widgetsOpen, setWidgetsOpen] = useState<{ overlay: boolean; nova: boolean }>(() => ({
    overlay: typeof window === 'undefined' || typeof window.moodmElectron?.isOverlayOpen !== 'function',
    nova: typeof window === 'undefined' || typeof window.moodmElectron?.isNovaOpen !== 'function',
  }));
  const widgetsOpenRef = useRef(widgetsOpen);
  widgetsOpenRef.current = widgetsOpen;

  const isPlaying = ownPlayback
    ? playerStatus === 'playing'
    : meshSnap
      ? meshSnap.state === 'Playing'
      : snapshot?.Playback === 'Playing' && !!snapshot.Observed;

  const refreshWidgetOpenState = useCallback(async () => {
    const api = window.moodmElectron;
    if (!api) return;
    let overlay = typeof api.isOverlayOpen !== 'function';
    let nova = typeof api.isNovaOpen !== 'function';
    try {
      if (typeof api.isOverlayOpen === 'function') {
        overlay = Boolean(await api.isOverlayOpen());
      }
    } catch {}
    try {
      if (typeof api.isNovaOpen === 'function') {
        nova = Boolean(await api.isNovaOpen());
      }
    } catch {}
    setWidgetsOpen((prev) =>
      prev.overlay === overlay && prev.nova === nova ? prev : { overlay, nova },
    );
  }, []);

  useEffect(() => {
    void refreshWidgetOpenState();
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        void refreshWidgetOpenState();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    const pollId = isPlaying ? window.setInterval(() => void refreshWidgetOpenState(), 2500) : null;
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      if (pollId !== null) window.clearInterval(pollId);
    };
  }, [isPlaying, refreshWidgetOpenState]);

  // Handle actions sent from overlay widget or Nova taskbar widget
  useEffect(() => {
    const handleAction = (action: any) => {
      const {
        snapshot: snap,
        track: trk,
        toggleFavorite: fav,
        volumeControllable: ownsAudio,
        volumeCtrl: vc,
        setLyricsFx: updateFx,
      } = current.current;

      if (action.type === 'setVolume') {
        const requested = Number(action.payload?.volume);
        if (Number.isFinite(requested)) vc.setVolume(Math.max(0, Math.min(1, requested)));
        return;
      }
      if (action.type === 'volumeUp') {
        vc.stepVolume(0.08);
        return;
      }
      if (action.type === 'volumeDown') {
        vc.stepVolume(-0.08);
        return;
      }
      if (action.type === 'setLanguagePrefs') {
        const p = action.payload || {};
        if (typeof p.source === 'string') setTranslationLanguage('source', p.source);
        if (typeof p.target === 'string') setTranslationLanguage('target', p.target);
        if (typeof p.translationEnabled === 'boolean') {
          try {
            localStorage.setItem('moodm_translate_lyrics', p.translationEnabled ? 'true' : 'false');
            window.dispatchEvent(new Event('moodm:settings-changed'));
          } catch {}
          updateFx({ showTranslation: p.translationEnabled });
        }
        if (typeof p.pronunciationEnabled === 'boolean') {
          updateFx({ showPronunciation: p.pronunciationEnabled });
        }
        return;
      }
      if (action.type === 'like' && trk?.TrackId) {
        void fav(trk.TrackId).catch(() => {});
        return;
      }
      if (ownsAudio) {
        if (action.type === 'next') void playerEngine.skipNext();
        else if (action.type === 'prev') void playerEngine.skipPrevious();
        else if (action.type === 'togglePlay') playerEngine.togglePlayPause();
        else if (action.type === 'play' && usePlayerStore.getState().status !== 'playing') playerEngine.togglePlayPause();
        else if (action.type === 'pause' && usePlayerStore.getState().status === 'playing') playerEngine.pause();
        else if (action.type === 'seek') {
          const ms = Number(action.payload?.positionMs ?? action.payload);
          if (Number.isFinite(ms)) playerEngine.seek(ms);
        } else if (action.type === 'toggleShuffle') {
          const s = usePlayerStore.getState();
          s.setShuffle(!s.shuffle);
        } else if (action.type === 'toggleRepeat') {
          const s = usePlayerStore.getState();
          const next = s.repeat === 'off' ? 'all' : s.repeat === 'all' ? 'one' : 'off';
          s.setRepeat(next);
        } else if (action.type === 'playTrackIndex') {
          const q = usePlayerStore.getState().queue;
          const idx = Number(action.payload?.index);
          if (q[idx]) void playerEngine.playTrack(q[idx]);
        } else if (action.type === 'playTrack') {
          if (action.payload) void playerEngine.playTrack(action.payload);
        }
        return;
      }

      if (action.type === 'playTrack' && action.payload) {
        const item = action.payload;
        void playerEngine.playTrack({
          id: item.id || `hist:${Date.now()}`,
          title: item.title || '',
          artists: item.artist || '',
          album: item.album ? { id: '', title: item.album } : undefined,
          coverUrl: item.coverUrl || '',
          durationMs: item.durationMs || 180000,
          playCount: 1,
        });
        return;
      }

      const {
        meshStatus: mStatus,
        isMeshAuthoritative: mAuth,
        sendMeshControl: mControl,
      } = current.current;

      const meshAction: 'next' | 'previous' | 'toggle' | null =
        action.type === 'next'
          ? 'next'
          : action.type === 'prev'
            ? 'previous'
            : action.type === 'togglePlay' ||
                (action.type === 'play' && (mAuth ? mStatus?.snapshot?.state !== 'Playing' : snap?.Playback !== 'Playing')) ||
                (action.type === 'pause' && (mAuth ? mStatus?.snapshot?.state === 'Playing' : snap?.Playback === 'Playing'))
              ? 'toggle'
              : null;

      if (mAuth && mStatus) {
        // Strict MESH 0.7 read-only guard: never dispatch external media controls while readOnly=true
        if (mStatus.readOnly) {
          return;
        }
        if (meshAction) {
          void mControl(meshAction).then((res) => {
            if (!res?.ok && mStatus.fallback) {
              const fallbackCmd =
                meshAction === 'next' ? 'media:next' : meshAction === 'previous' ? 'media:previous' : 'media:toggle';
              void window.moodmElectron?.moodmAgent(fallbackCmd).catch(() => {});
            }
          });
        }
        return;
      }

      const command =
        meshAction === 'next'
          ? 'media:next'
          : meshAction === 'previous'
            ? 'media:previous'
            : meshAction === 'toggle'
              ? 'media:toggle'
              : null;
      if (command) void window.moodmElectron?.moodmAgent(command).catch(() => {});
    };

    const cleanupOverlay = window.moodmElectron?.onOverlayAction?.(handleAction);
    const cleanupNova = window.moodmElectron?.onNovaAction?.(handleAction);
    return () => {
      cleanupOverlay?.();
      cleanupNova?.();
    };
  }, []);

  // Compute active lyric line index only when lyrics change or when an open widget is playing
  const [activeLineIdx, setActiveLineIdx] = useState<number | null>(() => {
    if (lyricsLines.length === 0) return null;
    const idx = findActiveLyricIndex(lyricsLines, getCurrentPositionMs() + LYRICS_LEAD_MS + lyricOffsetMs);
    return idx >= 0 ? idx : 0;
  });

  useEffect(() => {
    if (lyricsLines.length === 0) {
      setActiveLineIdx((prev) => (prev === null ? prev : null));
      return;
    }
    const updateActiveLine = () => {
      const idx = findActiveLyricIndex(lyricsLines, getCurrentPositionMs() + LYRICS_LEAD_MS + lyricOffsetMs);
      const next = idx >= 0 ? idx : 0;
      setActiveLineIdx((prev) => (prev === next ? prev : next));
    };
    updateActiveLine();
    if (!isPlaying || (!widgetsOpen.overlay && !widgetsOpen.nova)) return;
    const id = window.setInterval(updateActiveLine, 250);
    return () => window.clearInterval(id);
  }, [lyricsLines, lyricOffsetMs, isPlaying, widgetsOpen.overlay, widgetsOpen.nova, getCurrentPositionMs]);

  const lyricsLineTexts = useMemo(() => lyricsLines.map((line) => line.text), [lyricsLines]);
  const translationPreferences = useTranslationPreferences();
  const effectiveTranslationOn = translationPreferences.enabled || lyricsFx.showTranslation;
  const translations = useLyricTranslations(
    lyricsLineTexts,
    effectiveTranslationOn,
    activeLineIdx ?? 0,
  );

  // Fetch phonetic pronunciation around the active lyric lines when enabled
  useEffect(() => {
    if (!lyricsFx.showPronunciation || lyricsLines.length === 0) return;
    const pronFn = window.moodmElectron?.moodmPronunciation;
    if (!pronFn) return;
    const center = activeLineIdx ?? 0;
    const windowLines = lyricsLines.slice(Math.max(0, center - 2), Math.min(lyricsLines.length, center + 6));
    let cancelled = false;
    for (const line of windowLines) {
      const txt = (line.text || '').trim();
      if (!txt || txt === '♪' || pronunciationCacheRef.current.has(txt)) continue;
      pronunciationCacheRef.current.set(txt, '');
      void pronFn(txt)
        .then((res) => {
          if (cancelled || !res?.parts?.length) return;
          const phonetic = res.parts
            .map((p: any) => p.ipa || p.phonetic || p.text || '')
            .filter(Boolean)
            .join(' · ');
          if (phonetic) {
            pronunciationCacheRef.current.set(txt, phonetic);
            setPronTick((n) => n + 1);
          }
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [lyricsFx.showPronunciation, lyricsLines, activeLineIdx]);

  const resolveHistoryCover = (rawPath?: string) => {
    if (!rawPath) return undefined;
    if (rawPath.startsWith('http') || rawPath.startsWith('data:') || rawPath.startsWith('blob:') || rawPath.startsWith('/')) {
      return rawPath;
    }
    return historyArtCacheRef.current.get(rawPath) || undefined;
  };

  const historyItems = useMemo(() => {
    return (sessions || []).slice(0, 30).map((s: any) => ({
      id: s.Id || s.TrackId || `${s.Title}_${s.Artist}`,
      title: s.Title || '',
      artist: s.Artist || '',
      album: s.Album || '',
      coverUrl: resolveHistoryCover(s.ArtworkPath),
      startedAt: s.StartedAt,
      durationMs: s.DurationMs || 0,
    }));
  }, [sessions, historyArtTick]);

  // Build accurate Queue & Current Index (showing played Anterior tracks + Current + Upcoming)
  const { mappedQueue, resolvedCurrentIndex } = useMemo(() => {
    if (volumeControllable && queue && queue.length > 0) {
      const items: OverlayTrackInfo[] = queue.map((q) => {
        let artistStr = '';
        if (typeof (q as any).artists === 'string') artistStr = (q as any).artists;
        else if (Array.isArray((q as any).artists)) {
          artistStr = (q as any).artists.map((a: any) => (typeof a === 'string' ? a : a?.name || '')).filter(Boolean).join(', ');
        } else if (typeof (q as any).artist === 'string') artistStr = (q as any).artist;
        return {
          id: q.id,
          title: q.title || '',
          artist: artistStr,
          album: typeof q.album === 'string' ? q.album : (q.album as any)?.title || '',
          cover: q.coverUrl,
          coverUrl: q.coverUrl,
          durationMs: q.durationMs || 0,
        };
      });
      return { mappedQueue: items, resolvedCurrentIndex: Math.max(0, currentIndex) };
    }

    // External SMTC session fallback: previous recent tracks (marked Anterior) + active track (Ahora)
    const trail: OverlayTrackInfo[] = [];
    const activeKey = track ? `${track.Title.toLowerCase()}::${track.Artist.toLowerCase()}` : '';
    for (const h of historyItems.slice(0, 8)) {
      const k = `${(h.title || '').toLowerCase()}::${(h.artist || '').toLowerCase()}`;
      if (k === activeKey || !h.title) continue;
      if (trail.some((x) => `${x.title.toLowerCase()}::${x.artist.toLowerCase()}` === k)) continue;
      trail.unshift({
        id: h.id,
        title: h.title,
        artist: h.artist,
        album: h.album,
        cover: h.coverUrl,
        coverUrl: h.coverUrl,
        durationMs: h.durationMs,
      });
    }
    if (track) {
      trail.push({
        id: track.TrackId,
        title: track.Title,
        artist: track.Artist,
        album: track.Album,
        cover: artwork,
        coverUrl: artwork || undefined,
        durationMs: track.DurationMs,
      });
    }
    return { mappedQueue: trail, resolvedCurrentIndex: Math.max(0, trail.length - 1) };
  }, [volumeControllable, queue, currentIndex, historyItems, track, artwork]);

  // Memoize enriched lyrics lines so they NEVER rebuild on positionMs ticks
  const enrichedLyricsLines = useMemo(() => {
    if (lyricsLines.length === 0) return undefined;
    if (!effectiveTranslationOn && !lyricsFx.showPronunciation) {
      return lyricsLines;
    }
    return lyricsLines.map((line) => ({
      ...line,
      translation: effectiveTranslationOn ? translations.get(line.text) : undefined,
      pronunciation: lyricsFx.showPronunciation
        ? pronunciationCacheRef.current.get(line.text.trim()) || undefined
        : undefined,
    }));
  }, [lyricsLines, effectiveTranslationOn, translations, lyricsFx.showPronunciation, pronTick]);

  const trackPayload = useMemo<OverlayTrackInfo | null>(() => {
    if (!track) return null;
    return {
      id: track.TrackId,
      title: track.Title,
      artist: track.Artist,
      album: track.Album,
      cover: artwork,
      coverUrl: artwork || undefined,
      durationMs: track.DurationMs,
    };
  }, [track, artwork]);

  const undertonePayload = useMemo(() => {
    if (utLive) {
      return {
        bpm: utLive.bpm,
        keyLabel: utLive.keyLabel,
        meter: utLive.meter,
        activeChord: utLive.activeChord,
        energyPct: utLive.energyPct,
      };
    }
    if (utHint) {
      return {
        bpm: utHint.bpm,
        keyLabel: utHint.keyLabel,
        energyPct: utHint.energyPct,
      };
    }
    return null;
  }, [utLive, utHint]);

  const resolvedStatus: OverlayStatePayload['status'] = track
    ? ownPlayback && playerStatus === 'loading'
      ? 'buffering'
      : error && !ownPlayback && !meshSnap
        ? 'buffering'
        : isPlaying
          ? 'playing'
          : 'paused'
    : 'idle';

  const isLiked = !!track?.TrackId && Array.isArray(favorites) && favorites.includes(track.TrackId);

  const structuralPayload = useMemo<Omit<OverlayStatePayload, 'positionMs' | 'playbackValidUntilMs'>>(
    () => ({
      status: resolvedStatus,
      track: trackPayload,
      durationMs: track?.DurationMs || 0,
      volume: volumeCtrl.volume,
      volumeControllable: volumeCtrl.supported,
      volumeTarget: volumeCtrl.targetLabel,
      accentPrimary: palette.primary,
      accentSecondary: palette.secondary,
      translationEnabled: effectiveTranslationOn,
      translationSource: translationPreferences.source,
      translationTarget: translationPreferences.target,
      showPronunciation: lyricsFx.showPronunciation,
      isLiked,
      lyricsLines: enrichedLyricsLines,
      plainLyrics,
      activeLineIndex: activeLineIdx,
      queue: mappedQueue,
      history: historyItems,
      currentIndex: resolvedCurrentIndex,
      shuffle: isShuffle,
      repeat: repeatMode,
      undertone: undertonePayload,
    }),
    [
      resolvedStatus,
      trackPayload,
      track?.DurationMs,
      volumeCtrl.volume,
      volumeCtrl.supported,
      volumeCtrl.targetLabel,
      palette.primary,
      palette.secondary,
      effectiveTranslationOn,
      translationPreferences.source,
      translationPreferences.target,
      lyricsFx.showPronunciation,
      isLiked,
      enrichedLyricsLines,
      plainLyrics,
      activeLineIdx,
      mappedQueue,
      historyItems,
      resolvedCurrentIndex,
      isShuffle,
      repeatMode,
      undertonePayload,
    ],
  );

  const buildPayload = useCallback((): OverlayStatePayload => {
    const positionMs = getCurrentPositionMs();
    const playbackValidUntilMs = ownPlayback
      ? Date.now() + 3000
      : meshSnap
        ? (meshSnap.observedAtUnixMs || Date.now()) + 3000
        : snapshot?.Observed
          ? Date.parse(snapshot.Observed.Utc) + 3000
          : undefined;
    return {
      ...structuralPayload,
      positionMs,
      playbackValidUntilMs,
    };
  }, [structuralPayload, getCurrentPositionMs, ownPlayback, meshSnap, snapshot]);

  const emitPayload = useCallback(
    (forceOverlay = false, forceNova = false) => {
      const { overlay, nova } = widgetsOpenRef.current;
      const sendOverlay = overlay || forceOverlay;
      const sendNova = nova || forceNova;
      if (!sendOverlay && !sendNova) return;
      const payload = buildPayload();
      if (sendOverlay) {
        window.moodmElectron?.overlayUpdateState?.(payload);
      }
      if (sendNova) {
        window.moodmElectron?.novaUpdateState?.(payload);
      }
    },
    [buildPayload],
  );

  const lastPositionRef = useRef<number>(getCurrentPositionMs());

  // Emit immediately when structural state (track, status, lyrics, queue, history, volume, active line) changes
  useEffect(() => {
    lastPositionRef.current = getCurrentPositionMs();
    // Always keep main-process latestState (and dismissedDuringPlayback reset on non-playing) updated;
    // nova.ts skips child-window webContents.send while Nova is closed/hidden unless autoShowOnPlay triggers.
    emitPayload(true, true);
  }, [structuralPayload, emitPayload, getCurrentPositionMs]);

  // Lightweight position heartbeat & seek detection ONLY when an overlay/Nova window is open and playing
  useEffect(() => {
    if (!widgetsOpen.overlay && !widgetsOpen.nova) return;

    const unsubSeek = ownPlayback
      ? usePlayerStore.subscribe((state, prev) => {
          if (state.positionMs === prev.positionMs) return;
          if (Math.abs(state.positionMs - prev.positionMs) > 1200) {
            lastPositionRef.current = state.positionMs;
            emitPayload(widgetsOpenRef.current.overlay, widgetsOpenRef.current.nova);
          }
        })
      : undefined;

    if (!isPlaying) {
      return () => {
        unsubSeek?.();
      };
    }

    const heartbeat = window.setInterval(() => {
      lastPositionRef.current = getCurrentPositionMs();
      emitPayload(widgetsOpenRef.current.overlay, widgetsOpenRef.current.nova);
    }, HEARTBEAT_INTERVAL_MS);

    return () => {
      unsubSeek?.();
      window.clearInterval(heartbeat);
    };
  }, [isPlaying, ownPlayback, widgetsOpen.overlay, widgetsOpen.nova, emitPayload, getCurrentPositionMs]);

  return null;
}
