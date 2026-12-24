import { usePlayerStore } from '@/features/player/store/playerStore';
import { useAuthStore } from '@/features/auth/store/authStore';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { autoArchiveObservedSession } from './vaultClient';
import { resolvePublicArtwork } from './publicArtwork';
import { consolidateListeningSessions } from './sessionConsolidation';

export type ListeningSession = {
  Id: string;
  TrackId: string;
  Title: string;
  Artist: string;
  Album: string;
  Source: string;
  StartedAt: string;
  ListenedMs: number;
  PositionStartMs?: number;
  PositionEndMs: number;
  DurationMs: number;
  ArtworkPath?: string;
  Genres?: string[];
  EndedAt?: string | null;
  EndReason?: string | null;
  RepeatCandidate?: boolean;
  Completed?: boolean;
  Excluded?: boolean;
};

export type Snapshot = {
  Tracking: boolean;
  Status: string;
  Playback: string;
  Current: ListeningSession | null;
  Observed: (Omit<ListeningSession, 'Id' | 'StartedAt' | 'ListenedMs' | 'PositionEndMs'> & { PositionMs: number; Utc: string; PlaybackRate?: number }) | null;
  History: ListeningSession[];
  TotalListenedMs: number;
  TransportDelayMs?: number;
};

type MoodmState = {
  snapshot: Snapshot | null;
  nativeSnapshot?: Snapshot | null;
  isLocalPlayback?: boolean;
  sessions: ListeningSession[];
  favorites: string[];
  error: string | null;
  libraryStatus: 'loading' | 'ready' | 'error';
  toggleFavorite: (trackId: string) => Promise<void>;
  excludeSession: (id: string) => Promise<void>;
  reloadLibrary: () => Promise<void>;
};

const Context = createContext<MoodmState>({
  snapshot: null,
  sessions: [],
  favorites: [],
  error: null,
  libraryStatus: 'loading',
  toggleFavorite: async () => {
    throw new Error('Motor no disponible');
  },
  excludeSession: async () => {
    throw new Error('Motor no disponible');
  },
  reloadLibrary: async () => {},
});

/**
 * Non-destructively sanitizes and consolidates fragmented listening sessions in memory
 * WITHOUT modifying or touching local storage on disk.
 * Fixes:
 * 1. "Artist — Album" combined strings from Windows SMTC.
 * 2. Micro-fragmented 1-second duplicate rows for the same song play (e.g., 355x for 24 min).
 */
export function sanitizeAndConsolidateSessions(rawSessions: ListeningSession[]): ListeningSession[] {
  return consolidateListeningSessions(rawSessions);
}

function cleanSnapshotMetadata(snap: Snapshot | null): Snapshot | null {
  if (!snap) return null;
  const cleanItem = <T extends { Artist?: string; Album?: string } | null>(item: T): T => {
    if (!item || !item.Artist) return item;
    if (item.Artist.includes(' — ') || item.Artist.includes(' – ')) {
      const parts = item.Artist.split(/\s+[—–]\s+/);
      return {
        ...item,
        Artist: parts[0].trim(),
        Album: item.Album || parts.slice(1).join(' — ').trim(),
      };
    }
    return item;
  };
  return {
    ...snap,
    Current: cleanItem(snap.Current),
    Observed: cleanItem(snap.Observed),
  };
}

// High-frequency live position store so UI pages don't re-render every second
let latestSnapshotRef: Snapshot | null = null;
let latestSnapshotMonoMs = 0;
const snapshotListeners = new Set<() => void>();
function notifySnapshotListeners() {
  snapshotListeners.forEach(fn => fn());
}

function favoritesStorageKey(userId?: string | null): string {
  const clean = (userId || '').trim();
  return clean ? `moodm_user_favorites_${clean}` : 'moodm_user_favorites';
}

function getStoredFavorites(userId?: string | null): string[] {
  try {
    const raw = localStorage.getItem(favoritesStorageKey(userId));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
}

function saveStoredFavorites(favs: string[], userId?: string | null) {
  try {
    localStorage.setItem(favoritesStorageKey(userId), JSON.stringify(favs));
  } catch {}
}

export function MoodmProvider({ children }: { children: ReactNode }) {
  const activeUserId = useAuthStore(s => s.user?.id || null);
  const [state, setState] = useState<Omit<MoodmState, 'toggleFavorite' | 'excludeSession' | 'reloadLibrary'>>({
    snapshot: null,
    sessions: [],
    favorites: getStoredFavorites(activeUserId),
    error: null,
    libraryStatus: 'loading',
  });

  const lastArchivedKeyRef = useRef<string>('');
  const lastSessionsHashRef = useRef<string>('');
  const lastLibraryRevisionRef = useRef<string | null>(null);
  const lastLocalFavsKeyRef = useRef<string>('');
  const favoritePending = useRef(new Set<string>());
  const favoriteRevision = useRef(0);
  const reloadLibraryRef = useRef<() => Promise<void>>(async () => {});

  const prevUserIdRef = useRef<string | null>(activeUserId);

  useEffect(() => {
    let cancelled = false;
    const switchedAccount = prevUserIdRef.current !== activeUserId;
    prevUserIdRef.current = activeUserId;
    lastSessionsHashRef.current = '';
    lastLibraryRevisionRef.current = null;
    lastLocalFavsKeyRef.current = '';
    setState(s => ({
      ...s,
      snapshot: switchedAccount && s.snapshot
        ? { ...s.snapshot, Current: null, History: [], TotalListenedMs: 0 }
        : s.snapshot,
      sessions: [],
      favorites: getStoredFavorites(activeUserId),
      libraryStatus: 'loading',
    }));
    let timer: ReturnType<typeof setTimeout>;
    let lastLibraryLoadAt = 0;
    let consecutiveErrors = 0;
    let lastPlayback = '';
    let retryLibrary = true;
    let libraryCheckSupported = true;
    let previousTrackKey: string | null = null;

    async function loadLibrary(forceFull = false) {
      const revision = favoriteRevision.current;
      try {
        const localFavs = getStoredFavorites(activeUserId);
        const localFavsKey = localFavs.join(',');
        let library: any = null;

        if (!forceFull && lastLibraryRevisionRef.current && libraryCheckSupported) {
          try {
            const checkRes = await window.moodmElectron?.moodmAgent('library:check', {
              revision: lastLibraryRevisionRef.current,
            });
            if (checkRes && checkRes.unchanged === true && !Array.isArray(checkRes.Sessions)) {
              if (checkRes.revision != null) {
                lastLibraryRevisionRef.current = String(checkRes.revision);
              }
              retryLibrary = false;
              if (localFavsKey === lastLocalFavsKeyRef.current) {
                if (!cancelled) {
                  setState(s => (s.libraryStatus !== 'ready' ? { ...s, libraryStatus: 'ready' } : s));
                }
                return;
              }
            } else if (Array.isArray(checkRes?.Sessions) && Array.isArray(checkRes?.Favorites)) {
              library = checkRes;
            } else if (
              checkRes &&
              checkRes.revision != null &&
              String(checkRes.revision) === lastLibraryRevisionRef.current &&
              !Array.isArray(checkRes.Sessions) &&
              localFavsKey === lastLocalFavsKeyRef.current
            ) {
              retryLibrary = false;
              if (!cancelled) {
                setState(s => (s.libraryStatus !== 'ready' ? { ...s, libraryStatus: 'ready' } : s));
              }
              return;
            }
          } catch {
            libraryCheckSupported = false;
          }
        }

        if (!library) {
          library = await window.moodmElectron?.moodmAgent('library');
        }
        if (!Array.isArray(library?.Sessions) || !Array.isArray(library?.Favorites)) {
          throw new Error('Biblioteca inválida');
        }
        if (library.revision != null) {
          lastLibraryRevisionRef.current = String(library.revision);
        }
        lastLocalFavsKeyRef.current = localFavsKey;
        retryLibrary = false;
        const rawSessions = library.Sessions as ListeningSession[];
        const topId = rawSessions[0]?.Id || '';
        const topMs = Math.round(rawSessions[0]?.ListenedMs || 0);
        let activeSumMs = 0;
        let excludedCount = 0;
        for (const item of rawSessions) {
          if (item?.Excluded) excludedCount++;
          else activeSumMs += Math.round(item?.ListenedMs || 0);
        }
        const serverFavs = Array.from(
          new Set((library.Favorites as string[]).map((x) => String(x || '').trim()).filter(Boolean)),
        );
        const mergedFavs =
          serverFavs.length > 0 || rawSessions.length > 0 ? serverFavs : localFavs;
        if (revision === favoriteRevision.current && !favoritePending.current.size) {
          saveStoredFavorites(mergedFavs, activeUserId);
          lastLocalFavsKeyRef.current = mergedFavs.join(',');
        }
        const hash = `${rawSessions.length}:${topId}:${topMs}:${activeSumMs}:${excludedCount}:${mergedFavs.length}:${mergedFavs.join(',')}`;
        if (hash !== lastSessionsHashRef.current) {
          lastSessionsHashRef.current = hash;
          const sanitized = sanitizeAndConsolidateSessions(rawSessions);
          if (!cancelled) {
            setState(s => ({
              ...s,
              sessions: sanitized,
              favorites: revision === favoriteRevision.current && !favoritePending.current.size ? mergedFavs : s.favorites,
              libraryStatus: 'ready',
            }));
          }
        } else if (!cancelled) {
          setState(s => (s.libraryStatus !== 'ready' ? { ...s, libraryStatus: 'ready' } : s));
        }
      } catch {
        retryLibrary = true;
        if (!cancelled) {
          setState(s => (s.libraryStatus !== 'error' ? { ...s, libraryStatus: 'error' } : s));
        }
      }
    }

    reloadLibraryRef.current = async () => {
      lastSessionsHashRef.current = '';
      lastLibraryRevisionRef.current = null;
      setState(s => ({ ...s, libraryStatus: 'loading' }));
      await loadLibrary(true);
    };

    async function poll() {
      // Reload local library on initial boot and every 15 seconds (revision-checked)
      const nowMs = Date.now();
      if (retryLibrary || nowMs - lastLibraryLoadAt >= 15_000) {
        lastLibraryLoadAt = nowMs;
        void loadLibrary(retryLibrary);
      }
      try {
        if (!window.moodmElectron?.moodmAgent) {
          throw new Error('Motor local disponible en la aplicación de Windows.');
        }
        const rawSnapshot = (await window.moodmElectron.moodmAgent('status')) as Snapshot;
        if (!rawSnapshot || typeof rawSnapshot.Tracking !== 'boolean' || typeof rawSnapshot.Playback !== 'string') {
          throw new Error('El motor local devolvió una respuesta inesperada.');
        }
        consecutiveErrors = 0;
        lastPlayback = rawSnapshot.Playback;
        const snapshot = cleanSnapshotMetadata(rawSnapshot)!;
        const prevObs = latestSnapshotRef?.Observed;
        const nextObs = snapshot.Observed;
        const obsChanged =
          !latestSnapshotRef ||
          latestSnapshotRef.Playback !== snapshot.Playback ||
          prevObs?.TrackId !== nextObs?.TrackId ||
          prevObs?.Title !== nextObs?.Title ||
          prevObs?.PositionMs !== nextObs?.PositionMs ||
          prevObs?.Utc !== nextObs?.Utc;
        latestSnapshotRef = snapshot;
        if (obsChanged || latestSnapshotMonoMs === 0) {
          latestSnapshotMonoMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
        }
        if (obsChanged) {
          notifySnapshotListeners();
        }

        const activeTrack = snapshot.Observed || snapshot.Current;
        const currentTrackKey = activeTrack ? `${activeTrack.TrackId || activeTrack.Title}__${activeTrack.Artist}` : null;
        const trackChanged = previousTrackKey !== null && previousTrackKey !== currentTrackKey;
        previousTrackKey = currentTrackKey;

        // Only update React context state if playback status, tracking, or song identity changed!
        // This completely stops the 1-second full-app re-render jitter.
        if (!cancelled) {
          setState(prev => {
            const prevSnap = prev.snapshot;
            const prevActive = prevSnap?.Observed || prevSnap?.Current;
            const nextActive = snapshot.Observed || snapshot.Current;

            const sameStatus =
              prevSnap &&
              prevSnap.Tracking === snapshot.Tracking &&
              prevSnap.Playback === snapshot.Playback &&
              prevSnap.Status === snapshot.Status &&
              prev.error === null;

            const sameTrack =
              prevActive?.TrackId === nextActive?.TrackId &&
              prevActive?.Title === nextActive?.Title &&
              prevActive?.Artist === nextActive?.Artist &&
              prevActive?.ArtworkPath === nextActive?.ArtworkPath &&
              prevActive?.DurationMs === nextActive?.DurationMs;

            // Timeline updates, including seeks, are published by the live-position store.
            // Comparing against the deliberately stable context snapshot periodically
            // mistook normal playback for a seek and rerendered every page.
            // Preserve last observed track metadata when user pauses tracking so the player bar doesn't go blank
            const preservedSnapshot =
              !snapshot.Tracking && !nextActive && prevActive
                ? {
                    ...snapshot,
                    Observed: prevSnap?.Observed || null,
                    Current: prevSnap?.Current || null,
                  }
                : snapshot;

            if (sameStatus && sameTrack) {
              return prev;
            }
            return { ...prev, snapshot: preservedSnapshot, error: null };
          });
        }

        // Only archive once per unique song, never every second
        if (activeTrack?.Title && currentTrackKey && lastArchivedKeyRef.current !== currentTrackKey) {
          lastArchivedKeyRef.current = currentTrackKey;
          void autoArchiveObservedSession(activeTrack as any);
        }

        if (trackChanged) {
          await loadLibrary(true);
        }
      } catch (error) {
        consecutiveErrors += 1;
        if (!cancelled && (!window.moodmElectron?.moodmAgent || consecutiveErrors >= 6)) {
          const msg = error instanceof Error ? error.message : 'Motor local no disponible';
          setState(s => (s.error === msg ? s : { ...s, error: msg }));
        }
      } finally {
        const delayMs = lastPlayback === 'Playing' ? 250 : 1000;
        if (!cancelled) timer = setTimeout(poll, delayMs);
      }
    }

    void poll();

    const handlePlayerState = (e: Event) => {
      const custom = e as CustomEvent<{ isPlaying: boolean; positionMs: number; track: any }>;
      if (!custom.detail) return;
      const { isPlaying, positionMs, track: trk } = custom.detail;
      if (isPlaying && trk) {
        const prevObs = latestSnapshotRef?.Observed;
        const obsChanged =
          !latestSnapshotRef ||
          latestSnapshotRef.Playback !== 'Playing' ||
          prevObs?.TrackId !== trk.id ||
          prevObs?.PositionMs !== positionMs;
        const nextSnap: Snapshot = {
          Tracking: true,
          Status: 'Playing',
          Playback: 'Playing',
          Current: {
            Id: trk.id,
            TrackId: trk.id,
            Title: trk.title,
            Artist: trk.artist,
            Album: trk.album,
            Source: trk.isLocalFile ? 'Audio Local' : 'Moodm Core',
            StartedAt: new Date().toISOString(),
            ListenedMs: positionMs,
            PositionEndMs: positionMs,
            DurationMs: trk.durationMs,
          },
          Observed: {
            TrackId: trk.id,
            Title: trk.title,
            Artist: trk.artist,
            Album: trk.album,
            Source: trk.isLocalFile ? 'Audio Local' : 'Moodm Core',
            DurationMs: trk.durationMs,
            PositionMs: positionMs,
            Utc: new Date().toISOString(),
          },
          History: latestSnapshotRef?.History || [],
          TotalListenedMs: latestSnapshotRef?.TotalListenedMs || 0,
        };
        latestSnapshotRef = nextSnap;
        if (obsChanged) {
          latestSnapshotMonoMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
          notifySnapshotListeners();
        }
        setState(s => {
          const active = s.snapshot?.Observed || s.snapshot?.Current;
          const sameTrack = active?.TrackId === trk.id;
          const samePlayback = s.snapshot?.Playback === 'Playing';
          // Position is delivered through the external live-position store. Keeping it out of
          // React context prevents a full application render on every audio heartbeat.
          return sameTrack && samePlayback ? s : { ...s, snapshot: nextSnap };
        });
      }
    };
    const handleLibraryChanged = () => {
      lastSessionsHashRef.current = '';
      lastLibraryRevisionRef.current = null;
      setState(s => ({ ...s, sessions: [], favorites: getStoredFavorites(activeUserId), libraryStatus: 'loading' }));
      void loadLibrary(true);
    };
    window.addEventListener('moodm:player-state', handlePlayerState);
    window.addEventListener('library:changed', handleLibraryChanged);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      window.removeEventListener('moodm:player-state', handlePlayerState);
      window.removeEventListener('library:changed', handleLibraryChanged);
    };
  }, [activeUserId]);

  const toggleFavorite = useCallback(async (trackId: string) => {
    if (!trackId) return;
    const cleanId = String(trackId).trim();
    if (!cleanId || favoritePending.current.has(cleanId)) return;
    favoritePending.current.add(cleanId);
    favoriteRevision.current++;

    const flip = (items: string[]) => (items.includes(cleanId) ? items.filter(id => id !== cleanId) : [...items, cleanId]);
    setState(s => {
      const next = flip(s.favorites);
      saveStoredFavorites(next, activeUserId);
      return { ...s, favorites: next };
    });

    try {
      if (window.moodmElectron?.moodmAgent) {
        const res = (await window.moodmElectron.moodmAgent(`favorite:${cleanId}`)) as any;
        if (Array.isArray(res?.Favorites)) {
          const syncedFavs = res.Favorites.map((x: unknown) => String(x || '').trim()).filter(Boolean);
          saveStoredFavorites(syncedFavs, activeUserId);
          setState(s => ({ ...s, favorites: syncedFavs }));
        }
      }
    } catch (error) {
      setState(s => {
        const reverted = flip(s.favorites);
        saveStoredFavorites(reverted, activeUserId);
        return { ...s, favorites: reverted };
      });
      throw error;
    } finally {
      favoritePending.current.delete(cleanId);
      favoriteRevision.current++;
      lastSessionsHashRef.current = '';
      lastLibraryRevisionRef.current = null;
    }
  }, [activeUserId]);

  const excludeSession = useCallback(async (id: string) => {
    if (!window.moodmElectron?.moodmAgent) throw new Error('Motor no disponible');
    await window.moodmElectron.moodmAgent(`exclude:${id}`);
    const library = await window.moodmElectron.moodmAgent('library');
    if (!Array.isArray(library?.Sessions) || !Array.isArray(library?.Favorites)) {
      throw new Error('No se pudo actualizar el historial');
    }
    if (library.revision != null) {
      lastLibraryRevisionRef.current = String(library.revision);
    }
    const sanitized = sanitizeAndConsolidateSessions(library.Sessions);
    setState(s => ({ ...s, sessions: sanitized, favorites: library.Favorites, libraryStatus: 'ready' }));
  }, []);

  const reloadLibrary = useCallback(async () => {
    await reloadLibraryRef.current();
  }, []);

  // IMPORTANT: Do NOT inject snapshot.Current into `sessions`.
  // `sessions` is strictly completed history so "Escuchado recientemente" never duplicates the active song every second!
  const contextValue = useMemo(
    () => ({
      ...state,
      toggleFavorite,
      excludeSession,
      reloadLibrary,
    }),
    [state, toggleFavorite, excludeSession, reloadLibrary]
  );

  return <Context.Provider value={contextValue}>{children}</Context.Provider>;
}

export function mergeCurrentSession(sessions: ListeningSession[], current?: ListeningSession | null): ListeningSession[] {
  if (!current || !current.Id) return sessions;
  const match = sessions.some(s => s.Id === current.Id);
  if (!match) return [current, ...sessions];
  return sessions.map(s => (s.Id === current.Id ? { ...s, ...current } : s));
}

export function formatSourceName(source?: string | null): string {
  if (!source) return 'Apple Music';
  const s = source.toLowerCase();
  if (s.includes('applemusic') || s.includes('appleinc')) return 'Apple Music';
  if (s.includes('spotify')) return 'Spotify';
  if (s.includes('tidal')) return 'Tidal';
  if (s.includes('deezer')) return 'Deezer';
  if (s.includes('amazonmusic')) return 'Amazon Music';
  if (s.includes('youtube')) return 'YouTube Music';
  if (s.includes('chrome')) return 'Chrome';
  if (s.includes('edge') || s.includes('msedge')) return 'Edge';
  if (s.includes('brave')) return 'Brave';
  if (s.includes('firefox')) return 'Firefox';
  if (s.includes('moodm')) return 'Moodm';
  return source.replace(/\.exe$/i, '').split('_')[0] || 'Reproductor';
}

export function useMoodm() {
  const state = useContext(Context);
  const track = usePlayerStore(s => s.currentTrack);
  const status = usePlayerStore(s => s.status);
  const duration = usePlayerStore(s => s.durationMs);

  const mergedSessions = useMemo(() => {
    return mergeCurrentSession(state.sessions, state.snapshot?.Current);
  }, [state.sessions, state.snapshot?.Current]);

  return useMemo(() => {
    const rawNativeSnapshot = state.snapshot;
    const isNativePlaying = rawNativeSnapshot?.Playback === 'Playing';
    const isLocalPlaying = status === 'playing' || status === 'loading';

    // Yield to native SMTC (e.g. Apple Music) if local playback is not active,
    // or if the local player is paused and the native player is actively playing.
    if (!track || !['playing', 'paused', 'loading'].includes(status) || (!isLocalPlaying && isNativePlaying)) {
      return {
        ...state,
        sessions: mergedSessions,
        nativeSnapshot: rawNativeSnapshot,
        isLocalPlayback: false,
      };
    }

    const position = usePlayerStore.getState().positionMs;
    return {
      ...state,
      sessions: mergedSessions,
      nativeSnapshot: rawNativeSnapshot,
      isLocalPlayback: true,
      error: null,
      snapshot: {
        Tracking: state.snapshot?.Tracking ?? true,
        Status: status,
        Playback: status === 'playing' ? 'Playing' : 'Paused',
        Current: null,
        History: state.snapshot?.History || [],
        TotalListenedMs: state.snapshot?.TotalListenedMs || 0,
        Observed: {
          TrackId: track.id,
          Title: track.title,
          Artist: track.artists,
          Album: typeof track.album === 'string' ? track.album : track.album?.title || '',
          Source: 'Moodm',
          DurationMs: duration || track.durationMs,
          PositionMs: position,
          Utc: new Date().toISOString(),
          ArtworkPath: track.coverUrl,
        },
      } as Snapshot,
    };
  }, [state, track, status, duration, mergedSessions]);
}

const ARTWORK_CACHE_MAX = 250;
const artworkMemoryCache = new Map<string, string | null>();
const artworkInFlight = new Map<string, Promise<string | null>>();

export function clearArtworkMemoryCache(): void {
  artworkMemoryCache.clear();
}

function getCachedArtwork(key: string): string | null | undefined {
  if (!artworkMemoryCache.has(key)) return undefined;
  const val = artworkMemoryCache.get(key) ?? null;
  artworkMemoryCache.delete(key);
  artworkMemoryCache.set(key, val);
  return val;
}

function setCachedArtwork(key: string, val: string | null): void {
  if (!key) return;
  if (artworkMemoryCache.has(key)) {
    artworkMemoryCache.delete(key);
  } else if (artworkMemoryCache.size >= ARTWORK_CACHE_MAX) {
    const oldestKey = artworkMemoryCache.keys().next().value;
    if (oldestKey !== undefined) artworkMemoryCache.delete(oldestKey);
  }
  artworkMemoryCache.set(key, val);
}

function isDirectArtworkUrl(filename?: string | null): filename is string {
  return Boolean(
    filename &&
      (/^https?:\/\//.test(filename) ||
        filename.startsWith('data:') ||
        filename.startsWith('blob:')),
  );
}

function fetchArtworkDeduplicated(
  cacheKey: string,
  filename?: string | null,
  title?: string | null,
  artist?: string | null,
  album?: string | null,
  type?: 'track' | 'album' | 'artist',
): Promise<string | null> {
  const existing = artworkInFlight.get(cacheKey);
  if (existing) return existing;

  const task = (async (): Promise<string | null> => {
    try {
      if (filename && window.moodmElectron?.moodmArtwork) {
        try {
          const data = await window.moodmElectron.moodmArtwork(filename);
          if (data) {
            setCachedArtwork(cacheKey, data);
            return data;
          }
        } catch {}
      }
      if (title || artist || album) {
        const publicUrl = await resolvePublicArtwork({ title, artist, album, type });
        if (publicUrl) {
          setCachedArtwork(cacheKey, publicUrl);
          return publicUrl;
        }
      }
      return null;
    } finally {
      artworkInFlight.delete(cacheKey);
    }
  })();

  artworkInFlight.set(cacheKey, task);
  return task;
}

export function useArtwork(
  filename?: string | null,
  title?: string | null,
  artist?: string | null,
  album?: string | null,
  type?: 'track' | 'album' | 'artist'
) {
  const cacheKey = `${title || ''}::${artist || ''}::${album || ''}::${filename || ''}`;
  const lastKeyRef = useRef<string>(cacheKey);

  const [result, setResult] = useState<string | null>(() => {
    if (isDirectArtworkUrl(filename)) {
      return filename;
    }
    if (cacheKey && artworkMemoryCache.has(cacheKey)) {
      return getCachedArtwork(cacheKey) ?? null;
    }
    return null;
  });

  useEffect(() => {
    let cancelled = false;
    const keyChanged = lastKeyRef.current !== cacheKey;
    lastKeyRef.current = cacheKey;

    // 1. If direct web URL or data URI, use immediately without flicker
    if (isDirectArtworkUrl(filename)) {
      setResult(prev => (prev === filename ? prev : filename));
      return;
    }

    // 2. If cached in memory for this track context, use it immediately without flicker
    if (cacheKey && artworkMemoryCache.has(cacheKey)) {
      const cached = getCachedArtwork(cacheKey) ?? null;
      setResult(prev => (prev === cached ? prev : cached));
      return;
    }

    // Only reset when switching to a genuinely uncached track/filename so previous cover never lingers
    if (keyChanged) {
      setResult(prev => (prev !== null ? null : prev));
    }

    // 3 & 4. Deduplicated local Electron IPC artwork -> Public Music API fallback
    if ((filename && window.moodmElectron?.moodmArtwork) || title || artist || album) {
      void fetchArtworkDeduplicated(cacheKey, filename, title, artist, album, type).then(resolved => {
        if (!cancelled) {
          setResult(prev => (prev === (resolved || null) ? prev : resolved || null));
        }
      });
    } else {
      setResult(prev => (prev !== null ? null : prev));
    }

    return () => {
      cancelled = true;
    };
  }, [cacheKey, filename, title, artist, album, type]);

  if (result) return result;
  if (isDirectArtworkUrl(filename)) return filename;
  if (cacheKey && artworkMemoryCache.has(cacheKey)) return artworkMemoryCache.get(cacheKey)!;
  return null;
}

export function positionOf(s: Snapshot | null, now = Date.now()) {
  const activeSnap = latestSnapshotRef && latestSnapshotRef.Observed?.TrackId === s?.Observed?.TrackId ? latestSnapshotRef : s;
  const o = activeSnap?.Observed;
  let position = o?.PositionMs ?? activeSnap?.Current?.PositionEndMs ?? 0;
  if (o && activeSnap?.Playback === 'Playing') {
    const rate = typeof o.PlaybackRate === 'number' && Number.isFinite(o.PlaybackRate) && o.PlaybackRate > 0.25 && o.PlaybackRate <= 4
      ? o.PlaybackRate
      : 1;
    const elapsedMs = Math.max(0, Math.min(12000, now - Date.parse(o.Utc)) || 0);
    position += elapsedMs * rate;
  }
  return Math.max(0, Math.min(o?.DurationMs || activeSnap?.Current?.DurationMs || Infinity, position));
}

// Single shared module-level ticker for all useLivePosition callers.
// Only runs when at least 1 listener wants ticks, playback is active, and document is visible.
const liveTickerSubs = new Map<() => void, boolean>();
let liveTickerId: ReturnType<typeof setInterval> | null = null;
let liveTickerVisibilityBound = false;

function isTickerVisible(): boolean {
  return typeof document === 'undefined' || document.visibilityState === 'visible';
}

function syncLiveTicker(): void {
  let hasActiveSub = false;
  for (const active of liveTickerSubs.values()) {
    if (active) {
      hasActiveSub = true;
      break;
    }
  }
  const shouldRun = hasActiveSub && isTickerVisible();
  if (shouldRun && liveTickerId === null) {
    liveTickerId = setInterval(() => {
      for (const [fn, active] of liveTickerSubs.entries()) {
        if (active) fn();
      }
    }, 250);
  } else if (!shouldRun && liveTickerId !== null) {
    clearInterval(liveTickerId);
    liveTickerId = null;
  }
}

function ensureLiveTickerVisibilityListener(): void {
  if (liveTickerVisibilityBound || typeof document === 'undefined') return;
  liveTickerVisibilityBound = true;
  document.addEventListener('visibilitychange', () => {
    syncLiveTicker();
    if (isTickerVisible()) {
      for (const [fn, active] of liveTickerSubs.entries()) {
        if (active) fn();
      }
    }
  });
}

export function useLivePosition(snapshot: Snapshot | null) {
  const [now, setNow] = useState(() => Date.now());
  const localPos = usePlayerStore(s => s.positionMs);
  const localStatus = usePlayerStore(s => s.status);
  const localTrack = usePlayerStore(s => s.currentTrack);

  const isNativePlaying = snapshot?.Playback === 'Playing';
  const isLocalPlaying = localStatus === 'playing' || localStatus === 'loading';
  const isLocalActive = Boolean(
    localTrack && (isLocalPlaying || (localStatus === 'paused' && !isNativePlaying))
  );

  useEffect(() => {
    ensureLiveTickerVisibilityListener();
    setNow(Date.now());
    const onSub = () => setNow(Date.now());
    snapshotListeners.add(onSub);
    const shouldTick = isLocalPlaying || (isNativePlaying && Boolean(snapshot?.Observed));
    liveTickerSubs.set(onSub, shouldTick);
    syncLiveTicker();
    return () => {
      snapshotListeners.delete(onSub);
      liveTickerSubs.delete(onSub);
      syncLiveTicker();
    };
  }, [isLocalPlaying, isNativePlaying, snapshot?.Observed?.TrackId, snapshot?.Observed?.Title]);

  if (isLocalActive) {
    if (isLocalPlaying && typeof window !== 'undefined') {
      const audioEl = (window as unknown as { __moodm_audio?: HTMLAudioElement }).__moodm_audio;
      if (audioEl && !audioEl.paused && Number.isFinite(audioEl.currentTime) && audioEl.currentTime > 0) {
        return Math.round(audioEl.currentTime * 1000);
      }
    }
    return localPos;
  }
  return positionOf(snapshot, now);
}

export interface RawSmtcSample {
  positionMs: number;
  atMonoMs?: number;
  transportDelayMs: number;
  playbackRate?: number;
}

/**
 * Devuelve la muestra SMTC cruda (sin extrapolación por reloj de pared) junto con
 * su instante monotónico de llegada, tasa de reproducción y latencia de transporte medida en el pipe.
 */
export function useSmtcSyncSample(snapshot: Snapshot | null): RawSmtcSample {
  const [, setRev] = useState(0);

  useEffect(() => {
    const onSub = () => setRev(r => (r + 1) & 0x7fffffff);
    snapshotListeners.add(onSub);
    return () => {
      snapshotListeners.delete(onSub);
    };
  }, [snapshot?.Playback, snapshot?.Observed?.TrackId, snapshot?.Observed?.Title]);

  const activeSnap =
    latestSnapshotRef && latestSnapshotRef.Observed?.TrackId === snapshot?.Observed?.TrackId
      ? latestSnapshotRef
      : snapshot;
  const o = activeSnap?.Observed;
  const rawPos = Math.max(0, o?.PositionMs ?? activeSnap?.Current?.PositionEndMs ?? 0);
  const rawRate = typeof o?.PlaybackRate === 'number' && Number.isFinite(o.PlaybackRate) && o.PlaybackRate > 0.25 && o.PlaybackRate <= 4
    ? o.PlaybackRate
    : undefined;
  return {
    positionMs: rawPos,
    atMonoMs: latestSnapshotMonoMs > 0 ? latestSnapshotMonoMs : undefined,
    transportDelayMs: Math.max(0, activeSnap?.TransportDelayMs ?? 0),
    playbackRate: rawRate,
  };
}

export function formatTime(ms: number) {
  const sec = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}
