'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Play,
  Pause,
  Check,
  Plus,
  ArrowLeft,
  Volume2,
  Disc,
  Clock,
  Music,
  ListMusic,
  ExternalLink,
  Search,
  X,
} from 'lucide-react';
import { CuratedArtistProfile, ARTISTS_LIST } from '@/lib/artists';

export function ArtistProfileView({ artist }: { artist: CuratedArtistProfile }) {
  const [activeTab, setActiveTab] = useState<
    'Resumen' | 'Canciones' | 'Álbumes' | 'Playlists' | 'Apariciones' | 'Biografía'
  >('Resumen');
  const [following, setFollowing] = useState(true);
  const [playingTrackId, setPlayingTrackId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);

  const matchingArtists = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return ARTISTS_LIST;
    return ARTISTS_LIST.filter(
      (a) =>
        a.displayName.toLowerCase().includes(q) ||
        a.genres.toLowerCase().includes(q) ||
        a.tracks.some((t) => t.title.toLowerCase().includes(q)) ||
        a.albums.some((al) => al.title.toLowerCase().includes(q))
    );
  }, [searchQuery]);

  function togglePlayTrack(id: string) {
    setPlayingTrackId((current) => (current === id ? null : id));
  }

  return (
    <div className="artist-web-wrap">
      {/* ── 1. TOP BAR BREADCRUMB + BUSCADOR RÁPIDO DE ARTISTAS ── */}
      <header className="artist-web-topbar" style={{ gap: '16px', flexWrap: 'wrap' }}>
        <Link href="/artistas" className="artist-web-back-pill">
          <ArrowLeft size={15} />
          <span>Catálogo de Artistas</span>
        </Link>

        {/* Buscador rápido de artistas integrado en el perfil */}
        <div style={{ position: 'relative', flex: '1 1 320px', maxWidth: '460px' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              background: 'rgba(255,255,255,0.06)',
              border: '1px solid rgba(255,255,255,0.14)',
              borderRadius: '999px',
              padding: '6px 14px',
            }}
          >
            <Search size={15} style={{ color: '#9c9ea4', marginRight: '10px', flexShrink: 0 }} />
            <input
              type="search"
              value={searchQuery}
              onFocus={() => setSearchOpen(true)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchOpen(true);
              }}
              placeholder="Buscar otro artista o canción..."
              aria-label="Buscar artista"
              style={{
                width: '100%',
                border: 'none',
                background: 'transparent',
                color: '#f5f3ee',
                fontSize: '13px',
                outline: 'none',
              }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: '#aaa',
                  cursor: 'pointer',
                  display: 'flex',
                }}
              >
                <X size={14} />
              </button>
            )}
          </div>

          {searchOpen && searchQuery.trim().length > 0 && (
            <div
              style={{
                position: 'absolute',
                top: 'calc(100% + 8px)',
                left: 0,
                right: 0,
                background: '#141519',
                border: '1px solid rgba(255,255,255,0.16)',
                borderRadius: '14px',
                padding: '8px',
                boxShadow: '0 20px 50px rgba(0,0,0,0.75)',
                zIndex: 80,
                maxHeight: '320px',
                overflowY: 'auto',
              }}
            >
              {matchingArtists.length === 0 ? (
                <div style={{ padding: '12px', fontSize: '12.5px', color: '#999' }}>
                  No se encontraron artistas para "{searchQuery}"
                </div>
              ) : (
                matchingArtists.map((item) => (
                  <Link
                    key={item.slug}
                    href={`/artistas/${item.slug}`}
                    onClick={() => setSearchOpen(false)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px',
                      padding: '8px 10px',
                      borderRadius: '10px',
                      textDecoration: 'none',
                      color: '#f5f3ee',
                    }}
                  >
                    <img
                      src={item.avatar}
                      alt={item.displayName}
                      onError={(e) => {
                        e.currentTarget.src = '/images/rocky-editorial.jpg';
                      }}
                      style={{ width: 36, height: 36, borderRadius: '50%', objectFit: 'cover' }}
                    />
                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                      <strong style={{ fontSize: '13.5px' }}>{item.displayName}</strong>
                      <small style={{ fontSize: '11px', color: '#8f9298' }}>
                        {item.category} · {item.followers} seguidores
                      </small>
                    </div>
                  </Link>
                ))
              )}
            </div>
          )}
        </div>

        <Link href="/descargar" className="artist-web-get-app">
          Abrir en Moodm
          <ExternalLink size={13} />
        </Link>
      </header>

      {/* ── 2. FULL-BLEED MONOCHROME HERO BANNER ── */}
      <section className="artist-v12-hero-web">
        <div
          className="artist-v12-hero-web-backdrop"
          style={{ backgroundImage: `url("${artist.banner}")` }}
          aria-hidden="true"
        />
        <div className="artist-v12-hero-web-vignette" aria-hidden="true" />

        <div className="artist-v12-hero-web-content">
          <span className="artist-v12-web-badge">PERFIL PERSONALIZADO · MOODM</span>
          <h1 className="artist-v12-web-title">{artist.displayName}</h1>
          <p className="artist-v12-web-genres">{artist.genres}</p>
          <p className="artist-v12-web-bio">{artist.bio}</p>

          {/* 4-Column Metrics Row */}
          <div className="artist-v12-web-metrics">
            <div className="artist-v12-web-metric">
              <strong>{artist.followers}</strong>
              <small>Seguidores</small>
            </div>
            <div className="artist-v12-web-metric-div" />
            <div className="artist-v12-web-metric">
              <strong>{artist.albumsCount}</strong>
              <small>Álbumes</small>
            </div>
            <div className="artist-v12-web-metric-div" />
            <div className="artist-v12-web-metric">
              <strong>{artist.songsCount}</strong>
              <small>Canciones</small>
            </div>
            <div className="artist-v12-web-metric-div" />
            <div className="artist-v12-web-metric">
              <strong>{artist.monthlyListeners}</strong>
              <small>Oyentes / mes</small>
            </div>
          </div>

          {/* Action Buttons Row */}
          <div className="artist-v12-web-actions">
            <button
              type="button"
              className="artist-v12-btn-play-web"
              onClick={() => togglePlayTrack(artist.tracks[0]?.id || '')}
            >
              {playingTrackId ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
              <span>{playingTrackId ? 'Pausar muestra' : 'Reproducir'}</span>
            </button>

            <button
              type="button"
              className={`artist-v12-btn-follow-web ${following ? 'is-following' : ''}`}
              onClick={() => setFollowing(!following)}
            >
              {following ? <Check size={15} /> : <Plus size={15} />}
              <span>{following ? 'Siguiendo' : 'Seguir'}</span>
            </button>
          </div>
        </div>

        {/* ── 3. HORIZONTAL TABS BAR ── */}
        <nav className="artist-v12-web-tabs" aria-label="Secciones del artista">
          {(['Resumen', 'Canciones', 'Álbumes', 'Playlists', 'Apariciones', 'Biografía'] as const).map(
            (tab) => (
              <button
                key={tab}
                type="button"
                className={`artist-v12-web-tab ${activeTab === tab ? 'active' : ''}`}
                onClick={() => setActiveTab(tab)}
              >
                {tab}
              </button>
            )
          )}
        </nav>
      </section>

      {/* ── 4. MAIN TAB CONTENT ── */}
      <main className="artist-web-body">
        {activeTab === 'Resumen' && (
          <div className="artist-web-two-col">
            {/* Left Column: Canciones populares */}
            <div className="artist-web-popular-col">
              <div className="artist-web-col-head">
                <h2 className="artist-web-section-title">Canciones populares</h2>
                <button
                  type="button"
                  className="artist-web-view-all"
                  onClick={() => setActiveTab('Canciones')}
                >
                  Ver todas →
                </button>
              </div>

              <div className="artist-web-tracks-list">
                {artist.tracks.map((track, idx) => {
                  const isPlaying = playingTrackId === track.id;
                  return (
                    <div
                      key={track.id}
                      className={`artist-web-track-row ${isPlaying ? 'is-playing' : ''}`}
                      onClick={() => togglePlayTrack(track.id)}
                    >
                      <span className="artist-web-track-rank">
                        {isPlaying ? <Volume2 size={13} /> : idx + 1}
                      </span>
                      <img
                        src={track.cover}
                        alt={track.title}
                        className="artist-web-track-cover"
                      />
                      <div className="artist-web-track-info">
                        <strong className="artist-web-track-name">{track.title}</strong>
                        <div className="artist-web-track-sub">
                          {track.explicit && <span className="artist-web-exp-badge">E</span>}
                          <span>{track.album}</span>
                        </div>
                      </div>
                      <span className="artist-web-track-plays">{track.plays}</span>
                      <span className="artist-web-track-duration">{track.duration}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Right Column: Álbumes */}
            <div className="artist-web-albums-col">
              <div className="artist-web-col-head">
                <h2 className="artist-web-section-title">Álbumes</h2>
                <button
                  type="button"
                  className="artist-web-view-all"
                  onClick={() => setActiveTab('Álbumes')}
                >
                  Ver todo →
                </button>
              </div>

              <div className="artist-web-albums-grid">
                {artist.albums.map((album) => (
                  <article key={album.title} className="artist-web-album-card">
                    <div className="artist-web-album-cover-box">
                      <img src={album.cover} alt={album.title} />
                    </div>
                    <strong className="artist-web-album-title" title={album.title}>
                      {album.title}
                    </strong>
                    <small className="artist-web-album-year">{album.year}</small>
                  </article>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'Canciones' && (
          <div className="artist-web-single-col">
            <h2 className="artist-web-section-title">Todas las pistas destacadas · {artist.displayName}</h2>
            <div className="artist-web-tracks-list">
              {artist.tracks.map((track, idx) => (
                <div
                  key={track.id}
                  className="artist-web-track-row"
                  onClick={() => togglePlayTrack(track.id)}
                >
                  <span className="artist-web-track-rank">{idx + 1}</span>
                  <img src={track.cover} alt={track.title} className="artist-web-track-cover" />
                  <div className="artist-web-track-info">
                    <strong className="artist-web-track-name">{track.title}</strong>
                    <div className="artist-web-track-sub">
                      {track.explicit && <span className="artist-web-exp-badge">E</span>}
                      <span>{track.album}</span>
                    </div>
                  </div>
                  <span className="artist-web-track-plays">{track.plays} reproducciones</span>
                  <span className="artist-web-track-duration">{track.duration}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'Álbumes' && (
          <div className="artist-web-single-col">
            <h2 className="artist-web-section-title">Discografía Oficial</h2>
            <div className="artist-web-discography-grid">
              {artist.albums.map((album) => (
                <article key={album.title} className="artist-web-album-card large">
                  <div className="artist-web-album-cover-box">
                    <img src={album.cover} alt={album.title} />
                  </div>
                  <strong className="artist-web-album-title">{album.title}</strong>
                  <small className="artist-web-album-year">{album.year} · Lanzamiento oficial</small>
                </article>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'Playlists' && (
          <div className="artist-web-single-col">
            <h2 className="artist-web-section-title">Playlists curadas con {artist.displayName}</h2>
            <div className="artist-web-discography-grid">
              {artist.playlists.map((pl) => (
                <article key={pl.title} className="artist-web-album-card large">
                  <div className="artist-web-album-cover-box">
                    <img src={pl.cover} alt={pl.title} />
                  </div>
                  <strong className="artist-web-album-title">{pl.title}</strong>
                  <small className="artist-web-album-year">{pl.subtitle}</small>
                </article>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'Apariciones' && (
          <div className="artist-web-single-col">
            <h2 className="artist-web-section-title">Colaboraciones y Apariciones</h2>
            <div className="artist-web-discography-grid">
              {artist.appearances.length ? (
                artist.appearances.map((ap) => (
                  <article key={ap.title} className="artist-web-album-card large">
                    <div className="artist-web-album-cover-box">
                      <img src={ap.cover} alt={ap.title} />
                    </div>
                    <strong className="artist-web-album-title">{ap.title}</strong>
                    <small className="artist-web-album-year">
                      {ap.artist} · {ap.year}
                    </small>
                  </article>
                ))
              ) : (
                <p className="artist-empty-note">
                  Colaboraciones registradas en tu archivo musical de Moodm.
                </p>
              )}
            </div>
          </div>
        )}

        {activeTab === 'Biografía' && (
          <div className="artist-web-single-col artist-bio-full">
            <h2 className="artist-web-section-title">Acerca de {artist.displayName}</h2>
            <div className="artist-bio-paragraphs">
              {artist.about.map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* ── 5. BUSCADOR Y CATÁLOGO COMPLETO DE OTROS ARTISTAS ── */}
      <section className="artist-web-catalogo-section">
        <div className="artist-catalogo-head">
          <span className="mm-eyebrow">BUSCADOR DE PERFILES PERSONALIZADOS</span>
          <h2>Explora más artistas en Moodm ({ARTISTS_LIST.length} perfiles)</h2>
          <p>Filtra o selecciona cualquier cantante para abrir su perfil personalizado:</p>
        </div>

        <div className="artist-catalogo-scroll-row">
          {matchingArtists.map((other) => {
            const isCurrent = other.slug === artist.slug;
            return (
              <Link
                key={other.slug}
                href={`/artistas/${other.slug}`}
                className={`artist-catalogo-card ${isCurrent ? 'is-current' : ''}`}
              >
                <div className="artist-catalogo-avatar-box">
                  <img src={other.avatar} alt={other.displayName} />
                  {isCurrent && <span className="artist-catalogo-current-badge">Actual</span>}
                </div>
                <strong>{other.displayName}</strong>
                <small>{other.category}</small>
                <span>{other.followers} seguidores</span>
              </Link>
            );
          })}
        </div>
      </section>

      {/* ── 6. FOOTER ── */}
      <footer className="mm-footer">
        <Link href="/" className="mm-logo">moodm</Link>
        <span>Tu música, con contexto.</span>
        <Link href="/artistas">Catálogo de Artistas</Link>
        <Link href="/funciones">Funciones</Link>
        <Link href="/replay">Replay ’26</Link>
        <Link href="/descargar">Descargar para Windows</Link>
        <small>© 2026 Moodm · Reproductor musical para Windows 10/11</small>
      </footer>
    </div>
  );
}
