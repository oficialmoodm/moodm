"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import { 
  Play, Pause, RotateCcw, Volume2, Sparkles, Maximize2, Minimize2, 
  Columns, AlignLeft, Search, Music, Disc, Sliders, ExternalLink, RefreshCw 
} from "lucide-react";
import { 
  LyricsDocument, LyricLine, LyricWord, PlaybackState 
} from "@/lib/lyrics/types";
import { 
  getLivePosition, findActiveLine, findActiveWord, getWordProgress, 
  getLineOpacity, getLineBlur, fetchLyricsFromLRCLIB, SAMPLE_TRACKS 
} from "@/lib/lyrics/engine";

export function LyricsView() {
  const [trackIndex, setTrackIndex] = useState(0);
  const [currentLyrics, setCurrentLyrics] = useState<LyricsDocument>(SAMPLE_TRACKS[0].lyrics);
  const [playback, setPlayback] = useState<PlaybackState>({
    status: "playing",
    positionMs: 19500, // starts right before Frank Ocean's key line
    durationMs: SAMPLE_TRACKS[0].durationMs,
    baseClock: performance.now(),
    offsetMs: 0
  });

  const [viewMode, setViewMode] = useState<"full" | "split">("split");
  const [userOffsetMs, setUserOffsetMs] = useState(0);
  const [activeLineIndex, setActiveLineIndex] = useState(0);
  const [livePosMs, setLivePosMs] = useState(19500);

  // Search state for querying LRCLIB
  const [searchTitle, setSearchTitle] = useState("");
  const [searchArtist, setSearchArtist] = useState("");
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState("");

  const containerRef = useRef<HTMLDivElement>(null);
  const lineRefs = useRef<(HTMLDivElement | null)[]>([]);
  const scrollOffsetRef = useRef(0);
  const animFrameRef = useRef<number | null>(null);

  const activeTrack = SAMPLE_TRACKS[trackIndex] ?? {
    title: currentLyrics.title,
    artist: currentLyrics.artist,
    album: currentLyrics.album ?? "Single",
    palette: ["#D45B4B", "#2B8282", "#E5B842", "#1C242B"] as [string, string, string, string]
  };

  // Keyboard shortcut: Ctrl + L toggles viewMode
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "l") {
        e.preventDefault();
        setViewMode(prev => prev === "full" ? "split" : "full");
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Recalibrate playback clock when seeking, playing, or changing offset
  function seekTo(posMs: number) {
    const clamped = Math.max(0, Math.min(posMs, playback.durationMs));
    setPlayback(prev => ({
      ...prev,
      positionMs: clamped,
      baseClock: performance.now()
    }));
    setLivePosMs(clamped);
  }

  function togglePlayPause() {
    if (playback.status === "playing") {
      const current = getLivePosition(playback);
      setPlayback(prev => ({
        ...prev,
        status: "paused",
        positionMs: current,
        baseClock: performance.now()
      }));
    } else {
      setPlayback(prev => ({
        ...prev,
        status: "playing",
        baseClock: performance.now()
      }));
    }
  }

  function selectSampleTrack(index: number) {
    const t = SAMPLE_TRACKS[index];
    setTrackIndex(index);
    setCurrentLyrics(t.lyrics);
    setPlayback({
      status: "playing",
      positionMs: 12000,
      durationMs: t.durationMs,
      baseClock: performance.now(),
      offsetMs: userOffsetMs
    });
    setLivePosMs(12000);
  }

  async function handleSearchLRCLIB(e: React.FormEvent) {
    e.preventDefault();
    if (!searchTitle.trim() || !searchArtist.trim()) return;
    setSearchLoading(true);
    setSearchError("");
    try {
      const result = await fetchLyricsFromLRCLIB(searchTitle.trim(), searchArtist.trim());
      if (!result) {
        setSearchError("No se encontraron letras sincronizadas en LRCLIB para esta búsqueda.");
      } else {
        setCurrentLyrics(result);
        setPlayback({
          status: "playing",
          positionMs: 0,
          durationMs: result.durationMs,
          baseClock: performance.now(),
          offsetMs: userOffsetMs
        });
        setLivePosMs(0);
      }
    } catch {
      setSearchError("Error al consultar el proveedor de letras.");
    } finally {
      setSearchLoading(false);
    }
  }

  // Animation Loop: 12–15 fps tick (approx every 70-80ms) for lyric word progress + position
  useEffect(() => {
    let lastTick = 0;

    function renderLoop(now: number) {
      if (now - lastTick >= 16) {
        lastTick = now;
        const rawPos = getLivePosition(playback);
        const effectivePos = Math.max(0, rawPos + userOffsetMs + 220);
        setLivePosMs(rawPos);

        const currentActive = findActiveLine(currentLyrics.lines, effectivePos);
        setActiveLineIndex(currentActive);

        // Smooth spring scroll tracking: keep active line around 42% from top of container
        if (containerRef.current && currentActive >= 0) {
          const activeNode = lineRefs.current[currentActive];
          if (activeNode) {
            const container = containerRef.current;
            const containerHeight = container.clientHeight;
            const targetY = activeNode.offsetTop - containerHeight * 0.42;
            
            // Lerp towards target
            scrollOffsetRef.current += (targetY - scrollOffsetRef.current) * 0.085;
            container.scrollTop = scrollOffsetRef.current;
          }
        }

        lastTick = now;
      }
      animFrameRef.current = requestAnimationFrame(renderLoop);
    }

    animFrameRef.current = requestAnimationFrame(renderLoop);
    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, [playback, currentLyrics, userOffsetMs]);

  const palette = activeTrack.palette;

  // Format mm:ss
  function formatTime(ms: number) {
    const totalSec = Math.floor(ms / 1000);
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  }

  const effectivePos = Math.max(0, livePosMs + userOffsetMs);

  return (
    <div className="lyrics-experience" style={{
      position: "relative",
      minHeight: "85vh",
      borderRadius: 24,
      overflow: "hidden",
      border: "1px solid rgba(255, 255, 255, 0.12)",
      background: "#0A0E11",
      boxShadow: "0 24px 60px rgba(0, 0, 0, 0.6)",
      display: "flex",
      flexDirection: "column",
      color: "#F5F5F2",
      fontFamily: '"Segoe UI Variable", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    }}>
      {/* Dynamic Cover Artwork Atmospheric Fog / Smoke Background */}
      <div style={{
        position: "absolute",
        inset: 0,
        zIndex: 0,
        overflow: "hidden",
        pointerEvents: "none",
        opacity: 0.28,
        filter: "blur(60px) saturate(.7)"
      }}>
        <div style={{
          position: "absolute",
          width: "80%",
          height: "80%",
          top: "-15%",
          left: "-10%",
          borderRadius: "50%",
          background: `radial-gradient(circle, ${palette[0]} 0%, transparent 70%)`,
          animation: "drift1 24s infinite alternate ease-in-out"
        }} />
        <div style={{
          position: "absolute",
          width: "75%",
          height: "75%",
          top: "30%",
          right: "-15%",
          borderRadius: "50%",
          background: `radial-gradient(circle, ${palette[1]} 0%, transparent 70%)`,
          animation: "drift2 28s infinite alternate ease-in-out"
        }} />
        <div style={{
          position: "absolute",
          width: "70%",
          height: "70%",
          bottom: "-20%",
          left: "20%",
          borderRadius: "50%",
          background: `radial-gradient(circle, ${palette[2]} 0%, transparent 70%)`,
          animation: "drift3 22s infinite alternate ease-in-out"
        }} />
        {/* Dark vignette overlay to make lyrics pop */}
        <div style={{
          position: "absolute",
          inset: 0,
          background: "radial-gradient(ellipse at center, rgba(10,14,17,0.3) 0%, rgba(10,14,17,0.85) 100%)"
        }} />
      </div>

      {/* Top Header Bar */}
      <header className="lyrics-toolbar" style={{
        position: "relative",
        zIndex: 10,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "18px 28px",
        borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
        backdropFilter: "blur(12px)",
        background: "rgba(10, 14, 17, 0.4)"
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <span style={{ fontSize: 22, fontWeight: 700, fontFamily: "Georgia, serif", letterSpacing: "-0.02em" }}>
            moodm.
          </span>
          <span style={{
            fontSize: 11,
            fontWeight: 600,
            textTransform: "uppercase",
            letterSpacing: 1.2,
            background: "rgba(255, 255, 255, 0.08)",
            padding: "3px 9px",
            borderRadius: 999,
            color: "#A9CBDA"
          }}>
            {currentLyrics.syncType === "word" ? "Sincronizada (palabra)" : currentLyrics.syncType === "line" ? "Sincronizada (línea)" : "Letras"}
          </span>
          <span style={{ fontSize: 13, color: "rgba(255, 255, 255, 0.5)" }}>
            Ctrl + L para alternar vista
          </span>
        </div>

        {/* View mode toggle & offset calibration */}
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{
            display: "flex",
            alignItems: "center",
            gap: 4,
            background: "rgba(0, 0, 0, 0.4)",
            border: "1px solid rgba(255, 255, 255, 0.1)",
            borderRadius: 8,
            padding: "3px 8px"
          }}>
            <Sliders size={13} color="#9FBAC7" />
            <span style={{ fontSize: 12, color: "rgba(255, 255, 255, 0.6)", marginRight: 4 }}>Offset:</span>
            {[-500, -100, 0, 100, 500].map(delta => (
              <button
                key={delta}
                onClick={() => setUserOffsetMs(delta === 0 ? 0 : prev => prev + delta)}
                style={{
                  background: (delta === 0 && userOffsetMs === 0) || (delta !== 0 && userOffsetMs === delta) ? "rgba(255,255,255,0.2)" : "transparent",
                  color: "#fff",
                  border: "none",
                  borderRadius: 4,
                  padding: "2px 6px",
                  fontSize: 11,
                  cursor: "pointer",
                  fontWeight: 600
                }}
              >
                {delta === 0 ? "0s" : delta > 0 ? `+${delta/1000}s` : `${delta/1000}s`}
              </button>
            ))}
            {userOffsetMs !== 0 && (
              <span style={{ fontSize: 11, color: "#8ACEA3", marginLeft: 4, fontWeight: 600 }}>
                ({userOffsetMs > 0 ? `+${userOffsetMs}ms` : `${userOffsetMs}ms`})
              </span>
            )}
          </div>

          <button
            onClick={() => setViewMode(prev => prev === "full" ? "split" : "full")}
            style={{
              background: "rgba(255, 255, 255, 0.08)",
              color: "#fff",
              border: "1px solid rgba(255, 255, 255, 0.12)",
              borderRadius: 8,
              padding: "6px 12px",
              fontSize: 12,
              fontWeight: 600,
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: 6
            }}
          >
            {viewMode === "full" ? <Columns size={14} /> : <Maximize2 size={14} />}
            {viewMode === "full" ? "Vista Split" : "Pantalla completa"}
          </button>
        </div>
      </header>

      {/* Main Content Area: Split or Full Screen */}
      <div style={{
        position: "relative",
        zIndex: 10,
        flex: 1,
        display: "grid",
        gridTemplateColumns: viewMode === "split" ? "minmax(180px, 260px) minmax(0, 1fr)" : "1fr",
        overflow: "hidden"
      }}>
        {/* Left Column in Split Mode: Visualizer Circle + Track Info */}
        {viewMode === "split" && (
          <aside style={{
            borderRight: "1px solid rgba(255, 255, 255, 0.08)",
            padding: "36px 28px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            background: "rgba(10, 14, 17, 0.3)",
            backdropFilter: "blur(10px)"
          }}>
            <div>
              {/* Circular Reactive Visualizer */}
              <div style={{
                width: 220,
                height: 220,
                margin: "0 auto 28px auto",
                borderRadius: "50%",
                background: `radial-gradient(circle, ${palette[0]} 0%, ${palette[1]} 60%, ${palette[3]} 100%)`,
                boxShadow: `0 12px 40px ${palette[0]}55`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                position: "relative",
                animation: playback.status === "playing" ? "pulse 3s infinite ease-in-out" : "none"
              }}>
                <div style={{
                  width: 90,
                  height: 90,
                  borderRadius: "50%",
                  background: "#0A0E11",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  border: "2px solid rgba(255, 255, 255, 0.2)"
                }}>
                  <Disc size={36} color="#A9CBDA" style={{ animation: playback.status === "playing" ? "spin 12s infinite linear" : "none" }} />
                </div>
              </div>

              <h2 style={{ fontSize: 24, fontWeight: 700, margin: "0 0 4px 0", letterSpacing: "-0.02em" }}>
                {activeTrack.title}
              </h2>
              <p style={{ fontSize: 16, color: "rgba(255, 255, 255, 0.7)", margin: "0 0 4px 0" }}>
                {activeTrack.artist}
              </p>
              <p style={{ fontSize: 13, color: "rgba(255, 255, 255, 0.4)", margin: "0 0 20px 0" }}>
                {activeTrack.album}
              </p>
            </div>

            {/* Benchmark sample song selector */}
            <div>
              <div style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: 1, color: "rgba(255, 255, 255, 0.4)", marginBottom: 8 }}>
                Pistas de prueba
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {SAMPLE_TRACKS.map((t, i) => (
                  <button
                    key={t.title}
                    onClick={() => selectSampleTrack(i)}
                    style={{
                      background: trackIndex === i ? "rgba(255, 255, 255, 0.12)" : "rgba(255, 255, 255, 0.03)",
                      color: trackIndex === i ? "#fff" : "rgba(255, 255, 255, 0.7)",
                      border: trackIndex === i ? "1px solid rgba(255, 255, 255, 0.2)" : "1px solid transparent",
                      borderRadius: 8,
                      padding: "8px 12px",
                      textAlign: "left",
                      cursor: "pointer",
                      fontSize: 13,
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center"
                    }}
                  >
                    <span><strong>{t.title}</strong> — {t.artist}</span>
                    <span style={{ fontSize: 11, color: "#8ACEA3" }}>
                      {t.lyrics.instrumental ? "Instrumental" : t.lyrics.syncType === "word" ? "Word-Sync" : "Line-Sync"}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </aside>
        )}

        {/* Right / Main Lyrics Column */}
        <div style={{ position: "relative", display: "flex", flexDirection: "column", height: "100%" }}>
          {/* Top Track Header in Full Screen Mode */}
          {viewMode === "full" && (
            <div style={{
              padding: "16px 40px 0 40px",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 12
            }}>
              <div>
                <h2 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>
                  {activeTrack.title} <span style={{ fontWeight: 400, color: "rgba(255,255,255,0.6)" }}>— {activeTrack.artist}</span>
                </h2>
                <span style={{ fontSize: 13, color: "rgba(255,255,255,0.4)" }}>{activeTrack.album}</span>
              </div>

              {/* Sample switcher pills */}
              <div style={{ display: "flex", gap: 8 }}>
                {SAMPLE_TRACKS.map((t, i) => (
                  <button
                    key={t.title}
                    onClick={() => selectSampleTrack(i)}
                    style={{
                      background: trackIndex === i ? "rgba(255,255,255,0.15)" : "rgba(255,255,255,0.05)",
                      color: trackIndex === i ? "#fff" : "rgba(255,255,255,0.6)",
                      border: "none",
                      borderRadius: 6,
                      padding: "4px 10px",
                      fontSize: 12,
                      cursor: "pointer",
                      fontWeight: 500
                    }}
                  >
                    {t.title}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Instrumental State */}
          {currentLyrics.instrumental ? (
            <div style={{
              flex: 1,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              textAlign: "center",
              padding: 40
            }}>
              <div style={{
                width: 140,
                height: 140,
                borderRadius: "50%",
                background: `radial-gradient(circle, ${palette[0]}55 0%, transparent 70%)`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                marginBottom: 24,
                animation: "pulse 2.5s infinite ease-in-out"
              }}>
                <Music size={48} color="#A9CBDA" />
              </div>
              <h3 style={{ fontSize: 32, fontFamily: "Georgia, serif", fontWeight: 700, margin: "0 0 10px 0" }}>
                Instrumental
              </h3>
              <p style={{ fontSize: 16, color: "rgba(255, 255, 255, 0.6)", maxWidth: 440, lineHeight: 1.5 }}>
                Esta pista no contiene letra vocal. Moodm continúa mostrando la atmósfera y seguimiento de reproducción.
              </p>
            </div>
          ) : currentLyrics.lines.length === 0 ? (
            <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: 40, color: "rgba(255,255,255,0.5)" }}>
              No hay letras disponibles para esta canción.
            </div>
          ) : (
            /* Scrollable Lyrics Stream */
            <div 
              ref={containerRef}
              style={{
                flex: 1,
                overflowY: "auto",
                padding: viewMode === "full" ? "80px 8vw 180px 8vw" : "60px 40px 180px 40px",
                display: "flex",
                flexDirection: "column",
                gap: 32,
                scrollBehavior: "smooth"
              }}
            >
              {currentLyrics.lines.map((line, lineIndex) => {
                const isActive = lineIndex === activeLineIndex;
                const opacity = getLineOpacity(lineIndex, activeLineIndex);
                const blur = getLineBlur(lineIndex, activeLineIndex);

                return (
                  <div
                    key={line.id}
                    ref={el => { lineRefs.current[lineIndex] = el; }}
                    onClick={() => seekTo(line.startMs)}
                    style={{
                      fontSize: "clamp(23px, 2.6vw, 36px)",
                      lineHeight: 1.18,
                      fontWeight: 650,
                      cursor: "pointer",
                      opacity,
                      filter: blur,
                      transform: isActive ? "scale(1.018)" : "scale(1)",
                      transformOrigin: "left center",
                      transition: "opacity 0.28s ease, transform 0.35s ease, filter 0.35s ease",
                      userSelect: "none"
                    }}
                  >
                    {/* Render words with progressive gradient filling if word timestamps exist */}
                    {line.words && line.words.length > 0 ? (
                      line.words.map((word, wordIndex) => {
                        const progress = isActive ? getWordProgress(word, effectivePos) : (lineIndex < activeLineIndex ? 1 : 0);
                        const pct = `${(progress * 100).toFixed(1)}%`;

                        return (
                          <span
                            key={`${line.id}-${wordIndex}`}
                            style={{
                              display: "inline-block",
                              marginRight: "0.26em",
                              background: `linear-gradient(90deg, rgba(255,255,255,0.98) 0%, rgba(255,255,255,0.98) ${pct}, rgba(255,255,255,0.28) ${pct}, rgba(255,255,255,0.28) 100%)`,
                              WebkitBackgroundClip: "text",
                              backgroundClip: "text",
                              WebkitTextFillColor: "transparent",
                              color: "transparent"
                            }}
                          >
                            {word.text}
                          </span>
                        );
                      })
                    ) : (
                      // Line-sync fallback: whole line colored according to active state
                      <span style={{ color: isActive ? "rgba(250, 250, 247, 0.98)" : "rgba(245, 245, 242, 0.8)" }}>
                        {line.text}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Floating Bottom Player Bar & Timeline Scrubber */}
      <footer style={{
        position: "relative",
        zIndex: 20,
        background: "rgba(10, 14, 17, 0.8)",
        backdropFilter: "blur(20px)",
        borderTop: "1px solid rgba(255, 255, 255, 0.1)",
        padding: "16px 28px"
      }}>
        {/* Progress Bar / Scrubber */}
        <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 10 }}>
          <span style={{ fontSize: 12, color: "rgba(255, 255, 255, 0.6)", minWidth: 40, textAlign: "right" }}>
            {formatTime(livePosMs)}
          </span>
          <input
            type="range"
            min={0}
            max={playback.durationMs}
            value={livePosMs}
            onChange={e => seekTo(Number(e.target.value))}
            style={{
              flex: 1,
              accentColor: "#8ACEA3",
              height: 4,
              cursor: "pointer"
            }}
          />
          <span style={{ fontSize: 12, color: "rgba(255, 255, 255, 0.6)", minWidth: 40 }}>
            {formatTime(playback.durationMs)}
          </span>
        </div>

        {/* Playback Controls & Search Bar */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 14 }}>
          {/* Controls */}
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <button
              onClick={() => seekTo(Math.max(0, livePosMs - 5000))}
              title="Retroceder 5 segundos"
              style={{ background: "transparent", border: "none", color: "rgba(255,255,255,0.7)", cursor: "pointer", padding: 6 }}
            >
              <RotateCcw size={18} />
            </button>

            <button
              onClick={togglePlayPause}
              style={{
                width: 42,
                height: 42,
                borderRadius: "50%",
                background: "#F2F2EF",
                color: "#0A0E11",
                border: "none",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                boxShadow: "0 4px 14px rgba(0,0,0,0.4)"
              }}
            >
              {playback.status === "playing" ? <Pause size={18} fill="#0A0E11" /> : <Play size={18} fill="#0A0E11" style={{ marginLeft: 2 }} />}
            </button>

            <div style={{ marginLeft: 8 }}>
              <div style={{ fontSize: 14, fontWeight: 600 }}>{activeTrack.title}</div>
              <div style={{ fontSize: 12, color: "rgba(255, 255, 255, 0.5)" }}>{activeTrack.artist}</div>
            </div>
          </div>

          {/* Test LRCLIB Search on any real song */}
          <form onSubmit={handleSearchLRCLIB} style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input
              type="text"
              placeholder="Título (ej. Blinding Lights)"
              value={searchTitle}
              onChange={e => setSearchTitle(e.target.value)}
              style={{
                background: "rgba(0,0,0,0.4)",
                border: "1px solid rgba(255,255,255,0.12)",
                borderRadius: 6,
                padding: "6px 10px",
                color: "#fff",
                fontSize: 12,
                width: 140
              }}
            />
            <input
              type="text"
              placeholder="Artista"
              value={searchArtist}
              onChange={e => setSearchArtist(e.target.value)}
              style={{
                background: "rgba(0,0,0,0.4)",
                border: "1px solid rgba(255,255,255,0.12)",
                borderRadius: 6,
                padding: "6px 10px",
                color: "#fff",
                fontSize: 12,
                width: 100
              }}
            />
            <button
              type="submit"
              disabled={searchLoading}
              style={{
                background: "#238636",
                color: "#fff",
                border: "none",
                borderRadius: 6,
                padding: "6px 12px",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: 4
              }}
            >
              {searchLoading ? <RefreshCw size={12} style={{ animation: "spin 1s infinite linear" }} /> : <Search size={12} />}
              Buscar en LRCLIB
            </button>
          </form>
        </div>

        {searchError && (
          <div style={{ marginTop: 8, fontSize: 12, color: "#ff7b72" }}>
            {searchError}
          </div>
        )}
      </footer>

      {/* Embedded CSS Animations */}
      <style jsx global>{`
        @keyframes drift1 {
          0% { transform: translate(0, 0) scale(1); }
          100% { transform: translate(12%, 18%) scale(1.15); }
        }
        @keyframes drift2 {
          0% { transform: translate(0, 0) scale(1); }
          100% { transform: translate(-14%, -10%) scale(1.2); }
        }
        @keyframes drift3 {
          0% { transform: translate(0, 0) scale(1); }
          100% { transform: translate(-8%, 14%) scale(1.1); }
        }
        @keyframes pulse {
          0%, 100% { transform: scale(1); }
          50% { transform: scale(1.04); }
        }
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}
