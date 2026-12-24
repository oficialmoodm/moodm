import { useEffect, useState, useRef, useCallback, useMemo } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  LuFastForward,
  LuHeart,
  LuMessageSquareQuote,
  LuMinimize2,
  LuPause,
  LuPlay,
  LuRewind,
  LuVolume2,
  LuX,
} from "react-icons/lu";
import { ScrollableText } from "@/shared/ui/ScrollableText";
import { useDisableButtonFocus } from "@/features/navigation/hooks/useDisableButtonFocus";
import { buildProsodicLineSyllables } from "@/features/lyrics/syllables";
import { AppleMusicLyricsBg } from "@/features/moodm/AppleMusicLyricsBg";
import type { OverlayAction, OverlayStatePayload } from "../contracts";
import {
  useCustomizationStore,
  loadPersistedWallpaper,
  DEFAULT_GLASS_CONFIG,
} from "@/features/settings";

const OVERLAY_CARD_TRANSITION = {
  duration: 0.16,
  ease: [0.16, 1, 0.3, 1],
} as const;

function formatTimeMs(ms: number): string {
  const safe = Math.max(0, Math.floor((ms || 0) / 1000));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function OriginalOverlayPlayer() {
  useDisableButtonFocus();
  const reduce = useReducedMotion();

  const [state, setState] = useState<OverlayStatePayload>({
    status: "idle",
    track: null,
    positionMs: 0,
    durationMs: 0,
    volume: 1,
    isLiked: false,
    lyricsLines: [],
    activeLineIndex: null,
  });

  const [isInfoHovered, setIsInfoHovered] = useState(false);
  const [isVisible, setIsVisible] = useState(true);
  const [moodomMode, setMoodomMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem("moodm_widget_mode_v10") === "moodom";
    } catch {
      return false;
    }
  });

  const anchorPosRef = useRef(state.positionMs);
  const anchorTimeRef = useRef(performance.now());
  const [interpolatedPosMs, setInterpolatedPosMs] = useState(state.positionMs);
  const lastTrackIdRef = useRef<string | null>(null);

  useEffect(() => {
    window.moodmElectron?.setOverlayExpanded?.(moodomMode);
    try {
      localStorage.setItem("moodm_widget_mode_v10", moodomMode ? "moodom" : "mood");
    } catch {}
  }, [moodomMode]);

  useEffect(() => {
    window.moodmElectron?.getOverlayInitialState?.().then((initial) => {
      if (initial) {
        anchorPosRef.current = initial.positionMs;
        anchorTimeRef.current = performance.now();
        setInterpolatedPosMs(initial.positionMs);
        setState(initial);
      }
    });

    if (window.moodmElectron?.onOverlayState) {
      const cleanupState = window.moodmElectron.onOverlayState((newState) => {
        setState(newState);
      });
      return cleanupState;
    }
  }, []);

  useEffect(() => {
    if (!window.moodmElectron?.onOverlayVisibility) return;
    const cleanupVisibility = window.moodmElectron.onOverlayVisibility((visible) => {
      setIsVisible(visible);
    });
    return cleanupVisibility;
  }, []);

  const sendAction = useCallback((action: OverlayAction) => {
    window.moodmElectron?.sendOverlayAction?.(action);
  }, []);

  const isPlaying = state.status === "playing";
  const durationMs = Math.max(1, state.durationMs || state.track?.durationMs || 1);

  useEffect(() => {
    if (state.track?.id !== lastTrackIdRef.current) {
      lastTrackIdRef.current = state.track?.id ?? null;
      setInterpolatedPosMs(state.positionMs);
      anchorPosRef.current = state.positionMs;
      anchorTimeRef.current = performance.now();
      return;
    }

    if (state.status === "paused") {
      const pos = state.positionMs > 0 ? state.positionMs : interpolatedPosMs;
      setInterpolatedPosMs(pos);
      anchorPosRef.current = pos;
      anchorTimeRef.current = performance.now();
      return;
    }

    if (state.positionMs > 0 || interpolatedPosMs === 0) {
      setInterpolatedPosMs(state.positionMs);
      anchorPosRef.current = state.positionMs;
      anchorTimeRef.current = performance.now();
    }
  }, [state.positionMs, state.status, state.track?.id]);

  useEffect(() => {
    if (!isPlaying) return;
    let animId: number;

    const step = () => {
      if (document.hidden) {
        animId = requestAnimationFrame(step);
        return;
      }
      const elapsed = performance.now() - anchorTimeRef.current;
      const current = Math.min(durationMs, anchorPosRef.current + elapsed);
      setInterpolatedPosMs(current);
      animId = requestAnimationFrame(step);
    };
    animId = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(animId);
      const elapsed = performance.now() - anchorTimeRef.current;
      anchorPosRef.current = Math.min(durationMs, anchorPosRef.current + elapsed);
      anchorTimeRef.current = performance.now();
    };
  }, [isPlaying, durationMs]);

  const currentPosMs = interpolatedPosMs;
  const remainingMs = Math.max(0, durationMs - currentPosMs);
  const progressRatio = Math.min(1, Math.max(0, currentPosMs / durationMs));

  const computedLineIdx = useMemo(() => {
    const lines = state.lyricsLines || [];
    if (lines.length === 0) return -1;
    let idx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].timeMs - 140 <= currentPosMs) {
        idx = i;
      } else {
        break;
      }
    }
    return idx >= 0 ? idx : (state.activeLineIndex ?? 0);
  }, [state.lyricsLines, state.activeLineIndex, currentPosMs]);

  const backgroundImage = useCustomizationStore((s) => s.backgroundImage);
  const backgroundBlur = useCustomizationStore((s) => s.backgroundBlur);
  const backgroundDim = useCustomizationStore((s) => s.backgroundDim);
  const contentViewConfig = useCustomizationStore((s) => s.contentView);
  const miniplayerConfig = useCustomizationStore((s) => s.miniplayer);
  const hasCustomBg = Boolean(backgroundImage);

  const activeBlockConfig =
    miniplayerConfig && (miniplayerConfig.opacity < 100 || miniplayerConfig.blur > 0 || miniplayerConfig.dim > 0)
      ? miniplayerConfig
      : contentViewConfig && (contentViewConfig.opacity < 100 || contentViewConfig.blur > 0 || contentViewConfig.dim > 0)
        ? contentViewConfig
        : DEFAULT_GLASS_CONFIG;

  const alpha = Math.min(0.84, (activeBlockConfig?.opacity ?? 75) / 100);
  const dimAlpha = (activeBlockConfig?.dim ?? 15) / 100;
  const blurPx = activeBlockConfig?.blur ?? 24;

  const tintBackground =
    dimAlpha > 0
      ? `linear-gradient(rgba(0, 0, 0, ${dimAlpha}), rgba(0, 0, 0, ${dimAlpha})), rgba(12, 12, 14, ${alpha})`
      : `rgba(12, 12, 14, ${alpha})`;

  useEffect(() => {
    void loadPersistedWallpaper().then((img) => {
      if (img) {
        useCustomizationStore.setState({ backgroundImage: img });
      }
    });
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const code = e.code;
      const keyLower = e.key.toLowerCase();

      if (code === "ArrowUp" || e.key === "ArrowUp") {
        e.preventDefault();
        sendAction({ type: "volumeUp" });
      } else if (code === "ArrowDown" || e.key === "ArrowDown") {
        e.preventDefault();
        sendAction({ type: "volumeDown" });
      } else if (code === "KeyF" || keyLower === "f") {
        e.preventDefault();
        sendAction({ type: "focusMainWindow" });
      } else if (code === "Space" || keyLower === " ") {
        e.preventDefault();
        sendAction({ type: "togglePlay" });
      } else if (code === "ArrowLeft" || e.key === "ArrowLeft") {
        e.preventDefault();
        sendAction({ type: "seek", payload: { positionMs: Math.max(0, currentPosMs - 5000) } });
      } else if (code === "ArrowRight" || e.key === "ArrowRight") {
        e.preventDefault();
        sendAction({ type: "seek", payload: { positionMs: Math.min(durationMs, currentPosMs + 5000) } });
      } else if (code === "KeyL" || keyLower === "l") {
        e.preventDefault();
        sendAction({ type: "like" });
      } else if (code === "KeyJ" || code === "BracketLeft" || keyLower === "j" || keyLower === "[") {
        e.preventDefault();
        sendAction({ type: "prev" });
      } else if (code === "KeyK" || code === "BracketRight" || keyLower === "k" || keyLower === "]") {
        e.preventDefault();
        sendAction({ type: "next" });
      } else if (code === "Escape") {
        e.preventDefault();
        sendAction({ type: "closeOverlay" });
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [currentPosMs, durationMs, sendAction]);

  const coverSrc = state.track?.coverUrl || state.track?.cover || "";
  const coverKey = `${state.track?.id || "none"}__${coverSrc}`;

  const lines = state.lyricsLines || [];
  const prev2Line = computedLineIdx > 1 ? lines[computedLineIdx - 2]?.text : "";
  const prevLine = computedLineIdx > 0 ? lines[computedLineIdx - 1]?.text : "";
  const activeLineObj =
    computedLineIdx >= 0 && computedLineIdx < lines.length
      ? lines[computedLineIdx]
      : null;
  const nextLineTimeMs =
    computedLineIdx >= 0 && computedLineIdx + 1 < lines.length
      ? lines[computedLineIdx + 1]?.timeMs
      : undefined;
  const activeSyllables = useMemo(() => {
    if (!activeLineObj?.text) return [];
    return buildProsodicLineSyllables(
      { timeMs: activeLineObj.timeMs, text: activeLineObj.text },
      nextLineTimeMs,
    );
  }, [activeLineObj?.timeMs, activeLineObj?.text, nextLineTimeMs]);

  const currentLine =
    computedLineIdx >= 0 && computedLineIdx < lines.length
      ? lines[computedLineIdx]?.text
      : lines[0]?.text || "Sincronizando letra...";
  const nextLine =
    computedLineIdx >= 0 && computedLineIdx + 1 < lines.length
      ? lines[computedLineIdx + 1]?.text
      : "";
  const next2Line =
    computedLineIdx >= 0 && computedLineIdx + 2 < lines.length
      ? lines[computedLineIdx + 2]?.text
      : "";

  const noDrag = { WebkitAppRegion: "no-drag" } as React.CSSProperties;

  return (
    <div
      className="flex h-screen w-screen select-none flex-col justify-start bg-transparent antialiased overflow-hidden font-sans p-0 m-0 border-0 outline-none"
      style={{ WebkitAppRegion: "drag", border: "none", outline: "none" } as React.CSSProperties}
    >
      <motion.div
        initial={false}
        animate={{
          opacity: isVisible ? 1 : 0,
          scale: isVisible ? 1 : 0.96,
        }}
        transition={OVERLAY_CARD_TRANSITION}
        className="relative flex w-full shrink-0 flex-col overflow-hidden bg-[#121010] border-0 outline-none"
        style={{
          height: moodomMode ? "276px" : "56px",
          borderRadius: moodomMode ? "16px" : "13px",
          border: "1px solid rgba(255, 255, 255, 0.12)",
          boxShadow: "0 18px 46px rgba(0, 0, 0, 0.45)",
          willChange: "transform, opacity",
          transformOrigin: "center center",
        }}
      >
        {/* Adaptive Cover Color Wash (same WebGL engine as Full-Screen Lyrics) */}
        <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
          <AppleMusicLyricsBg
            coverUrl={coverSrc || null}
            genre="pop"
            isPlaying={isPlaying}
            isStatic={Boolean(reduce)}
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                "radial-gradient(circle at 30% 45%, rgba(0,0,0,0.08) 0%, rgba(0,0,0,0.34) 100%)",
            }}
          />
        </div>

        {/* Custom Wallpaper background if enabled */}
        {hasCustomBg && backgroundImage && (
          <div className="absolute inset-0 overflow-hidden pointer-events-none z-0">
            <img
              src={backgroundImage}
              alt=""
              className="h-full w-full object-cover select-none"
              style={{
                filter: backgroundBlur > 0 ? `blur(${backgroundBlur}px)` : undefined,
                transform: backgroundBlur > 0 ? "scale(1.12)" : undefined,
              }}
            />
            {backgroundDim > 0 && (
              <div className="absolute inset-0 bg-black" style={{ opacity: backgroundDim / 100 }} />
            )}
            <div
              className="absolute inset-0"
              style={{
                background: tintBackground,
                backdropFilter: blurPx > 0 ? `blur(${blurPx}px)` : undefined,
                WebkitBackdropFilter: blurPx > 0 ? `blur(${blurPx}px)` : undefined,
              }}
            />
          </div>
        )}

        {/* ── MODE A: COMPACT APPLE PILL HUD (320 × 56) ── */}
        {!moodomMode && (
          <>
            <div className="relative z-[2] flex h-[52px] shrink-0 w-full items-center justify-between px-2.5">
              <div
                className="flex min-w-0 flex-1 items-center gap-2.5 overflow-hidden cursor-default pr-1.5"
                onMouseEnter={() => setIsInfoHovered(true)}
                onMouseLeave={() => setIsInfoHovered(false)}
              >
                <div className="relative h-[36px] w-[36px] shrink-0 overflow-hidden rounded-[8px] bg-black/25 shadow-md">
                  {coverSrc ? (
                    <img
                      key={coverKey}
                      src={coverSrc}
                      alt={state.track?.title || "Portada"}
                      draggable={false}
                      className="h-full w-full object-cover pointer-events-none select-none"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[12px] text-white/40">
                      ♪
                    </div>
                  )}
                </div>

                <div className="flex min-w-0 flex-1 flex-col justify-center overflow-hidden">
                  <ScrollableText
                    text={state.track?.title || "Sin reproducción"}
                    isParentHovered={isInfoHovered}
                    className="text-[12.5px] font-semibold leading-[15px] text-white tracking-tight"
                    style={{ fontFamily: "'SF Pro Display', 'Inter', sans-serif" }}
                  />
                  <ScrollableText
                    text={state.track?.artist || "Moodm"}
                    isParentHovered={isInfoHovered}
                    className="mt-[1px] text-[10.5px] font-normal leading-[13px] text-white/65"
                    style={{ fontFamily: "'SF Pro Text', 'Inter', sans-serif" }}
                  />
                </div>
              </div>

              <div
                className="flex items-center gap-1 shrink-0 pl-1"
                style={noDrag}
                onMouseDown={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.stopPropagation();
                    sendAction({ type: "prev" });
                  }}
                  className="flex h-[26px] w-[26px] items-center justify-center rounded-md border-0 bg-transparent text-white/80 hover:text-white active:scale-90 transition cursor-pointer"
                  title="Anterior"
                >
                  <LuRewind size={14} fill="currentColor" strokeWidth={1.6} />
                </button>

                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.stopPropagation();
                    sendAction({ type: "togglePlay" });
                  }}
                  className="flex h-[28px] w-[28px] items-center justify-center rounded-md border-0 bg-transparent text-white hover:scale-110 active:scale-95 transition cursor-pointer"
                  title={isPlaying ? "Pausar" : "Reproducir"}
                >
                  {isPlaying ? (
                    <LuPause size={17} fill="currentColor" strokeWidth={1.6} />
                  ) : (
                    <LuPlay size={17} fill="currentColor" strokeWidth={1.6} className="translate-x-[1px]" />
                  )}
                </button>

                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.stopPropagation();
                    sendAction({ type: "next" });
                  }}
                  className="flex h-[26px] w-[26px] items-center justify-center rounded-md border-0 bg-transparent text-white/80 hover:text-white active:scale-90 transition cursor-pointer"
                  title="Siguiente"
                >
                  <LuFastForward size={14} fill="currentColor" strokeWidth={1.6} />
                </button>

                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.stopPropagation();
                    setMoodomMode(true);
                  }}
                  className="ml-0.5 flex h-[24px] w-[26px] items-center justify-center rounded-[6px] border-0 bg-white/15 text-white/90 hover:bg-white/25 hover:text-white transition cursor-pointer"
                  title="Expandir HUD con Letras estilo Apple Music"
                >
                  <LuMessageSquareQuote size={13} />
                </button>
              </div>
            </div>

            {/* Pure crisp white bottom hairline scrubber */}
            <div className="relative z-[2] h-[2.5px] w-full bg-white/15">
              <div
                style={{
                  height: "100%",
                  width: "100%",
                  background: "#ffffff",
                  transform: `scaleX(${progressRatio})`,
                  transformOrigin: "left center",
                  transition: "transform 140ms linear",
                }}
              />
            </div>
          </>
        )}

        {/* ── MODE B: EXPANDED APPLE MUSIC SPLIT HUD (640 × 276) ── */}
        {moodomMode && (
          <div className="relative z-[2] grid h-full w-full grid-cols-[224px_minmax(0,1fr)] items-center gap-6 px-6 py-4">
            {/* Minimal top-right corner controls (Collapse + Close, identical to reference) */}
            <div
              className="absolute right-3 top-2.5 z-20 flex items-center gap-1.5"
              style={noDrag}
              onMouseDown={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setMoodomMode(false)}
                className="flex h-6 w-6 items-center justify-center rounded-md border-0 bg-transparent text-white/55 hover:bg-white/12 hover:text-white transition cursor-pointer"
                title="Contraer HUD"
              >
                <LuMinimize2 size={12.5} />
              </button>
              <button
                type="button"
                onClick={() => sendAction({ type: "closeOverlay" })}
                className="flex h-6 w-6 items-center justify-center rounded-md border-0 bg-transparent text-white/55 hover:bg-white/12 hover:text-white transition cursor-pointer"
                title="Cerrar HUD (Esc)"
              >
                <LuX size={13.5} />
              </button>
            </div>

            {/* LEFT COLUMN: Centered Square Artwork + Centered Metadata + Inline Scrubber + White Controls */}
            <div className="flex flex-col items-center justify-center w-full">
              <div
                className="group relative h-[132px] w-[132px] shrink-0 overflow-hidden rounded-[9px] bg-black/25 shadow-[0_14px_34px_rgba(0,0,0,0.42)]"
                style={noDrag}
              >
                {coverSrc ? (
                  <img
                    key={coverKey}
                    src={coverSrc}
                    alt={state.track?.title || "Portada"}
                    draggable={false}
                    className="h-full w-full object-cover pointer-events-none select-none"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-[28px] text-white/30">
                    ♪
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => sendAction({ type: "like" })}
                  className={`absolute bottom-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-full border-0 bg-black/50 transition cursor-pointer ${
                    state.isLiked
                      ? "opacity-100 text-[#ff4d73]"
                      : "opacity-0 group-hover:opacity-100 text-white/80 hover:text-white"
                  }`}
                  title={state.isLiked ? "Quitar favorito" : "Favorito"}
                >
                  <LuHeart size={12} fill={state.isLiked ? "currentColor" : "none"} />
                </button>
              </div>

              <div className="mt-2.5 w-full text-center">
                <div
                  className="truncate text-[13px] font-bold leading-[17px] text-white"
                  style={{ fontFamily: "'SF Pro Display', 'Inter', sans-serif" }}
                >
                  {state.track?.title || "Sin reproducción"}
                </div>
                <div
                  className="truncate text-[11px] font-medium leading-[15px] text-white/65"
                  style={{ fontFamily: "'SF Pro Text', 'Inter', sans-serif" }}
                >
                  {state.track?.artist || "Moodm"}
                </div>
              </div>

              {/* Inline Apple Scrubber (1:57  =======---  -2:10) */}
              <div
                className="mt-2.5 grid w-full grid-cols-[auto_1fr_auto] items-center gap-2"
                style={noDrag}
                onMouseDown={(e) => e.stopPropagation()}
              >
                <span className="text-[9.5px] font-medium tabular-nums text-white/55">
                  {formatTimeMs(currentPosMs)}
                </span>
                <div
                  className="relative h-[4px] w-full cursor-pointer overflow-hidden rounded-full bg-white/22"
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                    sendAction({ type: "seek", payload: { positionMs: Math.round(ratio * durationMs) } });
                  }}
                >
                  <div
                    style={{
                      height: "100%",
                      width: "100%",
                      background: "#ffffff",
                      transform: `scaleX(${progressRatio})`,
                      transformOrigin: "left center",
                      transition: "transform 140ms linear",
                    }}
                  />
                </div>
                <span className="text-[9.5px] font-medium tabular-nums text-white/55">
                  -{formatTimeMs(remainingMs)}
                </span>
              </div>

              {/* Apple Transport Row: [Vol]   [⟪  ⏸/▶  ⟫]   [💬] */}
              <div
                className="mt-2 grid w-full grid-cols-[1fr_auto_1fr] items-center"
                style={noDrag}
                onMouseDown={(e) => e.stopPropagation()}
              >
                <div className="justify-self-start flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => sendAction({ type: "focusMainWindow" })}
                    className="flex h-6 w-6 items-center justify-center rounded-md border-0 bg-transparent text-white/60 hover:text-white transition cursor-pointer"
                    title="Abrir ventana principal de Moodm (F)"
                  >
                    <LuVolume2 size={13} />
                  </button>
                </div>

                <div className="justify-self-center flex items-center gap-3.5">
                  <button
                    type="button"
                    onClick={() => sendAction({ type: "prev" })}
                    className="flex h-6 w-6 items-center justify-center rounded-full border-0 bg-transparent text-white/90 hover:text-white hover:scale-110 active:scale-95 transition cursor-pointer"
                    title="Anterior"
                  >
                    <LuRewind size={14} fill="currentColor" strokeWidth={1.6} />
                  </button>
                  <button
                    type="button"
                    onClick={() => sendAction({ type: "togglePlay" })}
                    className="flex h-7 w-7 items-center justify-center rounded-full border-0 bg-transparent text-white hover:scale-110 active:scale-95 transition cursor-pointer"
                    title={isPlaying ? "Pausar" : "Reproducir"}
                  >
                    {isPlaying ? (
                      <LuPause size={18} fill="currentColor" strokeWidth={1.6} />
                    ) : (
                      <LuPlay size={18} fill="currentColor" strokeWidth={1.6} className="translate-x-[1px]" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => sendAction({ type: "next" })}
                    className="flex h-6 w-6 items-center justify-center rounded-full border-0 bg-transparent text-white/90 hover:text-white hover:scale-110 active:scale-95 transition cursor-pointer"
                    title="Siguiente"
                  >
                    <LuFastForward size={14} fill="currentColor" strokeWidth={1.6} />
                  </button>
                </div>

                <div className="justify-self-end">
                  <button
                    type="button"
                    onClick={() => setMoodomMode(false)}
                    className="flex h-[22px] w-[26px] items-center justify-center rounded-[6px] border-0 bg-white/22 text-white hover:bg-white/30 transition cursor-pointer"
                    title="Volver al HUD compacto"
                  >
                    <LuMessageSquareQuote size={12.5} />
                  </button>
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: 5-Line Apple Music Optical-Blur Lyrics Stream */}
            <div
              className="flex h-full flex-col justify-center gap-2.5 overflow-hidden pr-4 text-left"
              style={{
                fontFamily: "'SF Pro Display', 'Inter', -apple-system, sans-serif",
                maskImage: "linear-gradient(to bottom, transparent 0%, black 18%, black 82%, transparent 100%)",
                WebkitMaskImage: "linear-gradient(to bottom, transparent 0%, black 18%, black 82%, transparent 100%)",
              }}
            >
              <div
                className="line-clamp-1 text-[14.5px] font-bold leading-[1.25] text-white/90"
                style={{ opacity: 0.16, filter: reduce ? "none" : "blur(2.1px)" }}
              >
                {prev2Line || "\u00A0"}
              </div>
              <div
                className="line-clamp-2 text-[16px] font-bold leading-[1.25] text-white/90"
                style={{ opacity: 0.3, filter: reduce ? "none" : "blur(1.25px)" }}
              >
                {prevLine || "\u00A0"}
              </div>
              <motion.div
                key={`${state.track?.id}-${computedLineIdx}`}
                initial={reduce ? false : { opacity: 0.65, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                className="line-clamp-2 text-[19.5px] font-bold leading-[1.24] tracking-[-0.02em] text-white"
              >
                {activeSyllables.length > 0 ? (
                  <span className="inline">
                    {activeSyllables.map((syl, idx) => {
                      const leadPos = currentPosMs + 35;
                      const span = Math.max(55, syl.endMs - syl.timeMs);
                      const prog = reduce
                        ? leadPos >= syl.timeMs ? 1 : 0.42
                        : Math.max(0, Math.min(1, (leadPos - syl.timeMs) / span));
                      const opacity = 0.42 + prog * 0.58;
                      return (
                        <span
                          key={`${activeLineObj?.timeMs ?? 0}-${idx}`}
                          style={{
                            display: "inline-block",
                            whiteSpace: "pre-wrap",
                            color: "#ffffff",
                            opacity,
                            transition: "opacity 90ms linear",
                          }}
                        >
                          {syl.text}
                        </span>
                      );
                    })}
                  </span>
                ) : (
                  currentLine
                )}
              </motion.div>
              <div
                className="line-clamp-2 text-[16px] font-bold leading-[1.25] text-white/90"
                style={{ opacity: 0.3, filter: reduce ? "none" : "blur(1.25px)" }}
              >
                {nextLine || "\u00A0"}
              </div>
              <div
                className="line-clamp-1 text-[14.5px] font-bold leading-[1.25] text-white/90"
                style={{ opacity: 0.16, filter: reduce ? "none" : "blur(2.1px)" }}
              >
                {next2Line || "\u00A0"}
              </div>
            </div>
          </div>
        )}
      </motion.div>
    </div>
  );
}

export default OriginalOverlayPlayer;
