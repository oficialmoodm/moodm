import type { Track } from '@/shared/types';
import type { VaultTrack } from '../../../electron/preload';
import { ALBUM_THEMES } from './albums';
import { CATALOG_SONGS, toTrack } from './musicCatalog';
import { loadSpotifyImports, spotifyTrackToPlayableTrack, type SpotifyImportsState } from './spotifyAndAlbumAudio';
import type { ListeningSession } from './state';

export const MIN_RATING = 1;
export const MAX_RATING = 10;
export const TRACK_RATINGS_STORAGE_KEY = 'moodm_track_ratings_v1';

export type RatingTier = 'low' | 'mid' | 'high';
export type RatingTrend = 'up' | 'down' | 'steady';

export interface MusicAlbumTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  durationMs: number;
  coverUrl?: string;
  quote?: string;
  trackPayload: Track;
  vaultTrack?: VaultTrack;
}

export interface MusicAlbum {
  id: string;
  title: string;
  artist: string;
  year: string;
  badge: string;
  accentColor: string;
  coverUrl?: string;
  quote?: string;
  source: 'catalog' | 'archive' | 'vault' | 'library';
  tracks: MusicAlbumTrack[];
}

export interface AlbumRatingSummary {
  average: number;
  highestRating: number;
  lowestRating: number;
  trackCount: number;
}

const DEFAULT_SEEDED_RATINGS: Record<string, number> = {
  // Blonde
  aKkXEaoSFlw: 10,
  '4xZV9WkNHhA': 9,
  hq_Mp8c4B_E: 9,
  wKsMt5YazE0: 10,
  k6p54v6H27w: 9,
  tczOgzJJwOA: 8,
  // Channel Orange
  aWUWC21_HE8: 9,
  midVwDF2ko8: 10,
  P7fKBeRUC3g: 8,
  H0c0yo7NXq4: 8,
  R1_2K0q4wps: 9,
  // nostalgia, ULTRA
  oD1oABXiuqQ: 9,
  u52hdZMzTWw: 8,
  'h7pU3v4Q9-s': 8,
  // Sencillos
  bHugxNlAbtM: 9,
  'pB9H14q7B-4': 8,
  zX7Xn8f7s2g: 7,
  // A$AP Archive
  'asap-goldie': 9,
  'asap-wild-for-the-night': 8,
  'asap-fashion-killa': 9,
  'asap-peso': 8,
  'asap-lsd': 10,
  'asap-everyday': 9,
  'asap-jukebox-joints': 9,
  'asap-electric-body': 8,
  'asap-praise-the-lord': 9,
  'asap-tons-of-guns': 7,
  'asap-purity': 9,
  'asap-gunz-n-butter': 8,
};

export function clampRating(value: number): number {
  if (!Number.isFinite(value)) return 7;
  return Math.min(MAX_RATING, Math.max(MIN_RATING, Math.round(value)));
}

export function getRatingTier(rating: number): RatingTier {
  const safe = clampRating(rating);
  if (safe >= 8) return 'high';
  if (safe >= 5) return 'mid';
  return 'low';
}

export function getRatingColor(rating: number): string {
  const tier = getRatingTier(rating);
  if (tier === 'high') return '#7ee3b6';
  if (tier === 'mid') return '#fbbf24';
  return '#fb7185';
}

export function getInitialTrackRating(trackId: string, ratings: Record<string, number>): number {
  if (typeof ratings[trackId] === 'number') {
    return clampRating(ratings[trackId]);
  }
  if (typeof DEFAULT_SEEDED_RATINGS[trackId] === 'number') {
    return clampRating(DEFAULT_SEEDED_RATINGS[trackId]);
  }
  let hash = 0;
  for (let i = 0; i < trackId.length; i += 1) {
    hash = (hash * 31 + trackId.charCodeAt(i)) % 97;
  }
  return clampRating(7 + (hash % 3));
}

export function loadStoredRatings(): Record<string, number> {
  try {
    const raw = localStorage.getItem(TRACK_RATINGS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const normalized: Record<string, number> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === 'number' && Number.isFinite(value)) {
        normalized[key] = clampRating(value);
      }
    }
    return normalized;
  } catch {
    return {};
  }
}

export function saveStoredRatings(ratings: Record<string, number>): void {
  try {
    localStorage.setItem(TRACK_RATINGS_STORAGE_KEY, JSON.stringify(ratings));
  } catch {
    // Ignore storage quota or restricted test storage failures
  }
}

export function computeAlbumRatingSummary(
  tracks: MusicAlbumTrack[],
  ratings: Record<string, number>
): AlbumRatingSummary {
  if (!tracks.length) {
    return { average: 0, highestRating: 0, lowestRating: 0, trackCount: 0 };
  }
  let sum = 0;
  let highest = MIN_RATING;
  let lowest = MAX_RATING;
  for (const track of tracks) {
    const score = getInitialTrackRating(track.id, ratings);
    sum += score;
    if (score > highest) highest = score;
    if (score < lowest) lowest = score;
  }
  return {
    average: Number((sum / tracks.length).toFixed(1)),
    highestRating: highest,
    lowestRating: lowest,
    trackCount: tracks.length,
  };
}

export function formatTrackDuration(durationMs: number): string {
  if (!durationMs || durationMs <= 0) return '--:--';
  const totalSec = Math.floor(durationMs / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function buildMusicAlbums(
  sessions: ListeningSession[],
  vaultTracks: VaultTrack[],
  spotifyImports?: SpotifyImportsState
): MusicAlbum[] {
  const albums: MusicAlbum[] = [];
  const resolvedSpotify = spotifyImports ?? loadSpotifyImports();

  // 0. Spotify-imported albums & tracks (Moodm integration)
  for (const spAlbum of resolvedSpotify.albums) {
    if (!spAlbum.tracks?.length) continue;
    albums.push({
      id: spAlbum.id,
      title: spAlbum.title,
      artist: spAlbum.artist,
      year: spAlbum.year || 'Spotify',
      badge: 'SPOTIFY · MOODM',
      accentColor: '#1ed760',
      coverUrl: spAlbum.coverUrl || spAlbum.tracks[0]?.coverUrl,
      quote: 'Álbum importado mediante enlace directo de Spotify con audio y metadatos.',
      source: 'catalog',
      tracks: spAlbum.tracks.map((tr) => ({
        id: tr.id,
        title: tr.title,
        artist: tr.artist,
        album: spAlbum.title,
        durationMs: tr.durationMs,
        coverUrl: tr.coverUrl || spAlbum.coverUrl,
        trackPayload: spotifyTrackToPlayableTrack(tr),
      })),
    });
  }

  if (resolvedSpotify.tracks.length > 0) {
    albums.push({
      id: 'album-spotify-moodm-tracks',
      title: 'Importadas de Spotify',
      artist: 'Moodm Link Import',
      year: 'Spotify',
      badge: 'SPOTIFY LINK',
      accentColor: '#1ed760',
      coverUrl: resolvedSpotify.tracks[0]?.coverUrl,
      quote: 'Canciones importadas directamente con enlace de Spotify, listas para vista previa y reproducción.',
      source: 'catalog',
      tracks: resolvedSpotify.tracks.map((tr) => ({
        id: tr.id,
        title: tr.title,
        artist: tr.artist,
        album: tr.album || 'Spotify Import',
        durationMs: tr.durationMs,
        coverUrl: tr.coverUrl,
        trackPayload: spotifyTrackToPlayableTrack(tr),
      })),
    });
  }

  // 1. Group catalog albums (Blonde, Channel Orange, nostalgia, ULTRA, Sencillos)
  const catalogGroups: Array<{
    key: string;
    id: string;
    title: string;
    year: string;
    badge: string;
    quote: string;
  }> = [
    {
      key: 'Blonde',
      id: 'album-blonde',
      title: 'Blonde',
      year: '2016',
      badge: 'EDICIÓN BLONDE',
      quote: 'Minimalismo cálido y nocturno para escuchar sin prisa.',
    },
    {
      key: 'Channel Orange',
      id: 'album-channel-orange',
      title: 'Channel Orange',
      year: '2012',
      badge: 'ANALOG ORANGE',
      quote: 'Relatos cinematográficos sobre neón, nostalgia y verano.',
    },
    {
      key: 'nostalgia, ULTRA',
      id: 'album-nostalgia-ultra',
      title: 'nostalgia, ULTRA',
      year: '2011',
      badge: 'MIXTAPE ARCHIVE',
      quote: 'Cintas crudas, samples clásicos y libertad creativa.',
    },
    {
      key: 'Sencillos',
      id: 'album-singles',
      title: 'Sencillos & Lados B',
      year: '2017–2019',
      badge: 'EDICIÓN SINGLE',
      quote: 'Piezas independientes diseñadas para el loop nocturno.',
    },
  ];

  for (const group of catalogGroups) {
    const songs = CATALOG_SONGS.filter((song) => song.category === group.key);
    if (!songs.length) continue;
    albums.push({
      id: group.id,
      title: group.title,
      artist: songs[0].artist,
      year: group.year,
      badge: group.badge,
      accentColor: songs[0].accentColor || '#a8dfc4',
      coverUrl: songs[0].coverUrl,
      quote: group.quote,
      source: 'catalog',
      tracks: songs.map((song) => ({
        id: song.id,
        title: song.title,
        artist: song.artist,
        album: song.album,
        durationMs: song.durationMs,
        coverUrl: song.coverUrl,
        quote: song.quote,
        trackPayload: toTrack(song),
      })),
    });
  }

  // 2. Curated Studio Archive Albums (from ALBUM_THEMES)
  for (const theme of ALBUM_THEMES) {
    if (!theme.tracks.length) continue;
    albums.push({
      id: `album-${theme.id}`,
      title: theme.name,
      artist: theme.artist,
      year: theme.year,
      badge: theme.badge,
      accentColor: theme.accentHex,
      coverUrl: theme.coverImage,
      quote: theme.quote.text,
      source: 'archive',
      tracks: theme.tracks.map((preset) => ({
        id: preset.id,
        title: preset.title,
        artist: preset.artist,
        album: preset.album,
        durationMs: preset.durationMs,
        coverUrl: theme.coverImage,
        quote: preset.quote,
        trackPayload: {
          id: preset.id,
          title: preset.title,
          artists: preset.artist,
          album: { id: theme.id, title: preset.album },
          coverUrl: theme.coverImage || '',
          durationMs: preset.durationMs,
          playCount: 1,
        },
      })),
    });
  }

  // 3. Vault album if user has saved .moodm tracks
  if (vaultTracks.length > 0) {
    albums.push({
      id: 'album-vault-moodm',
      title: 'Bóveda Cifrada .moodm',
      artist: 'Tu archivo personal',
      year: 'AES-256',
      badge: 'BÓVEDA LOCAL',
      accentColor: '#7bc7a7',
      coverUrl: vaultTracks[0]?.coverData,
      quote: 'Tus grabaciones protegidas, listas para calificar y descomprimir al instante.',
      source: 'vault',
      tracks: vaultTracks.map((vt) => ({
        id: vt.trackId,
        title: vt.title,
        artist: vt.artist,
        album: vt.album || 'Bóveda .moodm',
        durationMs: vt.durationMs,
        coverUrl: vt.coverData,
        vaultTrack: vt,
        trackPayload: {
          id: vt.trackId,
          title: vt.title,
          artists: vt.artist,
          album: { id: 'vault', title: vt.album || 'Bóveda .moodm' },
          coverUrl: vt.coverData || '',
          durationMs: vt.durationMs,
          playCount: 1,
        },
      })),
    });
  }

  // 4. Listening History Albums grouped dynamically by Album name
  const sessionAlbumMap = new Map<string, ListeningSession[]>();
  for (const session of sessions) {
    if (session.Excluded || !session.Album?.trim()) continue;
    const key = session.Album.trim();
    const list = sessionAlbumMap.get(key) || [];
    if (!list.some((item) => item.TrackId === session.TrackId)) {
      list.push(session);
      sessionAlbumMap.set(key, list);
    }
  }

  let customIdx = 0;
  for (const [albumTitle, rows] of sessionAlbumMap.entries()) {
    const alreadyExists = albums.some(
      (a) => a.title.toLowerCase() === albumTitle.toLowerCase()
    );
    if (alreadyExists || rows.length < 2) continue;
    customIdx += 1;
    const first = rows[0];
    albums.push({
      id: `album-session-${customIdx}-${albumTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      title: albumTitle,
      artist: first.Artist.split(' — ')[0] || 'Tu biblioteca',
      year: 'Historial',
      badge: 'EN TU HISTORIAL',
      accentColor: '#78afe6',
      coverUrl: first.ArtworkPath,
      quote: 'Álbum reconstruido automáticamente desde tus sesiones reales de escucha.',
      source: 'library',
      tracks: rows.map((row) => ({
        id: row.TrackId,
        title: row.Title,
        artist: row.Artist.split(' — ')[0],
        album: albumTitle,
        durationMs: row.DurationMs,
        coverUrl: row.ArtworkPath,
        trackPayload: {
          id: row.TrackId,
          title: row.Title,
          artists: row.Artist.split(' — ')[0],
          album: { id: albumTitle, title: albumTitle },
          coverUrl: row.ArtworkPath || '',
          durationMs: row.DurationMs,
          playCount: 1,
        },
      })),
    });
  }

  return albums;
}
