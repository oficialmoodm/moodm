import { useCallback, useEffect, useState } from 'react';
import { useAuthStore } from '@/features/auth/store/authStore';
import type { Track } from '@/shared/types';

export interface PlaylistAutoRule {
  kind: 'manual' | 'artist' | 'replay-month' | 'replay-year';
  artist?: string;
  year?: number;
  month?: number;
  autoAppendOnListen?: boolean;
}

export interface MoodmCollection {
  id: string;
  name: string;
  tracks: Track[];
  description?: string;
  coverUrl?: string;
  bannerUrl?: string;
  palette?: string[];
  autoRule?: PlaylistAutoRule;
  updatedAt?: string;
}

const COLLECTIONS_EVENT = 'moodm:collections-updated';

export function collectionsStorageKey(owner: string) {
  return `moodm:collections:v1:${owner || 'local'}`;
}

const QA_TEST_PLAYLIST_NAME_RE = /^prueba\s+(?:qa\s+moodm|moodm\s+qa)$/i;

export function loadAccountPlaylists(owner: string): MoodmCollection[] {
  try {
    const raw = localStorage.getItem(collectionsStorageKey(owner));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid = parsed.filter(
      (x): x is MoodmCollection =>
        Boolean(x && typeof x.id === 'string' && typeof x.name === 'string' && Array.isArray(x.tracks)),
    );
    const cleaned = valid.filter((x) => !QA_TEST_PLAYLIST_NAME_RE.test(x.name.trim()));
    if (cleaned.length !== valid.length) {
      try {
        localStorage.setItem(collectionsStorageKey(owner), JSON.stringify(cleaned));
      } catch {}
    }
    return cleaned;
  } catch {
    return [];
  }
}

export function saveAccountPlaylists(owner: string, lists: MoodmCollection[]): boolean {
  try {
    localStorage.setItem(collectionsStorageKey(owner), JSON.stringify(lists));
    window.dispatchEvent(new CustomEvent(COLLECTIONS_EVENT, { detail: { owner } }));
    return true;
  } catch {
    return false;
  }
}

export function normalizeTrackKey(title?: string, artist?: string): string {
  return `${(title || '').trim().toLowerCase()}::${(artist || '').split(/[—–]/)[0].trim().toLowerCase()}`;
}

export function addTrackToPlaylist(owner: string, playlistId: string, track: Track): MoodmCollection[] {
  const lists = loadAccountPlaylists(owner);
  const key = normalizeTrackKey(track.title, track.artists);
  const next = lists.map((p) => {
    if (p.id !== playlistId) return p;
    const deduped = p.tracks.filter(
      (t) => t.id !== track.id && normalizeTrackKey(t.title, t.artists) !== key,
    );
    return {
      ...p,
      tracks: [...deduped, track],
      updatedAt: new Date().toISOString(),
    };
  });
  saveAccountPlaylists(owner, next);
  return next;
}

export function createPlaylistWithTracks(
  owner: string,
  opts: {
    name: string;
    description?: string;
    coverUrl?: string;
    bannerUrl?: string;
    palette?: string[];
    autoRule?: PlaylistAutoRule;
    tracks?: Track[];
  },
): { ok: boolean; playlist?: MoodmCollection; lists: MoodmCollection[] } {
  const lists = loadAccountPlaylists(owner);
  const trimmed = opts.name.trim();
  if (!trimmed) return { ok: false, lists };

  const dedupedTracks: Track[] = [];
  const seenKeys = new Set<string>();
  for (const t of opts.tracks || []) {
    if (!t || !t.title) continue;
    const key = normalizeTrackKey(t.title, t.artists);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    dedupedTracks.push(t);
  }

  const created: MoodmCollection = {
    id: crypto.randomUUID(),
    name: trimmed,
    description: opts.description?.trim() || undefined,
    coverUrl: opts.coverUrl,
    bannerUrl: opts.bannerUrl,
    palette: opts.palette,
    autoRule: opts.autoRule,
    tracks: dedupedTracks,
    updatedAt: new Date().toISOString(),
  };

  const next = [created, ...lists];
  const ok = saveAccountPlaylists(owner, next);
  return { ok, playlist: created, lists: ok ? next : lists };
}

export function appendTrackToAutoPlaylists(owner: string, track: Track) {
  const lists = loadAccountPlaylists(owner);
  const key = normalizeTrackKey(track.title, track.artists);
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;

  let changed = false;
  const next = lists.map((p) => {
    if (!p.autoRule?.autoAppendOnListen) return p;
    const artistMatch =
      p.autoRule.kind === 'artist' &&
      p.autoRule.artist &&
      track.artists.toLowerCase().includes(p.autoRule.artist.toLowerCase());
    const monthMatch =
      p.autoRule.kind === 'replay-month' &&
      (!p.autoRule.year || p.autoRule.year === currentYear) &&
      (!p.autoRule.month || p.autoRule.month === currentMonth);
    const yearMatch =
      p.autoRule.kind === 'replay-year' &&
      (!p.autoRule.year || p.autoRule.year === currentYear);
    const manualAuto = p.autoRule.kind === 'manual';

    if (!artistMatch && !monthMatch && !yearMatch && !manualAuto) return p;
    const alreadyExists = p.tracks.some(
      (t) => t.id === track.id || normalizeTrackKey(t.title, t.artists) === key,
    );
    if (alreadyExists) return p;

    changed = true;
    return {
      ...p,
      tracks: [...p.tracks, track],
      updatedAt: now.toISOString(),
    };
  });

  if (changed) saveAccountPlaylists(owner, next);
}

export function playlistHasArtist(playlist: MoodmCollection, artistName: string): boolean {
  const needle = artistName.trim().toLowerCase();
  if (!needle) return false;
  if (playlist.autoRule?.artist?.toLowerCase().includes(needle)) return true;
  if (playlist.name.toLowerCase().includes(needle)) return true;
  return playlist.tracks.some((t) => (t.artists || '').toLowerCase().includes(needle));
}

export function useAccountPlaylists() {
  const owner = useAuthStore((s) => s.user?.id || 'local');
  const [playlists, setPlaylists] = useState<MoodmCollection[]>(() => loadAccountPlaylists(owner));

  useEffect(() => {
    setPlaylists(loadAccountPlaylists(owner));
    const refresh = () => setPlaylists(loadAccountPlaylists(owner));
    window.addEventListener(COLLECTIONS_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(COLLECTIONS_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, [owner]);

  const saveAll = useCallback(
    (next: MoodmCollection[]) => {
      const ok = saveAccountPlaylists(owner, next);
      if (ok) setPlaylists(next);
      return ok;
    },
    [owner],
  );

  const addTrack = useCallback(
    (playlistId: string, track: Track) => {
      const next = addTrackToPlaylist(owner, playlistId, track);
      setPlaylists(next);
      return next;
    },
    [owner],
  );

  const create = useCallback(
    (opts: Parameters<typeof createPlaylistWithTracks>[1]) => {
      const res = createPlaylistWithTracks(owner, opts);
      setPlaylists(res.lists);
      return res;
    },
    [owner],
  );

  return { owner, playlists, saveAll, addTrack, create };
}
