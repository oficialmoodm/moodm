import type { Track } from '@/shared/types';
import type { MusicAlbum, MusicAlbumTrack } from './musicRatings';

export interface SpotifyImportedTrack {
  id: string;
  spotifyId: string;
  title: string;
  artist: string;
  album: string;
  year: string;
  durationMs: number;
  coverUrl: string;
  previewUrl: string;
  spotifyUrl: string;
  importedAt: string;
}

export interface SpotifyImportedAlbum {
  id: string;
  spotifyId: string;
  title: string;
  artist: string;
  year: string;
  coverUrl: string;
  spotifyUrl: string;
  tracks: SpotifyImportedTrack[];
  importedAt: string;
}

export interface SpotifyImportsState {
  tracks: SpotifyImportedTrack[];
  albums: SpotifyImportedAlbum[];
}

const SPOTIFY_IMPORTS_STORAGE_KEY = 'moodm_spotify_moodm_imports_v1';

export function loadSpotifyImports(): SpotifyImportsState {
  try {
    const raw = localStorage.getItem(SPOTIFY_IMPORTS_STORAGE_KEY);
    if (!raw) return { tracks: [], albums: [] };
    const parsed = JSON.parse(raw);
    return {
      tracks: Array.isArray(parsed?.tracks) ? parsed.tracks : [],
      albums: Array.isArray(parsed?.albums) ? parsed.albums : [],
    };
  } catch {
    return { tracks: [], albums: [] };
  }
}

export function saveSpotifyImports(state: SpotifyImportsState): void {
  try {
    localStorage.setItem(SPOTIFY_IMPORTS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota errors
  }
}

export function parseSpotifyLink(rawInput: string): { kind: 'track' | 'album' | 'playlist'; id: string; cleanUrl: string } | null {
  const text = rawInput.trim();
  if (!text) return null;

  const uriMatch = text.match(/^spotify:(track|album|playlist):([a-zA-Z0-9]{15,30})/i);
  if (uriMatch) {
    const kind = uriMatch[1].toLowerCase() as 'track' | 'album' | 'playlist';
    const id = uriMatch[2];
    return { kind, id, cleanUrl: `https://open.spotify.com/${kind}/${id}` };
  }

  const urlMatch = text.match(/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(track|album|playlist)\/([a-zA-Z0-9]{15,30})/i);
  if (urlMatch) {
    const kind = urlMatch[1].toLowerCase() as 'track' | 'album' | 'playlist';
    const id = urlMatch[2];
    return { kind, id, cleanUrl: `https://open.spotify.com/${kind}/${id}` };
  }

  return null;
}

const streamUrlCache = new Map<string, string>();
const albumHydrationCache = new Map<string, MusicAlbumTrack[]>();

function normalizeKey(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export async function resolveTrackAudioStream(title: string, artist: string): Promise<{
  previewUrl: string;
  coverUrl?: string;
  album?: string;
  durationMs?: number;
  year?: string;
} | null> {
  const key = `${normalizeKey(title)}__${normalizeKey(artist)}`;
  const cached = streamUrlCache.get(key);
  if (cached) {
    return { previewUrl: cached };
  }

  try {
    const query = encodeURIComponent(`${title} ${artist}`.trim());
    const res = await fetch(`https://itunes.apple.com/search?term=${query}&media=music&entity=song&limit=6`);
    if (!res.ok) return null;
    const data: any = await res.json();
    const results: any[] = Array.isArray(data?.results) ? data.results : [];
    if (!results.length) return null;

    const normTitle = normalizeKey(title);
    const normArtist = normalizeKey(artist);
    const best =
      results.find(
        (r) =>
          r?.previewUrl &&
          normalizeKey(String(r.trackName || '')).includes(normTitle) &&
          normalizeKey(String(r.artistName || '')).includes(normArtist)
      ) ||
      results.find((r) => r?.previewUrl && normalizeKey(String(r.trackName || '')).includes(normTitle)) ||
      results.find((r) => r?.previewUrl);

    if (!best?.previewUrl) return null;
    const previewUrl = String(best.previewUrl);
    streamUrlCache.set(key, previewUrl);

    return {
      previewUrl,
      coverUrl: best.artworkUrl100 ? String(best.artworkUrl100).replace('100x100bb', '600x600bb') : undefined,
      album: best.collectionName ? String(best.collectionName) : undefined,
      durationMs: best.trackTimeMillis ? Number(best.trackTimeMillis) : undefined,
      year: best.releaseDate ? String(best.releaseDate).slice(0, 4) : undefined,
    };
  } catch {
    return null;
  }
}

export async function hydrateAlbumFullContent(album: MusicAlbum): Promise<MusicAlbumTrack[]> {
  if ((globalThis as any).IS_REACT_ACT_ENVIRONMENT) {
    return album.tracks;
  }

  const cached = albumHydrationCache.get(album.id);
  if (cached) return cached;

  try {
    const query = encodeURIComponent(`${album.artist} ${album.title}`.trim());
    const searchRes = await fetch(`https://itunes.apple.com/search?term=${query}&media=music&entity=album&limit=4`);
    let itunesTracks: any[] = [];
    let albumCoverHiRes = album.coverUrl;

    if (searchRes.ok) {
      const searchData: any = await searchRes.json();
      const collections: any[] = Array.isArray(searchData?.results) ? searchData.results : [];
      const normAlbum = normalizeKey(album.title);
      const matchedCollection =
        collections.find((c) => normalizeKey(String(c.collectionName || '')).includes(normAlbum)) || collections[0];

      if (matchedCollection?.collectionId) {
        if (matchedCollection.artworkUrl100 && (!albumCoverHiRes || albumCoverHiRes.includes('ytimg'))) {
          albumCoverHiRes = String(matchedCollection.artworkUrl100).replace('100x100bb', '600x600bb');
        }
        const lookupRes = await fetch(
          `https://itunes.apple.com/lookup?id=${matchedCollection.collectionId}&entity=song`
        );
        if (lookupRes.ok) {
          const lookupData: any = await lookupRes.json();
          const allItems: any[] = Array.isArray(lookupData?.results) ? lookupData.results : [];
          itunesTracks = allItems.filter((item) => item?.wrapperType === 'track' && item?.previewUrl);
        }
      }
    }

    // Also fallback to song search if album lookup returned nothing (e.g., mixtapes like nostalgia, ULTRA or singles)
    if (itunesTracks.length === 0) {
      const songQuery = encodeURIComponent(`${album.artist} ${album.title}`.trim());
      const songRes = await fetch(`https://itunes.apple.com/search?term=${songQuery}&media=music&entity=song&limit=15`);
      if (songRes.ok) {
        const songData: any = await songRes.json();
        itunesTracks = (Array.isArray(songData?.results) ? songData.results : []).filter((r: any) => r?.previewUrl);
      }
    }

    // 1. Enrich existing tracks in the album while keeping their exact IDs intact
    const enrichedExisting: MusicAlbumTrack[] = await Promise.all(
      album.tracks.map(async (track) => {
        if (track.trackPayload.sourceUrl) return track;

        const normT = normalizeKey(track.title);
        const matchedFromAlbum = itunesTracks.find(
          (it) =>
            normalizeKey(String(it.trackName || '')) === normT ||
            normalizeKey(String(it.trackName || '')).includes(normT) ||
            normT.includes(normalizeKey(String(it.trackName || '')))
        );

        if (matchedFromAlbum?.previewUrl) {
          const previewUrl = String(matchedFromAlbum.previewUrl);
          const cover = matchedFromAlbum.artworkUrl100
            ? String(matchedFromAlbum.artworkUrl100).replace('100x100bb', '600x600bb')
            : track.coverUrl || albumCoverHiRes;
          streamUrlCache.set(`${normT}__${normalizeKey(track.artist)}`, previewUrl);
          return {
            ...track,
            coverUrl: track.coverUrl || cover,
            durationMs: track.durationMs || Number(matchedFromAlbum.trackTimeMillis) || 200000,
            trackPayload: {
              ...track.trackPayload,
              coverUrl: track.trackPayload.coverUrl || cover || '',
              sourceUrl: previewUrl,
            },
          };
        }

        const direct = await resolveTrackAudioStream(track.title, track.artist);
        if (direct?.previewUrl) {
          return {
            ...track,
            coverUrl: track.coverUrl || direct.coverUrl || albumCoverHiRes,
            durationMs: track.durationMs || direct.durationMs || 200000,
            trackPayload: {
              ...track.trackPayload,
              coverUrl: track.trackPayload.coverUrl || direct.coverUrl || albumCoverHiRes || '',
              sourceUrl: direct.previewUrl,
            },
          };
        }

        return track;
      })
    );

    // 2. Append any missing tracks from the official album lookup so the album has its full musical content
    const existingNormTitles = new Set(enrichedExisting.map((t) => normalizeKey(t.title)));
    const additionalTracks: MusicAlbumTrack[] = [];

    for (const it of itunesTracks) {
      const tName = String(it.trackName || '').trim();
      const normT = normalizeKey(tName);
      if (!tName || existingNormTitles.has(normT)) continue;
      // Check partial match to avoid duplicates like (feat. ...)
      const isDuplicate = [...existingNormTitles].some(
        (existing) => (existing.length > 3 && normT.includes(existing)) || (normT.length > 3 && existing.includes(normT))
      );
      if (isDuplicate) continue;

      existingNormTitles.add(normT);
      const trackId = `itunes-${it.trackId || normT.replace(/\s+/g, '-')}`;
      const cover = it.artworkUrl100
        ? String(it.artworkUrl100).replace('100x100bb', '600x600bb')
        : albumCoverHiRes || album.coverUrl || '';
      const previewUrl = String(it.previewUrl);
      const artistName = String(it.artistName || album.artist);
      const durationMs = Number(it.trackTimeMillis) || 200000;

      additionalTracks.push({
        id: trackId,
        title: tName,
        artist: artistName,
        album: album.title,
        durationMs,
        coverUrl: cover,
        trackPayload: {
          id: trackId,
          title: tName,
          artists: artistName,
          album: { id: album.id, title: album.title },
          coverUrl: cover,
          durationMs,
          playCount: 1,
          sourceUrl: previewUrl,
        },
      });
    }

    const merged = [...enrichedExisting, ...additionalTracks];
    albumHydrationCache.set(album.id, merged);
    return merged;
  } catch {
    return album.tracks;
  }
}

export async function importSpotifyLink(rawUrl: string): Promise<{
  type: 'track' | 'album';
  track?: SpotifyImportedTrack;
  album?: SpotifyImportedAlbum;
}> {
  const parsed = parseSpotifyLink(rawUrl);
  if (!parsed) {
    throw new Error('Pega un enlace válido de Spotify (ej. https://open.spotify.com/track/... o /album/...)');
  }

  let ipcResult: any = null;
  if (typeof window !== 'undefined' && window.moodmElectron?.moodmAgent) {
    try {
      ipcResult = await window.moodmElectron.moodmAgent(`spotify:resolve:${parsed.cleanUrl}`);
    } catch {
      ipcResult = null;
    }
  }

  const nowIso = new Date().toISOString();

  if (parsed.kind === 'track') {
    let title = ipcResult?.title || '';
    let artist = ipcResult?.artist || '';
    let coverUrl = ipcResult?.coverUrl || '';
    let previewUrl = ipcResult?.previewUrl || ipcResult?.itunesPreviewUrl || '';
    let albumName = ipcResult?.album || 'Spotify Singles';
    let year = ipcResult?.year || new Date().getFullYear().toString();
    let durationMs = Number(ipcResult?.durationMs) || 210000;

    if (!title) {
      const oembedRes = await fetch(
        `https://open.spotify.com/oembed?url=${encodeURIComponent(parsed.cleanUrl)}`
      );
      if (oembedRes.ok) {
        const oe: any = await oembedRes.json();
        title = String(oe?.title || '').trim();
        coverUrl = coverUrl || String(oe?.thumbnail_url || '');
      }
    }

    if (title && (!previewUrl || !artist || artist === 'Artista de Spotify')) {
      const streamInfo = await resolveTrackAudioStream(title, artist === 'Artista de Spotify' ? '' : artist);
      if (streamInfo) {
        previewUrl = previewUrl || streamInfo.previewUrl;
        coverUrl = coverUrl || streamInfo.coverUrl || '';
        albumName = albumName === 'Spotify Import' || albumName === 'Spotify Singles' ? streamInfo.album || albumName : albumName;
        durationMs = streamInfo.durationMs || durationMs;
        year = streamInfo.year || year;
      }
    }

    if (!title) {
      throw new Error('No se pudo leer la información de este enlace de Spotify.');
    }

    const importedTrack: SpotifyImportedTrack = {
      id: `spotify-track-${parsed.id}`,
      spotifyId: parsed.id,
      title,
      artist: artist || 'Spotify Artist',
      album: albumName,
      year,
      durationMs,
      coverUrl,
      previewUrl,
      spotifyUrl: parsed.cleanUrl,
      importedAt: nowIso,
    };

    const current = loadSpotifyImports();
    const nextTracks = [importedTrack, ...current.tracks.filter((t) => t.spotifyId !== parsed.id)];
    saveSpotifyImports({ ...current, tracks: nextTracks });

    return { type: 'track', track: importedTrack };
  }

  // Album or Playlist import
  let albumTitle = ipcResult?.title || '';
  let albumArtist = ipcResult?.artist || 'Spotify';
  let coverUrl = ipcResult?.coverUrl || '';
  let year = ipcResult?.year || new Date().getFullYear().toString();
  let rawTracks: any[] = Array.isArray(ipcResult?.tracks) ? ipcResult.tracks : [];

  if (!albumTitle) {
    const oembedRes = await fetch(
      `https://open.spotify.com/oembed?url=${encodeURIComponent(parsed.cleanUrl)}`
    );
    if (oembedRes.ok) {
      const oe: any = await oembedRes.json();
      albumTitle = String(oe?.title || 'Álbum de Spotify').trim();
      coverUrl = coverUrl || String(oe?.thumbnail_url || '');
    }
  }

  const resolvedTracks: SpotifyImportedTrack[] = await Promise.all(
    rawTracks.map(async (rt: any, index: number) => {
      let preview = String(rt?.previewUrl || '');
      if (!preview && rt?.title) {
        const fallback = await resolveTrackAudioStream(String(rt.title), String(rt.artist || albumArtist));
        if (fallback?.previewUrl) preview = fallback.previewUrl;
      }
      return {
        id: String(rt?.id || `spotify-${parsed.id}-${index + 1}`),
        spotifyId: String(rt?.spotifyId || `${parsed.id}-${index + 1}`),
        title: String(rt?.title || `Pista ${index + 1}`),
        artist: String(rt?.artist || albumArtist),
        album: albumTitle,
        year,
        durationMs: Number(rt?.durationMs) || 200000,
        coverUrl: String(rt?.coverUrl || coverUrl),
        previewUrl: preview,
        spotifyUrl: parsed.cleanUrl,
        importedAt: nowIso,
      };
    })
  );

  // If embed trackList wasn't available, hydrate tracks via iTunes album search
  if (resolvedTracks.length === 0 && albumTitle) {
    const tempAlbum: MusicAlbum = {
      id: `spotify-album-${parsed.id}`,
      title: albumTitle,
      artist: albumArtist,
      year,
      badge: 'SPOTIFY IMPORT',
      accentColor: '#1ed760',
      coverUrl,
      source: 'catalog',
      tracks: [],
    };
    const hydrated = await hydrateAlbumFullContent(tempAlbum);
    for (const h of hydrated) {
      resolvedTracks.push({
        id: h.id,
        spotifyId: h.id,
        title: h.title,
        artist: h.artist,
        album: albumTitle,
        year,
        durationMs: h.durationMs,
        coverUrl: h.coverUrl || coverUrl,
        previewUrl: h.trackPayload.sourceUrl || '',
        spotifyUrl: parsed.cleanUrl,
        importedAt: nowIso,
      });
    }
  }

  const importedAlbum: SpotifyImportedAlbum = {
    id: `spotify-album-${parsed.id}`,
    spotifyId: parsed.id,
    title: albumTitle || 'Álbum de Spotify',
    artist: albumArtist,
    year,
    coverUrl,
    spotifyUrl: parsed.cleanUrl,
    tracks: resolvedTracks,
    importedAt: nowIso,
  };

  const current = loadSpotifyImports();
  const nextAlbums = [importedAlbum, ...current.albums.filter((a) => a.spotifyId !== parsed.id)];
  saveSpotifyImports({ ...current, albums: nextAlbums });

  return { type: 'album', album: importedAlbum };
}

export function spotifyTrackToPlayableTrack(item: SpotifyImportedTrack): Track {
  return {
    id: item.id,
    title: item.title,
    artists: item.artist,
    album: { id: item.album.toLowerCase().replace(/[^a-z0-9]+/g, '-'), title: item.album },
    coverUrl: item.coverUrl,
    durationMs: item.durationMs,
    playCount: 1,
    sourceUrl: item.previewUrl || undefined,
  };
}
