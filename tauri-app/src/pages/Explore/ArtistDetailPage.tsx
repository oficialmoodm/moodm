import { useState, useEffect } from "react";
import { Play, MoreHorizontal, Check, ExternalLink, Heart } from "lucide-react";
import { useMusic } from "../../context/MusicContext";
import { MoodmDataBridge } from "../../services/dataStore";
import "./ArtistDetailPage.css";

export function ArtistDetailPage() {
  const { formatDuration, toggleFavorite, favorites } = useMusic();
  const [activeSubTab, setActiveSubTab] = useState<"overview" | "activity" | "discography" | "bio" | "similar">("overview");
  const [isFollowed, setIsFollowed] = useState<boolean>(false);
  const [showOptions, setShowOptions] = useState<boolean>(false);
  const [artistStats, setArtistStats] = useState({
    total_listened_ms: 33240000, // 9 h 14 min
    play_count: 312,
    song_count: 42,
    album_count: 4,
    is_followed: false,
  });

  const artistName = "Frank Ocean";

  useEffect(() => {
    MoodmDataBridge.getArtistStats(artistName).then((res) => {
      if (res) {
        setArtistStats(res);
        setIsFollowed(res.is_followed);
      }
    });
  }, []);

  const handleToggleFollow = async () => {
    const nextState = !isFollowed;
    setIsFollowed(nextState);
    await MoodmDataBridge.toggleFollowArtist(artistName);
  };

  const handlePlayOnSpotify = () => {
    window.open(`https://open.spotify.com/search/${encodeURIComponent(artistName)}`, "_blank");
  };

  const discography = [
    { title: "Blonde", year: "2016", cover: "https://images.unsplash.com/photo-1534447677768-be436bb09401?w=300&q=80" },
    { title: "Channel ORANGE", year: "2012", cover: "https://images.unsplash.com/photo-1508700115892-45ecd05ae2ad?w=300&q=80" },
    { title: "nostalgia, ULTRA", year: "2011", cover: "https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=300&q=80" },
    { title: "Endless", year: "2016", cover: "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=300&q=80" },
    { title: "Singles", year: "2011-2023", cover: "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=300&q=80" },
  ];

  const userTracksForArtist = [
    { id: "1", title: "Nights", album: "Blonde", duration: "5:07", plays: 47 },
    { id: "2", title: "Pink + White", album: "Blonde", duration: "3:05", plays: 24 },
    { id: "3", title: "Ivy", album: "Blonde", duration: "4:09", plays: 18 },
    { id: "4", title: "Lost", album: "Channel ORANGE", duration: "3:54", plays: 15 },
    { id: "5", title: "Thinkin Bout You", album: "Channel ORANGE", duration: "3:20", plays: 12 },
  ];

  const similarArtists = [
    { name: "Tyler, The Creator", genre: "Hip-Hop / Alternative", cover: "https://images.unsplash.com/photo-1509198397868-475647b2a1e5?w=200&q=80" },
    { name: "SZA", genre: "R&B / Soul", cover: "https://images.unsplash.com/photo-1517841905240-472988babdf9?w=200&q=80" },
    { name: "Steve Lacy", genre: "Indie / R&B", cover: "https://images.unsplash.com/photo-1492562080023-ab3db95bfbce?w=200&q=80" },
    { name: "Kendrick Lamar", genre: "Hip-Hop", cover: "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=200&q=80" },
  ];

  return (
    <div className="screen-artist-detail">
      {/* ARTIST HERO SECTION */}
      <section className="artist-hero-card">
        <div className="artist-portrait-col">
          <img
            src="https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500&q=80"
            alt={artistName}
            className="artist-portrait-image"
          />
        </div>

        <div className="artist-hero-info-col">
          <h1 className="artist-hero-name">{artistName}</h1>
          <p className="artist-hero-bio">
            Cantautor, productor y artista visual estadounidense.
          </p>
          <div className="artist-hero-genres">
            <span className="genre-pill">R&B</span>
            <span className="genre-pill">Alternative</span>
            <span className="genre-pill">Electronic</span>
          </div>

          <div className="artist-hero-actions-row">
            <button
              type="button"
              className="spotify-play-pill-btn"
              onClick={handlePlayOnSpotify}
              title="Escuchar en Spotify"
            >
              <Play size={12} fill="currentColor" />
              <span>Reproducir en Spotify</span>
            </button>

            <button
              type="button"
              className={`artist-secondary-btn ${isFollowed ? "followed" : ""}`}
              onClick={handleToggleFollow}
              style={{
                background: isFollowed ? "rgba(30, 215, 96, 0.15)" : undefined,
                color: isFollowed ? "#1ed760" : undefined,
                borderColor: isFollowed ? "#1ed760" : undefined,
              }}
            >
              {isFollowed ? (
                <>
                  <Check size={12} style={{ marginRight: 4, display: "inline" }} />
                  <span>Siguiendo</span>
                </>
              ) : (
                <span>Seguir</span>
              )}
            </button>

            <div style={{ position: "relative" }}>
              <button
                type="button"
                className="artist-more-btn"
                onClick={() => setShowOptions(!showOptions)}
                title="Más opciones"
              >
                <MoreHorizontal size={14} />
              </button>

              {showOptions && (
                <div className="now-playing-dropdown-menu" style={{ right: 0, top: "100%", bottom: "auto" }}>
                  <button
                    type="button"
                    onClick={() => {
                      handlePlayOnSpotify();
                      setShowOptions(false);
                    }}
                  >
                    <ExternalLink size={12} />
                    <span>Abrir en Spotify</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(`Frank Ocean en Moodm`);
                      setShowOptions(false);
                    }}
                  >
                    <span>Copiar perfil</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* SUB-TABS */}
      <div className="artist-subtabs-bar">
        <button
          type="button"
          className={`artist-subtab ${activeSubTab === "overview" ? "active" : ""}`}
          onClick={() => setActiveSubTab("overview")}
        >
          Vista general
        </button>
        <button
          type="button"
          className={`artist-subtab ${activeSubTab === "activity" ? "active" : ""}`}
          onClick={() => setActiveSubTab("activity")}
        >
          Tu actividad
        </button>
        <button
          type="button"
          className={`artist-subtab ${activeSubTab === "discography" ? "active" : ""}`}
          onClick={() => setActiveSubTab("discography")}
        >
          Discografía
        </button>
        <button
          type="button"
          className={`artist-subtab ${activeSubTab === "bio" ? "active" : ""}`}
          onClick={() => setActiveSubTab("bio")}
        >
          Biografía
        </button>
        <button
          type="button"
          className={`artist-subtab ${activeSubTab === "similar" ? "active" : ""}`}
          onClick={() => setActiveSubTab("similar")}
        >
          Similares
        </button>
      </div>

      {/* SUB-TAB: VISTA GENERAL */}
      {activeSubTab === "overview" && (
        <>
          {/* 4 STATS TILES */}
          <div className="artist-stats-grid">
            <div className="artist-metric-card">
              <span className="metric-primary-val">{formatDuration(artistStats.total_listened_ms)}</span>
              <span className="metric-secondary-label">Tiempo escuchado</span>
            </div>
            <div className="artist-metric-card">
              <span className="metric-primary-val">{artistStats.play_count}</span>
              <span className="metric-secondary-label">Reproducciones</span>
            </div>
            <div className="artist-metric-card">
              <span className="metric-primary-val">{artistStats.song_count}</span>
              <span className="metric-secondary-label">Canciones</span>
            </div>
            <div className="artist-metric-card">
              <span className="metric-primary-val">{artistStats.album_count}</span>
              <span className="metric-secondary-label">Álbumes</span>
            </div>
          </div>

          {/* ALBUMS CAROUSEL */}
          <section className="artist-albums-section">
            <div className="albums-section-header">
              <h2 className="section-title">Álbumes</h2>
              <button
                type="button"
                className="section-link-btn"
                onClick={() => setActiveSubTab("discography")}
              >
                Ver todos →
              </button>
            </div>

            <div className="artist-albums-grid">
              {discography.map((album) => (
                <div key={album.title} className="album-card-item">
                  <div className="album-art-wrap">
                    <img src={album.cover} alt={album.title} className="album-art-img" />
                  </div>
                  <span className="album-title-text">{album.title}</span>
                  <span className="album-year-text">{album.year}</span>
                </div>
              ))}
            </div>
          </section>
        </>
      )}

      {/* SUB-TAB: TU ACTIVIDAD */}
      {activeSubTab === "activity" && (
        <section className="artist-activity-section" style={{ marginTop: 16 }}>
          <h2 className="section-title" style={{ marginBottom: 12 }}>Tus canciones de Frank Ocean</h2>
          <div className="recent-list-table" style={{ background: "var(--surface-1)", borderRadius: 10, padding: 12 }}>
            {userTracksForArtist.map((t, idx) => {
              const isFav = favorites.some(f => f.title.toLowerCase() === t.title.toLowerCase());
              return (
                <div key={t.id} className="recent-row-item" style={{ padding: "8px 12px" }}>
                  <span className="recent-index">{idx + 1}</span>
                  <div className="recent-meta-col">
                    <span className="recent-track-name">{t.title}</span>
                    <span className="recent-artist-name">{t.album}</span>
                  </div>
                  <div className="recent-time-col" style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <span>{t.plays} reproducciones</span>
                    <span>{t.duration}</span>
                    <button
                      type="button"
                      className="icon-btn-ghost"
                      onClick={() => toggleFavorite(t.title, artistName, t.album)}
                      style={{ color: isFav ? "#1ed760" : "inherit" }}
                    >
                      <Heart size={14} fill={isFav ? "currentColor" : "none"} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* SUB-TAB: DISCOGRAFÍA */}
      {activeSubTab === "discography" && (
        <section className="artist-albums-section" style={{ marginTop: 16 }}>
          <h2 className="section-title" style={{ marginBottom: 16 }}>Discografía completa</h2>
          <div className="artist-albums-grid">
            {discography.map((album) => (
              <div key={album.title} className="album-card-item">
                <div className="album-art-wrap">
                  <img src={album.cover} alt={album.title} className="album-art-img" />
                </div>
                <span className="album-title-text">{album.title}</span>
                <span className="album-year-text">{album.year}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* SUB-TAB: BIOGRAFÍA */}
      {activeSubTab === "bio" && (
        <section style={{ marginTop: 16, background: "var(--surface-1)", padding: 24, borderRadius: 10 }}>
          <h2 className="section-title" style={{ marginBottom: 12 }}>Biografía de {artistName}</h2>
          <p style={{ color: "var(--text-secondary)", lineHeight: 1.6, fontSize: 14 }}>
            Christopher Francis Ocean (nacido Christopher Edwin Breaux; Long Beach, California, 28 de octubre de 1987), conocido artísticamente como Frank Ocean, es un cantautor, productor musical y fotógrafo estadounidense. Reconocido por su estilo musical distintivo e introspectivo, su técnica vocal melódica y sus letras elípticas, los críticos lo consideran pionero del R&B alternativo y una de las figuras más influyentes de la música pop contemporánea.
          </p>
        </section>
      )}

      {/* SUB-TAB: SIMILARES */}
      {activeSubTab === "similar" && (
        <section style={{ marginTop: 16 }}>
          <h2 className="section-title" style={{ marginBottom: 16 }}>Artistas similares</h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: 16 }}>
            {similarArtists.map((a) => (
              <div key={a.name} style={{ background: "var(--surface-1)", padding: 16, borderRadius: 10, textAlign: "center" }}>
                <img src={a.cover} alt={a.name} style={{ width: 90, height: 90, borderRadius: "50%", objectFit: "cover", margin: "0 auto 10px" }} />
                <div style={{ fontWeight: 600, color: "#fff", fontSize: 14 }}>{a.name}</div>
                <div style={{ color: "var(--text-muted)", fontSize: 12, marginTop: 4 }}>{a.genre}</div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
