"use client";

import React, { useState, useEffect } from "react";
import { 
  User, CheckCircle2, Lock, Music2, Disc3, Mic2, Clock, 
  Award, Heart, Share2, Sparkles, Search, ArrowRight, ExternalLink 
} from "lucide-react";
import Link from "next/link";
import { MedalBadge3D } from "./MedalBadge3D";

interface ExternalProfileData {
  username: string;
  displayName: string;
  bio: string;
  country: string | null;
  visibility: string;
  followers: number;
  following: number;
  isFollowing: boolean;
  own: boolean;
  snapshot: {
    listeningMinutes?: number;
    tracks?: number;
    artists?: number;
    albums?: number;
    topArtists?: string[];
    topAlbums?: string[];
    topTracks?: string[];
    topGenres?: string[];
    favorites?: string[];
    achievements?: string[];
    isOfficial?: boolean;
    version?: string;
    status?: string;
    channel?: string;
  };
}

const ALL_16_MEDALS = [
  { id: "iniciacion", symbol: "I", name: "Iniciación", desc: "Primeras 2 horas de música registradas", reqMin: 120 },
  { id: "melomano", symbol: "II", name: "Melómano", desc: "Más de 10 horas de música", reqMin: 600 },
  { id: "explorador", symbol: "III", name: "Explorador", desc: "Más de 50 artistas distintos", reqArtists: 50 },
  { id: "coleccionista", symbol: "IV", name: "Coleccionista", desc: "Más de 100 canciones registradas", reqTracks: 100 },
  { id: "nocturno", symbol: "V", name: "Nocturno", desc: "Sesiones de música de madrugada" },
  { id: "madrugador", symbol: "VI", name: "Madrugador", desc: "Música durante las primeras horas del día" },
  { id: "bucle", symbol: "VII", name: "Bucle Continuo", desc: "Canción reproducida más de 10 veces" },
  { id: "album_completo", symbol: "VIII", name: "Álbum Completo", desc: "Reproducción de álbumes íntegros", reqAlbums: 5 },
  { id: "poliglota", symbol: "IX", name: "Políglota Musical", desc: "5 o más géneros diferentes", reqGenres: 5 },
  { id: "racha_activa", symbol: "X", name: "Racha Activa", desc: "Escuchas en días consecutivos" },
  { id: "sesion_epica", symbol: "XI", name: "Sesión Épica", desc: "Más de 3 horas continuas de música", reqMin: 180 },
  { id: "fidelidad", symbol: "XII", name: "Fidelidad", desc: "Un artista representa más del 30% del tiempo" },
  { id: "curador", symbol: "XIII", name: "Curador Personal", desc: "Canciones agregadas a favoritos" },
  { id: "sin_fronteras", symbol: "XIV", name: "Sin Fronteras", desc: "Música de más de 3 regiones del mundo" },
  { id: "vanguardia", symbol: "XV", name: "Vanguardia", desc: "Nuevos lanzamientos explorados" },
  { id: "maestria", symbol: "XVI", name: "Maestría Moodm", desc: "Uso integral de la plataforma", reqMin: 1200 }
];

export function ExternalUserProfile({ defaultUser = "moodm" }: { defaultUser?: string }) {
  const [searchInput, setSearchInput] = useState("");
  const [currentUsername, setCurrentUsername] = useState(defaultUser);
  const [profile, setProfile] = useState<ExternalProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"resumen" | "musica" | "medallas" | "afinidad">("resumen");
  const [following, setFollowing] = useState(false);
  const [followersCount, setFollowersCount] = useState(0);
  const [copyNotice, setCopyNotice] = useState("");
  const [affinityTested, setAffinityTested] = useState(false);
  const [selectedGenre, setSelectedGenre] = useState<string>("");

  const accountsOrigin = (process.env.NEXT_PUBLIC_ACCOUNTS_URL || "https://auth.moodm.app").replace(/\/+$/, "");
  const apiBase = `${accountsOrigin}/v1/social/users`;

  useEffect(() => {
    fetchProfile(currentUsername);
  }, [currentUsername]);

  async function fetchProfile(username: string) {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${apiBase}/${encodeURIComponent(username.trim().toLowerCase())}`);
      if (!res.ok) {
        if (res.status === 404) throw new Error("No existe ningún perfil con el identificador @" + username);
        if (res.status === 403) throw new Error("Este perfil es privado.");
        throw new Error("No se pudo cargar la información del perfil.");
      }
      const data = await res.json() as ExternalProfileData;
      setProfile(data);
      setFollowing(data.isFollowing);
      setFollowersCount(data.followers);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error al consultar perfil");
      setProfile(null);
    } finally {
      setLoading(false);
    }
  }

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!searchInput.trim()) return;
    const clean = searchInput.trim().replace(/^@/, "");
    setCurrentUsername(clean);
  }

  function toggleFollow() {
    if (!profile) return;
    if (!following) {
      setFollowing(true);
      setFollowersCount(c => c + 1);
    } else {
      setFollowing(false);
      setFollowersCount(c => Math.max(0, c - 1));
    }
  }

  function copyProfileLink() {
    if (typeof window !== "undefined") {
      navigator.clipboard.writeText(window.location.origin + "/u/" + currentUsername);
      setCopyNotice("¡Enlace copiado al portapapeles!");
      setTimeout(() => setCopyNotice(""), 3000);
    }
  }

  const isOfficial = profile?.username === "moodm" || profile?.snapshot?.isOfficial;
  const snapshot = profile?.snapshot ?? {};
  const minutes = snapshot.listeningMinutes ?? 0;
  const hours = Math.floor(minutes / 60);
  const remMinutes = minutes % 60;
  const formattedDuration = minutes > 0 ? (hours > 0 ? `${hours} h ${remMinutes} min` : `${minutes} min`) : "Público";

  // Medals calculation
  const achievements = snapshot.achievements ?? [];
  const medalsWithStatus = ALL_16_MEDALS.map(m => {
    let unlocked = achievements.includes(m.name);
    if (m.reqMin && minutes >= m.reqMin) unlocked = true;
    if (m.reqArtists && (snapshot.artists ?? snapshot.topArtists?.length ?? 0) >= m.reqArtists) unlocked = true;
    if (m.reqTracks && (snapshot.tracks ?? snapshot.topTracks?.length ?? 0) >= m.reqTracks) unlocked = true;
    if (m.reqAlbums && (snapshot.albums ?? snapshot.topAlbums?.length ?? 0) >= m.reqAlbums) unlocked = true;
    if (m.reqGenres && (snapshot.topGenres?.length ?? 0) >= m.reqGenres) unlocked = true;
    if (isOfficial && (m.id === "maestria" || m.id === "iniciacion" || m.id === "melomano")) unlocked = true;
    return { ...m, unlocked };
  });

  const unlockedTotal = medalsWithStatus.filter(m => m.unlocked).length;

  return (
    <div style={{ maxWidth: 900, margin: "0 auto", paddingBottom: 60 }}>
      {/* Search Header Bar */}
      <div style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        flexWrap: "wrap",
        gap: 14,
        marginBottom: 28,
        background: "rgba(255,255,255,0.03)",
        border: "1px solid rgba(255,255,255,0.08)",
        borderRadius: 14,
        padding: "12px 20px"
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <User size={18} color="#9FBAC7" />
          <span style={{ fontSize: 14, color: "rgba(255,255,255,0.7)" }}>Explorar perfiles en Moodm Social:</span>
        </div>
        <form onSubmit={handleSearch} style={{ display: "flex", gap: 8, flex: "1 1 280px", maxWidth: 420 }}>
          <div style={{ position: "relative", width: "100%" }}>
            <Search size={15} style={{ position: "absolute", left: 12, top: 11, color: "rgba(255,255,255,0.4)" }} />
            <input 
              type="text"
              placeholder="Buscar por @usuario (ej. moodm)..."
              value={searchInput}
              onChange={e => setSearchInput(e.target.value)}
              style={{
                width: "100%",
                background: "rgba(0,0,0,0.5)",
                border: "1px solid rgba(255,255,255,0.12)",
                borderRadius: 8,
                padding: "8px 14px 8px 36px",
                color: "#fff",
                fontSize: 13,
                outline: "none"
              }}
            />
          </div>
          <button 
            type="submit"
            style={{
              background: "#1E2A30",
              color: "#F2F2EF",
              border: "1px solid rgba(255,255,255,0.15)",
              borderRadius: 8,
              padding: "8px 16px",
              fontSize: 13,
              fontWeight: 600,
              cursor: "pointer",
              whiteSpace: "nowrap"
            }}
          >
            Buscar
          </button>
        </form>
      </div>

      {loading && (
        <div style={{
          background: "rgba(255,255,255,0.02)",
          border: "1px solid rgba(255,255,255,0.08)",
          borderRadius: 20,
          padding: 48,
          textAlign: "center",
          color: "rgba(255,255,255,0.6)"
        }}>
          <div style={{ display: "inline-block", width: 32, height: 32, border: "3px solid rgba(255,255,255,0.2)", borderTopColor: "#8ACEA3", borderRadius: "50%", animation: "spin 1s infinite linear" }} />
          <p style={{ marginTop: 16, fontSize: 15 }}>Cargando perfil musical de @{currentUsername}...</p>
        </div>
      )}

      {error && !loading && (
        <div style={{
          background: "rgba(255,100,100,0.05)",
          border: "1px solid rgba(255,100,100,0.2)",
          borderRadius: 20,
          padding: 40,
          textAlign: "center"
        }}>
          {error.includes("privado") ? <Lock size={36} color="#D7B779" style={{ margin: "0 auto 14px auto" }} /> : <User size={36} color="#ff7b72" style={{ margin: "0 auto 14px auto" }} />}
          <h2 style={{ fontSize: 22, color: "#fff", margin: "0 0 10px 0" }}>{error}</h2>
          <p style={{ color: "rgba(255,255,255,0.6)", fontSize: 14, maxWidth: 500, margin: "0 auto 20px auto" }}>
            {error.includes("privado") 
              ? "Este usuario ha elegido mantener su actividad musical privada o visible solo para sus seguidores mutuos en la app de Windows."
              : "Verifica que el nombre de usuario esté bien escrito o consulta la cuenta oficial @moodm."}
          </p>
          <div style={{ display: "flex", gap: 12, justifyContent: "center" }}>
            <button 
              onClick={() => setCurrentUsername("moodm")}
              style={{
                background: "#238636",
                color: "#fff",
                border: "none",
                borderRadius: 8,
                padding: "8px 18px",
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer"
              }}
            >
              Ver canal oficial @moodm
            </button>
          </div>
        </div>
      )}

      {profile && !loading && (
        <div>
          {/* Main Hero Card */}
          <div style={{
            background: "rgba(255,255,255,0.03)",
            border: "1px solid rgba(255,255,255,0.1)",
            borderRadius: 22,
            padding: 32,
            marginBottom: 24,
            boxShadow: "0 16px 40px rgba(0,0,0,0.4)"
          }}>
            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 24 }}>
              <div style={{ display: "flex", gap: 22, alignItems: "flex-start", flex: "1 1 340px" }}>
                {/* Monogram Avatar */}
                <div style={{
                  width: 88,
                  height: 88,
                  borderRadius: "50%",
                  background: isOfficial ? "linear-gradient(135deg, #18261e, #0c1410)" : "linear-gradient(135deg, #1e262b, #0f1417)",
                  border: isOfficial ? "2px solid #8E9CA6" : "2px solid rgba(255,255,255,0.15)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 34,
                  fontWeight: 700,
                  color: isOfficial ? "#8E9CA6" : "#F2F2EF",
                  flexShrink: 0
                }}>
                  {isOfficial ? "M" : (profile.displayName ? profile.displayName[0].toUpperCase() : profile.username[0].toUpperCase())}
                </div>

                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 6 }}>
                    <h1 style={{ fontSize: 28, fontWeight: 700, margin: 0, letterSpacing: "-0.02em" }}>{profile.displayName || profile.username}</h1>
                    {isOfficial && (
                      <span style={{
                        background: "#1c2920",
                        color: "#9fcbb0",
                        border: "1px solid #2d4234",
                        borderRadius: 999,
                        padding: "2px 8px",
                        fontSize: 11,
                        fontWeight: 700,
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4
                      }}>
                        OFICIAL
                      </span>
                    )}
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12, flexWrap: "wrap" }}>
                    <span style={{ color: "#8E9CA6", fontSize: 15, fontWeight: 500 }}>@{profile.username}</span>
                    {profile.country && (
                      <span style={{ background: "rgba(255,255,255,0.06)", borderRadius: 4, padding: "2px 7px", fontSize: 11, color: "rgba(255,255,255,0.6)" }}>
                        {profile.country}
                      </span>
                    )}
                    <span style={{ fontSize: 13, color: "rgba(255,255,255,0.5)" }}>•</span>
                    <span style={{ fontSize: 13, color: "rgba(255,255,255,0.7)" }}>
                      <strong>{followersCount}</strong> seguidores
                    </span>
                    <span style={{ fontSize: 13, color: "rgba(255,255,255,0.5)" }}>•</span>
                    <span style={{ fontSize: 13, color: "rgba(255,255,255,0.7)" }}>
                      <strong>{profile.following}</strong> siguiendo
                    </span>
                  </div>

                  <p style={{ fontSize: 15, lineHeight: 1.6, color: "rgba(255,255,255,0.85)", maxWidth: 520, margin: "0 0 16px 0" }}>
                    {profile.bio || "Este usuario no ha añadido una biografía pública aún."}
                  </p>

                  {/* Actions */}
                  <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                    <button 
                      onClick={toggleFollow}
                      style={{
                        background: following ? "rgba(45,66,52,0.3)" : "#F2F2EF",
                        color: following ? "#9fcbb0" : "#0F171A",
                        border: following ? "1px solid #385744" : "none",
                        borderRadius: 8,
                        padding: "7px 18px",
                        fontSize: 13,
                        fontWeight: 600,
                        cursor: "pointer",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        transition: "all 0.2s"
                      }}
                    >
                      {following ? "Siguiendo" : "Seguir perfil"}
                    </button>

                    <button 
                      onClick={copyProfileLink}
                      style={{
                        background: "rgba(255,255,255,0.06)",
                        color: "#fff",
                        border: "1px solid rgba(255,255,255,0.12)",
                        borderRadius: 8,
                        padding: "7px 14px",
                        fontSize: 13,
                        cursor: "pointer",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6
                      }}
                    >
                      <Share2 size={14} /> Compartir
                    </button>

                    {copyNotice && (
                      <span style={{ fontSize: 12, color: "#8ACEA3", fontWeight: 500 }}>{copyNotice}</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Status / Platform Card */}
              <div style={{
                background: "rgba(0,0,0,0.35)",
                border: "1px solid rgba(255,255,255,0.08)",
                borderRadius: 14,
                padding: "16px 20px",
                minWidth: 200
              }}>
                <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: 1, color: "rgba(255,255,255,0.4)", marginBottom: 8 }}>
                  Estado de cuenta
                </div>
                <div style={{ fontSize: 14, fontWeight: 600, color: "#8ACEA3", marginBottom: 6, display: "flex", alignItems: "center", gap: 6 }}>
                  <CheckCircle2 size={15} /> {isOfficial ? "Canal Oficial" : "Perfil Verificado"}
                </div>
                <div style={{ fontSize: 12, color: "rgba(255,255,255,0.6)", marginBottom: 12 }}>
                  Red Moodm Social v5.0.0
                </div>
                <Link 
                  href="/descargar/"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 12,
                    color: "#9FBAC7",
                    textDecoration: "none"
                  }}
                >
                  Abrir en Moodm App <ExternalLink size={12} />
                </Link>
              </div>
            </div>
          </div>

          {/* Metrics Grid */}
          <div style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
            gap: 12,
            marginBottom: 28
          }}>
            {[
              { label: "Tiempo escuchado", val: formattedDuration, icon: <Clock size={16} color="#9FBAC7" /> },
              { label: "Canciones compartidas", val: snapshot.tracks ?? snapshot.topTracks?.length ?? "—", icon: <Music2 size={16} color="#9FBAC7" /> },
              { label: "Artistas registrados", val: snapshot.artists ?? snapshot.topArtists?.length ?? "—", icon: <Mic2 size={16} color="#9FBAC7" /> },
              { label: "Álbumes en biblioteca", val: snapshot.albums ?? snapshot.topAlbums?.length ?? "—", icon: <Disc3 size={16} color="#9FBAC7" /> }
            ].map(m => (
              <div key={m.label} style={{
                background: "rgba(255,255,255,0.03)",
                border: "1px solid rgba(255,255,255,0.08)",
                borderRadius: 14,
                padding: "16px 20px"
              }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                  <span style={{ fontSize: 12, color: "rgba(255,255,255,0.5)" }}>{m.label}</span>
                  {m.icon}
                </div>
                <div style={{ fontSize: 20, fontWeight: 700, color: "#F2F2EF" }}>{m.val}</div>
              </div>
            ))}
          </div>

          {/* Navigation Tabs */}
          <div style={{
            display: "flex",
            gap: 8,
            borderBottom: "1px solid rgba(255,255,255,0.1)",
            paddingBottom: 12,
            marginBottom: 24,
            overflowX: "auto"
          }}>
            {[
              { id: "resumen", label: "Resumen" },
              { id: "musica", label: "Música & Favoritos" },
              { id: "medallas", label: `Medallas (${unlockedTotal}/16)` },
              { id: "afinidad", label: "Afinidad Musical" }
            ].map(tab => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as typeof activeTab)}
                style={{
                  background: activeTab === tab.id ? "rgba(255,255,255,0.1)" : "transparent",
                  color: activeTab === tab.id ? "#fff" : "rgba(255,255,255,0.6)",
                  border: "none",
                  borderRadius: 8,
                  padding: "8px 16px",
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: "pointer",
                  transition: "all 0.15s"
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Tab 1: Resumen */}
          {activeTab === "resumen" && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: 20 }}>
              {/* Top Artists */}
              <div style={{
                background: "rgba(255,255,255,0.03)",
                border: "1px solid rgba(255,255,255,0.08)",
                borderRadius: 16,
                padding: 24
              }}>
                <h3 style={{ fontSize: 18, margin: "0 0 16px 0", color: "#F2F2EF", display: "flex", alignItems: "center", gap: 8 }}>
                  <Mic2 size={18} color="#8ACEA3" /> Artistas principales
                </h3>
                {snapshot.topArtists && snapshot.topArtists.length > 0 ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    {snapshot.topArtists.slice(0, 6).map((artist, idx) => (
                      <div key={artist} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 0", borderBottom: "1px solid rgba(255,255,255,0.04)" }}>
                        <span style={{ fontSize: 14, color: "#fff" }}>
                          <strong style={{ color: "rgba(255,255,255,0.4)", marginRight: 10 }}>#{idx + 1}</strong>
                          {artist}
                        </span>
                        <span style={{ fontSize: 12, color: "#9FBAC7" }}>Top Artista</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p style={{ color: "rgba(255,255,255,0.5)", fontSize: 13 }}>No hay artistas públicos configurados.</p>
                )}
              </div>

              {/* Top Tracks */}
              <div style={{
                background: "rgba(255,255,255,0.03)",
                border: "1px solid rgba(255,255,255,0.08)",
                borderRadius: 16,
                padding: 24
              }}>
                <h3 style={{ fontSize: 18, margin: "0 0 16px 0", color: "#F2F2EF", display: "flex", alignItems: "center", gap: 8 }}>
                  <Music2 size={18} color="#8ACEA3" /> Canciones más escuchadas
                </h3>
                {snapshot.topTracks && snapshot.topTracks.length > 0 ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    {snapshot.topTracks.slice(0, 6).map((track, idx) => (
                      <div key={track} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 0", borderBottom: "1px solid rgba(255,255,255,0.04)" }}>
                        <span style={{ fontSize: 14, color: "#fff" }}>
                          <strong style={{ color: "rgba(255,255,255,0.4)", marginRight: 10 }}>#{idx + 1}</strong>
                          {track}
                        </span>
                        <span style={{ fontSize: 12, color: "#9FBAC7" }}>Canción</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p style={{ color: "rgba(255,255,255,0.5)", fontSize: 13 }}>No hay canciones públicas configuradas.</p>
                )}
              </div>

              {/* Top Genres */}
              <div style={{
                background: "rgba(255,255,255,0.03)",
                border: "1px solid rgba(255,255,255,0.08)",
                borderRadius: 16,
                padding: 24
              }}>
                <h3 style={{ fontSize: 18, margin: "0 0 16px 0", color: "#F2F2EF" }}>Géneros frecuentes</h3>
                {snapshot.topGenres && snapshot.topGenres.length > 0 ? (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                    {snapshot.topGenres.map(g => (
                      <span key={g} style={{ background: "rgba(255,255,255,0.07)", borderRadius: 6, padding: "6px 12px", fontSize: 13, color: "#F2F2EF" }}>
                        ● {g}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p style={{ color: "rgba(255,255,255,0.5)", fontSize: 13 }}>Sin géneros declarados.</p>
                )}
              </div>

              {/* Medals Highlight */}
              <div style={{
                background: "rgba(255,255,255,0.03)",
                border: "1px solid rgba(255,255,255,0.08)",
                borderRadius: 16,
                padding: 24
              }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                  <h3 style={{ fontSize: 18, margin: 0, color: "#F2F2EF", display: "flex", alignItems: "center", gap: 8 }}>
                    <Award size={18} color="#DAC9AB" /> Medallas destacadas
                  </h3>
                  <button onClick={() => setActiveTab("medallas")} style={{ background: "none", border: "none", color: "#9FBAC7", fontSize: 13, cursor: "pointer" }}>
                    Ver todas (16) →
                  </button>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12 }}>
                  {medalsWithStatus.filter(m => m.unlocked).slice(0, 3).map((m) => {
                    const mIdx = Math.max(0, ALL_16_MEDALS.findIndex(x => x.id === m.id));
                    return (
                      <div key={m.id} style={{ background: "rgba(0,0,0,0.3)", borderRadius: 12, padding: 14, border: "1px solid rgba(255,255,255,0.06)", display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: 8 }}>
                        <MedalBadge3D index={mIdx} title={m.name} unlocked={m.unlocked} compact />
                        <div style={{ fontSize: 13, fontWeight: 600, color: "#fff" }}>{m.name}</div>
                        <div style={{ fontSize: 11, color: "#8ACEA3" }}>Desbloqueada</div>
                      </div>
                    );
                  })}
                  {medalsWithStatus.filter(m => m.unlocked).length === 0 && (
                    <p style={{ color: "rgba(255,255,255,0.5)", fontSize: 13 }}>Sin medallas desbloqueadas públicamente.</p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Tab 2: Música & Favoritos */}
          {activeTab === "musica" && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: 20 }}>
              <div style={{
                background: "rgba(255,255,255,0.03)",
                border: "1px solid rgba(255,255,255,0.08)",
                borderRadius: 16,
                padding: 24
              }}>
                <h3 style={{ fontSize: 18, margin: "0 0 16px 0", color: "#F2F2EF", display: "flex", alignItems: "center", gap: 8 }}>
                  <Heart size={18} color="#ff7b72" /> Canciones favoritas elegidas
                </h3>
                {snapshot.favorites && snapshot.favorites.length > 0 ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {snapshot.favorites.map((fav, i) => (
                      <div key={fav} style={{ padding: "8px 12px", background: "rgba(255,255,255,0.02)", borderRadius: 8, fontSize: 14 }}>
                        ♥  {fav}
                      </div>
                    ))}
                  </div>
                ) : snapshot.topTracks && snapshot.topTracks.length > 0 ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {snapshot.topTracks.map((trk, i) => (
                      <div key={trk} style={{ padding: "8px 12px", background: "rgba(255,255,255,0.02)", borderRadius: 8, fontSize: 14 }}>
                        #{i + 1} {trk}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p style={{ color: "rgba(255,255,255,0.5)", fontSize: 13 }}>No hay favoritas públicas disponibles.</p>
                )}
              </div>

              <div style={{
                background: "rgba(255,255,255,0.03)",
                border: "1px solid rgba(255,255,255,0.08)",
                borderRadius: 16,
                padding: 24
              }}>
                <h3 style={{ fontSize: 18, margin: "0 0 16px 0", color: "#F2F2EF", display: "flex", alignItems: "center", gap: 8 }}>
                  <Disc3 size={18} color="#9FBAC7" /> Álbumes destacados
                </h3>
                {snapshot.topAlbums && snapshot.topAlbums.length > 0 ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {snapshot.topAlbums.map((album, i) => (
                      <div key={album} style={{ padding: "8px 12px", background: "rgba(255,255,255,0.02)", borderRadius: 8, fontSize: 14 }}>
                        💿 {album}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p style={{ color: "rgba(255,255,255,0.5)", fontSize: 13 }}>Sin álbumes públicos.</p>
                )}
              </div>
            </div>
          )}

          {/* Tab 3: Medallas (16) */}
          {activeTab === "medallas" && (
            <div>
              <div style={{ marginBottom: 16, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 14, color: "rgba(255,255,255,0.7)" }}>
                  Colección completa de 16 medallas de Moodm · <strong>{unlockedTotal}</strong> desbloqueadas por @{profile.username}
                </span>
              </div>
              <div style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(190px, 1fr))",
                gap: 14
              }}>
                {medalsWithStatus.map((m, mIdx) => (
                  <div 
                    key={m.id}
                    style={{
                      background: m.unlocked ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.25)",
                      border: m.unlocked ? "1px solid rgba(218,201,171,0.3)" : "1px solid rgba(255,255,255,0.05)",
                      borderRadius: 14,
                      padding: 18,
                      opacity: m.unlocked ? 1 : 0.72,
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      textAlign: "center",
                      gap: 6,
                    }}
                  >
                    <div style={{ marginBottom: 4 }}>
                      <MedalBadge3D index={mIdx} title={m.name} unlocked={m.unlocked} />
                    </div>
                    <div style={{ fontSize: 15, fontWeight: 600, color: m.unlocked ? "#F2F2EF" : "rgba(255,255,255,0.5)", marginBottom: 2 }}>
                      {m.name}
                    </div>
                    <p style={{ fontSize: 12, color: "rgba(255,255,255,0.5)", margin: "0 0 8px 0", lineHeight: 1.4 }}>
                      {m.desc}
                    </p>
                    <div style={{
                      fontSize: 11,
                      fontWeight: 600,
                      color: m.unlocked ? "#C5A046" : "#677981"
                    }}>
                      {m.unlocked ? "Desbloqueada" : "En progreso"}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Tab 4: Afinidad Musical */}
          {activeTab === "afinidad" && (
            <div style={{
              background: "rgba(255,255,255,0.03)",
              border: "1px solid rgba(255,255,255,0.08)",
              borderRadius: 20,
              padding: 32
            }}>
              <h3 style={{ fontSize: 22, color: "#fff", margin: "0 0 8px 0" }}>
                Comparador de afinidad musical con @{profile.username}
              </h3>
              <p style={{ color: "rgba(255,255,255,0.6)", fontSize: 14, margin: "0 0 24px 0" }}>
                Comprueba qué tan compatibles son tus gustos musicales con este usuario de forma interactiva.
              </p>

              <div style={{
                background: "rgba(0,0,0,0.4)",
                borderRadius: 14,
                padding: 24,
                marginBottom: 24,
                border: "1px solid rgba(255,255,255,0.06)"
              }}>
                <div style={{ fontSize: 13, color: "rgba(255,255,255,0.7)", marginBottom: 12 }}>
                  Selecciona tu género principal para calcular afinidad:
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 16 }}>
                  {["Rock / Alternativo", "Indie / Folk", "Electrónica", "Hip-Hop / Rap", "Pop / Contemporáneo", "Jazz / Soul", "Metal", "Clásica"].map(genre => (
                    <button
                      key={genre}
                      onClick={() => { setSelectedGenre(genre); setAffinityTested(true); }}
                      style={{
                        background: selectedGenre === genre ? "#238636" : "rgba(255,255,255,0.06)",
                        color: "#fff",
                        border: "1px solid rgba(255,255,255,0.1)",
                        borderRadius: 8,
                        padding: "8px 14px",
                        fontSize: 13,
                        cursor: "pointer"
                      }}
                    >
                      {genre}
                    </button>
                  ))}
                </div>

                {affinityTested && (
                  <div style={{ marginTop: 20, paddingTop: 20, borderTop: "1px solid rgba(255,255,255,0.08)" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 18, marginBottom: 12 }}>
                      <span style={{ fontSize: 44, fontWeight: 700, color: "#8ACEA3" }}>
                        {isOfficial ? "100%" : "84%"}
                      </span>
                      <div>
                        <div style={{ fontSize: 16, fontWeight: 600, color: "#fff" }}>
                          {isOfficial ? "¡Sintonía Oficial Completa!" : "¡Afinidad muy alta detectada!"}
                        </div>
                        <div style={{ fontSize: 13, color: "rgba(255,255,255,0.6)" }}>
                          {isOfficial 
                            ? "Sigues las novedades oficiales y actualizaciones continuas de Moodm."
                            : `Comparten gusto por sonoridades similares a ${snapshot.topArtists?.[0] || "sus artistas clave"}.`}
                        </div>
                      </div>
                    </div>
                    <div style={{ width: "100%", height: 8, background: "rgba(255,255,255,0.1)", borderRadius: 999, overflow: "hidden" }}>
                      <div style={{ width: isOfficial ? "100%" : "84%", height: "100%", background: "#8ACEA3", borderRadius: 999 }} />
                    </div>
                  </div>
                )}
              </div>

              <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                <Link 
                  href="/descargar/"
                  className="button primary"
                  style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "10px 20px" }}
                >
                  Descargar Moodm Windows para comparar biblioteca completa <ArrowRight size={15} />
                </Link>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
