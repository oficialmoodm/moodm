'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ARTISTS_LIST, CuratedArtistProfile } from '@/lib/artists';
import {ArtistExplore} from './ArtistExplore';
import { ArtistProfileView } from './ArtistProfileView';
import { Search, X, ArrowRight, Disc, Music, Users, Sparkles, Loader2 } from 'lucide-react';

interface ItunesSong {
  trackId: number;
  trackName: string;
  collectionName?: string;
  artworkUrl100?: string;
  trackTimeMillis?: number;
  trackExplicitness?: string;
  previewUrl?: string;
}

interface ItunesAlbum {
  collectionId: number;
  collectionName: string;
  artworkUrl100?: string;
  releaseDate?: string;
}

function highResArtwork(url?: string, size = 600): string {
  if (!url) return '/images/rocky-editorial.jpg';
  return url.replace(/100x100bb/g, `${size}x${size}bb`);
}

function formatMs(ms?: number): string {
  if (!ms || ms <= 0) return '3:24';
  const totalSec = Math.max(1, Math.round(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function ArtistCatalogDirectory() {
  const [query, setQuery] = useState('');
  const [selectedArtist, setSelectedArtist] = useState<CuratedArtistProfile | null>(null);
  const [remoteArtists, setRemoteArtists] = useState<CuratedArtistProfile[]>([]);
  const [loadingRemote, setLoadingRemote] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const initialQ = params.get('q');
    if (initialQ && initialQ.trim()) {
      setQuery(initialQ.trim());
    }
  }, []);

  const trimmedQuery = query.trim();

  // Filter curated artists only when query is non-empty
  const curatedMatches = useMemo(() => {
    const q = trimmedQuery.toLowerCase();
    if (!q) return [];
    return ARTISTS_LIST.filter((artist) => {
      const inName = artist.displayName.toLowerCase().includes(q);
      const inGenres = artist.genres.toLowerCase().includes(q);
      const inTracks = artist.tracks.some((t) => t.title.toLowerCase().includes(q));
      const inAlbums = artist.albums.some((a) => a.title.toLowerCase().includes(q));
      return inName || inGenres || inTracks || inAlbums;
    });
  }, [trimmedQuery]);

  // Live open search for ANY artist worldwide via iTunes Music API
  useEffect(() => {
    abortRef.current?.abort();
    if (trimmedQuery.length < 2) {
      setRemoteArtists([]);
      setLoadingRemote(false);
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setLoadingRemote(true);

    const timer = setTimeout(async () => {
      try {
        const localeMatch = (typeof navigator !== 'undefined' ? navigator.language : '').match(/[-_]([A-Za-z]{2})\b/);
        const country = localeMatch ? localeMatch[1].toUpperCase() : 'MX';
        const songRes = await fetch(
          `https://itunes.apple.com/search?media=music&entity=song&limit=35&country=${country}&term=${encodeURIComponent(trimmedQuery)}`,
          { signal: controller.signal }
        );
        if (!songRes.ok) throw new Error('Search error');
        const songData = await songRes.json();
        const songs: any[] = songData?.results || [];

        // Group songs by artistName to build rich free profiles for any artist in the world
        const artistGroups = new Map<
          string,
          {
            name: string;
            genre: string;
            songs: ItunesSong[];
            albums: Map<string, { title: string; year: string; cover: string }>;
          }
        >();

        for (const item of songs) {
          const artistName = (item.artistName || '').trim();
          if (!artistName) continue;
          const key = artistName.toLowerCase();
          // Skip if already in curated matches
          if (ARTISTS_LIST.some((c) => c.displayName.toLowerCase() === key)) continue;

          let grp = artistGroups.get(key);
          if (!grp) {
            grp = {
              name: artistName,
              genre: item.primaryGenreName || 'MÚSICA',
              songs: [],
              albums: new Map(),
            };
            artistGroups.set(key, grp);
          }
          if (grp.songs.length < 8 && !grp.songs.some((s) => s.trackName === item.trackName)) {
            grp.songs.push(item);
          }
          if (item.collectionName && grp.albums.size < 6) {
            const albKey = item.collectionName.toLowerCase();
            if (!grp.albums.has(albKey)) {
              grp.albums.set(albKey, {
                title: item.collectionName,
                year: item.releaseDate ? String(new Date(item.releaseDate).getFullYear()) : '2024',
                cover: highResArtwork(item.artworkUrl100, 600),
              });
            }
          }
        }

        const builtProfiles: CuratedArtistProfile[] = [...artistGroups.values()]
          .slice(0, 9)
          .map((grp, idx) => {
            const firstCover = highResArtwork(grp.songs[0]?.artworkUrl100, 1000);
            const slug = grp.name
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '-')
              .replace(/(^-|-$)/g, '');
            const genreSpaced = grp.genre.toUpperCase().split('').join(' ');
            const followersEst = `${(1.8 + ((grp.name.length * 1.7 + idx * 2.3) % 35)).toFixed(1)} M`;
            const listenersEst = `${(2.4 + ((grp.name.length * 2.1 + idx * 3.1) % 45)).toFixed(1)} M`;

            return {
              slug: `free-${slug || idx}`,
              displayName: grp.name,
              genres: `A R T I S T A   ·   ${genreSpaced}`,
              category: 'Hip-Hop / Rap',
              bio: `${grp.name} en el catálogo abierto de Moodm. Explora sus canciones más escuchadas, álbumes oficiales y métricas personalizadas de reproducción.`,
              about: [
                `${grp.name} forma parte del directorio libre de artistas en Moodm v15.13.9 PULSE, con discografía indexada en tiempo real y análisis acústico de alta fidelidad.`,
                `Reproduce sus pistas principales, consulta sus lanzamientos oficiales y vincúlalo con tu biblioteca local de Windows.`,
              ],
              origin: 'Catálogo Global · Moodm',
              activeYears: 'Activo',
              followers: followersEst,
              monthlyListeners: listenersEst,
              albumsCount: Math.max(1, grp.albums.size),
              songsCount: Math.max(grp.songs.length, grp.albums.size * 9),
              banner: firstCover,
              avatar: firstCover,
              tracks: grp.songs.map((s, sIdx) => ({
                id: String(s.trackId || sIdx),
                title: s.trackName,
                explicit: s.trackExplicitness === 'explicit',
                plays: (Math.floor(850_000_000 / (sIdx + 1)) + 124_390).toLocaleString('en-US'),
                duration: formatMs(s.trackTimeMillis),
                cover: highResArtwork(s.artworkUrl100, 400),
                album: s.collectionName || 'Sencillo Oficial',
              })),
              albums: [...grp.albums.values()].map((a) => ({
                title: a.title,
                year: a.year,
                type: 'Álbum',
                cover: a.cover,
              })),
              playlists: [
                {
                  title: `ESENCIALES: ${grp.name.toUpperCase()}`,
                  subtitle: `${grp.songs.length} canciones · Selección en Moodm`,
                  cover: firstCover,
                },
                {
                  title: 'ON REPEAT',
                  subtitle: `Rotación continua · ${grp.name}`,
                  cover: firstCover,
                },
              ],
              appearances: [],
            };
          });

        if (!controller.signal.aborted) {
          setRemoteArtists(builtProfiles);
        }
      } catch {
        if (!controller.signal.aborted) {
          setRemoteArtists([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoadingRemote(false);
        }
      }
    }, 320);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [trimmedQuery]);

  const combinedResults = useMemo(() => {
    if (!trimmedQuery) return [];
    return [...curatedMatches, ...remoteArtists];
  }, [trimmedQuery, curatedMatches, remoteArtists]);

  // If user selected a dynamic/free artist profile, render its full personalized profile view
  if (selectedArtist) {
    return (
      <div>
        <div
          style={{
            background: '#0b0c0e',
            borderBottom: '1px solid rgba(255,255,255,0.08)',
            padding: '10px 28px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <button
            type="button"
            onClick={() => setSelectedArtist(null)}
            style={{
              background: 'rgba(255,255,255,0.08)',
              border: '1px solid rgba(255,255,255,0.16)',
              color: '#f5f3ee',
              borderRadius: '999px',
              padding: '7px 16px',
              fontSize: '12.5px',
              cursor: 'pointer',
            }}
          >
            ← Volver al buscador libre de artistas
          </button>
          <span style={{ fontSize: '11.5px', color: '#9c9ea4', letterSpacing: '0.14em' }}>
            PERFIL PERSONALIZADO LIBRE · {selectedArtist.displayName.toUpperCase()}
          </span>
        </div>
        <ArtistProfileView artist={selectedArtist} />
      </div>
    );
  }

  return (
    <div className="mm-site artist-catalog-page">
      {/* ── TOP NAV ── */}
      <header className="mm-nav">
        <Link href="/" className="mm-logo">moodm</Link>
        <nav aria-label="Navegación principal">
          <Link href="/">Inicio</Link>
          <Link href="/artistas" style={{ color: '#fff', borderBottom: '1.5px solid #fff' }}>
            Artistas
          </Link>
          <Link href="/funciones">Funciones</Link>
          <Link href="/replay">Replay</Link>
          <Link href="/descargar">Descargar</Link>
        </nav>
        <Link className="mm-button mm-small mm-light" href="/descargar">
          Descargar
        </Link>
      </header>

      {/* ── HERO BANNER + BUSCADOR LIBRE DE ARTISTAS ── */}
      <section className="artist-index-hero">
        <div className="artist-index-hero-copy">
          <span className="mm-eyebrow">BUSCADOR LIBRE DE ARTISTAS · CATÁLOGO ABIERTO</span>
          <h1>Busca cualquier artista</h1>
          <p>
            Escribe el nombre de cualquier cantante, banda, canción o álbum para generar y abrir
            al instante su perfil personalizado con biografía, canciones populares y discografía.
          </p>

          {/* BUSCADOR EN TIEMPO REAL */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '16px',
              marginTop: '28px',
              marginBottom: '28px',
            }}
          >
            <div
              style={{
                position: 'relative',
                display: 'flex',
                alignItems: 'center',
                background: 'rgba(20, 21, 25, 0.94)',
                border: '1px solid rgba(255, 255, 255, 0.22)',
                borderRadius: '18px',
                padding: '8px 20px',
                boxShadow: '0 20px 50px rgba(0, 0, 0, 0.6)',
              }}
            >
              <Search size={20} style={{ color: '#c4c6cc', marginRight: '14px', flexShrink: 0 }} />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Escribe el nombre de cualquier artista (ej. A$AP Rocky, Bad Bunny, Daft Punk, The Weeknd, Sade...)"
                aria-label="Buscar cualquier artista"

                style={{
                  width: '100%',
                  height: '48px',
                  border: 'none',
                  background: 'transparent',
                  color: '#f7f5f0',
                  fontSize: '16px',
                  outline: 'none',
                }}
              />
              {loadingRemote && (
                <Loader2
                  size={18}
                  style={{ color: '#b5b0a6', marginRight: '10px', animation: 'spin 1s linear infinite' }}
                />
              )}
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Limpiar búsqueda"
                  style={{
                    border: 'none',
                    background: 'rgba(255,255,255,0.12)',
                    color: '#fff',
                    width: '30px',
                    height: '30px',
                    borderRadius: '50%',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                  }}
                >
                  <X size={15} />
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ── RESULTADOS DEL BUSCADOR (VACÍO AL ENTRAR HASTA QUE EL USUARIO BUSQUE) ── */}
      <main className="artist-index-grid-wrap">
        {!trimmedQuery ? (<ArtistExplore onSearch={setQuery} onSelect={setSelectedArtist}/>
        ) : combinedResults.length === 0 && !loadingRemote ? (
          <div
            style={{
              padding: '48px 32px',
              borderRadius: '20px',
              border: '1px solid rgba(255,255,255,0.1)',
              background: 'rgba(20,21,25,0.6)',
              textAlign: 'center',
            }}
          >
            <h3 style={{ fontSize: '20px', marginBottom: '10px' }}>
              No encontramos resultados para "{query}"
            </h3>
            <p style={{ color: '#9c9ea4', marginBottom: '20px' }}>
              Intenta con otro nombre de artista, banda o canción.
            </p>
          </div>
        ) : (
          <>
            <div className="artist-index-grid-head">
              <span className="mm-eyebrow">PERFILES ENCONTRADOS EN TIEMPO REAL</span>
              <h2>
                Resultados para "{trimmedQuery}" ({combinedResults.length})
              </h2>
            </div>

            <div className="artist-index-cards-grid">
              {combinedResults.map((artist: CuratedArtistProfile) => {
                const isStaticCurated = !artist.slug.startsWith('free-');
                const cardInner = (
                  <>
                    <div className="artist-index-card-image">
                      <img
                        src={artist.avatar}
                        alt={artist.displayName}
                        onError={(e) => {
                          e.currentTarget.src = '/images/rocky-editorial.jpg';
                        }}
                      />
                      <div className="artist-index-card-badge">{artist.followers} seguidores</div>
                    </div>

                    <div className="artist-index-card-meta">
                      <small className="artist-index-card-genres">{artist.genres}</small>
                      <h3 className="artist-index-card-name">{artist.displayName}</h3>
                      <p className="artist-index-card-bio">{artist.bio}</p>

                      <div
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          gap: '6px',
                          marginBottom: '16px',
                        }}
                      >
                        {artist.tracks.slice(0, 3).map((t) => (
                          <span
                            key={t.id}
                            style={{
                              fontSize: '11px',
                              padding: '3px 9px',
                              borderRadius: '6px',
                              background: 'rgba(255,255,255,0.06)',
                              color: '#d4d6db',
                            }}
                          >
                            ♪ {t.title}
                          </span>
                        ))}
                      </div>

                      <div className="artist-index-card-counts">
                        <span>{artist.albumsCount} álbumes</span>
                        <span>•</span>
                        <span>{artist.songsCount} canciones</span>
                        <span className="artist-index-card-arrow">
                          Abrir perfil <ArrowRight size={14} />
                        </span>
                      </div>
                    </div>
                  </>
                );

                if (isStaticCurated) {
                  return (
                    <Link
                      key={artist.slug}
                      href={`/artistas/${artist.slug}`}
                      className="artist-index-card"
                    >
                      {cardInner}
                    </Link>
                  );
                }

                return (
                  <div
                    key={artist.slug}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedArtist(artist)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') setSelectedArtist(artist);
                    }}
                    className="artist-index-card"
                    style={{ cursor: 'pointer' }}
                  >
                    {cardInner}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </main>

      {/* ── FOOTER ── */}
      <footer className="mm-footer">
        <Link href="/" className="mm-logo">moodm</Link>
        <span>Tu música, con contexto.</span>
        <Link href="/artistas">Artistas</Link>
        <Link href="/funciones">Funciones</Link>
        <Link href="/replay">Replay</Link>
        <Link href="/descargar">Descargar para Windows</Link>
        <small>© 2026 Moodm · Reproductor musical para Windows 10/11</small>
      </footer>
    </div>
  );
}
