import { useEffect, useState, useRef, useCallback } from "react";
import { motion } from "framer-motion";
import {
  LuEllipsis,
  LuHeart,
  LuMinus,
  LuMoon,
  LuMusic,
  LuPause,
  LuPlay,
  LuRepeat,
  LuShuffle,
  LuSkipBack,
  LuSkipForward,
  LuSun,
  LuX,
} from "react-icons/lu";
import type {
  OverlayAction,
  OverlayStatePayload,
  OverlayWidgetStyle,
  OverlayWidgetTheme,
} from "../contracts";

const WIDGET_STYLE_ORDER: OverlayWidgetStyle[] = [
  "window-mini",
  "window-expanded",
  "capsule-base",
  "capsule-mini",
  "capsule-wave",
  "capsule-controls",
];

const OVERLAY_CARD_TRANSITION = {
  duration: 0.14,
  ease: [0.16, 1, 0.3, 1],
} as const;

function formatTimeMs(ms: number): string {
  const safe = Math.max(0, Math.floor((ms || 0) / 1000));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function toRgbCss(raw?: string, fallback = "179 197 185"): string {
  if (!raw) return `rgb(${fallback})`;
  const trimmed = raw.trim();
  if (trimmed.startsWith("#") || trimmed.startsWith("rgb")) return trimmed;
  return `rgb(${trimmed})`;
}

function toRgbAlpha(raw: string | undefined, alpha: number, fallback = "179 197 185"): string {
  if (!raw) return `rgb(${fallback} / ${alpha})`;
  const trimmed = raw.trim();
  if (trimmed.startsWith("#") || trimmed.startsWith("rgb")) return trimmed;
  return `rgb(${trimmed} / ${alpha})`;
}

function MoodmLogoMark({ color }: { color: string }) {
  return (
    <span className="inline-flex items-center gap-[6px]">
      <svg width="16" height="14" viewBox="0 0 18 16" fill="none" aria-hidden="true">
        <rect x="1" y="6" width="2" height="4" rx="1" fill={color} opacity="0.7" />
        <rect x="4.5" y="3" width="2" height="10" rx="1" fill={color} />
        <rect x="8" y="1" width="2" height="14" rx="1" fill={color} />
        <rect x="11.5" y="4" width="2" height="8" rx="1" fill={color} />
        <rect x="15" y="6.5" width="2" height="3" rx="1" fill={color} opacity="0.7" />
      </svg>
      <span style={{ fontWeight: 700, fontSize: 12.5, letterSpacing: "-0.02em", color }}>
        moodm
      </span>
    </span>
  );
}

export function OverlayPlayer() {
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

  const [isVisible, setIsVisible] = useState(true);
  const [widgetStyle, setWidgetStyle] = useState<OverlayWidgetStyle>(() => {
    try {
      const saved = localStorage.getItem("moodm_widget_style_v15") as OverlayWidgetStyle | null;
      if (saved && WIDGET_STYLE_ORDER.includes(saved)) return saved;
    } catch {}
    return "window-mini";
  });
  const [widgetTheme, setWidgetTheme] = useState<OverlayWidgetTheme>(() => {
    try {
      const saved = localStorage.getItem("moodm_widget_theme_v15");
      if (saved === "light" || saved === "dark") return saved;
    } catch {}
    return "dark";
  });

  const anchorPosRef = useRef(state.positionMs);
  const anchorTimeRef = useRef(performance.now());
  const [interpolatedPosMs, setInterpolatedPosMs] = useState(state.positionMs);
  const lastTrackIdRef = useRef<string | null>(null);
  const posRef = useRef(0);
  const durationRef = useRef(1);
  const styleRef = useRef(widgetStyle);
  const themeRef = useRef(widgetTheme);

  styleRef.current = widgetStyle;
  themeRef.current = widgetTheme;

  const persistStyle = useCallback((next: OverlayWidgetStyle) => {
    setWidgetStyle(next);
    try {
      localStorage.setItem("moodm_widget_style_v15", next);
    } catch {}
    window.oceanElectron?.updateOverlaySettings?.({ widgetStyle: next } as any);
  }, []);

  const persistTheme = useCallback((next: OverlayWidgetTheme) => {
    setWidgetTheme(next);
    try {
      localStorage.setItem("moodm_widget_theme_v15", next);
    } catch {}
    window.oceanElectron?.updateOverlaySettings?.({ widgetTheme: next } as any);
  }, []);

  const cycleWidgetStyle = useCallback(() => {
    const idx = WIDGET_STYLE_ORDER.indexOf(styleRef.current);
    const next = WIDGET_STYLE_ORDER[(idx + 1) % WIDGET_STYLE_ORDER.length];
    persistStyle(next);
  }, [persistStyle]);

  const toggleWidgetTheme = useCallback(() => {
    persistTheme(themeRef.current === "dark" ? "light" : "dark");
  }, [persistTheme]);

  useEffect(() => {
    window.oceanElectron?.getOverlayInitialState?.().then((initial) => {
      if (initial) {
        anchorPosRef.current = initial.positionMs;
        anchorTimeRef.current = performance.now();
        setInterpolatedPosMs(initial.positionMs);
        setState(initial);
      }
    });

    const unsubs: (() => void)[] = [];
    if (window.oceanElectron?.onOverlayState) {
      unsubs.push(
        window.oceanElectron.onOverlayState((newState) => {
          setState(newState);
        })
      );
    }
    if (window.oceanElectron?.onOverlayVisibility) {
      unsubs.push(
        window.oceanElectron.onOverlayVisibility((visible) => {
          setIsVisible(visible);
        })
      );
    }
    if ((window.oceanElectron as any)?.onOverlaySettingsChanged) {
      unsubs.push(
        (window.oceanElectron as any).onOverlaySettingsChanged((settings: any) => {
          if (settings?.widgetStyle && WIDGET_STYLE_ORDER.includes(settings.widgetStyle)) {
            setWidgetStyle(settings.widgetStyle);
          }
          if (settings?.widgetTheme === "dark" || settings?.widgetTheme === "light") {
            setWidgetTheme(settings.widgetTheme);
          }
        })
      );
    }

    const onStorage = (e: StorageEvent) => {
      if (e.key === "moodm_widget_style_v15" && e.newValue && WIDGET_STYLE_ORDER.includes(e.newValue as OverlayWidgetStyle)) {
        setWidgetStyle(e.newValue as OverlayWidgetStyle);
      }
      if (e.key === "moodm_widget_theme_v15" && (e.newValue === "dark" || e.newValue === "light")) {
        setWidgetTheme(e.newValue);
      }
    };
    window.addEventListener("storage", onStorage);

    return () => {
      window.removeEventListener("storage", onStorage);
      unsubs.forEach((fn) => fn());
    };
  }, []);

  const sendAction = useCallback((action: OverlayAction) => {
    window.oceanElectron?.sendOverlayAction?.(action);
  }, []);

  const isPlaying = state.status === "playing";
  const durationMs = Math.max(1, state.durationMs || state.track?.durationMs || 1);
  durationRef.current = durationMs;

  useEffect(() => {
    if (state.track?.id !== lastTrackIdRef.current) {
      lastTrackIdRef.current = state.track?.id ?? null;
      setInterpolatedPosMs(state.positionMs);
      anchorPosRef.current = state.positionMs;
      anchorTimeRef.current = performance.now();
      return;
    }

    if (state.status === "paused") {
      const pos = state.positionMs > 0 ? state.positionMs : posRef.current;
      setInterpolatedPosMs(pos);
      anchorPosRef.current = pos;
      anchorTimeRef.current = performance.now();
      return;
    }

    if (state.positionMs > 0 || posRef.current === 0) {
      setInterpolatedPosMs(state.positionMs);
      anchorPosRef.current = state.positionMs;
      anchorTimeRef.current = performance.now();
    }
  }, [state.positionMs, state.status, state.track?.id]);

  useEffect(() => {
    if (!isPlaying) return;
    let animId = 0;
    let lastPaint = 0;

    const step = (ts: number) => {
      if (!document.hidden && ts - lastPaint >= 120) {
        lastPaint = ts;
        const elapsed = performance.now() - anchorTimeRef.current;
        const current = Math.min(durationRef.current, anchorPosRef.current + elapsed);
        setInterpolatedPosMs(current);
      }
      animId = requestAnimationFrame(step);
    };
    animId = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(animId);
      const elapsed = performance.now() - anchorTimeRef.current;
      anchorPosRef.current = Math.min(durationRef.current, anchorPosRef.current + elapsed);
      anchorTimeRef.current = performance.now();
    };
  }, [isPlaying]);

  const currentPosMs = interpolatedPosMs;
  posRef.current = currentPosMs;
  const progressPct = Math.min(100, Math.max(0, (currentPosMs / durationMs) * 100));

  // Stable keyboard command shortcuts for the floating widget (zero 60Hz re-registration)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      const code = e.code;
      const key = e.key.toLowerCase();

      if (code === "Space" || key === " ") {
        e.preventDefault();
        sendAction({ type: "togglePlay" });
      } else if (code === "ArrowUp") {
        e.preventDefault();
        sendAction({ type: "volumeUp" });
      } else if (code === "ArrowDown") {
        e.preventDefault();
        sendAction({ type: "volumeDown" });
      } else if (code === "ArrowLeft") {
        e.preventDefault();
        sendAction({ type: "seek", payload: { positionMs: Math.max(0, posRef.current - 5000) } });
      } else if (code === "ArrowRight") {
        e.preventDefault();
        sendAction({ type: "seek", payload: { positionMs: Math.min(durationRef.current, posRef.current + 5000) } });
      } else if (code === "KeyJ" || code === "BracketLeft" || key === "j" || key === "[") {
        e.preventDefault();
        sendAction({ type: "prev" });
      } else if (code === "KeyK" || code === "BracketRight" || key === "k" || key === "]") {
        e.preventDefault();
        sendAction({ type: "next" });
      } else if (code === "KeyL" || key === "l") {
        e.preventDefault();
        sendAction({ type: "like" });
      } else if (code === "KeyS" || key === "s") {
        e.preventDefault();
        sendAction({ type: "toggleShuffle" });
      } else if (code === "KeyR" || key === "r") {
        e.preventDefault();
        sendAction({ type: "toggleRepeat" });
      } else if (code === "KeyE" || key === "e") {
        e.preventDefault();
        persistStyle(styleRef.current === "window-expanded" ? "window-mini" : "window-expanded");
      } else if (code === "KeyV" || key === "v") {
        e.preventDefault();
        cycleWidgetStyle();
      } else if (code === "KeyT" || key === "t") {
        e.preventDefault();
        toggleWidgetTheme();
      } else if (code === "KeyF" || key === "f") {
        e.preventDefault();
        sendAction({ type: "focusMainWindow" });
      } else if (code === "Escape") {
        e.preventDefault();
        sendAction({ type: "closeOverlay" });
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [sendAction, persistStyle, cycleWidgetStyle, toggleWidgetTheme]);

  const coverSrc = state.track?.coverUrl || state.track?.cover || "";
  const trackTitle = state.track?.title || "Moodm";
  const trackArtist = state.track?.artist || "Reproduce música";

  const isLight = widgetTheme === "light";
  const accentPrimary = toRgbCss(state.accentPrimary, "179 197 185");
  const accentSecondary = toRgbCss(state.accentSecondary, "139 165 190");
  const accentGlow = toRgbAlpha(state.accentPrimary, 0.55, "179 197 185");

  const progressGradient = `linear-gradient(90deg, ${accentSecondary} 0%, ${accentPrimary} 100%)`;

  const surfaceBg = isLight
    ? "rgba(248, 249, 251, 0.96)"
    : "linear-gradient(165deg, rgba(36, 37, 42, 0.96) 0%, rgba(22, 23, 27, 0.98) 100%)";
  const surfaceBorder = isLight ? "1.5px solid rgba(17, 18, 22, 0.22)" : "1px solid rgba(255, 255, 255, 0.14)";
  const textPrimary = isLight ? "#111216" : "#f5f7fa";
  const textSecondary = isLight ? "rgba(17, 18, 22, 0.62)" : "rgba(245, 247, 250, 0.62)";
  const playCircleBg = isLight ? "#17181c" : "#f1f3f5";
  const playCircleFg = isLight ? "#ffffff" : "#121316";
  const iconMuted = isLight ? "rgba(17, 18, 22, 0.78)" : "rgba(245, 247, 250, 0.82)";
  const trackRailBg = isLight ? "rgba(17, 18, 22, 0.12)" : "rgba(255, 255, 255, 0.15)";
  const dividerColor = isLight ? "rgba(17, 18, 22, 0.1)" : "rgba(255, 255, 255, 0.08)";

  const noDrag = { WebkitAppRegion: "no-drag" } as React.CSSProperties;

  const renderProgressRail = (height = 3, interactive = false) => (
    <div
      style={{
        position: "relative",
        width: "100%",
        height,
        borderRadius: 999,
        background: trackRailBg,
        overflow: interactive ? "visible" : "hidden",
        cursor: interactive ? "pointer" : "default",
        ...(interactive ? noDrag : {}),
      }}
      onClick={
        interactive
          ? (e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              sendAction({ type: "seek", payload: { positionMs: Math.round(ratio * durationMs) } });
            }
          : undefined
      }
    >
      <div
        style={{
          height: "100%",
          width: `${progressPct}%`,
          borderRadius: 999,
          background: progressGradient,
          boxShadow: `0 0 10px ${accentGlow}`,
          transition: "width 140ms linear",
          position: "relative",
        }}
      >
        {interactive && (
          <span
            style={{
              position: "absolute",
              right: -5,
              top: "50%",
              transform: "translateY(-50%)",
              width: 11,
              height: 11,
              borderRadius: "50%",
              background: accentPrimary,
              border: `2px solid ${isLight ? "#111216" : "#ffffff"}`,
              boxShadow: `0 0 10px ${accentGlow}`,
            }}
          />
        )}
      </div>
    </div>
  );

  const renderCover = (size: number, radius = 10) => (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        overflow: "hidden",
        flexShrink: 0,
        background: isLight ? "rgba(17,18,22,0.08)" : "rgba(255,255,255,0.08)",
        border: `1px solid ${dividerColor}`,
        display: "grid",
        placeItems: "center",
      }}
    >
      {coverSrc ? (
        <img
          src={coverSrc}
          alt={trackTitle}
          draggable={false}
          style={{ width: "100%", height: "100%", objectFit: "cover", pointerEvents: "none" }}
        />
      ) : (
        <LuMusic size={Math.round(size * 0.42)} color={textSecondary} />
      )}
    </div>
  );

  const isCapsule = widgetStyle.startsWith("capsule-");

  return (
    <div
      className="flex h-screen w-screen select-none items-center justify-center bg-transparent antialiased overflow-hidden font-sans p-1 m-0"
      style={{ WebkitAppRegion: "drag" } as React.CSSProperties}
    >
      <motion.div
        initial={false}
        animate={{ opacity: isVisible ? 1 : 0, scale: isVisible ? 1 : 0.96 }}
        transition={OVERLAY_CARD_TRANSITION}
        style={{
          width: "100%",
          height: "100%",
          background: surfaceBg,
          border: surfaceBorder,
          borderRadius: isCapsule ? 999 : 16,
          color: textPrimary,
          position: "relative",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          boxShadow: isLight
            ? "0 10px 28px rgba(0,0,0,0.14)"
            : "0 16px 38px rgba(0,0,0,0.52)",
        }}
      >
        {/* ─── STYLE 1: CAPSULE BASE (Image 1 Left) ─── */}
        {widgetStyle === "capsule-base" && (
          <div className="flex flex-1 items-center gap-3 px-3.5" style={{ minHeight: 0 }}>
            {renderCover(38, 10)}
            <div className="min-w-0 flex-1 leading-tight">
              <div className="truncate font-bold text-[13.5px]" style={{ color: textPrimary }}>
                {trackTitle}
              </div>
              <div className="truncate text-[11.5px]" style={{ color: textSecondary }}>
                {trackArtist}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0" style={noDrag}>
              <button
                type="button"
                aria-label="Cambiar estilo de widget (V)"
                title="Cambiar estilo (V)"
                onClick={cycleWidgetStyle}
                className="p-1 cursor-pointer bg-transparent border-0"
                style={{ color: iconMuted }}
              >
                <LuMusic size={15} />
              </button>
              <button
                type="button"
                aria-label="Favorito (L)"
                title="Favorito (L)"
                onClick={() => sendAction({ type: "like" })}
                className="p-1 cursor-pointer bg-transparent border-0"
                style={{ color: state.isLiked ? accentPrimary : iconMuted }}
              >
                <LuHeart size={15} fill={state.isLiked ? "currentColor" : "none"} />
              </button>
              <button
                type="button"
                aria-label="Anterior (J)"
                onClick={() => sendAction({ type: "prev" })}
                className="p-1 cursor-pointer bg-transparent border-0"
                style={{ color: iconMuted }}
              >
                <LuSkipBack size={16} />
              </button>
              <button
                type="button"
                aria-label={isPlaying ? "Pausar (Espacio)" : "Reproducir (Espacio)"}
                onClick={() => sendAction({ type: "togglePlay" })}
                className="flex h-8 w-8 items-center justify-center rounded-full border-0 cursor-pointer"
                style={{ background: playCircleBg, color: playCircleFg }}
              >
                {isPlaying ? <LuPause size={15} /> : <LuPlay size={15} style={{ marginLeft: 1 }} />}
              </button>
              <button
                type="button"
                aria-label="Siguiente (K)"
                onClick={() => sendAction({ type: "next" })}
                className="p-1 cursor-pointer bg-transparent border-0"
                style={{ color: iconMuted }}
              >
                <LuSkipForward size={16} />
              </button>
            </div>
          </div>
        )}

        {/* ─── STYLE 2: CAPSULE MINI (Image 1 Middle-Left) ─── */}
        {widgetStyle === "capsule-mini" && (
          <div className="flex flex-1 items-center gap-2.5 px-3" style={{ minHeight: 0 }}>
            {renderCover(34, 9)}
            <div className="min-w-0 flex-1 leading-tight">
              <div className="truncate font-bold text-[12.5px]" style={{ color: textPrimary }}>
                {trackTitle}
              </div>
              <div className="truncate text-[11px]" style={{ color: textSecondary }}>
                {trackArtist}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0" style={noDrag}>
              <button
                type="button"
                aria-label={isPlaying ? "Pausar" : "Reproducir"}
                onClick={() => sendAction({ type: "togglePlay" })}
                className="flex h-7 w-7 items-center justify-center rounded-full border-0 cursor-pointer"
                style={{ background: playCircleBg, color: playCircleFg }}
              >
                {isPlaying ? <LuPause size={13} /> : <LuPlay size={13} style={{ marginLeft: 1 }} />}
              </button>
              <button
                type="button"
                aria-label="Siguiente"
                onClick={() => sendAction({ type: "next" })}
                className="p-1 cursor-pointer bg-transparent border-0"
                style={{ color: iconMuted }}
              >
                <LuSkipForward size={15} />
              </button>
            </div>
          </div>
        )}

        {/* ─── STYLE 3: CAPSULE WAVE (Image 1 Middle-Right) ─── */}
        {widgetStyle === "capsule-wave" && (
          <div className="flex flex-1 items-center justify-between gap-3 px-4" style={{ minHeight: 0 }}>
            <div className="flex items-center gap-[3px] h-7" aria-hidden="true">
              {[0.35, 0.55, 0.9, 0.5, 1, 0.65, 0.85, 0.45, 0.72, 0.4, 0.6, 0.3].map((h, i) => (
                <span
                  key={i}
                  style={{
                    width: 2.5,
                    height: `${Math.round((isPlaying ? h : h * 0.45) * 24)}px`,
                    borderRadius: 99,
                    background: i % 3 === 1 ? accentPrimary : textPrimary,
                    opacity: isPlaying ? 0.92 : 0.45,
                    transition: "height 0.28s ease",
                  }}
                />
              ))}
            </div>
            <div className="flex items-center gap-2 shrink-0" style={noDrag}>
              <button
                type="button"
                aria-label={isPlaying ? "Pausar" : "Reproducir"}
                onClick={() => sendAction({ type: "togglePlay" })}
                className="flex h-8 w-8 items-center justify-center rounded-full border-0 cursor-pointer"
                style={{ background: playCircleBg, color: playCircleFg }}
              >
                {isPlaying ? <LuPause size={14} /> : <LuPlay size={14} style={{ marginLeft: 1 }} />}
              </button>
              <button
                type="button"
                aria-label="Siguiente"
                onClick={() => sendAction({ type: "next" })}
                className="p-1 cursor-pointer bg-transparent border-0"
                style={{ color: iconMuted }}
              >
                <LuSkipForward size={15} />
              </button>
            </div>
          </div>
        )}

        {/* ─── STYLE 4: CAPSULE CONTROLS (Image 1 Right) ─── */}
        {widgetStyle === "capsule-controls" && (
          <div className="flex flex-1 items-center justify-evenly px-4" style={noDrag}>
            <button
              type="button"
              aria-label="Aleatorio (S)"
              onClick={() => sendAction({ type: "toggleShuffle" })}
              className="p-1 cursor-pointer bg-transparent border-0"
              style={{ color: state.shuffle ? accentPrimary : iconMuted }}
            >
              <LuShuffle size={15} />
            </button>
            <button
              type="button"
              aria-label="Anterior (J)"
              onClick={() => sendAction({ type: "prev" })}
              className="p-1 cursor-pointer bg-transparent border-0"
              style={{ color: iconMuted }}
            >
              <LuSkipBack size={16} />
            </button>
            <button
              type="button"
              aria-label={isPlaying ? "Pausar (Espacio)" : "Reproducir (Espacio)"}
              onClick={() => sendAction({ type: "togglePlay" })}
              className="flex h-8 w-8 items-center justify-center rounded-full border-0 cursor-pointer"
              style={{ background: playCircleBg, color: playCircleFg }}
            >
              {isPlaying ? <LuPause size={15} /> : <LuPlay size={15} style={{ marginLeft: 1 }} />}
            </button>
            <button
              type="button"
              aria-label="Siguiente (K)"
              onClick={() => sendAction({ type: "next" })}
              className="p-1 cursor-pointer bg-transparent border-0"
              style={{ color: iconMuted }}
            >
              <LuSkipForward size={16} />
            </button>
            <button
              type="button"
              aria-label="Repetir (R)"
              onClick={() => sendAction({ type: "toggleRepeat" })}
              className="p-1 cursor-pointer bg-transparent border-0"
              style={{ color: state.repeat && state.repeat !== "off" ? accentPrimary : iconMuted }}
            >
              <LuRepeat size={15} />
            </button>
          </div>
        )}

        {/* ─── STYLE 5: WINDOW MINI (Image 2 Left) ─── */}
        {widgetStyle === "window-mini" && (
          <>
            <div
              className="flex items-center justify-between px-3.5 py-2"
              style={{ borderBottom: `1px solid ${dividerColor}` }}
            >
              <MoodmLogoMark color={textPrimary} />
              <div className="flex items-center gap-2" style={noDrag}>
                <button
                  type="button"
                  title="Alternar Claro / Oscuro (T)"
                  aria-label="Alternar tema Claro u Oscuro"
                  onClick={toggleWidgetTheme}
                  className="p-0.5 cursor-pointer bg-transparent border-0"
                  style={{ color: textSecondary }}
                >
                  {isLight ? <LuMoon size={13} /> : <LuSun size={13} />}
                </button>
                <button
                  type="button"
                  title="Cambiar estilo de widget (V)"
                  aria-label="Cambiar estilo de widget"
                  onClick={cycleWidgetStyle}
                  className="p-0.5 cursor-pointer bg-transparent border-0"
                  style={{ color: textSecondary }}
                >
                  <LuEllipsis size={14} />
                </button>
                <button
                  type="button"
                  title="Expandir reproductor (E)"
                  aria-label="Expandir reproductor"
                  onClick={() => persistStyle("window-expanded")}
                  className="p-0.5 cursor-pointer bg-transparent border-0"
                  style={{ color: textSecondary }}
                >
                  <LuMinus size={14} />
                </button>
                <button
                  type="button"
                  title="Cerrar widget (Esc)"
                  aria-label="Cerrar widget"
                  onClick={() => sendAction({ type: "closeOverlay" })}
                  className="p-0.5 cursor-pointer bg-transparent border-0"
                  style={{ color: textSecondary }}
                >
                  <LuX size={14} />
                </button>
              </div>
            </div>

            <div className="flex flex-1 items-center gap-3 px-3.5 py-2" style={{ minHeight: 0 }}>
              {renderCover(44, 10)}
              <div className="min-w-0 flex-1 leading-snug">
                <div className="truncate font-bold text-[14px]" style={{ color: textPrimary }}>
                  {trackTitle}
                </div>
                <div className="truncate text-[12px]" style={{ color: textSecondary }}>
                  {trackArtist}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0" style={noDrag}>
                <button
                  type="button"
                  aria-label="Favorito (L)"
                  onClick={() => sendAction({ type: "like" })}
                  className="p-1 cursor-pointer bg-transparent border-0"
                  style={{ color: state.isLiked ? accentPrimary : iconMuted }}
                >
                  <LuHeart size={16} fill={state.isLiked ? "currentColor" : "none"} />
                </button>
                <button
                  type="button"
                  aria-label="Anterior (J)"
                  onClick={() => sendAction({ type: "prev" })}
                  className="p-1 cursor-pointer bg-transparent border-0"
                  style={{ color: iconMuted }}
                >
                  <LuSkipBack size={17} />
                </button>
                <button
                  type="button"
                  aria-label={isPlaying ? "Pausar (Espacio)" : "Reproducir (Espacio)"}
                  onClick={() => sendAction({ type: "togglePlay" })}
                  className="flex h-9 w-9 items-center justify-center rounded-full border-0 cursor-pointer"
                  style={{ background: playCircleBg, color: playCircleFg }}
                >
                  {isPlaying ? <LuPause size={16} /> : <LuPlay size={16} style={{ marginLeft: 1 }} />}
                </button>
                <button
                  type="button"
                  aria-label="Siguiente (K)"
                  onClick={() => sendAction({ type: "next" })}
                  className="p-1 cursor-pointer bg-transparent border-0"
                  style={{ color: iconMuted }}
                >
                  <LuSkipForward size={17} />
                </button>
              </div>
            </div>

            <div className="px-3.5 pb-2">{renderProgressRail(3.5, true)}</div>
          </>
        )}

        {/* ─── STYLE 6: WINDOW EXPANDED (Image 2 Right) ─── */}
        {widgetStyle === "window-expanded" && (
          <>
            <div
              className="flex items-center justify-between px-4 py-2.5"
              style={{ borderBottom: `1px solid ${dividerColor}` }}
            >
              <MoodmLogoMark color={textPrimary} />
              <div className="flex items-center gap-2.5" style={noDrag}>
                <button
                  type="button"
                  title="Alternar Claro / Oscuro (T)"
                  aria-label="Alternar tema Claro u Oscuro"
                  onClick={toggleWidgetTheme}
                  className="p-0.5 cursor-pointer bg-transparent border-0"
                  style={{ color: textSecondary }}
                >
                  {isLight ? <LuMoon size={14} /> : <LuSun size={14} />}
                </button>
                <button
                  type="button"
                  title="Cambiar estilo de widget (V)"
                  aria-label="Cambiar estilo de widget"
                  onClick={cycleWidgetStyle}
                  className="p-0.5 cursor-pointer bg-transparent border-0"
                  style={{ color: textSecondary }}
                >
                  <LuEllipsis size={15} />
                </button>
                <button
                  type="button"
                  title="Contraer a Reproductor Mini (E)"
                  aria-label="Contraer a Reproductor Mini"
                  onClick={() => persistStyle("window-mini")}
                  className="p-0.5 cursor-pointer bg-transparent border-0"
                  style={{ color: textSecondary }}
                >
                  <LuMinus size={15} />
                </button>
                <button
                  type="button"
                  title="Cerrar widget (Esc)"
                  aria-label="Cerrar widget"
                  onClick={() => sendAction({ type: "closeOverlay" })}
                  className="p-0.5 cursor-pointer bg-transparent border-0"
                  style={{ color: textSecondary }}
                >
                  <LuX size={15} />
                </button>
              </div>
            </div>

            <div className="flex flex-1 items-center gap-4 px-4 py-3" style={{ minHeight: 0 }}>
              {renderCover(68, 13)}
              <div className="min-w-0 flex-1 flex flex-col gap-1.5">
                <div className="truncate font-bold text-[15.5px]" style={{ color: textPrimary }}>
                  {trackTitle}
                </div>
                <div className="truncate text-[12.5px]" style={{ color: textSecondary }}>
                  {trackArtist}
                </div>
                <div className="mt-1.5">{renderProgressRail(4.5, true)}</div>
                <div
                  className="flex items-center justify-between text-[11px] tabular-nums"
                  style={{ color: textSecondary }}
                >
                  <span>{formatTimeMs(currentPosMs)}</span>
                  <span>{formatTimeMs(durationMs)}</span>
                </div>
              </div>
            </div>

            <div
              className="flex items-center justify-around px-6 py-2.5"
              style={{ borderTop: `1px solid ${dividerColor}`, ...noDrag }}
            >
              <button
                type="button"
                aria-label="Aleatorio (S)"
                onClick={() => sendAction({ type: "toggleShuffle" })}
                className="p-1.5 cursor-pointer bg-transparent border-0"
                style={{ color: state.shuffle ? accentPrimary : iconMuted }}
              >
                <LuShuffle size={16} />
              </button>
              <button
                type="button"
                aria-label="Anterior (J)"
                onClick={() => sendAction({ type: "prev" })}
                className="p-1.5 cursor-pointer bg-transparent border-0"
                style={{ color: iconMuted }}
              >
                <LuSkipBack size={18} />
              </button>
              <button
                type="button"
                aria-label={isPlaying ? "Pausar (Espacio)" : "Reproducir (Espacio)"}
                onClick={() => sendAction({ type: "togglePlay" })}
                className="flex h-10 w-10 items-center justify-center rounded-full border-0 cursor-pointer"
                style={{ background: playCircleBg, color: playCircleFg }}
              >
                {isPlaying ? <LuPause size={18} /> : <LuPlay size={18} style={{ marginLeft: 1 }} />}
              </button>
              <button
                type="button"
                aria-label="Siguiente (K)"
                onClick={() => sendAction({ type: "next" })}
                className="p-1.5 cursor-pointer bg-transparent border-0"
                style={{ color: iconMuted }}
              >
                <LuSkipForward size={18} />
              </button>
              <button
                type="button"
                aria-label="Repetir (R)"
                onClick={() => sendAction({ type: "toggleRepeat" })}
                className="p-1.5 cursor-pointer bg-transparent border-0"
                style={{ color: state.repeat && state.repeat !== "off" ? accentPrimary : iconMuted }}
              >
                <LuRepeat size={16} />
              </button>
              <button
                type="button"
                aria-label="Favorito (L)"
                onClick={() => sendAction({ type: "like" })}
                className="p-1.5 cursor-pointer bg-transparent border-0"
                style={{ color: state.isLiked ? accentPrimary : iconMuted }}
              >
                <LuHeart size={16} fill={state.isLiked ? "currentColor" : "none"} />
              </button>
            </div>
          </>
        )}

        {/* Album-colored bottom progress bar for all Capsule Pill styles */}
        {isCapsule && (
          <div style={{ padding: "0 18px 4px" }}>{renderProgressRail(3, true)}</div>
        )}
      </motion.div>
    </div>
  );
}
