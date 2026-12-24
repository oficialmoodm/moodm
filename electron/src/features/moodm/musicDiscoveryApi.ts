export interface DiscoverySong {
  id: string;
  title: string;
  artist: string;
  artistId?: number;
  album: string;
  collectionId?: number;
  year: string;
  releaseDate?: string;
  genre: string;
  durationMs: number;
  coverUrl: string;
  previewUrl?: string;
  trackNumber?: number;
  trackCount?: number;
  country?: string;
  sourceUrl?: string;
  explicit?: boolean;
}

export interface DiscoveryArtist {
  id: string;
  artistId?: number;
  name: string;
  genre: string;
  coverUrl: string;
  sourceUrl?: string;
  sampleTrack?: string;
}

export interface DiscoveryAlbum {
  id: string;
  collectionId?: number;
  title: string;
  artist: string;
  year: string;
  genre: string;
  trackCount: number;
  coverUrl: string;
  copyright?: string;
  sourceUrl?: string;
}

export interface MusicalDossier {
  kind: 'song' | 'artist' | 'album';
  id: string;
  title: string;
  artist: string;
  album?: string;
  year?: string;
  releaseDate?: string;
  genre?: string;
  durationMs?: number;
  coverUrl?: string;
  previewUrl?: string;
  trackNumber?: number;
  trackCount?: number;
  country?: string;
  copyright?: string;
  sourceUrl?: string;
  artistId?: number;
  collectionId?: number;
  biography: string;
  bibliographySource?: { label: string; url: string };
  tags: string[];
  relatedSongs: DiscoverySong[];
  relatedAlbums: DiscoveryAlbum[];
}

import { getItunesStoreCountry } from '@/shared/utils/localeRegion';

export type DiscoveryCategory =
  | 'destacados'
  | 'clasicos'
  | 'alternativo'
  | 'electronica'
  | 'latino'
  | 'jazz';

const CATEGORY_SEEDS: Record<DiscoveryCategory, string> = {
  destacados: 'Frank Ocean Radiohead Daft Punk Sade',
  clasicos: 'Pink Floyd Fleetwood Mac David Bowie Marvin Gaye',
  alternativo: 'Tame Impala Bjork Massive Attack Portishead',
  electronica: 'Aphex Twin Boards of Canada Air Burial',
  latino: 'Gustavo Cerati Soda Stereo Natalia Lafourcade Luis Alberto Spinetta',
  jazz: 'Miles Davis Bill Evans Chet Baker Nujabes',
};

const categoryCache = new Map<
  DiscoveryCategory,
  { songs: DiscoverySong[]; artists: DiscoveryArtist[]; albums: DiscoveryAlbum[] }
>();
const dossierCache = new Map<string, MusicalDossier>();

function upgradeItunesArt(url?: string): string {
  if (!url) return '';
  return url.replace(/\/\d+x\d+bb\./i, '/600x600bb.');
}

function parseItunesSong(item: any): DiscoverySong | null {
  if (!item?.trackName || !item?.artistName) return null;
  const releaseDate = typeof item.releaseDate === 'string' ? item.releaseDate : '';
  return {
    id: String(item.trackId || `${item.artistName}-${item.trackName}`),
    title: String(item.trackName),
    artist: String(item.artistName),
    artistId: typeof item.artistId === 'number' ? item.artistId : undefined,
    album: String(item.collectionName || ''),
    collectionId: typeof item.collectionId === 'number' ? item.collectionId : undefined,
    year: releaseDate ? releaseDate.slice(0, 4) : '',
    releaseDate: releaseDate ? releaseDate.slice(0, 10) : undefined,
    genre: String(item.primaryGenreName || 'Música'),
    durationMs: Number(item.trackTimeMillis) || 0,
    coverUrl: upgradeItunesArt(item.artworkUrl100 || item.artworkUrl60),
    previewUrl: typeof item.previewUrl === 'string' ? item.previewUrl : undefined,
    trackNumber: typeof item.trackNumber === 'number' ? item.trackNumber : undefined,
    trackCount: typeof item.trackCount === 'number' ? item.trackCount : undefined,
    country: typeof item.country === 'string' ? item.country : undefined,
    sourceUrl: typeof item.trackViewUrl === 'string' ? item.trackViewUrl : undefined,
    explicit: item.trackExplicitness === 'explicit',
  };
}

function parseItunesAlbum(item: any): DiscoveryAlbum | null {
  if (!item?.collectionName || !item?.artistName) return null;
  const releaseDate = typeof item.releaseDate === 'string' ? item.releaseDate : '';
  return {
    id: String(item.collectionId || `${item.artistName}-${item.collectionName}`),
    collectionId: typeof item.collectionId === 'number' ? item.collectionId : undefined,
    title: String(item.collectionName),
    artist: String(item.artistName),
    year: releaseDate ? releaseDate.slice(0, 4) : '',
    genre: String(item.primaryGenreName || 'Álbum'),
    trackCount: Number(item.trackCount) || 0,
    coverUrl: upgradeItunesArt(item.artworkUrl100 || item.artworkUrl60),
    copyright: typeof item.copyright === 'string' ? item.copyright : undefined,
    sourceUrl: typeof item.collectionViewUrl === 'string' ? item.collectionViewUrl : undefined,
  };
}

function deriveArtistsFromSongs(songs: DiscoverySong[]): DiscoveryArtist[] {
  const map = new Map<string, DiscoveryArtist>();
  for (const s of songs) {
    const key = s.artist.toLowerCase();
    if (!map.has(key)) {
      map.set(key, {
        id: String(s.artistId || key),
        artistId: s.artistId,
        name: s.artist,
        genre: s.genre,
        coverUrl: s.coverUrl,
        sourceUrl: s.sourceUrl,
        sampleTrack: s.title,
      });
    }
  }
  return [...map.values()];
}

export async function searchItunesDirectory(
  query: string,
  signal?: AbortSignal,
): Promise<{ songs: DiscoverySong[]; artists: DiscoveryArtist[]; albums: DiscoveryAlbum[] }> {
  const q = query.trim();
  if (q.length < 2) return { songs: [], artists: [], albums: [] };

  try {
    const [songRes, albumRes] = await Promise.all([
      fetch(
        `https://itunes.apple.com/search?media=music&entity=song&limit=18&country=${getItunesStoreCountry()}&term=${encodeURIComponent(q)}`,
        { signal },
      ),
      fetch(
        `https://itunes.apple.com/search?media=music&entity=album&limit=10&country=${getItunesStoreCountry()}&term=${encodeURIComponent(q)}`,
        { signal },
      ),
    ]);

    const songJson: any = songRes.ok ? await songRes.json().catch(() => null) : null;
    const albumJson: any = albumRes.ok ? await albumRes.json().catch(() => null) : null;

    const songs = (Array.isArray(songJson?.results) ? songJson.results : [])
      .map(parseItunesSong)
      .filter((x: DiscoverySong | null): x is DiscoverySong => Boolean(x));

    const albums = (Array.isArray(albumJson?.results) ? albumJson.results : [])
      .map(parseItunesAlbum)
      .filter((x: DiscoveryAlbum | null): x is DiscoveryAlbum => Boolean(x));

    const artists = deriveArtistsFromSongs(songs);
    return { songs, artists, albums };
  } catch {
    return { songs: [], artists: [], albums: [] };
  }
}

export async function fetchCuratedDiscovery(
  category: DiscoveryCategory,
  signal?: AbortSignal,
): Promise<{ songs: DiscoverySong[]; artists: DiscoveryArtist[]; albums: DiscoveryAlbum[] }> {
  const hit = categoryCache.get(category);
  if (hit) return hit;

  const seed = CATEGORY_SEEDS[category];
  const terms = seed.split(/\s+(?=[A-Z])/).reduce<string[]>((acc, word) => {
    // Group into 2-word artist queries cleanly
    if (acc.length === 0) return [word];
    const last = acc[acc.length - 1];
    if (last.split(' ').length < 2 && !['Radiohead', 'Sade', 'Bjork', 'Air', 'Burial', 'Nujabes'].includes(last)) {
      acc[acc.length - 1] = `${last} ${word}`;
    } else {
      acc.push(word);
    }
    return acc;
  }, []);

  try {
    const batches = await Promise.all(
      terms.slice(0, 4).map(async (term) => {
        const res = await fetch(
          `https://itunes.apple.com/search?media=music&entity=song&limit=6&country=${getItunesStoreCountry()}&term=${encodeURIComponent(term)}`,
          { signal },
        );
        if (!res.ok) return [] as DiscoverySong[];
        const data: any = await res.json().catch(() => null);
        return (Array.isArray(data?.results) ? data.results : [])
          .map(parseItunesSong)
          .filter((x: DiscoverySong | null): x is DiscoverySong => Boolean(x));
      }),
    );

    const seen = new Set<string>();
    const songs: DiscoverySong[] = [];
    for (const batch of batches) {
      for (const s of batch) {
        const k = `${s.artist.toLowerCase()}::${s.title.toLowerCase()}`;
        if (!seen.has(k)) {
          seen.add(k);
          songs.push(s);
        }
      }
    }

    const albumSeen = new Set<string>();
    const albums: DiscoveryAlbum[] = [];
    for (const s of songs) {
      if (!s.album) continue;
      const ak = `${s.artist.toLowerCase()}::${s.album.toLowerCase()}`;
      if (!albumSeen.has(ak)) {
        albumSeen.add(ak);
        albums.push({
          id: String(s.collectionId || ak),
          collectionId: s.collectionId,
          title: s.album,
          artist: s.artist,
          year: s.year,
          genre: s.genre,
          trackCount: s.trackCount || 0,
          coverUrl: s.coverUrl,
          sourceUrl: s.sourceUrl,
        });
      }
    }

    const result = {
      songs: songs.slice(0, 16),
      artists: deriveArtistsFromSongs(songs).slice(0, 8),
      albums: albums.slice(0, 8),
    };
    if (result.songs.length > 0) {
      categoryCache.set(category, result);
    }
    return result;
  } catch {
    return { songs: [], artists: [], albums: [] };
  }
}

async function fetchWikipediaSummary(
  candidates: string[],
  signal?: AbortSignal,
): Promise<{ extract: string; url: string; lang: 'es' | 'en' } | null> {
  const langs: ('es' | 'en')[] = ['es', 'en'];
  for (const lang of langs) {
    for (const rawTitle of candidates) {
      const clean = rawTitle.trim();
      if (!clean) continue;
      try {
        const url = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(clean.replace(/\s+/g, '_'))}`;
        const res = await fetch(url, { signal });
        if (!res.ok) continue;
        const data: any = await res.json().catch(() => null);
        if (
          data?.type !== 'disambiguation' &&
          typeof data?.extract === 'string' &&
          data.extract.trim().length > 40
        ) {
          return {
            extract: data.extract.trim(),
            url: data?.content_urls?.desktop?.page || `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(clean)}`,
            lang,
          };
        }
      } catch {
        if (signal?.aborted) return null;
      }
    }
  }
  return null;
}

export async function fetchMusicalDossier(
  seed: {
    kind: 'song' | 'artist' | 'album';
    id: string;
    title: string;
    artist: string;
    album?: string;
    year?: string;
    releaseDate?: string;
    genre?: string;
    durationMs?: number;
    coverUrl?: string;
    previewUrl?: string;
    trackNumber?: number;
    trackCount?: number;
    country?: string;
    copyright?: string;
    sourceUrl?: string;
    artistId?: number;
    collectionId?: number;
  },
  signal?: AbortSignal,
): Promise<MusicalDossier> {
  const cacheKey = `${seed.kind}:${seed.artist.toLowerCase()}:${seed.title.toLowerCase()}`;
  const cached = dossierCache.get(cacheKey);
  if (cached) return cached;

  const wikiCandidates =
    seed.kind === 'artist'
      ? [seed.artist, `${seed.artist} (músico)`, `${seed.artist} (banda)`, `${seed.artist} (musician)`]
      : seed.kind === 'album'
        ? [`${seed.title} (álbum)`, `${seed.title} (album)`, seed.title, seed.artist]
        : [
            `${seed.title} (canción)`,
            `${seed.title} (song)`,
            seed.album ? `${seed.album} (álbum)` : '',
            seed.album ? `${seed.album} (album)` : '',
            seed.artist,
          ].filter(Boolean);

  const [wiki, relatedRaw] = await Promise.all([
    fetchWikipediaSummary(wikiCandidates, signal),
    (async () => {
      try {
        const storeCountry = getItunesStoreCountry();
        const lookupUrl = seed.collectionId
          ? `https://itunes.apple.com/lookup?id=${seed.collectionId}&entity=song&limit=12&country=${storeCountry}`
          : `https://itunes.apple.com/search?media=music&entity=song&limit=10&country=${storeCountry}&term=${encodeURIComponent(seed.artist)}`;
        const res = await fetch(lookupUrl, { signal });
        if (!res.ok) return { songs: [] as DiscoverySong[], albums: [] as DiscoveryAlbum[], copyright: '' };
        const data: any = await res.json().catch(() => null);
        const list = Array.isArray(data?.results) ? data.results : [];
        let copyright = seed.copyright || '';
        const songs: DiscoverySong[] = [];
        for (const item of list) {
          if (item.wrapperType === 'collection' && item.copyright && !copyright) {
            copyright = String(item.copyright);
          }
          if (item.wrapperType === 'track') {
            const parsed = parseItunesSong(item);
            if (parsed) songs.push(parsed);
          }
        }
        const albRes = await fetch(
          `https://itunes.apple.com/search?media=music&entity=album&limit=6&country=${getItunesStoreCountry()}&term=${encodeURIComponent(seed.artist)}`,
          { signal },
        );
        const albJson: any = albRes.ok ? await albRes.json().catch(() => null) : null;
        const albums = (Array.isArray(albJson?.results) ? albJson.results : [])
          .map(parseItunesAlbum)
          .filter((x: DiscoveryAlbum | null): x is DiscoveryAlbum => Boolean(x));
        return { songs, albums, copyright };
      } catch {
        return { songs: [] as DiscoverySong[], albums: [] as DiscoveryAlbum[], copyright: seed.copyright || '' };
      }
    })(),
  ]);

  const tags = [seed.genre, seed.year, seed.country].filter((x): x is string => Boolean(x));
  const dossier: MusicalDossier = {
    ...seed,
    copyright: relatedRaw.copyright || seed.copyright,
    biography:
      wiki?.extract ||
      (seed.kind === 'artist'
        ? `${seed.artist} forma parte del archivo musical consultado en vivo. Explora su discografía, grabaciones principales y ediciones registradas abajo.`
        : `«${seed.title}» es una grabación de ${seed.artist}${seed.album ? ` incluida en el álbum «${seed.album}»` : ''}${seed.year ? ` (${seed.year})` : ''}. Consulta abajo las piezas relacionadas y el archivo discográfico del artista.`),
    bibliographySource: wiki
      ? {
          label: wiki.lang === 'es' ? 'Wikipedia (ES)' : 'Wikipedia (EN)',
          url: wiki.url,
        }
      : undefined,
    tags,
    relatedSongs: relatedRaw.songs.slice(0, 12),
    relatedAlbums: relatedRaw.albums.slice(0, 6),
  };

  dossierCache.set(cacheKey, dossier);
  return dossier;
}
