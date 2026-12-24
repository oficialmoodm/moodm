import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  LuArrowLeft,
  LuArrowUpRight,
  LuBookOpen,
  LuLock,
  LuMusic2,
  LuPlay,
  LuSearch,
  LuUserRound,
} from 'react-icons/lu';
import { useAuthStore } from '@/features/auth/store/authStore';
import { playerEngine } from '@/features/player/engine/playerEngine';
import { usePlayerStore } from '@/features/player/store/playerStore';
import { api } from '@/shared/api/api';
import type { Track } from '@/shared/types';
import { MusicAlbumsSection } from './MusicAlbumsSection';
import {
  fetchCuratedDiscovery,
  fetchMusicalDossier,
  searchItunesDirectory,
  type DiscoveryAlbum,
  type DiscoveryArtist,
  type DiscoveryCategory,
  type DiscoverySong,
  type MusicalDossier,
} from './musicDiscoveryApi';
import { isOwnerAccount } from './ownerAccess';
import {
  type MusicAlbumTrack,
  type RatingTrend,
  buildMusicAlbums,
  clampRating,
  computeAlbumRatingSummary,
  formatTrackDuration,
  getInitialTrackRating,
  loadStoredRatings,
  saveStoredRatings,
} from './musicRatings';
import {
  type SpotifyImportsState,
  importSpotifyLink,
  loadSpotifyImports,
  resolveTrackAudioStream,
  spotifyTrackToPlayableTrack,
} from './spotifyAndAlbumAudio';
import { formatTime, useArtwork, useMoodm, type ListeningSession } from './state';
import './musicRedesign.css';
import './musicMonograph.css';

type BrowseMode = 'discover' | 'artists' | 'albums' | 'archive';

const DISCOVERY_CATEGORIES: { id: DiscoveryCategory; label: string }[] = [
  { id: 'destacados', label: 'Destacados' },
  { id: 'clasicos', label: 'Clásicos' },
  { id: 'alternativo', label: 'Alternativo' },
  { id: 'electronica', label: 'Electrónica' },
  { id: 'latino', label: 'Latino' },
  { id: 'jazz', label: 'Jazz & Soul' },
];

function normalizeCatalogueTrack(item: any): Track | null {
  if (!item?.id || !item?.title) return null;
  const artists = Array.isArray(item.artists)
    ? item.artists
        .map((a: any) => (typeof a === 'string' ? a : a?.name))
        .filter(Boolean)
        .join(', ')
    : typeof item.artists === 'string'
      ? item.artists
      : item.artist || 'Artista desconocido';

  const coverUrl =
    typeof item.cover === 'string'
      ? item.cover
      : item.cover?.url || item.coverUrl || item.thumbnail || '';

  return {
    id: String(item.id),
    title: String(item.title),
    artists,
    album: item.album
      ? typeof item.album === 'string'
        ? { id: '', title: item.album }
        : { id: String(item.album.id || ''), title: String(item.album.title || '') }
      : undefined,
    durationMs: Number(item.durationMs || item.duration || 0),
    coverUrl,
    sourceUrl: typeof item.sourceUrl === 'string' ? item.sourceUrl : undefined,
    playCount: 0,
  };
}

function discoverySongToTrack(song: DiscoverySong): Track {
  return {
    id: song.id,
    title: song.title,
    artists: song.artist,
    album: song.album ? { id: String(song.collectionId || ''), title: song.album } : undefined,
    durationMs: song.durationMs || 180000,
    coverUrl: song.coverUrl || '',
    sourceUrl: song.previewUrl,
    playCount: 0,
  };
}

const ArchiveThumb = memo(function ArchiveThumb({
  path,
  title,
  artist,
  album,
}: {
  path?: string;
  title: string;
  artist?: string;
  album?: string;
}) {
  const isDirect = !path || path.startsWith('http') || path.startsWith('data:') || path.startsWith('/');
  const resolved = useArtwork(isDirect ? undefined : path, title, artist, album);
  const src = isDirect ? path : resolved;
  return src ? (
    <img src={src} alt={title} loading="lazy" decoding="async" />
  ) : (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'grid',
        placeItems: 'center',
        color: 'rgba(255,255,255,0.28)',
      }}
    >
      <LuMusic2 size={18} />
    </div>
  );
});

export function Music() {
  const authUser = useAuthStore((s: any) => s.user);
  const { sessions } = useMoodm();
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const playerStatus = usePlayerStore((s) => s.status);

  // Navigation & Discovery State
  const [mode, setMode] = useState<BrowseMode>('discover');
  const [category, setCategory] = useState<DiscoveryCategory>('destacados');
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [apiSearchTracks, setApiSearchTracks] = useState<Track[]>([]);
  const [itunesResults, setItunesResults] = useState<{
    songs: DiscoverySong[];
    artists: DiscoveryArtist[];
    albums: DiscoveryAlbum[];
  }>({ songs: [], artists: [], albums: [] });

  const [curatedData, setCuratedData] = useState<{
    songs: DiscoverySong[];
    artists: DiscoveryArtist[];
    albums: DiscoveryAlbum[];
  }>({ songs: [], artists: [], albums: [] });
  const [loadingCurated, setLoadingCurated] = useState(false);

  // Monographic Dossier State (AfterScene-style detail view)
  const [dossier, setDossier] = useState<MusicalDossier | null>(null);
  const [loadingDossier, setLoadingDossier] = useState(false);

  // Preserved Albums & Ratings + Spotify Import state
  const [ratings, setRatings] = useState<Record<string, number>>(() => loadStoredRatings());
  const [trends, setTrends] = useState<Record<string, { direction: RatingTrend; delta: number }>>({});
  const [albumTrend, setAlbumTrend] = useState<RatingTrend>('steady');
  const [spotifyImports, setSpotifyImports] = useState<SpotifyImportsState>(() => loadSpotifyImports());
  const [spotifyLink, setSpotifyLink] = useState('');
  const [spotifyBusy, setSpotifyBusy] = useState(false);
  const [spotifyNotice, setSpotifyNotice] = useState<string | null>(null);

  const isOwner = isOwnerAccount(authUser);

  // Build albums for MusicAlbumsSection
  const albums = useMemo(
    () => buildMusicAlbums(sessions, [], spotifyImports),
    [sessions, spotifyImports],
  );
  const [selectedAlbumId, setSelectedAlbumId] = useState<string>(() => albums[0]?.id || 'album-blonde');

  useEffect(() => {
    if (!albums.some((a) => a.id === selectedAlbumId) && albums[0]) {
      setSelectedAlbumId(albums[0].id);
    }
  }, [albums, selectedAlbumId]);

  const activeAlbum = useMemo(
    () => albums.find((a) => a.id === selectedAlbumId) || albums[0],
    [albums, selectedAlbumId],
  );

  // Load curated discovery from iTunes API when idle
  useEffect(() => {
    if (!isOwner) return;
    const ac = new AbortController();
    setLoadingCurated(true);
    void fetchCuratedDiscovery(category, ac.signal)
      .then((res) => {
        if (!ac.signal.aborted) setCuratedData(res);
      })
      .finally(() => {
        if (!ac.signal.aborted) setLoadingCurated(false);
      });
    return () => ac.abort();
  }, [category, isOwner]);

  // Debounced live search (Moodm catalog API + iTunes API)
  useEffect(() => {
    if (!isOwner) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setApiSearchTracks([]);
      setItunesResults({ songs: [], artists: [], albums: [] });
      setSearching(false);
      return;
    }

    const ac = new AbortController();
    setSearching(true);
    const timer = window.setTimeout(() => {
      const catalogJob = Promise.resolve(api.search(trimmed))
        .then((catalogRes) => {
          if (ac.signal.aborted) return;
          const normalized = (Array.isArray(catalogRes?.items) ? catalogRes.items : [])
            .filter((it: any) => !it.type || it.type === 'track')
            .map(normalizeCatalogueTrack)
            .filter((t: Track | null): t is Track => Boolean(t));
          setApiSearchTracks(normalized);
        })
        .catch(() => {});

      const itunesJob = searchItunesDirectory(trimmed, ac.signal)
        .then((itunesRes) => {
          if (!ac.signal.aborted) setItunesResults(itunesRes);
        })
        .catch(() => {});

      void Promise.allSettled([catalogJob, itunesJob]).finally(() => {
        if (!ac.signal.aborted) setSearching(false);
      });
    }, 320);

    return () => {
      window.clearTimeout(timer);
      ac.abort();
    };
  }, [query, isOwner]);

  const handlePlayTrack = useCallback((track: Track, queue: Track[]) => {
    void playerEngine.playTrack(track, queue.length ? queue : [track], 'moodm:music');
  }, []);

  const handlePlayDiscoverySong = useCallback(
    async (song: DiscoverySong, list: DiscoverySong[]) => {
      const baseTrack = discoverySongToTrack(song);
      const queue = list.map(discoverySongToTrack);
      try {
        const stream = await resolveTrackAudioStream(song.title, song.artist);
        const playable: Track = stream?.previewUrl
          ? { ...baseTrack, sourceUrl: stream.previewUrl, coverUrl: baseTrack.coverUrl || stream.coverUrl || '' }
          : baseTrack;
        void playerEngine.playTrack(playable, queue, 'moodm:music');
      } catch {
        void playerEngine.playTrack(baseTrack, queue, 'moodm:music');
      }
    },
    [],
  );

  const openDossier = useCallback(
    async (seed: Parameters<typeof fetchMusicalDossier>[0]) => {
      setLoadingDossier(true);
      setDossier({
        ...seed,
        biography: 'Consultando bibliografía, créditos y archivo discográfico…',
        tags: [seed.genre, seed.year].filter((x): x is string => Boolean(x)),
        relatedSongs: [],
        relatedAlbums: [],
      });
      try {
        const full = await fetchMusicalDossier(seed);
        setDossier(full);
      } finally {
        setLoadingDossier(false);
      }
    },
    [],
  );

  // Album ratings handlers (preserved for MusicAlbumsSection + music.test.tsx)
  const handleRateTrack = useCallback(
    (trackId: string, nextValue: number) => {
      const nextScore = clampRating(nextValue);
      const previousAlbumAvg = activeAlbum
        ? computeAlbumRatingSummary(activeAlbum.tracks, ratings).average
        : 0;
      const prevScore = getInitialTrackRating(trackId, ratings);
      const delta = nextScore - prevScore;
      const direction: RatingTrend = delta > 0 ? 'up' : delta < 0 ? 'down' : 'steady';

      const nextRatings = { ...ratings, [trackId]: nextScore };
      setRatings(nextRatings);
      saveStoredRatings(nextRatings);
      setTrends((prev) => ({ ...prev, [trackId]: { direction, delta } }));

      if (activeAlbum) {
        const nextAlbumAvg = computeAlbumRatingSummary(activeAlbum.tracks, nextRatings).average;
        setAlbumTrend(nextAlbumAvg > previousAlbumAvg ? 'up' : nextAlbumAvg < previousAlbumAvg ? 'down' : 'steady');
      }
    },
    [activeAlbum, ratings],
  );

  const handlePlayAlbumTrack = useCallback(
    async (albumTrack: MusicAlbumTrack, albumTracks: MusicAlbumTrack[]) => {
      const toTrack = (t: MusicAlbumTrack): Track => ({
        id: t.id,
        title: t.title,
        artists: t.artist,
        album: activeAlbum ? { id: activeAlbum.id, title: activeAlbum.title } : undefined,
        durationMs: t.durationMs,
        coverUrl: activeAlbum?.coverUrl || '',
        playCount: 0,
      });
      const base = toTrack(albumTrack);
      try {
        const stream = await resolveTrackAudioStream(albumTrack.title, albumTrack.artist);
        const playable: Track = stream?.previewUrl
          ? { ...base, sourceUrl: stream.previewUrl, coverUrl: base.coverUrl || stream.coverUrl || '' }
          : base;
        void playerEngine.playTrack(playable, albumTracks.map(toTrack), 'moodm:music');
      } catch {
        void playerEngine.playTrack(base, albumTracks.map(toTrack), 'moodm:music');
      }
    },
    [activeAlbum],
  );

  const handleImportSpotify = useCallback(
    async (rawUrl: string) => {
      const trimmed = rawUrl.trim();
      if (!trimmed) return;
      setSpotifyBusy(true);
      setSpotifyNotice(null);
      try {
        const result = await importSpotifyLink(trimmed);
        setSpotifyImports(loadSpotifyImports());
        setSpotifyLink('');
        if (result.type === 'track' && result.track) {
          const playable = spotifyTrackToPlayableTrack(result.track);
          setSpotifyNotice(`Canción importada desde Spotify: «${result.track.title}»`);
          void playerEngine.playTrack(playable, [playable], 'moodm:music');
        } else if (result.type === 'album' && result.album) {
          setSelectedAlbumId(result.album.id);
          setSpotifyNotice(`Álbum importado desde Spotify: «${result.album.title}»`);
        }
      } catch (err: any) {
        setSpotifyNotice(err?.message || 'Error al importar desde Spotify.');
      } finally {
        setSpotifyBusy(false);
      }
    },
    [],
  );

  // Deduplicated recent archive from user's listening sessions
  const recentSessions = useMemo(() => {
    const seen = new Set<string>();
    const out: ListeningSession[] = [];
    for (const s of sessions) {
      if (!s || s.Excluded || !s.Title) continue;
      const k = `${s.Title.toLowerCase()}::${(s.Artist || '').toLowerCase()}`;
      if (!seen.has(k)) {
        seen.add(k);
        out.push(s);
        if (out.length >= 24) break;
      }
    }
    return out;
  }, [sessions]);

  if (!isOwner) {
    return (
      <section className="mono-music-page" style={{ alignItems: 'center', justifyContent: 'center', minHeight: '60vh', textAlign: 'center' }}>
        <LuLock size={28} style={{ color: 'rgba(255,255,255,0.45)' }} />
        <h1 className="mono-headline" style={{ fontSize: 34 }}>Sección exclusiva de estudio</h1>
        <p className="mono-subtitle">
          El archivo bibliográfico y el catálogo de reproducción de Canciones están habilitados para la cuenta propietaria.
        </p>
      </section>
    );
  }

  const isSearchActive = query.trim().length > 0;
  const activeSongs = isSearchActive ? itunesResults.songs : curatedData.songs;
  const activeArtists = isSearchActive ? itunesResults.artists : curatedData.artists;
  const activeAlbums = isSearchActive ? itunesResults.albums : curatedData.albums;

  return (
    <section className="mono-music-page">
      {/* ── MONOGRAPHIC DOSSIER VIEW (AFTERSCENE STYLE) ── */}
      {dossier ? (
        <article className="mono-dossier">
          <button type="button" className="mono-back-btn" onClick={() => setDossier(null)}>
            <LuArrowLeft size={14} />
            <span>Volver al archivo</span>
          </button>

          <header className="mono-dossier-hero">
            <div className="mono-dossier-cover">
              <ArchiveThumb path={dossier.coverUrl} title={dossier.title} artist={dossier.artist} album={dossier.album} />
            </div>

            <div className="mono-dossier-copy">
              <span className="mono-eyebrow">
                {dossier.kind === 'artist'
                  ? 'FICHA MONOGRÁFICA · ARTISTA'
                  : dossier.kind === 'album'
                    ? 'FICHA MONOGRÁFICA · ÁLBUM'
                    : 'FICHA MONOGRÁFICA · OBRA MUSICAL'}
              </span>
              <h1 className="mono-dossier-title">{dossier.title}</h1>
              <p style={{ margin: 0, fontSize: 15, color: 'rgba(255,255,255,0.68)' }}>
                {dossier.kind === 'artist' ? (
                  dossier.genre || 'Música'
                ) : (
                  <>
                    <Link
                      to={`/artist/${encodeURIComponent(dossier.artist)}`}
                      style={{ color: '#ffffff', textDecoration: 'underline', textUnderlineOffset: 4 }}
                    >
                      {dossier.artist}
                    </Link>
                    {dossier.album ? ` · ${dossier.album}` : ''}
                    {dossier.year ? ` (${dossier.year})` : ''}
                  </>
                )}
              </p>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 4 }}>
                {dossier.kind !== 'artist' && (
                  <button
                    type="button"
                    className="mono-icon-btn is-solid"
                    onClick={() =>
                      handlePlayTrack(
                        {
                          id: dossier.id,
                          title: dossier.title,
                          artists: dossier.artist,
                          album: dossier.album ? { id: '', title: dossier.album } : undefined,
                          durationMs: dossier.durationMs || 180000,
                          coverUrl: dossier.coverUrl || '',
                          sourceUrl: dossier.previewUrl,
                          playCount: 0,
                        },
                        dossier.relatedSongs.map(discoverySongToTrack),
                      )
                    }
                  >
                    <LuPlay size={13} />
                    <span>Reproducir</span>
                  </button>
                )}

                <Link
                  to={`/artist/${encodeURIComponent(dossier.artist)}`}
                  className="mono-icon-btn"
                  style={{ textDecoration: 'none' }}
                >
                  <LuUserRound size={13} />
                  <span>Perfil de {dossier.artist}</span>
                </Link>

                {dossier.bibliographySource && (
                  <a
                    href={dossier.bibliographySource.url}
                    target="_blank"
                    rel="noreferrer"
                    className="mono-icon-btn"
                    style={{ textDecoration: 'none' }}
                  >
                    <LuBookOpen size={13} />
                    <span>{dossier.bibliographySource.label}</span>
                    <LuArrowUpRight size={12} />
                  </a>
                )}

                {dossier.sourceUrl && (
                  <a
                    href={dossier.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mono-icon-btn"
                    style={{ textDecoration: 'none' }}
                  >
                    <span>Referencia catálogo</span>
                    <LuArrowUpRight size={12} />
                  </a>
                )}
              </div>

              <div style={{ marginTop: 10 }}>
                <span className="mono-eyebrow" style={{ display: 'block', marginBottom: 8 }}>
                  BIBLIOGRAFÍA Y CONTEXTO {loadingDossier ? '· CONSULTANDO…' : ''}
                </span>
                <p className="mono-dossier-bio">{dossier.biography}</p>
              </div>
            </div>
          </header>

          {/* Architectural Technical Facts */}
          <section className="mono-facts-grid" aria-label="Datos técnicos y bibliográficos">
            <div className="mono-fact">
              <small>Artista</small>
              <strong>{dossier.artist}</strong>
            </div>
            {dossier.album && (
              <div className="mono-fact">
                <small>Álbum / Edición</small>
                <strong>{dossier.album}</strong>
              </div>
            )}
            {(dossier.releaseDate || dossier.year) && (
              <div className="mono-fact">
                <small>Publicación</small>
                <strong>{dossier.releaseDate || dossier.year}</strong>
              </div>
            )}
            {dossier.genre && (
              <div className="mono-fact">
                <small>Género</small>
                <strong>{dossier.genre}</strong>
              </div>
            )}
            {dossier.durationMs ? (
              <div className="mono-fact">
                <small>Duración</small>
                <strong>{formatTrackDuration(dossier.durationMs)}</strong>
              </div>
            ) : null}
            {dossier.trackNumber ? (
              <div className="mono-fact">
                <small>Número de pista</small>
                <strong>
                  {dossier.trackNumber}
                  {dossier.trackCount ? ` de ${dossier.trackCount}` : ''}
                </strong>
              </div>
            ) : null}
            {dossier.country && (
              <div className="mono-fact">
                <small>Región / Catálogo</small>
                <strong>{dossier.country}</strong>
              </div>
            )}
            {dossier.copyright && (
              <div className="mono-fact" style={{ gridColumn: 'span 2' }}>
                <small>Sello / Derechos</small>
                <strong>{dossier.copyright}</strong>
              </div>
            )}
          </section>

          {/* Related Recordings */}
          {dossier.relatedSongs.length > 0 && (
            <section>
              <div className="mono-section-head">
                <h2>Grabaciones relacionadas</h2>
                <span>{dossier.relatedSongs.length} OBRAS</span>
              </div>
              <div className="mono-song-list">
                {dossier.relatedSongs.map((s, idx) => (
                  <div key={`${s.id}-${idx}`} className="mono-song-row">
                    <span className="mono-row-idx">{String(idx + 1).padStart(2, '0')}</span>
                    <div
                      className="mono-row-cover"
                      onClick={() => void openDossier({ kind: 'song', ...s })}
                    >
                      <ArchiveThumb path={s.coverUrl} title={s.title} artist={s.artist} album={s.album} />
                    </div>
                    <div
                      className="mono-row-main"
                      onClick={() => void openDossier({ kind: 'song', ...s })}
                    >
                      <strong>{s.title}</strong>
                      <small>{s.artist} {s.year ? `· ${s.year}` : ''}</small>
                    </div>
                    <span className="mono-row-album">{s.album || '—'}</span>
                    <span className="mono-row-dur">{formatTrackDuration(s.durationMs)}</span>
                    <div className="mono-row-actions">
                      <button
                        type="button"
                        className="mono-icon-btn"
                        aria-label={`Reproducir ${s.title}`}
                        onClick={() => void handlePlayDiscoverySong(s, dossier.relatedSongs)}
                      >
                        <LuPlay size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Related Discography */}
          {dossier.relatedAlbums.length > 0 && (
            <section>
              <div className="mono-section-head">
                <h2>Discografía registrada</h2>
                <span>{dossier.relatedAlbums.length} ÁLBUMES</span>
              </div>
              <div className="mono-card-grid">
                {dossier.relatedAlbums.map((alb) => (
                  <button
                    key={alb.id}
                    type="button"
                    className="mono-card"
                    onClick={() =>
                      void openDossier({
                        kind: 'album',
                        id: alb.id,
                        title: alb.title,
                        artist: alb.artist,
                        album: alb.title,
                        year: alb.year,
                        genre: alb.genre,
                        coverUrl: alb.coverUrl,
                        trackCount: alb.trackCount,
                        copyright: alb.copyright,
                        sourceUrl: alb.sourceUrl,
                        collectionId: alb.collectionId,
                      })
                    }
                  >
                    <div className="mono-card-art">
                      <ArchiveThumb path={alb.coverUrl} title={alb.title} artist={alb.artist} />
                    </div>
                    <strong>{alb.title}</strong>
                    <small>{alb.year || '—'} · {alb.genre}</small>
                  </button>
                ))}
              </div>
            </section>
          )}
        </article>
      ) : (
        <>
          {/* ── MONOGRAPHIC MASTHEAD & SEARCH ── */}
          <header className="mono-masthead">
            <span className="mono-eyebrow">ARCHIVO MUSICAL · DESCUBRIMIENTO, ARTISTAS Y BIBLIOGRAFÍA</span>
            <div className="mono-title-row">
              <div>
                <h1 className="mono-headline">Canciones</h1>
                <p className="mono-subtitle">
                  Descubre obras, explora artistas y consulta la ficha bibliográfica completa de cada grabación en vivo mediante catálogo musical y Wikipedia.
                </p>
              </div>
            </div>

            <div className="mono-search-bar">
              <LuSearch size={17} style={{ color: 'rgba(255,255,255,0.48)', flexShrink: 0 }} />
              <input
                type="search"
                aria-label="Buscar música para reproducir"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar canciones, artistas, álbumes o referencias bibliográficas…"
              />
              {searching && (
                <span style={{ fontSize: 11, letterSpacing: '0.14em', color: 'rgba(255,255,255,0.48)' }}>
                  BUSCANDO…
                </span>
              )}
            </div>

            <div className="mono-tabs-row">
              <nav className="mono-tab-strip" aria-label="Vistas del archivo musical">
                {(
                  [
                    ['discover', 'Descubrir'],
                    ['artists', 'Artistas'],
                    ['albums', 'Álbumes'],
                    ['archive', 'Mi Archivo'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    className={`mono-tab ${mode === id ? 'active' : ''}`}
                    onClick={() => setMode(id)}
                  >
                    {label}
                  </button>
                ))}
              </nav>

              {!isSearchActive && mode !== 'archive' && (
                <div className="mono-cat-strip" aria-label="Colecciones editoriales">
                  {DISCOVERY_CATEGORIES.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      className={`mono-cat-btn ${category === cat.id ? 'active' : ''}`}
                      onClick={() => setCategory(cat.id)}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </header>

          {/* ── LIVE CATALOGUE SEARCH RESULTS (api.search) ── */}
          {isSearchActive && apiSearchTracks.length > 0 && (
            <section>
              <div className="mono-section-head">
                <h2>Reproducción directa</h2>
                <span>{apiSearchTracks.length} RESULTADOS</span>
              </div>
              <div className="mono-song-list">
                {apiSearchTracks.map((tr, idx) => (
                  <div key={tr.id} className="mono-song-row">
                    <span className="mono-row-idx">{String(idx + 1).padStart(2, '0')}</span>
                    <div
                      className="mono-row-cover"
                      onClick={() =>
                        void openDossier({
                          kind: 'song',
                          id: tr.id,
                          title: tr.title,
                          artist: tr.artists,
                          album: typeof tr.album === 'string' ? tr.album : tr.album?.title,
                          durationMs: tr.durationMs,
                          coverUrl: tr.coverUrl,
                        })
                      }
                    >
                      <ArchiveThumb path={tr.coverUrl} title={tr.title} artist={tr.artists} />
                    </div>
                    <div
                      className="mono-row-main"
                      onClick={() =>
                        void openDossier({
                          kind: 'song',
                          id: tr.id,
                          title: tr.title,
                          artist: tr.artists,
                          album: typeof tr.album === 'string' ? tr.album : tr.album?.title,
                          durationMs: tr.durationMs,
                          coverUrl: tr.coverUrl,
                        })
                      }
                    >
                      <strong>{tr.title}</strong>
                      <small>{tr.artists}</small>
                    </div>
                    <span className="mono-row-album">
                      {typeof tr.album === 'string' ? tr.album : tr.album?.title || '—'}
                    </span>
                    <span className="mono-row-dur">{formatTrackDuration(tr.durationMs)}</span>
                    <div className="mono-row-actions">
                      <button
                        type="button"
                        className="mono-icon-btn"
                        aria-label={`Ficha de ${tr.title}`}
                        onClick={() =>
                          void openDossier({
                            kind: 'song',
                            id: tr.id,
                            title: tr.title,
                            artist: tr.artists,
                            album: typeof tr.album === 'string' ? tr.album : tr.album?.title,
                            durationMs: tr.durationMs,
                            coverUrl: tr.coverUrl,
                          })
                        }
                      >
                        <LuBookOpen size={12} />
                        <span>Ficha</span>
                      </button>
                      <button
                        type="button"
                        className="mono-icon-btn is-solid"
                        aria-label={`Reproducir ${tr.title}`}
                        onClick={() => handlePlayTrack(tr, apiSearchTracks)}
                      >
                        <LuPlay size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* ── DISCOVERY / SONGS VIEW ── */}
          {mode === 'discover' && (
            <>
              <section>
                <div className="mono-section-head">
                  <h2>{isSearchActive ? `Archivo bibliográfico · «${query.trim()}»` : 'Obras para descubrir'}</h2>
                  <span>{loadingCurated ? 'CARGANDO…' : `${activeSongs.length} GRABACIONES`}</span>
                </div>

                {activeSongs.length === 0 && !loadingCurated && !searching ? (
                  <p style={{ color: 'rgba(255,255,255,0.48)', fontSize: 13.5 }}>
                    No se encontraron grabaciones para esta consulta.
                  </p>
                ) : (
                  <div className="mono-song-list">
                    {activeSongs.map((s, idx) => (
                      <div key={`${s.id}-${idx}`} className="mono-song-row">
                        <span className="mono-row-idx">{String(idx + 1).padStart(2, '0')}</span>
                        <div className="mono-row-cover" onClick={() => void openDossier({ kind: 'song', ...s })}>
                          <ArchiveThumb path={s.coverUrl} title={s.title} artist={s.artist} album={s.album} />
                        </div>
                        <div className="mono-row-main" onClick={() => void openDossier({ kind: 'song', ...s })}>
                          <strong>{s.title}</strong>
                          <small>
                            {s.artist}
                            {s.year ? ` · ${s.year}` : ''} · {s.genre}
                          </small>
                        </div>
                        <span className="mono-row-album">{s.album || '—'}</span>
                        <span className="mono-row-dur">{formatTrackDuration(s.durationMs)}</span>
                        <div className="mono-row-actions">
                          <button
                            type="button"
                            className="mono-icon-btn"
                            onClick={() => void openDossier({ kind: 'song', ...s })}
                          >
                            <LuBookOpen size={12} />
                            <span>Ficha</span>
                          </button>
                          <button
                            type="button"
                            className="mono-icon-btn is-solid"
                            aria-label={`Reproducir ${s.title}`}
                            onClick={() => void handlePlayDiscoverySong(s, activeSongs)}
                          >
                            <LuPlay size={12} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Featured Artists Row */}
              {activeArtists.length > 0 && (
                <section>
                  <div className="mono-section-head">
                    <h2>Artistas en el archivo</h2>
                    <span>TOCA PARA ABRIR SU MONOGRAFÍA</span>
                  </div>
                  <div className="mono-card-grid">
                    {activeArtists.slice(0, 6).map((art) => (
                      <button
                        key={art.id}
                        type="button"
                        className="mono-card"
                        onClick={() =>
                          void openDossier({
                            kind: 'artist',
                            id: art.id,
                            title: art.name,
                            artist: art.name,
                            genre: art.genre,
                            coverUrl: art.coverUrl,
                            sourceUrl: art.sourceUrl,
                            artistId: art.artistId,
                          })
                        }
                      >
                        <div className="mono-card-art">
                          <ArchiveThumb path={art.coverUrl} title={art.name} artist={art.name} />
                        </div>
                        <strong>{art.name}</strong>
                        <small>{art.genre}{art.sampleTrack ? ` · ${art.sampleTrack}` : ''}</small>
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}

          {/* ── ARTISTS DIRECTORY VIEW ── */}
          {mode === 'artists' && (
            <section>
              <div className="mono-section-head">
                <h2>Directorio de artistas</h2>
                <span>{activeArtists.length} PERFILES</span>
              </div>
              <div className="mono-card-grid">
                {activeArtists.map((art) => (
                  <button
                    key={art.id}
                    type="button"
                    className="mono-card"
                    onClick={() =>
                      void openDossier({
                        kind: 'artist',
                        id: art.id,
                        title: art.name,
                        artist: art.name,
                        genre: art.genre,
                        coverUrl: art.coverUrl,
                        sourceUrl: art.sourceUrl,
                        artistId: art.artistId,
                      })
                    }
                  >
                    <div className="mono-card-art">
                      <ArchiveThumb path={art.coverUrl} title={art.name} artist={art.name} />
                    </div>
                    <strong>{art.name}</strong>
                    <small>{art.genre}</small>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* ── ALBUMS DIRECTORY VIEW ── */}
          {mode === 'albums' && (
            <section>
              <div className="mono-section-head">
                <h2>Catálogo de álbumes</h2>
                <span>{activeAlbums.length} EDICIONES</span>
              </div>
              <div className="mono-card-grid">
                {activeAlbums.map((alb) => (
                  <button
                    key={alb.id}
                    type="button"
                    className="mono-card"
                    onClick={() =>
                      void openDossier({
                        kind: 'album',
                        id: alb.id,
                        title: alb.title,
                        artist: alb.artist,
                        album: alb.title,
                        year: alb.year,
                        genre: alb.genre,
                        coverUrl: alb.coverUrl,
                        trackCount: alb.trackCount,
                        copyright: alb.copyright,
                        sourceUrl: alb.sourceUrl,
                        collectionId: alb.collectionId,
                      })
                    }
                  >
                    <div className="mono-card-art">
                      <ArchiveThumb path={alb.coverUrl} title={alb.title} artist={alb.artist} />
                    </div>
                    <strong>{alb.title}</strong>
                    <small>{alb.artist}{alb.year ? ` · ${alb.year}` : ''}</small>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* ── USER PERSONAL ARCHIVE VIEW ── */}
          {mode === 'archive' && (
            <section>
              <div className="mono-section-head">
                <h2>Tu archivo de escuchas</h2>
                <span>{recentSessions.length} REGISTROS</span>
              </div>
              {recentSessions.length === 0 ? (
                <p style={{ color: 'rgba(255,255,255,0.48)', fontSize: 13.5 }}>
                  Aún no hay sesiones registradas en tu archivo local.
                </p>
              ) : (
                <div className="mono-song-list">
                  {recentSessions.map((s, idx) => {
                    const cleanArtist = (s.Artist || '').split(/\s+[—–]\s+/)[0].trim() || 'Artista';
                    return (
                      <div key={s.Id || idx} className="mono-song-row">
                        <span className="mono-row-idx">{String(idx + 1).padStart(2, '0')}</span>
                        <div
                          className="mono-row-cover"
                          onClick={() =>
                            void openDossier({
                              kind: 'song',
                              id: s.TrackId || s.Id,
                              title: s.Title,
                              artist: cleanArtist,
                              album: s.Album,
                              durationMs: s.DurationMs,
                              coverUrl: s.ArtworkPath,
                            })
                          }
                        >
                          <ArchiveThumb path={s.ArtworkPath} title={s.Title} artist={cleanArtist} album={s.Album} />
                        </div>
                        <div
                          className="mono-row-main"
                          onClick={() =>
                            void openDossier({
                              kind: 'song',
                              id: s.TrackId || s.Id,
                              title: s.Title,
                              artist: cleanArtist,
                              album: s.Album,
                              durationMs: s.DurationMs,
                              coverUrl: s.ArtworkPath,
                            })
                          }
                        >
                          <strong>{s.Title}</strong>
                          <small>{cleanArtist}</small>
                        </div>
                        <span className="mono-row-album">{s.Album || '—'}</span>
                        <span className="mono-row-dur">{formatTime(s.DurationMs || s.ListenedMs)}</span>
                        <div className="mono-row-actions">
                          <button
                            type="button"
                            className="mono-icon-btn"
                            onClick={() =>
                              void openDossier({
                                kind: 'song',
                                id: s.TrackId || s.Id,
                                title: s.Title,
                                artist: cleanArtist,
                                album: s.Album,
                                durationMs: s.DurationMs,
                                coverUrl: s.ArtworkPath,
                              })
                            }
                          >
                            <LuBookOpen size={12} />
                            <span>Ficha</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* ── SPOTIFY ARCHIVE IMPORT + PRESERVED ALBUMS & 1–10 METRIC (MONOCHROME) ── */}
          <section style={{ paddingTop: 12, borderTop: '1px solid rgba(255,255,255,0.08)' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
              <input
                type="url"
                aria-label="Enlace de Spotify para importar canción o álbum"
                value={spotifyLink}
                onChange={(e) => setSpotifyLink(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleImportSpotify(spotifyLink);
                }}
                placeholder="Pegar enlace de Spotify (canción o álbum)…"
                style={{
                  flex: '1 1 260px',
                  background: 'transparent',
                  border: 'none',
                  borderBottom: '1px solid rgba(255,255,255,0.22)',
                  borderRadius: 0,
                  padding: '8px 4px',
                  color: '#ffffff',
                  fontSize: 13.5,
                }}
              />
              <button
                type="button"
                className="mono-icon-btn"
                disabled={spotifyBusy || !spotifyLink.trim()}
                onClick={() => void handleImportSpotify(spotifyLink)}
              >
                Importar de Spotify
              </button>
            </div>
            {spotifyNotice && (
              <p role="status" style={{ margin: '8px 0 0', fontSize: 12.5, color: 'rgba(255,255,255,0.78)' }}>
                {spotifyNotice}
              </p>
            )}
          </section>

          {activeAlbum && (
            <MusicAlbumsSection
              albums={albums}
              selectedAlbumId={activeAlbum.id}
              onSelectAlbum={setSelectedAlbumId}
              ratings={ratings}
              trends={trends}
              albumTrend={albumTrend}
              onRateTrack={handleRateTrack}
              onPlayAlbumTrack={(item, queue) => void handlePlayAlbumTrack(item, queue)}
              currentTrackId={currentTrack?.id}
              isPlaying={playerStatus === 'playing'}
            />
          )}
        </>
      )}
    </section>
  );
}

export default Music;
