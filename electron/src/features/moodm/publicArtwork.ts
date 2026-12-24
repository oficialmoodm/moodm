/**
 * Public Music Artwork & Artist Photo Resolver
 * Uses Deezer & iTunes public APIs to resolve authentic, original album covers,
 * song artworks, and artist photos without requiring an API key.
 */

const PUBLIC_ARTWORK_CACHE_MAX = 600;
const artworkMemoryCache = new Map<string, string | null>();
const artworkInFlight = new Map<string, Promise<string | null>>();
let persistTimer: ReturnType<typeof setTimeout> | null = null;

// Initialize persistent cache from localStorage
try {
  const persisted = localStorage.getItem('moodm_public_artwork_cache_v1');
  if (persisted) {
    const parsed = JSON.parse(persisted);
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string') {
        if (artworkMemoryCache.size >= PUBLIC_ARTWORK_CACHE_MAX) break;
        artworkMemoryCache.set(k, v);
      }
    }
  }
} catch {}

function setCachedPublicArtwork(key: string, val: string | null): void {
  if (!key) return;
  if (artworkMemoryCache.has(key)) {
    artworkMemoryCache.delete(key);
  } else if (artworkMemoryCache.size >= PUBLIC_ARTWORK_CACHE_MAX) {
    const oldest = artworkMemoryCache.keys().next().value;
    if (oldest !== undefined) artworkMemoryCache.delete(oldest);
  }
  artworkMemoryCache.set(key, val);
}

function flushPersistCache(): void {
  persistTimer = null;
  try {
    const obj: Record<string, string> = {};
    let count = 0;
    for (const [k, v] of artworkMemoryCache.entries()) {
      if (v && count < PUBLIC_ARTWORK_CACHE_MAX) {
        obj[k] = v;
        count++;
      }
    }
    localStorage.setItem('moodm_public_artwork_cache_v1', JSON.stringify(obj));
  } catch {}
}

function persistCache() {
  if (typeof window === 'undefined') {
    flushPersistCache();
    return;
  }
  if (persistTimer !== null) return;
  persistTimer = setTimeout(flushPersistCache, 500);
}

export function clearPublicArtworkCache(): void {
  if (persistTimer !== null) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  artworkMemoryCache.clear();
  try {
    localStorage.removeItem('moodm_public_artwork_cache_v1');
  } catch {}
}

export interface ResolveArtworkParams {
  title?: string | null;
  artist?: string | null;
  album?: string | null;
  type?: 'track' | 'album' | 'artist';
}

export async function resolvePublicArtwork(params: ResolveArtworkParams): Promise<string | null> {
  const { title, artist, album, type = 'track' } = params;
  const cleanTitle = (title || '')
    .replace(/\s*[\(\[\{].*?[\)\]\}]\s*/g, ' ')
    .replace(/[—\-_]+/g, ' ')
    .trim();
  const cleanArtist = (artist || '')
    .split(/[&,]|feat\.|ft\./i)[0]
    .replace(/[—\-_]+/g, ' ')
    .trim();
  const cleanAlbum = (album || '')
    .replace(/\s*[\(\[\{].*?[\)\]\}]\s*/g, ' ')
    .trim();

  if (!cleanArtist && !cleanTitle && !cleanAlbum) return null;

  const key = `${type}::${cleanArtist.toLowerCase()}::${(cleanAlbum || cleanTitle).toLowerCase()}`;
  if (artworkMemoryCache.has(key)) {
    const cached = artworkMemoryCache.get(key) ?? null;
    artworkMemoryCache.delete(key);
    artworkMemoryCache.set(key, cached);
    return cached;
  }

  const existing = artworkInFlight.get(key);
  if (existing) return existing;

  const task = (async (): Promise<string | null> => {
    // 1. Query Deezer API (keyless, provides 1000x1000 artwork)
    try {
      let deezerUrl = '';
      if (type === 'artist' && cleanArtist) {
        deezerUrl = `https://api.deezer.com/search/artist?q=${encodeURIComponent(cleanArtist)}&limit=1`;
      } else if (type === 'album' && cleanAlbum) {
        const q = cleanArtist ? `${cleanArtist} ${cleanAlbum}` : cleanAlbum;
        deezerUrl = `https://api.deezer.com/search/album?q=${encodeURIComponent(q)}&limit=1`;
      } else {
        const q = [cleanArtist, cleanTitle].filter(Boolean).join(' ');
        deezerUrl = `https://api.deezer.com/search?q=${encodeURIComponent(q)}&limit=1`;
      }

      const res = await fetch(deezerUrl);
      if (res.ok) {
        const data = await res.json();
        let found: string | null = null;
        if (type === 'artist' && data?.data?.[0]) {
          const item = data.data[0];
          found = item.picture_xl || item.picture_big || item.picture_medium || null;
        } else if (type === 'album' && data?.data?.[0]) {
          const item = data.data[0];
          found = item.cover_xl || item.cover_big || item.cover_medium || null;
        } else if (data?.data?.[0]) {
          const item = data.data[0];
          found = item.album?.cover_xl || item.album?.cover_big || item.album?.cover_medium || null;
        }

        if (typeof found === 'string' && found) {
          setCachedPublicArtwork(key, found);
          persistCache();
          return found;
        }
      }
    } catch {}

    // 2. Query iTunes Search API (public, no key required, provides up to 1000x1000 art)
    try {
      const term = [cleanArtist, cleanAlbum || cleanTitle].filter(Boolean).join(' ');
      const entity = type === 'artist' ? 'musicArtist' : type === 'album' ? 'album' : 'song';
      const itunesUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=${entity}&limit=1`;
      const res = await fetch(itunesUrl);
      if (res.ok) {
        const data = await res.json();
        const first = data?.results?.[0];
        if (first?.artworkUrl100) {
          const hires = first.artworkUrl100.replace(/100x100bb(\.[a-z]+)?$/i, '1000x1000bb.jpg');
          setCachedPublicArtwork(key, hires);
          persistCache();
          return hires;
        }
      }
    } catch {}

    // 3. Query Last.fm track.getInfo via Electron main process when public endpoints miss
    try {
      if (cleanArtist && (cleanTitle || cleanAlbum) && typeof window !== 'undefined' && window.moodmElectron?.moodmExternalTrackInfo) {
        const lfm = await window.moodmElectron.moodmExternalTrackInfo(cleanTitle || cleanAlbum, cleanArtist);
        if (lfm?.artworkUrl) {
          setCachedPublicArtwork(key, lfm.artworkUrl);
          persistCache();
          return lfm.artworkUrl;
        }
      }
    } catch {}

    setCachedPublicArtwork(key, null);
    return null;
  })().finally(() => {
    artworkInFlight.delete(key);
  });

  artworkInFlight.set(key, task);
  return task;
}
