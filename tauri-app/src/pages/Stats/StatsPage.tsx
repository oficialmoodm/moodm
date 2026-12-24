import { useState } from "react";
import { ChevronDown, ArrowUpRight, ArrowDownRight } from "lucide-react";
import { useMusic } from "../../context/MusicContext";
import "./StatsPage.css";

export function StatsPage() {
  const { stats, formatDuration } = useMusic();
  const [activeTab, setActiveTab] = useState<"resumen" | "tiempo" | "generos" | "artistas" | "albumes" | "comparativas">("resumen");
  const [selectedRange, setSelectedRange] = useState("Esta semana");
  const [showRangeDropdown, setShowRangeDropdown] = useState(false);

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
        const h = Math.max(15, Math.round((d.total_ms / maxMs) * 92));
        return { day: d.day, h };
      })
    : [
        { day: "L", h: 35 },
        { day: "M", h: 80 },
        { day: "X", h: 42 },
        { day: "J", h: 92 },
        { day: "V", h: 85 },
        { day: "S", h: 50 },
        { day: "D", h: 65 },
      ];

  const topTrack = stats.top_tracks && stats.top_tracks.length > 0
    ? stats.top_tracks[0]
    : { title: "En la Ciudad de la Furia", artist: "Soda Stereo", album: "Obras Cumbres", play_count: 28 };

  const topArtist = stats.top_tracks && stats.top_tracks.length > 0
    ? stats.top_tracks[0].artist
    : "Soda Stereo";

  const topAlbum = stats.top_tracks && stats.top_tracks.length > 0
    ? stats.top_tracks[0].album
    : "Obras Cumbres";

  return (
    <div className="screen-stats">
      {/* HEADER */}
      <header className="stats-top-header">
        <h1 className="stats-title">Estadísticas</h1>
      </header>

      {/* TOOLBAR */}
      <div className="stats-toolbar-row">
        <div className="stats-tab-pills">
          <button
            type="button"
            className={`stats-tab-pill ${activeTab === "resumen" ? "active" : ""}`}
            onClick={() => setActiveTab("resumen")}
          >
            Resumen
          </button>
          <button
            type="button"
            className={`stats-tab-pill ${activeTab === "tiempo" ? "active" : ""}`}
            onClick={() => setActiveTab("tiempo")}
          >
            Tiempo
          </button>
          <button
            type="button"
            className={`stats-tab-pill ${activeTab === "generos" ? "active" : ""}`}
            onClick={() => setActiveTab("generos")}
          >
            Géneros
          </button>
          <button
            type="button"
            className={`stats-tab-pill ${activeTab === "artistas" ? "active" : ""}`}
            onClick={() => setActiveTab("artistas")}
          >
            Artistas
          </button>
          <button
            type="button"
            className={`stats-tab-pill ${activeTab === "albumes" ? "active" : ""}`}
            onClick={() => setActiveTab("albumes")}
          >
            Álbumes
          </button>
          <button
            type="button"
            className={`stats-tab-pill ${activeTab === "comparativas" ? "active" : ""}`}
            onClick={() => setActiveTab("comparativas")}
          >
            Comparativas
          </button>
        </div>

        <div style={{ position: "relative" }}>
          <div
            className="stats-dropdown-btn"
            onClick={() => setShowRangeDropdown(!showRangeDropdown)}
            style={{ cursor: "pointer" }}
          >
            <span>{selectedRange}</span>
            <ChevronDown size={14} />
          </div>

          {showRangeDropdown && (
            <div
              className="now-playing-dropdown-menu"
              style={{ top: "100%", right: 0, bottom: "auto", minWidth: 120 }}
            >
              {["Hoy", "Esta semana", "Este mes", "Este año", "Todo"].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    setSelectedRange(r);
                    setShowRangeDropdown(false);
                  }}
                >
                  {r}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* TOP 4 SUMMARY TILES */}
      <div className="stats-top-tiles-grid">
        <div className="summary-stat-tile">
          <span className="stat-tile-big">{totalTimeDisplay}</span>
          <span className="stat-tile-label">Tiempo escuchado</span>
          <div className="stat-tile-trend positive">
            <ArrowUpRight size={12} />
            <span>12 % que la semana anterior</span>
          </div>
        </div>

        <div className="summary-stat-tile">
          <span className="stat-tile-big">{songCountDisplay}</span>
          <span className="stat-tile-label">Canciones</span>
          <div className="stat-tile-trend negative">
            <ArrowDownRight size={12} />
            <span>8 %</span>
          </div>
        </div>

        <div className="summary-stat-tile">
          <span className="stat-tile-big">{artistCountDisplay}</span>
          <span className="stat-tile-label">Artistas</span>
          <div className="stat-tile-trend positive">
            <ArrowUpRight size={12} />
            <span>6 %</span>
          </div>
        </div>

        <div className="summary-stat-tile">
          <span className="stat-tile-big">{albumCountDisplay}</span>
          <span className="stat-tile-label">Álbumes</span>
          <div className="stat-tile-trend positive">
            <ArrowUpRight size={12} />
            <span>138 %</span>
          </div>
        </div>
      </div>

      {/* TAB CONTENT: RESUMEN / TIEMPO / COMPARATIVAS */}
      {(activeTab === "resumen" || activeTab === "tiempo" || activeTab === "comparativas") && (
        <div className="stats-charts-3col-grid">
          {/* CHART 1: TIEMPO POR DÍA */}
          <section className="chart-card-block">
            <div className="chart-heading-label">Tiempo por día</div>
            
            <div className="daily-histogram-wrap">
              <div className="y-scale-axis">
                <span>3 h</span>
                <span>2 h</span>
                <span>1 h</span>
                <span>0 h</span>
              </div>

              <div className="bars-histogram-content">
                {weeklyDays.map((item) => (
                  <div key={item.day} className="day-col-unit">
                    <div className="day-col-bar-bg">
                      <div className="day-col-bar-fill" style={{ height: `${item.h}%` }} />
                    </div>
                    <span className="day-col-label">{item.day}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="chart-card-footer">
              <span>Ver más →</span>
            </div>
          </section>

          {/* CHART 2: GÉNEROS (DONUT) */}
          <section className="chart-card-block">
            <div className="chart-heading-label">Géneros</div>

            <div className="genres-donut-flex">
              <div className="donut-svg-wrap">
                <svg viewBox="0 0 100 100" className="donut-circle-svg">
                  <circle cx="50" cy="50" r="38" className="donut-base-bg" />
                  <circle cx="50" cy="50" r="38" className="donut-arc arc-1" strokeDasharray="74 165" strokeDashoffset="0" />
                  <circle cx="50" cy="50" r="38" className="donut-arc arc-2" strokeDasharray="57 182" strokeDashoffset="-74" />
                  <circle cx="50" cy="50" r="38" className="donut-arc arc-3" strokeDasharray="45 194" strokeDashoffset="-131" />
                  <circle cx="50" cy="50" r="38" className="donut-arc arc-4" strokeDasharray="33 206" strokeDashoffset="-176" />
                  <circle cx="50" cy="50" r="38" className="donut-arc arc-5" strokeDasharray="17 222" strokeDashoffset="-209" />
                  <circle cx="50" cy="50" r="38" className="donut-arc arc-6" strokeDasharray="12 227" strokeDashoffset="-226" />
                </svg>
              </div>

              <div className="donut-legend-rows">
                <div className="legend-entry"><span className="legend-dot-col dot-alt" /><span>Alternative</span><span className="legend-num">31 %</span></div>
                <div className="legend-entry"><span className="legend-dot-col dot-indie" /><span>Indie</span><span className="legend-num">24 %</span></div>
                <div className="legend-entry"><span className="legend-dot-col dot-rnb" /><span>R&B</span><span className="legend-num">19 %</span></div>
                <div className="legend-entry"><span className="legend-dot-col dot-hiphop" /><span>Hip-Hop</span><span className="legend-num">14 %</span></div>
                <div className="legend-entry"><span className="legend-dot-col dot-pop" /><span>Pop</span><span className="legend-num">7 %</span></div>
                <div className="legend-entry"><span className="legend-dot-col dot-others" /><span>Otros</span><span className="legend-num">5 %</span></div>
              </div>
            </div>

            <div className="chart-card-footer">
              <span>Ver más →</span>
            </div>
          </section>

          {/* CHART 3: HORARIOS */}
          <section className="chart-card-block">
            <div className="chart-heading-label">Horarios</div>

            <div className="hourly-histogram-wrap">
              <div className="y-scale-axis">
                <span>2 h</span>
                <span>1 h</span>
                <span>0 h</span>
              </div>

              <div className="hourly-bars-content">
                {[
                  4, 2, 0, 0, 0, 5, 12, 28, 45, 30, 25, 40, 60, 55, 40, 75, 95, 80, 88, 65, 50, 42, 30, 15
                ].map((h, idx) => (
                  <div key={idx} className="hourly-col-unit">
                    <div className="hourly-bar-bg">
                      <div className="hourly-bar-fill" style={{ height: `${h}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="hourly-labels-row">
              <span>0h</span>
              <span>6h</span>
              <span>12h</span>
              <span>18h</span>
            </div>

            <div className="chart-card-footer">
              <span>Ver detalle →</span>
            </div>
          </section>
        </div>
      )}

      {/* TAB CONTENT: GÉNEROS */}
      {activeTab === "generos" && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 16, marginTop: 16 }}>
          {[
            { name: "Alternative", pct: 31, time: "2 h 45 min", tracks: 18 },
            { name: "Indie Rock", pct: 24, time: "2 h 08 min", tracks: 15 },
            { name: "R&B / Soul", pct: 19, time: "1 h 42 min", tracks: 12 },
            { name: "Hip-Hop", pct: 14, time: "1 h 15 min", tracks: 9 },
            { name: "Pop", pct: 7, time: "38 min", tracks: 5 },
            { name: "Rock en Español", pct: 5, time: "27 min", tracks: 4 },
          ].map((g) => (
            <div key={g.name} style={{ background: "var(--surface-1)", padding: 18, borderRadius: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontWeight: 600, color: "#fff", fontSize: 14 }}>{g.name}</span>
                <span style={{ color: "#1ed760", fontWeight: 600, fontSize: 13 }}>{g.pct}%</span>
              </div>
              <div style={{ color: "var(--text-muted)", fontSize: 12, marginTop: 8 }}>{g.time} · {g.tracks} canciones</div>
            </div>
          ))}
        </div>
      )}

      {/* TAB CONTENT: ARTISTAS */}
      {activeTab === "artistas" && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: 16, marginTop: 16 }}>
          {[
            { name: "Soda Stereo", plays: 42, time: "3 h 20 min", cover: "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=200&q=80" },
            { name: "Frank Ocean", plays: 312, time: "9 h 14 min", cover: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&q=80" },
            { name: "Caifanes", plays: 38, time: "2 h 45 min", cover: "https://images.unsplash.com/photo-1508700115892-45ecd05ae2ad?w=200&q=80" },
            { name: "Zoé", plays: 35, time: "2 h 30 min", cover: "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=200&q=80" },
            { name: "Junior H", plays: 21, time: "1 h 12 min", cover: "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=200&q=80" },
          ].map((a, idx) => (
            <div key={a.name} style={{ background: "var(--surface-1)", padding: 16, borderRadius: 10, textAlign: "center" }}>
              <span style={{ fontSize: 11, color: "var(--text-muted)", display: "block", marginBottom: 6 }}>#{idx + 1} Más escuchado</span>
              <img src={a.cover} alt={a.name} style={{ width: 70, height: 70, borderRadius: "50%", objectFit: "cover", margin: "0 auto 8px" }} />
              <div style={{ fontWeight: 600, color: "#fff", fontSize: 13 }}>{a.name}</div>
              <div style={{ color: "var(--text-muted)", fontSize: 11, marginTop: 4 }}>{a.plays} reproducciones</div>
            </div>
          ))}
        </div>
      )}

      {/* TAB CONTENT: ÁLBUMES */}
      {activeTab === "albumes" && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))", gap: 16, marginTop: 16 }}>
          {[
            { title: "Obras Cumbres", artist: "Soda Stereo", plays: 42, cover: "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=300&q=80" },
            { title: "Blonde", artist: "Frank Ocean", plays: 184, cover: "https://images.unsplash.com/photo-1534447677768-be436bb09401?w=300&q=80" },
            { title: "Caifanes", artist: "Caifanes", plays: 38, cover: "https://images.unsplash.com/photo-1508700115892-45ecd05ae2ad?w=300&q=80" },
            { title: "Aztlán", artist: "Zoé", plays: 35, cover: "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=300&q=80" },
          ].map((alb, idx) => (
            <div key={alb.title} style={{ background: "var(--surface-1)", padding: 12, borderRadius: 10 }}>
              <span style={{ fontSize: 11, color: "var(--text-muted)", display: "block", marginBottom: 6 }}>#{idx + 1}</span>
              <img src={alb.cover} alt={alb.title} style={{ width: "100%", aspectRatio: "1/1", borderRadius: 6, objectFit: "cover", marginBottom: 8 }} />
              <div style={{ fontWeight: 600, color: "#fff", fontSize: 13 }}>{alb.title}</div>
              <div style={{ color: "var(--text-muted)", fontSize: 11 }}>{alb.artist} · {alb.plays} plays</div>
            </div>
          ))}
        </div>
      )}

      {/* BOTTOM 3 CARDS: TOP TRACK, ARTIST, ALBUM */}
      <div className="stats-top-picks-grid" style={{ marginTop: 24 }}>
        <section className="chart-card-block pick-card">
          <div className="chart-heading-label">Tu canción más escuchada</div>
          <div className="pick-card-content">
            <img src="https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=100&q=80" alt={topTrack.title} className="pick-img" />
            <div className="pick-info">
              <span className="pick-title">{topTrack.title}</span>
              <span className="pick-sub">{topTrack.artist}</span>
              <span className="pick-meta">{topTrack.play_count} reproducciones</span>
            </div>
          </div>
        </section>

        <section className="chart-card-block pick-card">
          <div className="chart-heading-label">Tu artista principal</div>
          <div className="pick-card-content">
            <img src="https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&q=80" alt={topArtist} className="pick-img circle" />
            <div className="pick-info">
              <span className="pick-title">{topArtist}</span>
              <span className="pick-meta">312 reproducciones</span>
            </div>
          </div>
        </section>

        <section className="chart-card-block pick-card">
          <div className="chart-heading-label">Tu álbum principal</div>
          <div className="pick-card-content">
            <img src="https://images.unsplash.com/photo-1534447677768-be436bb09401?w=100&q=80" alt={topAlbum} className="pick-img" />
            <div className="pick-info">
              <span className="pick-title">{topAlbum}</span>
              <span className="pick-meta">184 reproducciones</span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
