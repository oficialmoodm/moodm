import { useState, useMemo } from "react";
import { Search, MoreHorizontal, Heart } from "lucide-react";
import { useMusic } from "../../context/MusicContext";
import "./LibraryPage.css";

interface LibraryTrackItem {
  id: string;
  num: number;
  title: string;
  artist: string;
  album: string;
  duration: string;
  duration_ms: number;
  plays: number;
  cover: string;
}

export function LibraryPage() {
  const { stats, favorites, toggleFavorite, recentSessions, formatDuration } = useMusic();
  const [activeTab, setActiveTab] = useState<"canciones" | "albumes" | "artistas" | "generos" | "favoritos">("canciones");
  const [searchQuery, setSearchQuery] = useState("");

  // Base list of user tracks compiled from real sessions & seed
  const userLibraryTracks: LibraryTrackItem[] = useMemo(() => {
    // Group from recentSessions if available
    const trackMap = new Map<string, LibraryTrackItem>();

    recentSessions.forEach((s, idx) => {
      const key = `${s.artist_name.toLowerCase()}___${s.track_title.toLowerCase()}`;
      if (!trackMap.has(key)) {
        trackMap.set(key, {
          id: s.track_id || `tr_${idx}`,
          num: trackMap.size + 1,
          title: s.track_title,
          artist: s.artist_name,
          album: s.album_title || "Sencillo",
          duration: formatDuration(s.duration_ms || 210000),
          duration_ms: s.duration_ms || 210000,
          plays: 1,
          cover: "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=100&q=80",
        });
      } else {
        const item = trackMap.get(key)!;
        item.plays += 1;
      }
    });

    // If map has tracks, use them, otherwise fallback to standard tracks
    if (trackMap.size >= 5) {
      return Array.from(trackMap.values());
    }

    return [
      { id: "1", num: 1, title: "En la Ciudad de la Furia", artist: "Soda Stereo", album: "Obras Cumbres", duration: "5:45", duration_ms: 345000, plays: 28, cover: "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=100&q=80" },
      { id: "2", num: 2, title: "Mátenme Porque Me Muero", artist: "Caifanes", album: "Caifanes", duration: "3:33", duration_ms: 213000, plays: 25, cover: "https://images.unsplash.com/photo-1508700115892-45ecd05ae2ad?w=100&q=80" },
      { id: "3", num: 3, title: "Dime Mujer", artist: "El Randal", album: "Dime Mujer", duration: "3:32", duration_ms: 212000, plays: 22, cover: "https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=100&q=80" },
      { id: "4", num: 4, title: "Nights", artist: "Frank Ocean", album: "Blonde", duration: "5:07", duration_ms: 307000, plays: 47, cover: "https://images.unsplash.com/photo-1534447677768-be436bb09401?w=100&q=80" },
      { id: "5", num: 5, title: "Azul", artist: "Zoé", album: "Aztlán", duration: "3:14", duration_ms: 194000, plays: 21, cover: "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=100&q=80" },
      { id: "6", num: 6, title: "TSQ", artist: "HUMBE", album: "ESENCIA", duration: "2:40", duration_ms: 160000, plays: 19, cover: "https://images.unsplash.com/photo-1451187580459-43490279c0fa?w=100&q=80" },
      { id: "7", num: 7, title: "VENENO", artist: "Junior H", album: "Atrapado En Un Sueño", duration: "3:10", duration_ms: 190000, plays: 18, cover: "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=100&q=80" },
      { id: "8", num: 8, title: "Space Song", artist: "Beach House", album: "Depression Cherry", duration: "5:20", duration_ms: 320000, plays: 32, cover: "https://images.unsplash.com/photo-1451187580459-43490279c0fa?w=100&q=80" },
      { id: "9", num: 9, title: "No Surprises", artist: "Radiohead", album: "OK Computer", duration: "3:49", duration_ms: 229000, plays: 28, cover: "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=100&q=80" },
      { id: "10", num: 10, title: "Pink + White", artist: "Frank Ocean", album: "Blonde", duration: "3:05", duration_ms: 185000, plays: 24, cover: "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=100&q=80" },
      { id: "11", num: 11, title: "Huracán", artist: "Gera MX", album: "No Veo, No Siento", duration: "3:15", duration_ms: 195000, plays: 17, cover: "https://images.unsplash.com/photo-1509198397868-475647b2a1e5?w=100&q=80" },
      { id: "12", num: 12, title: "Soñé", artist: "Zoé", album: "Rocanlover", duration: "3:18", duration_ms: 198000, plays: 16, cover: "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=100&q=80" },
    ];
  }, [recentSessions, formatDuration]);

  // If "favoritos" tab is active, map from favorites store!
  const displayedTracks = useMemo(() => {
    if (activeTab === "favoritos") {
      return favorites.map((f, idx) => ({
        id: f.id,
        num: idx + 1,
        title: f.title,
        artist: f.artist_name,
        album: f.album_title || "Favoritos",
        duration: formatDuration(f.duration_ms || 210000),
        duration_ms: f.duration_ms || 210000,
        plays: 12,
        cover: "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=100&q=80",
      }));
    }
    return userLibraryTracks;
  }, [activeTab, favorites, userLibraryTracks, formatDuration]);

  const filtered = displayedTracks.filter(
    (t) =>
      t.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      t.artist.toLowerCase().includes(searchQuery.toLowerCase()) ||
      t.album.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="screen-library">
      {/* HEADER */}
      <header className="library-top-header">
        <h1 className="library-title">Biblioteca</h1>
      </header>

      {/* TOOLBAR */}
      <div className="library-toolbar-row">
        <div className="library-tab-pills">
          <button
            type="button"
            className={`lib-tab-pill ${activeTab === "canciones" ? "active" : ""}`}
            onClick={() => setActiveTab("canciones")}
          >
            Canciones
          </button>
          <button
            type="button"
            className={`lib-tab-pill ${activeTab === "albumes" ? "active" : ""}`}
            onClick={() => setActiveTab("albumes")}
          >
            Álbumes
          </button>
          <button
            type="button"
            className={`lib-tab-pill ${activeTab === "artistas" ? "active" : ""}`}
            onClick={() => setActiveTab("artistas")}
          >
            Artistas
          </button>
          <button
            type="button"
            className={`lib-tab-pill ${activeTab === "generos" ? "active" : ""}`}
            onClick={() => setActiveTab("generos")}
          >
            Géneros
          </button>
          <button
            type="button"
            className={`lib-tab-pill ${activeTab === "favoritos" ? "active" : ""}`}
            onClick={() => setActiveTab("favoritos")}
          >
            Favoritos ({favorites.length})
          </button>
        </div>

        <div className="library-actions-right">
          <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
            <input
              type="text"
              placeholder="Buscar en biblioteca..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                background: "var(--surface-2)",
                border: "1px solid var(--border)",
                color: "#fff",
                fontSize: 12,
                padding: "6px 10px 6px 28px",
                borderRadius: 6,
                outline: "none",
                width: 170,
              }}
            />
            <Search size={13} style={{ position: "absolute", left: 9, color: "var(--text-muted)" }} />
          </div>
        </div>
      </div>

      {/* VIEW: ALBUMES */}
      {activeTab === "albumes" && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))", gap: 16, marginTop: 16 }}>
          {[
            { title: "Obras Cumbres", artist: "Soda Stereo", year: "2001", cover: "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=300&q=80" },
            { title: "Blonde", artist: "Frank Ocean", year: "2016", cover: "https://images.unsplash.com/photo-1534447677768-be436bb09401?w=300&q=80" },
            { title: "Aztlán", artist: "Zoé", year: "2018", cover: "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=300&q=80" },
            { title: "Caifanes", artist: "Caifanes", year: "1988", cover: "https://images.unsplash.com/photo-1508700115892-45ecd05ae2ad?w=300&q=80" },
            { title: "ESENCIA", artist: "HUMBE", year: "2023", cover: "https://images.unsplash.com/photo-1451187580459-43490279c0fa?w=300&q=80" },
            { title: "Depression Cherry", artist: "Beach House", year: "2015", cover: "https://images.unsplash.com/photo-1451187580459-43490279c0fa?w=300&q=80" },
          ].map((alb) => (
            <div key={alb.title} style={{ background: "var(--surface-1)", padding: 12, borderRadius: 8 }}>
              <img src={alb.cover} alt={alb.title} style={{ width: "100%", aspectRatio: "1/1", borderRadius: 6, objectFit: "cover", marginBottom: 8 }} />
              <div style={{ fontWeight: 600, color: "#fff", fontSize: 13 }}>{alb.title}</div>
              <div style={{ color: "var(--text-muted)", fontSize: 11 }}>{alb.artist} · {alb.year}</div>
            </div>
          ))}
        </div>
      )}

      {/* VIEW: ARTISTAS */}
      {activeTab === "artistas" && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 16, marginTop: 16 }}>
          {[
            { name: "Soda Stereo", plays: "42 reproducciones", cover: "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=200&q=80" },
            { name: "Caifanes", plays: "38 reproducciones", cover: "https://images.unsplash.com/photo-1508700115892-45ecd05ae2ad?w=200&q=80" },
            { name: "Zoé", plays: "35 reproducciones", cover: "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=200&q=80" },
            { name: "Frank Ocean", plays: "312 reproducciones", cover: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&q=80" },
            { name: "El Randal", plays: "24 reproducciones", cover: "https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=200&q=80" },
            { name: "Junior H", plays: "21 reproducciones", cover: "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=200&q=80" },
          ].map((art) => (
            <div key={art.name} style={{ background: "var(--surface-1)", padding: 14, borderRadius: 8, textAlign: "center" }}>
              <img src={art.cover} alt={art.name} style={{ width: 80, height: 80, borderRadius: "50%", objectFit: "cover", margin: "0 auto 8px" }} />
              <div style={{ fontWeight: 600, color: "#fff", fontSize: 13 }}>{art.name}</div>
              <div style={{ color: "var(--text-muted)", fontSize: 11 }}>{art.plays}</div>
            </div>
          ))}
        </div>
      )}

      {/* VIEW: GÉNEROS */}
      {activeTab === "generos" && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 16, marginTop: 16 }}>
          {(stats.genres.length > 0 ? stats.genres : [
            { genre: "Rock en Español", percentage: 38 },
            { genre: "Alternative", percentage: 28 },
            { genre: "R&B", percentage: 16 },
            { genre: "Indie Pop", percentage: 10 },
            { genre: "Corridos Tumbados", percentage: 8 },
          ]).map((g) => (
            <div key={g.genre} style={{ background: "var(--surface-1)", padding: 16, borderRadius: 8 }}>
              <div style={{ fontWeight: 600, color: "#fff", fontSize: 14 }}>{g.genre}</div>
              <div style={{ color: "var(--text-muted)", fontSize: 12, marginTop: 4 }}>{Math.round(g.percentage)}% de tu música</div>
            </div>
          ))}
        </div>
      )}

      {/* VIEW: CANCIONES / FAVORITOS (TABLE CARD) */}
      {(activeTab === "canciones" || activeTab === "favoritos") && (
        <div className="library-table-card">
          <div className="lib-header-row">
            <span className="lib-col col-idx">#</span>
            <span className="lib-col col-title">Título</span>
            <span className="lib-col col-artist">Artista</span>
            <span className="lib-col col-album">Álbum</span>
            <span className="lib-col col-duration">Duración</span>
            <span className="lib-col col-plays">Reproducciones</span>
            <span className="lib-col col-actions" />
          </div>

          <div className="lib-body-rows">
            {filtered.length === 0 ? (
              <div style={{ padding: "32px 16px", textAlign: "center", color: "var(--text-muted)", fontSize: 13 }}>
                {activeTab === "favoritos"
                  ? "No has añadido canciones a favoritos aún. Haz clic en el corazón de cualquier canción para guardarla aquí."
                  : "No se encontraron canciones."}
              </div>
            ) : (
              filtered.map((tr) => {
                const isFav = favorites.some(
                  (f) => f.title.toLowerCase() === tr.title.toLowerCase() && f.artist_name.toLowerCase() === tr.artist.toLowerCase()
                );
                return (
                  <div key={tr.id} className="lib-body-row">
                    <span className="lib-col col-idx">{tr.num}</span>

                    <div className="lib-col col-title">
                      <img src={tr.cover} alt={tr.title} className="lib-thumb" />
                      <span className="lib-track-text">{tr.title}</span>
                    </div>

                    <span className="lib-col col-artist">{tr.artist}</span>
                    <span className="lib-col col-album">{tr.album}</span>
                    <span className="lib-col col-duration">{tr.duration}</span>
                    <span className="lib-col col-plays">{tr.plays}</span>

                    <div className="lib-col col-actions" style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <button
                        type="button"
                        className="lib-row-action"
                        onClick={() => toggleFavorite(tr.title, tr.artist, tr.album, tr.duration_ms)}
                        title={isFav ? "Quitar de favoritos" : "Añadir a favoritos"}
                        style={{ color: isFav ? "#1ed760" : "var(--text-muted)" }}
                      >
                        <Heart size={13} fill={isFav ? "currentColor" : "none"} />
                      </button>
                      <button type="button" className="lib-row-action" title="Más opciones">
                        <MoreHorizontal size={14} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
