import { useState } from "react";
import { useMusic } from "../../context/MusicContext";
import { Play, Pause, Heart, MoreHorizontal, X, ExternalLink } from "lucide-react";
import "./HomePage.css";

export function HomePage() {
  const {
    livePlayback,
    currentPositionMs,
    stats,
    recentSessions,
    toggleFavorite,
    togglePlayback,
    seekTo,
    formatDuration,
    formatMinutesSeconds,
  } = useMusic();

  const [showOptions, setShowOptions] = useState(false);

  // Live or fallback song
  const currentTitle = livePlayback.track_title || "En la Ciudad de la Furia";
  const currentArtist = livePlayback.track_artist || "Soda Stereo";
  const currentAlbum = livePlayback.track_album || "Obras Cumbres";
  const currentApp = livePlayback.source_app || "Spotify.exe";
  const isPlaying = livePlayback.is_playing;
  const currentDurMs = livePlayback.duration_ms || 345000; // 05:45

  const progressPercent = Math.min(
    100,
    Math.max(0, (currentPositionMs / (currentDurMs || 1)) * 100)
  );

  const handleProgressBarClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const pct = Math.max(0, Math.min(1, clickX / rect.width));
    seekTo(pct * currentDurMs);
  };

  // Recent tracks from real user sessions or realistic fallback from image 1
  const fallbackRecent = [
    { num: 1, title: "VENENO", artist: "Junior H", dur: "30 s", time: "reciente", cover: "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=100&q=80" },
    { num: 2, title: "VENENO", artist: "Junior H", dur: "30 s", time: "reciente", cover: "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=100&q=80" },
    { num: 3, title: "VENENO", artist: "Junior H", dur: "30 s", time: "reciente", cover: "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=100&q=80" },
    { num: 4, title: "Huracán", artist: "Gera MX", dur: "3 min", time: "reciente", cover: "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=100&q=80" },
    { num: 5, title: "Huracán", artist: "Gera MX", dur: "3 min", time: "reciente", cover: "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=100&q=80" },
  ];

  const recentList = recentSessions.length > 0
    ? recentSessions.slice(0, 5).map((s, idx) => {
        let relTime = "reciente";
        try {
          const diffMs = Date.now() - new Date(s.started_at).getTime();
          const mins = Math.floor(diffMs / 60000);
          if (mins < 60) {
            relTime = mins <= 1 ? "reciente" : `hace ${mins} min`;
          } else {
            const hrs = Math.floor(mins / 60);
            relTime = `hace ${hrs} h`;
          }
        } catch (_) {}

        return {
          num: idx + 1,
          title: s.track_title,
          artist: s.artist_name,
          dur: formatDuration(s.listened_ms),
          time: relTime,
          cover: idx === 0
            ? "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=100&q=80"
            : idx === 1
            ? "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=100&q=80"
            : idx === 2
            ? "https://images.unsplash.com/photo-1508700115892-45ecd05ae2ad?w=100&q=80"
            : idx === 3
            ? "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=100&q=80"
            : "https://images.unsplash.com/photo-1534447677768-be436bb09401?w=100&q=80",
        };
      })
    : fallbackRecent;

  // Genre breakdown from stats or matching reference
  const genreList = stats.genres.length > 0
    ? stats.genres
    : [
        { genre: "Alternative", percentage: 31 },
        { genre: "Indie", percentage: 24 },
        { genre: "R&B", percentage: 19 },
        { genre: "Hip-Hop", percentage: 14 },
        { genre: "Pop", percentage: 7 },
        { genre: "Otros", percentage: 5 },
      ];

  const totalTimeDisplay = stats.total_listened_ms > 0
    ? formatDuration(stats.total_listened_ms)
    : "8 h 55 min";

  const songCountDisplay = stats.song_count > 0 ? stats.song_count : 50;
  const artistCountDisplay = stats.artist_count > 0 ? stats.artist_count : 40;
  const albumCountDisplay = stats.album_count > 0 ? stats.album_count : 47;

  // Weekly bar chart heights
  const weeklyDays = stats.weekly_days && stats.weekly_days.length === 7
    ? stats.weekly_days.map((d) => {
        const maxMs = Math.max(...stats.weekly_days.map(x => x.total_ms), 1);
        const h = Math.max(15, Math.round((d.total_ms / maxMs) * 90));
        return { day: d.day, h };
      })
    : [
        { day: "L", h: 35 },
        { day: "M", h: 55 },
        { day: "X", h: 40 },
        { day: "J", h: 90 },
        { day: "V", h: 84 },
        { day: "S", h: 48 },
        { day: "D", h: 32 },
      ];

  return (
    <div className="screen-home">
      {/* GREETING HEADER */}
      <header className="home-top-header">
        <div className="header-left">
          <span className="greeting-sub">Buenas tardes</span>
          <h1 className="greeting-main">Tu música, con contexto.</h1>
        </div>
        <div className="header-right">
          <span className="current-date">Lunes, 22 de septiembre</span>
        </div>
      </header>

      {/* 2x2 MAIN DASHBOARD GRID */}
      <div className="home-main-grid">
        {/* CARD 1: AHORA ESCUCHANDO */}
        <section className="dash-card now-playing-card">
          <div className="card-top-action">
            <span className="card-heading">Ahora escuchando</span>
            <button type="button" className="icon-btn-ghost" title="Ocultar">
              <X size={14} />
            </button>
          </div>

          <div className="now-playing-body">
            <div className="now-playing-art-wrap">
              <img
                src="https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=300&q=80"
                alt="Artwork"
                className="now-playing-art"
              />
            </div>

            <div className="now-playing-content">
              <div className="now-playing-titles">
                <h2 className="track-title-text">{currentTitle}</h2>
                <div className="track-artist-text">{currentArtist}</div>
                <div className="track-album-text">{currentAlbum}</div>
              </div>

              {/* TIMELINE PROGRESS */}
              <div className="now-playing-bar-section">
                <div className="bar-times">
                  <span>{formatMinutesSeconds(currentPositionMs)}</span>
                  <div
                    className="progress-track"
                    onClick={handleProgressBarClick}
                    style={{ cursor: "pointer" }}
                    title="Avanzar / Retroceder"
                  >
                    <div
                      className="progress-fill"
                      style={{ width: `${progressPercent}%`, transition: "width 0.15s linear" }}
                    />
                  </div>
                  <span>{formatMinutesSeconds(currentDurMs)}</span>
                </div>
              </div>

              {/* CONTROLS ROW */}
              <div className="now-playing-controls-row">
                <div className="spotify-device-pill">
                  <div className="spotify-icon-dot" />
                  <span>{currentApp} · Este equipo</span>
                </div>

                <div className="actions-right">
                  <button
                    type="button"
                    className={`icon-btn-ghost ${livePlayback.is_favorite ? "favorite-active" : ""}`}
                    onClick={() => toggleFavorite()}
                    title={livePlayback.is_favorite ? "Quitar de favoritos" : "Añadir a favoritos"}
                    style={{
                      color: livePlayback.is_favorite ? "#1ed760" : "inherit",
                    }}
                  >
                    <Heart
                      size={14}
                      fill={livePlayback.is_favorite ? "currentColor" : "none"}
                    />
                  </button>
                  <button
                    type="button"
                    className="icon-btn-ghost"
                    onClick={() => setShowOptions(!showOptions)}
                    title="Más opciones"
                  >
                    <MoreHorizontal size={14} />
                  </button>
                </div>
              </div>

              {showOptions && (
                <div className="now-playing-dropdown-menu">
                  <button
                    type="button"
                    onClick={() => {
                      window.open(`https://open.spotify.com/search/${encodeURIComponent(currentTitle + " " + currentArtist)}`, "_blank");
                      setShowOptions(false);
                    }}
                  >
                    <ExternalLink size={12} />
                    <span>Abrir en Spotify</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(`${currentTitle} - ${currentArtist}`);
                      setShowOptions(false);
                    }}
                  >
                    <span>Copiar información</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* PLAY / PAUSE BUTTON */}
          <button
            type="button"
            className="now-playing-play-circle"
            onClick={togglePlayback}
            title={isPlaying ? "Pausar" : "Reproducir"}
            style={{ cursor: "pointer", border: "none" }}
          >
            {isPlaying ? (
              <Pause size={14} fill="currentColor" />
            ) : (
              <Play size={14} fill="currentColor" style={{ marginLeft: 2 }} />
            )}
          </button>
        </section>

        {/* CARD 2: RESUMEN (ESTA SEMANA) */}
        <section className="dash-card summary-card">
          <div className="card-top-action">
            <span className="card-heading">
              Resumen <span className="heading-sub">(esta semana)</span>
            </span>
          </div>

          <div className="summary-split-body">
            {/* LEFT: TIME + HISTOGRAM */}
            <div className="summary-left-col">
              <div className="big-time-stat">{totalTimeDisplay}</div>
              <div className="big-time-label">Tiempo escuchado</div>

              {/* BARS CHART (L M X J V S D) */}
              <div className="weekly-bars-chart">
                {weeklyDays.map((col) => (
                  <div key={col.day} className="day-bar-item">
                    <div className="bar-track">
                      <div
                        className="bar-column-fill"
                        style={{
                          height: `${col.h}%`,
                          backgroundColor: col.h > 70 ? "#7b8296" : "#2a2d36",
                        }}
                      />
                    </div>
                    <span className="bar-day-label">{col.day}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* RIGHT: METRICS */}
            <div className="summary-right-metrics">
              <div className="metric-counter-block">
                <span className="counter-number">{songCountDisplay}</span>
                <span className="counter-label">canciones</span>
              </div>
              <div className="metric-counter-block">
                <span className="counter-number">{artistCountDisplay}</span>
                <span className="counter-label">artistas</span>
              </div>
              <div className="metric-counter-block">
                <span className="counter-number">{albumCountDisplay}</span>
                <span className="counter-label">álbumes</span>
              </div>
            </div>
          </div>
        </section>

        {/* CARD 3: ESCUCHADO RECIENTEMENTE */}
        <section className="dash-card recent-tracks-card">
          <div className="card-top-action">
            <span className="card-heading">Escuchado recientemente</span>
          </div>

          <div className="recent-list-table">
            {recentList.map((tr) => (
              <div key={tr.num} className="recent-row-item">
                <span className="recent-index">{tr.num}</span>
                <img src={tr.cover} alt={tr.title} className="recent-album-thumb" />
                <div className="recent-meta-col">
                  <span className="recent-track-name">{tr.title}</span>
                  <span className="recent-artist-name">{tr.artist}</span>
                </div>
                <div className="recent-time-col">
                  <span>{tr.dur}</span>
                  <span className="meta-sep">·</span>
                  <span className="recent-rel-time">{tr.time}</span>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* CARD 4: GÉNEROS (ESTA SEMANA) */}
        <section className="dash-card genres-card">
          <div className="card-top-action">
            <span className="card-heading">
              Géneros <span className="heading-sub">(esta semana)</span>
            </span>
          </div>

          <div className="genres-bars-wrapper">
            {genreList.map((g) => (
              <div key={g.genre} className="genre-progress-row">
                <span className="genre-name-label">{g.genre}</span>
                <div className="genre-progress-track">
                  <div
                    className="genre-progress-fill"
                    style={{ width: `${Math.round(g.percentage)}%` }}
                  />
                </div>
                <span className="genre-percent-label">{Math.round(g.percentage)} %</span>
              </div>
            ))}
          </div>

          <div className="card-footer-link">
            <span>Ver más →</span>
          </div>
        </section>
      </div>
    </div>
  );
}
