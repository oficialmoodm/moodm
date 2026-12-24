import { useState, useMemo } from "react";
import { useMusic } from "../../context/MusicContext";
import { Search, Heart } from "lucide-react";
import "./ActivityPage.css";

interface ActivityRowItem {
  id: string;
  time: string;
  title: string;
  artist: string;
  album: string;
  duration: string;
  duration_ms: number;
  app: string;
  cover: string;
  started_at: string;
}

export function ActivityPage() {
  const { recentSessions, formatDuration, favorites, toggleFavorite } = useMusic();
  const [filterPeriod, setFilterPeriod] = useState<"todo" | "hoy" | "semana" | "mes">("hoy");
  const [searchQuery, setSearchQuery] = useState("");

  const fallbackRows: ActivityRowItem[] = [
    { id: "1", time: "14:32", title: "En la Ciudad de la Furia", artist: "Soda Stereo", album: "Obras Cumbres", duration: "5:45", duration_ms: 345000, app: "Spotify", cover: "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=100&q=80", started_at: new Date().toISOString() },
    { id: "2", time: "14:26", title: "VENENO", artist: "Junior H", album: "Atrapado En Un Sueño", duration: "3:10", duration_ms: 190000, app: "Spotify", cover: "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=100&q=80", started_at: new Date().toISOString() },
    { id: "3", time: "14:21", title: "Huracán", artist: "Gera MX", album: "No Veo, No Siento", duration: "3:15", duration_ms: 195000, app: "Spotify", cover: "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=100&q=80", started_at: new Date().toISOString() },
    { id: "4", time: "14:18", title: "Nights", artist: "Frank Ocean", album: "Blonde", duration: "4:47", duration_ms: 287000, app: "Spotify", cover: "https://images.unsplash.com/photo-1534447677768-be436bb09401?w=100&q=80", started_at: new Date().toISOString() },
    { id: "5", time: "14:13", title: "Mátenme Porque Me Muero", artist: "Caifanes", album: "Caifanes", duration: "3:33", duration_ms: 213000, app: "Spotify", cover: "https://images.unsplash.com/photo-1508700115892-45ecd05ae2ad?w=100&q=80", started_at: new Date().toISOString() },
    { id: "6", time: "14:07", title: "Azul", artist: "Zoé", album: "Aztlán", duration: "3:14", duration_ms: 194000, app: "Chrome", cover: "https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=100&q=80", started_at: new Date().toISOString() },
    { id: "7", time: "13:58", title: "Space Song", artist: "Beach House", album: "Depression Cherry", duration: "5:11", duration_ms: 311000, app: "Spotify", cover: "https://images.unsplash.com/photo-1451187580459-43490279c0fa?w=100&q=80", started_at: new Date().toISOString() },
    { id: "8", time: "13:51", title: "No Surprises", artist: "Radiohead", album: "OK Computer", duration: "3:49", duration_ms: 229000, app: "Spotify", cover: "https://images.unsplash.com/photo-1509198397868-475647b2a1e5?w=100&q=80", started_at: new Date().toISOString() },
  ];

  // Map real sessions from SQLite database
  const activeRows: ActivityRowItem[] = useMemo(() => {
    if (recentSessions.length > 0) {
      return recentSessions.map((s, i) => {
        let timeStr = "14:20";
        try {
          const d = new Date(s.started_at);
          timeStr = `${d.getHours().toString().padStart(2, "0")}:${d.getMinutes().toString().padStart(2, "0")}`;
        } catch (_) {}

        return {
          id: s.id,
          time: timeStr,
          title: s.track_title,
          artist: s.artist_name,
          album: s.album_title || "Álbum",
          duration: formatDuration(s.listened_ms || s.duration_ms || 210000),
          duration_ms: s.duration_ms || 210000,
          app: s.app_id.includes("Chrome") ? "Chrome" : s.app_id.includes("YouTube") ? "YouTube" : "Spotify",
          cover: fallbackRows[i % fallbackRows.length].cover,
          started_at: s.started_at,
        };
      });
    }
    return fallbackRows;
  }, [recentSessions, formatDuration]);

  // Filter by period
  const periodFiltered = useMemo(() => {
    if (filterPeriod === "todo") return activeRows;
    const now = Date.now();
    return activeRows.filter((r) => {
      try {
        const rowTime = new Date(r.started_at).getTime();
        const diffHrs = (now - rowTime) / (1000 * 3600);
        if (filterPeriod === "hoy") return diffHrs <= 24;
        if (filterPeriod === "semana") return diffHrs <= 24 * 7;
        if (filterPeriod === "mes") return diffHrs <= 24 * 30;
      } catch (_) {}
      return true;
    });
  }, [activeRows, filterPeriod]);

  const filtered = periodFiltered.filter(
    (r) =>
      r.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      r.artist.toLowerCase().includes(searchQuery.toLowerCase()) ||
      r.album.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="screen-activity">
      {/* HEADER */}
      <header className="activity-top-header">
        <h1 className="activity-title">Actividad</h1>
      </header>

      {/* TOOLBAR */}
      <div className="activity-toolbar">
        <div className="filter-pills-bar">
          <button
            type="button"
            className={`pill-btn ${filterPeriod === "todo" ? "active" : ""}`}
            onClick={() => setFilterPeriod("todo")}
          >
            Todo
          </button>
          <button
            type="button"
            className={`pill-btn ${filterPeriod === "hoy" ? "active" : ""}`}
            onClick={() => setFilterPeriod("hoy")}
          >
            Hoy
          </button>
          <button
            type="button"
            className={`pill-btn ${filterPeriod === "semana" ? "active" : ""}`}
            onClick={() => setFilterPeriod("semana")}
          >
            Esta semana
          </button>
          <button
            type="button"
            className={`pill-btn ${filterPeriod === "mes" ? "active" : ""}`}
            onClick={() => setFilterPeriod("mes")}
          >
            Este mes
          </button>
        </div>

        <div className="activity-search-field">
          <Search size={14} className="search-icon-inside" />
          <input
            type="text"
            placeholder="Buscar en actividad..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="clean-search-input"
          />
        </div>
      </div>

      {/* TABLE CARD */}
      <div className="activity-table-card">
        {/* EXACT 5 HEADERS */}
        <div className="activity-header-row">
          <span className="col-header-txt col-hora">Hora</span>
          <span className="col-header-txt col-cancion">Canción</span>
          <span className="col-header-txt col-artista">Artista</span>
          <span className="col-header-txt col-app">App</span>
          <span className="col-header-txt col-duracion">Duración</span>
        </div>

        {/* ROWS */}
        <div className="activity-table-rows">
          {filtered.length === 0 ? (
            <div style={{ padding: "32px 16px", textAlign: "center", color: "var(--text-muted)", fontSize: 13 }}>
              No se encontraron reproducciones en este período.
            </div>
          ) : (
            filtered.map((r) => {
              const isFav = favorites.some(
                (f) => f.title.toLowerCase() === r.title.toLowerCase() && f.artist_name.toLowerCase() === r.artist.toLowerCase()
              );
              return (
                <div key={r.id} className="activity-row-item">
                  <span className="col-val-txt col-hora">{r.time}</span>

                  <div className="col-val-txt col-cancion title-col-wrap">
                    <img src={r.cover} alt={r.title} className="track-thumb" />
                    <span className="track-name-bold">{r.title}</span>
                  </div>

                  <span className="col-val-txt col-artista">{r.artist}</span>
                  <span className="col-val-txt col-app">{r.app}</span>
                  
                  <div className="col-val-txt col-duracion" style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span>{r.duration}</span>
                    <button
                      type="button"
                      className="icon-btn-ghost"
                      onClick={() => toggleFavorite(r.title, r.artist, r.album, r.duration_ms)}
                      title={isFav ? "Quitar de favoritos" : "Añadir a favoritos"}
                      style={{ color: isFav ? "#1ed760" : "var(--text-muted)", padding: 2 }}
                    >
                      <Heart size={12} fill={isFav ? "currentColor" : "none"} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
