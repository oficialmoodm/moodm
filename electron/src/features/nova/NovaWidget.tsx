import { NovaPill } from "./NovaPill";
import { NOVA_WIDTHS } from "./contracts";
import { useEffect, useState, useRef, useCallback, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  LuPlay,
  LuPause,
  LuSkipBack,
  LuSkipForward,
  LuShuffle,
  LuRepeat,
  LuExternalLink,
  LuVolume2,
  LuVolumeX,
  LuMusic2,
  LuChevronUp,
  LuChevronDown,
  LuAudioLines,
  LuListMusic,
  LuHistory,
  LuLanguages,
  LuSparkles,
} from "react-icons/lu";
import { HeartFill, HeartLine } from "@mingcute/react";
import { useDisableButtonFocus } from "@/features/navigation/hooks/useDisableButtonFocus";
import { translationLanguages } from "@/features/lyrics/translations";
import type {
  NovaAction,
  NovaStatePayload,
  NovaSettings,
  NovaTheme,
} from "./contracts";

function formatTime(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "0:00";
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

const THEME_STYLES: Record<
  NovaTheme,
  {
    bg: string;
    cardBg: string;
    subBg: string;
    border: string;
    textPrimary: string;
    textSecondary: string;
    textTertiary: string;
    accentBtn: string;
    accentIcon: string;
    activeLyric: string;
    tabActiveBg: string;
    tabActiveText: string;
  }
> = {
  obsidian: {
    bg: "#0a0c12",
    cardBg: "#10131b",
    subBg: "#07090d",
    border: "#232836",
    textPrimary: "#ffffff",
    textSecondary: "rgba(255, 255, 255, 0.72)",
    textTertiary: "rgba(255, 255, 255, 0.45)",
    accentBtn: "#ffffff",
    accentIcon: "#0a0c12",
    activeLyric: "#ffffff",
    tabActiveBg: "#ffffff",
    tabActiveText: "#0a0c12",
  },
  "pure-black": {
    bg: "#040507",
    cardBg: "#0c0d11",
    subBg: "#020305",
    border: "#22242b",
    textPrimary: "#ffffff",
    textSecondary: "rgba(255, 255, 255, 0.74)",
    textTertiary: "rgba(255, 255, 255, 0.44)",
    accentBtn: "#ffffff",
    accentIcon: "#000000",
    activeLyric: "#ffffff",
    tabActiveBg: "#ffffff",
    tabActiveText: "#000000",
  },
  graphite: {
    bg: "#151820",
    cardBg: "#1c202a",
    subBg: "#101218",
    border: "#2d3240",
    textPrimary: "#f4f5f8",
    textSecondary: "rgba(244, 245, 248, 0.72)",
    textTertiary: "rgba(244, 245, 248, 0.44)",
    accentBtn: "#f4f5f8",
    accentIcon: "#151820",
    activeLyric: "#ffffff",
    tabActiveBg: "#f4f5f8",
    tabActiveText: "#151820",
  },
  titanium: {
    bg: "#111622",
    cardBg: "#171d2c",
    subBg: "#0c1018",
    border: "#293347",
    textPrimary: "#edf2f7",
    textSecondary: "rgba(237, 242, 247, 0.72)",
    textTertiary: "rgba(237, 242, 247, 0.44)",
    accentBtn: "#edf2f7",
    accentIcon: "#111622",
    activeLyric: "#ffffff",
    tabActiveBg: "#edf2f7",
    tabActiveText: "#111622",
  },
  frost: {
    bg: "#eef1f6",
    cardBg: "#ffffff",
    subBg: "#e4e8f0",
    border: "#cbd2df",
    textPrimary: "#0f141c",
    textSecondary: "#3e4756",
    textTertiary: "#768091",
    accentBtn: "#0f141c",
    accentIcon: "#ffffff",
    activeLyric: "#0f141c",
    tabActiveBg: "#0f141c",
    tabActiveText: "#ffffff",
  },
};

export function NovaWidget() {
  useDisableButtonFocus();

  const [settings, setSettings] = useState<NovaSettings>({
    enabled: true,
    position: "before-apps",
    size: "standard",
    theme: "obsidian",
    solidBackground: true,
    shortcut: "Control+Shift+N",
    autoShowOnPlay: true,
    alwaysOnTop: true,
    offsetX: 0,
    betweenSlot: 1,
  });

  const [state, setState] = useState<NovaStatePayload>({
    status: "idle",
    track: null,
    positionMs: 0,
    durationMs: 0,
    volume: 1,
    volumeControllable: true,
    volumeTarget: "Moodm",
    accentPrimary: "92 128 210",
    accentSecondary: "22 28 46",
    translationEnabled: false,
    translationSource: "auto",
    translationTarget: "es",
    showPronunciation: false,
    isLiked: false,
    lyricsLines: [],
    plainLyrics: undefined,
    activeLineIndex: null,
    queue: [],
    history: [],
    currentIndex: 0,
    shuffle: false,
    repeat: "off",
  });

  const [isExpanded, setIsExpanded] = useState<boolean>(false);
  const [rightPanelTab, setRightPanelTab] = useState<"cola" | "historial">("cola");
  const [lyricsLangMenuOpen, setLyricsLangMenuOpen] = useState(false);

  const anchorPosRef = useRef(state.positionMs);
  const anchorTimeRef = useRef(performance.now());
  const [interpolatedPosMs, setInterpolatedPosMs] = useState(state.positionMs);
  const [dragVolume, setDragVolume] = useState<number | null>(null);
  const lastNonZeroVolRef = useRef(0.8);

  const lyricsContainerRef = useRef<HTMLDivElement>(null);
  const activeLyricRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    window.moodmElectron?.setNovaExpanded?.(isExpanded);
  }, [isExpanded]);

  useEffect(() => {
    window.moodmElectron?.getNovaSettings?.().then((persisted) => {
      if (persisted) setSettings((prev) => ({ ...prev, ...persisted }));
    });
    const cleanupSettings = window.moodmElectron?.onNovaSettingsChanged?.((nextSettings) => {
      if (nextSettings) setSettings((prev) => ({ ...prev, ...nextSettings }));
    });
    return () => cleanupSettings?.();
  }, []);

  useEffect(() => {
    window.moodmElectron?.getNovaInitialState?.().then((initial) => {
      if (initial) setState((prev) => ({ ...prev, ...initial }));
    });
    const cleanup = window.moodmElectron?.onNovaState?.((newState) => {
      setState((prev) => ({ ...prev, ...newState }));
      anchorPosRef.current = newState.positionMs ?? 0;
      anchorTimeRef.current = performance.now();
    });
    return () => cleanup?.();
  }, []);

  // Smooth high-frequency position interpolation (every 140ms) for tighter lyric sync
  useEffect(() => {
    if (state.status !== "playing") {
      setInterpolatedPosMs(state.positionMs);
      return;
    }
    const interval = setInterval(() => {
      const elapsed = performance.now() - anchorTimeRef.current;
      const nextPos = Math.min(state.durationMs || 999999, anchorPosRef.current + elapsed);
      setInterpolatedPosMs(nextPos);
    }, 140);
    return () => clearInterval(interval);
  }, [state.status, state.durationMs, state.positionMs]);

  // Real-time client-side active lyric computation from interpolatedPosMs for frame-accurate sync
  const liveActiveIdx = useMemo(() => {
    const lines = state.lyricsLines || [];
    if (!lines.length) return state.activeLineIndex ?? null;
    let idx = 0;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].timeMs - 180 <= interpolatedPosMs) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [state.lyricsLines, interpolatedPosMs, state.activeLineIndex]);

  useEffect(() => {
    if (isExpanded && activeLyricRef.current && lyricsContainerRef.current) {
      activeLyricRef.current.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }
  }, [liveActiveIdx, isExpanded]);

  const sendAction = useCallback((action: NovaAction) => {
    window.moodmElectron?.sendNovaAction?.(action);
  }, []);

  const isPlaying = state.status === "playing";
  const duration = state.durationMs || 1;
  const progressRatio = Math.max(0, Math.min(1, interpolatedPosMs / duration));

  const trackTitle = state.track?.title || "Sin reproducción";
  const trackArtist = state.track?.artist || "Moodm Desktop";
  const trackAlbum = state.track?.album || "Biblioteca";
  const coverUrl = state.track?.coverUrl || state.track?.cover || "";

  const realQueue = state.queue || [];
  const realHistory = state.history || [];

  const activeQueueIndex = useMemo(() => {
    if (!realQueue.length) return -1;
    if (state.track?.id) {
      const byId = realQueue.findIndex((item) => item.id === state.track?.id);
      if (byId >= 0) return byId;
    }
    if (typeof state.currentIndex === "number" && state.currentIndex >= 0 && state.currentIndex < realQueue.length) {
      return state.currentIndex;
    }
    return realQueue.length - 1;
  }, [realQueue, state.track?.id, state.currentIndex]);

  const themeConfig = THEME_STYLES[settings.theme] || THEME_STYLES.obsidian;
  const isFrost = settings.theme === "frost";
  const accentRgb = state.accentPrimary || "92 128 210";
  const secondaryRgb = state.accentSecondary || "22 28 46";
  const effectiveVolume = dragVolume !== null ? dragVolume : state.volume ?? 1;
  if (effectiveVolume > 0.02) lastNonZeroVolRef.current = effectiveVolume;

  // Solid 100% opaque song-synced expanded surface (no desktop window translucency)
  const solidExpandedBg = isFrost
    ? `linear-gradient(145deg, rgb(${accentRgb} / 0.24), ${themeConfig.bg} 65%), ${themeConfig.bg}`
    : `radial-gradient(circle at 16% 18%, rgb(${accentRgb} / 0.42), transparent 55%), radial-gradient(circle at 86% 85%, rgb(${secondaryRgb} / 0.55), transparent 55%), ${themeConfig.bg}`;

  const solidHeaderBg = isFrost
    ? themeConfig.cardBg
    : `linear-gradient(90deg, rgb(${accentRgb} / 0.18), ${themeConfig.cardBg} 55%), ${themeConfig.cardBg}`;

  return (
    <div
      className="w-full h-full flex flex-col justify-end items-center select-none overflow-hidden font-sans pb-0.5"
      style={{ color: themeConfig.textPrimary }}
    >
      {/* 1. EXPANDED 100% SOLID 3-COLUMN HUD SYNCED WITH COVER COLORS */}
      <AnimatePresence>
        {isExpanded && (
          <motion.div
            initial={{ opacity: 0, y: 14, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.985 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="w-[936px] h-[524px] mb-2 rounded-2xl flex flex-col overflow-hidden relative shadow-[0_24px_70px_rgba(0,0,0,0.92)]"
            style={{
              backgroundColor: themeConfig.bg,
              backgroundImage: solidExpandedBg,
              border: `1px solid rgb(${accentRgb} / 0.38)`,
              opacity: 1,
            }}
          >
            {/* Header */}
            <header
              className="h-11 px-5 flex items-center justify-between flex-none"
              style={{
                borderBottom: `1px solid ${themeConfig.border}`,
                backgroundColor: themeConfig.cardBg,
                backgroundImage: solidHeaderBg,
              }}
            >
              <div className="flex items-center gap-2">
                <span className="text-[12px] font-bold tracking-wider uppercase">Nova</span>
                <span
                  className="text-[10px] px-2 py-0.5 rounded-full font-mono"
                  style={{
                    color: themeConfig.textSecondary,
                    border: `1px solid ${themeConfig.border}`,
                    backgroundColor: themeConfig.subBg,
                  }}
                >
                  {state.volumeTarget || "Barra de tareas"}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => sendAction({ type: "focusMainWindow" })}
                  className="px-2.5 py-1 rounded-md flex items-center gap-1.5 text-[11px] border-0 cursor-pointer hover:opacity-85"
                  style={{
                    backgroundColor: themeConfig.subBg,
                    color: themeConfig.textPrimary,
                    border: `1px solid ${themeConfig.border}`,
                  }}
                  title="Abrir Moodm"
                >
                  <LuExternalLink size={12} />
                  <span>Abrir app</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsExpanded(false)}
                  className="p-1.5 rounded-md border-0 bg-transparent cursor-pointer hover:opacity-80"
                  style={{ color: themeConfig.textSecondary }}
                  title="Minimizar a barra de tareas"
                >
                  <LuChevronDown size={16} />
                </button>
              </div>
            </header>

            {/* 3-Column Body (Ahora suena · Letra · Cola/Historial) */}
            <div
              className="flex-1 min-h-0 grid grid-cols-12 divide-x"
              style={{ borderColor: themeConfig.border }}
            >
              {/* COL 1: NOW PLAYING */}
              <section
                className="col-span-4 p-5 flex flex-col justify-between overflow-y-auto"
                style={{
                  backgroundColor: isFrost ? themeConfig.cardBg : "rgba(10, 12, 18, 0.72)",
                }}
              >
                <div className="flex flex-col items-center text-center">
                  <div
                    className="relative w-44 h-44 rounded-xl overflow-hidden shadow-2xl mb-4"
                    style={{
                      border: `1px solid rgb(${accentRgb} / 0.45)`,
                      boxShadow: `0 18px 40px rgba(0,0,0,0.6), 0 0 36px rgb(${accentRgb} / 0.28)`,
                    }}
                  >
                    {coverUrl ? (
                      <img
                        src={coverUrl}
                        alt={trackTitle}
                        className="w-full h-full object-cover"
                        style={{ filter: "none" }}
                      />
                    ) : (
                      <div
                        className="w-full h-full flex items-center justify-center"
                        style={{ backgroundColor: themeConfig.subBg }}
                      >
                        <LuMusic2 size={44} style={{ color: themeConfig.textTertiary }} />
                      </div>
                    )}
                  </div>

                  <div className="w-full px-2">
                    <div className="flex items-center justify-center gap-1.5 mb-1">
                      <h2
                        className="text-[15px] font-bold truncate max-w-[230px]"
                        title={trackTitle}
                        style={{ color: themeConfig.textPrimary }}
                      >
                        {trackTitle}
                      </h2>
                      {state.track?.isExplicit && (
                        <span
                          className="text-[9px] font-bold px-1.5 py-0.5 rounded flex-none"
                          style={{ backgroundColor: themeConfig.border, color: themeConfig.textPrimary }}
                        >
                          E
                        </span>
                      )}
                    </div>
                    <p className="text-[12px] truncate font-medium mb-0.5" style={{ color: themeConfig.textSecondary }}>
                      {trackArtist}
                    </p>
                    <p className="text-[10.5px] truncate" style={{ color: themeConfig.textTertiary }}>
                      {trackAlbum}
                    </p>
                    {state.undertone && (state.undertone.bpm || state.undertone.keyLabel) && (
                      <div
                        className="mt-1.5 inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-mono"
                        style={{
                          backgroundColor: themeConfig.subBg,
                          border: `1px solid ${themeConfig.border}`,
                          color: themeConfig.textSecondary,
                        }}
                      >
                        {state.undertone.bpm ? <strong>{state.undertone.bpm} BPM</strong> : null}
                        {state.undertone.keyLabel ? <span>· {state.undertone.keyLabel}</span> : null}
                        {state.undertone.activeChord ? <span>· {state.undertone.activeChord}</span> : null}
                      </div>
                    )}
                  </div>
                </div>

                {/* Progress + Transport + Real App Volume */}
                <div className="w-full mt-4 flex flex-col gap-2.5">
                  <div className="w-full flex flex-col gap-1">
                    <div
                      className="w-full h-1.5 hover:scale-y-150 rounded-full cursor-pointer relative overflow-hidden transition-transform origin-center"
                      style={{ backgroundColor: "rgba(255,255,255,0.14)" }}
                      onClick={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                        sendAction({ type: "seek", payload: { positionMs: Math.round(pct * state.durationMs) } });
                      }}
                    >
                      <div
                        className="h-full rounded-full transition-transform duration-150 ease-linear"
                        style={{
                          width: "100%",
                          transformOrigin: "left center",
                          transform: `scaleX(${progressRatio})`,
                          backgroundColor: `rgb(${accentRgb})`,
                          boxShadow: `0 0 10px rgb(${accentRgb} / 0.55)`,
                        }}
                      />
                    </div>
                    <div className="flex justify-between text-[10px] font-mono" style={{ color: themeConfig.textTertiary }}>
                      <span>{formatTime(interpolatedPosMs)}</span>
                      <span>{formatTime(state.durationMs)}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => sendAction({ type: "toggleShuffle" })}
                      className="p-2 rounded-full border-0 bg-transparent cursor-pointer transition-colors"
                      style={{ color: state.shuffle ? `rgb(${accentRgb})` : themeConfig.textTertiary }}
                      title="Aleatorio"
                    >
                      <LuShuffle size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => sendAction({ type: "prev" })}
                      className="p-2 rounded-full border-0 bg-transparent cursor-pointer hover:opacity-80 active:scale-95"
                      style={{ color: themeConfig.textSecondary }}
                      title="Anterior"
                    >
                      <LuSkipBack size={18} />
                    </button>
                    <button
                      type="button"
                      onClick={() => sendAction({ type: "togglePlay" })}
                      className="w-11 h-11 flex items-center justify-center rounded-full hover:scale-105 active:scale-95 transition-transform border-0 cursor-pointer shadow-lg"
                      style={{
                        backgroundColor: `rgb(${accentRgb})`,
                        color: "#090b10",
                      }}
                      title={isPlaying ? "Pausar" : "Reproducir"}
                    >
                      {isPlaying ? <LuPause size={20} /> : <LuPlay size={20} className="ml-0.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => sendAction({ type: "next" })}
                      className="p-2 rounded-full border-0 bg-transparent cursor-pointer hover:opacity-80 active:scale-95"
                      style={{ color: themeConfig.textSecondary }}
                      title="Siguiente"
                    >
                      <LuSkipForward size={18} />
                    </button>
                    <button
                      type="button"
                      onClick={() => sendAction({ type: "toggleRepeat" })}
                      className="p-2 rounded-full border-0 bg-transparent cursor-pointer transition-colors"
                      style={{
                        color:
                          state.repeat && state.repeat !== "off"
                            ? `rgb(${accentRgb})`
                            : themeConfig.textTertiary,
                      }}
                      title="Repetir"
                    >
                      <LuRepeat size={15} />
                    </button>
                  </div>

                  {/* Favorite + Real Per-App Volume Slider */}
                  <div
                    className="flex items-center justify-between pt-2.5 px-1"
                    style={{ borderTop: `1px solid ${themeConfig.border}` }}
                  >
                    <button
                      type="button"
                      onClick={() => sendAction({ type: "like" })}
                      className="flex items-center gap-1.5 text-[11px] font-medium border-0 bg-transparent cursor-pointer"
                      style={{ color: state.isLiked ? "#f43f5e" : themeConfig.textTertiary }}
                    >
                      {state.isLiked ? <HeartFill size={15} /> : <HeartLine size={15} />}
                      <span>{state.isLiked ? "Favorito" : "Me gusta"}</span>
                    </button>

                    <div
                      className="flex items-center gap-2"
                      title={`Volumen de ${state.volumeTarget || "reproductor"}: ${Math.round(effectiveVolume * 100)}%`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          const next = effectiveVolume > 0.01 ? 0 : lastNonZeroVolRef.current || 0.75;
                          setDragVolume(null);
                          sendAction({ type: "setVolume", payload: { volume: next } });
                        }}
                        className="border-0 bg-transparent cursor-pointer hover:opacity-80"
                        style={{ color: themeConfig.textSecondary }}
                      >
                        {effectiveVolume <= 0.01 ? <LuVolumeX size={14} /> : <LuVolume2 size={14} />}
                      </button>
                      <input
                        type="range"
                        min="0"
                        max="1"
                        step="0.01"
                        value={effectiveVolume}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          setDragVolume(v);
                          sendAction({ type: "setVolume", payload: { volume: v } });
                        }}
                        onMouseUp={() => setDragVolume(null)}
                        onTouchEnd={() => setDragVolume(null)}
                        className="w-20 h-1 rounded-lg cursor-pointer"
                        style={{ accentColor: `rgb(${accentRgb})` }}
                      />
                    </div>
                  </div>
                </div>
              </section>

              {/* COL 2: LYRICS WITH KINETIC BLUR + LANGUAGE / PRONUNCIATION PICKERS */}
              <section
                className="col-span-5 flex flex-col min-h-0"
                style={{
                  backgroundColor: isFrost ? themeConfig.subBg : "rgba(7, 9, 14, 0.78)",
                }}
              >
                <div
                  className="px-4 py-2.5 flex items-center justify-between flex-none relative"
                  style={{ borderBottom: `1px solid ${themeConfig.border}` }}
                >
                  <div className="flex items-center gap-2">
                    <LuAudioLines size={14} style={{ color: `rgb(${accentRgb})` }} />
                    <span className="text-[12px] font-semibold">Letra</span>
                    {state.lyricsLines && state.lyricsLines.length > 0 && (
                      <span
                        className="text-[9.5px] font-mono px-2 py-0.5 rounded-full"
                        style={{
                          backgroundColor: themeConfig.cardBg,
                          color: themeConfig.textTertiary,
                          border: `1px solid ${themeConfig.border}`,
                        }}
                      >
                        Sync
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        sendAction({
                          type: "setLanguagePrefs",
                          payload: { pronunciationEnabled: !state.showPronunciation },
                        })
                      }
                      className="px-2 py-1 rounded-md text-[10px] font-medium flex items-center gap-1 border-0 cursor-pointer"
                      style={{
                        backgroundColor: state.showPronunciation ? `rgb(${accentRgb})` : themeConfig.cardBg,
                        color: state.showPronunciation ? "#090b10" : themeConfig.textSecondary,
                      }}
                      title="Mostrar pronunciación fonética"
                    >
                      <LuSparkles size={11} />
                      <span>Pron.</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        sendAction({
                          type: "setLanguagePrefs",
                          payload: { translationEnabled: !state.translationEnabled },
                        })
                      }
                      className="px-2 py-1 rounded-md text-[10px] font-medium flex items-center gap-1 border-0 cursor-pointer"
                      style={{
                        backgroundColor: state.translationEnabled ? `rgb(${accentRgb})` : themeConfig.cardBg,
                        color: state.translationEnabled ? "#090b10" : themeConfig.textSecondary,
                      }}
                      title="Activar traducción de letra"
                    >
                      <LuLanguages size={11} />
                      <span>Trad.</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setLyricsLangMenuOpen((v) => !v)}
                      className="px-2 py-1 rounded-md text-[10px] font-mono border-0 cursor-pointer"
                      style={{
                        backgroundColor: themeConfig.cardBg,
                        color: themeConfig.textSecondary,
                        border: `1px solid ${themeConfig.border}`,
                      }}
                      title="Elegir idiomas de pronunciación y traducción"
                    >
                      {(state.translationSource || "auto").toUpperCase()} → {(state.translationTarget || "es").toUpperCase()}
                    </button>
                  </div>

                  {lyricsLangMenuOpen && (
                    <div
                      className="absolute right-3 top-11 z-40 w-60 p-3 rounded-xl shadow-2xl space-y-2"
                      style={{
                        backgroundColor: themeConfig.cardBg,
                        border: `1px solid ${themeConfig.border}`,
                      }}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span style={{ color: themeConfig.textSecondary }}>Origen (Pron.)</span>
                        <select
                          aria-label="Idioma origen Nova"
                          value={state.translationSource || "auto"}
                          onChange={(e) =>
                            sendAction({ type: "setLanguagePrefs", payload: { source: e.target.value } })
                          }
                          className="rounded px-1.5 py-1 text-[11px]"
                          style={{ backgroundColor: themeConfig.subBg, color: themeConfig.textPrimary, border: `1px solid ${themeConfig.border}` }}
                        >
                          {translationLanguages.map(([code, label]) => (
                            <option key={code} value={code}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span style={{ color: themeConfig.textSecondary }}>Traducir a</span>
                        <select
                          aria-label="Idioma traducción Nova"
                          value={state.translationTarget || "es"}
                          onChange={(e) =>
                            sendAction({
                              type: "setLanguagePrefs",
                              payload: { target: e.target.value, translationEnabled: true },
                            })
                          }
                          className="rounded px-1.5 py-1 text-[11px]"
                          style={{ backgroundColor: themeConfig.subBg, color: themeConfig.textPrimary, border: `1px solid ${themeConfig.border}` }}
                        >
                          {translationLanguages
                            .filter(([c]) => c !== "auto")
                            .map(([code, label]) => (
                              <option key={code} value={code}>
                                {label}
                              </option>
                            ))}
                        </select>
                      </div>
                    </div>
                  )}
                </div>

                {/* Synced Lyrics Stream with Composited Scale & Opacity */}
                <div ref={lyricsContainerRef} className="flex-1 min-h-0 p-5 overflow-y-auto space-y-3">
                  {state.lyricsLines && state.lyricsLines.length > 0 ? (
                    state.lyricsLines.map((line, idx) => {
                      const isActive = idx === liveActiveIdx;
                      const dist = liveActiveIdx === null ? 0 : Math.abs(idx - liveActiveIdx);

                      return (
                        <div
                          key={`${line.timeMs}-${idx}`}
                          ref={isActive ? activeLyricRef : null}
                          onClick={() => sendAction({ type: "seek", payload: { positionMs: line.timeMs } })}
                          className="cursor-pointer rounded-xl px-3.5 py-2 transition-[transform,opacity,background-color,border-color] duration-300"
                          style={{
                            backgroundColor: isActive ? `rgb(${accentRgb} / 0.16)` : "transparent",
                            color: isActive ? themeConfig.activeLyric : themeConfig.textSecondary,
                            fontWeight: isActive ? 700 : 400,
                            fontSize: isActive ? "15.5px" : "13px",
                            opacity: isActive ? 1 : Math.max(0.36, 0.9 - dist * 0.11),
                            transform: isActive ? "translate3d(4px, 0, 0) scale(1.02)" : "translate3d(0, 0, 0) scale(1)",
                            border: isActive ? `1px solid rgb(${accentRgb} / 0.42)` : "1px solid transparent",
                          }}
                        >
                          <p className="leading-snug">{line.text}</p>
                          {line.pronunciation && (
                            <p className="text-[11px] font-mono mt-0.5" style={{ color: `rgb(${accentRgb})` }}>
                              /{line.pronunciation}/
                            </p>
                          )}
                          {line.translation && (
                            <p className="text-[11px] font-normal mt-0.5" style={{ color: themeConfig.textTertiary }}>
                              {line.translation}
                            </p>
                          )}
                        </div>
                      );
                    })
                  ) : state.plainLyrics ? (
                    <div className="whitespace-pre-line text-[13px] leading-relaxed p-2 font-sans select-text">
                      {state.plainLyrics}
                    </div>
                  ) : (
                    <div
                      className="h-full flex flex-col items-center justify-center text-center p-6"
                      style={{ color: themeConfig.textTertiary }}
                    >
                      <LuAudioLines size={32} className="mb-2 opacity-40" />
                      <p className="text-[13px] font-medium" style={{ color: themeConfig.textSecondary }}>
                        Letra no disponible para esta canción
                      </p>
                    </div>
                  )}
                </div>
              </section>

              {/* COL 3: ACCURATE COLA (Anterior / Ahora / Siguiente) + HISTORIAL CON PORTADAS REALES */}
              <section
                className="col-span-3 flex flex-col min-h-0"
                style={{
                  backgroundColor: isFrost ? themeConfig.cardBg : "rgba(10, 12, 18, 0.78)",
                }}
              >
                <div
                  className="px-3 py-2.5 flex items-center justify-between flex-none"
                  style={{ borderBottom: `1px solid ${themeConfig.border}` }}
                >
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setRightPanelTab("cola")}
                      className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium border-0 cursor-pointer"
                      style={{
                        backgroundColor: rightPanelTab === "cola" ? `rgb(${accentRgb} / 0.2)` : "transparent",
                        color: rightPanelTab === "cola" ? themeConfig.textPrimary : themeConfig.textTertiary,
                        border:
                          rightPanelTab === "cola"
                            ? `1px solid rgb(${accentRgb} / 0.4)`
                            : "1px solid transparent",
                      }}
                    >
                      <LuListMusic size={13} />
                      <span>Cola ({realQueue.length})</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setRightPanelTab("historial")}
                      className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium border-0 cursor-pointer"
                      style={{
                        backgroundColor: rightPanelTab === "historial" ? `rgb(${accentRgb} / 0.2)` : "transparent",
                        color: rightPanelTab === "historial" ? themeConfig.textPrimary : themeConfig.textTertiary,
                        border:
                          rightPanelTab === "historial"
                            ? `1px solid rgb(${accentRgb} / 0.4)`
                            : "1px solid transparent",
                      }}
                    >
                      <LuHistory size={13} />
                      <span>Historial ({realHistory.length})</span>
                    </button>
                  </div>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-1">
                  {rightPanelTab === "cola" ? (
                    realQueue.length > 0 ? (
                      realQueue.map((item, idx) => {
                        const isPrevious = activeQueueIndex >= 0 && idx < activeQueueIndex;
                        const isCurrent = idx === activeQueueIndex;
                        const itemArt = item.coverUrl || item.cover || (isCurrent ? coverUrl : "");

                        return (
                          <div
                            key={`${item.id || item.title}-${idx}`}
                            onClick={() =>
                              sendAction({
                                type: "playTrackIndex",
                                payload: { index: idx },
                              })
                            }
                            className="p-2 rounded-lg flex items-center gap-2.5 cursor-pointer transition-colors"
                            style={{
                              opacity: isPrevious ? 0.56 : 1,
                              backgroundColor: isCurrent ? `rgb(${accentRgb} / 0.2)` : "transparent",
                              border: isCurrent
                                ? `1px solid rgb(${accentRgb} / 0.45)`
                                : "1px solid transparent",
                            }}
                          >
                            <div
                              className="relative w-8 h-8 rounded-md overflow-hidden flex-none flex items-center justify-center"
                              style={{ backgroundColor: themeConfig.subBg, border: `1px solid ${themeConfig.border}` }}
                            >
                              {itemArt ? (
                                <img src={itemArt} alt={item.title} className="w-full h-full object-cover" style={{ filter: "none" }} />
                              ) : (
                                <LuMusic2 size={13} style={{ color: themeConfig.textTertiary }} />
                              )}
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <p className="text-[12px] truncate font-medium" style={{ color: themeConfig.textPrimary }}>
                                  {item.title}
                                </p>
                              </div>
                              <p className="text-[10px] truncate" style={{ color: themeConfig.textTertiary }}>
                                {isPrevious ? "Anterior · " : isCurrent ? "Ahora · " : "Siguiente · "}
                                {item.artist}
                              </p>
                            </div>
                          </div>
                        );
                      })
                    ) : (
                      <div className="h-full flex flex-col items-center justify-center text-center p-6" style={{ color: themeConfig.textTertiary }}>
                        <LuListMusic size={28} className="mb-2 opacity-40" />
                        <p className="text-[12px] font-medium" style={{ color: themeConfig.textSecondary }}>
                          Cola de reproducción vacía
                        </p>
                        <button
                          type="button"
                          onClick={() => setRightPanelTab("historial")}
                          className="mt-3 px-3 py-1.5 rounded-md text-[11px] font-semibold border-0 cursor-pointer"
                          style={{
                            backgroundColor: themeConfig.subBg,
                            color: themeConfig.textPrimary,
                            border: `1px solid ${themeConfig.border}`,
                          }}
                        >
                          Ver historial
                        </button>
                      </div>
                    )
                  ) : realHistory.length > 0 ? (
                    realHistory.map((hItem, hIdx) => (
                      <div
                        key={`${hItem.id}-${hIdx}`}
                        onClick={() =>
                          sendAction({
                            type: "playTrack",
                            payload: {
                              id: hItem.id,
                              title: hItem.title,
                              artist: hItem.artist,
                              album: hItem.album,
                              coverUrl: hItem.coverUrl,
                              durationMs: hItem.durationMs,
                            },
                          })
                        }
                        className="p-2 rounded-lg flex items-center gap-2.5 cursor-pointer transition-colors hover:bg-white/5"
                      >
                        <div
                          className="relative w-8 h-8 rounded-md overflow-hidden flex-none flex items-center justify-center"
                          style={{ backgroundColor: themeConfig.subBg, border: `1px solid ${themeConfig.border}` }}
                        >
                          {hItem.coverUrl ? (
                            <img
                              src={hItem.coverUrl}
                              alt={hItem.title}
                              className="w-full h-full object-cover"
                              style={{ filter: "none" }}
                            />
                          ) : (
                            <LuMusic2 size={13} style={{ color: themeConfig.textTertiary }} />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-[12px] truncate font-medium" style={{ color: themeConfig.textPrimary }}>
                            {hItem.title}
                          </p>
                          <p className="text-[10px] truncate" style={{ color: themeConfig.textTertiary }}>
                            {hItem.artist}
                          </p>
                        </div>
                        <span className="text-[10px] font-mono flex-none" style={{ color: themeConfig.textTertiary }}>
                          {formatTime(hItem.durationMs || 0)}
                        </span>
                      </div>
                    ))
                  ) : (
                    <div className="h-full flex flex-col items-center justify-center text-center p-6" style={{ color: themeConfig.textTertiary }}>
                      <LuHistory size={28} className="mb-2 opacity-40" />
                      <p className="text-[12px] font-medium" style={{ color: themeConfig.textSecondary }}>
                        Sin historial registrado
                      </p>
                    </div>
                  )}
                </div>

                <div
                  className="p-2.5 flex items-center justify-between text-[11px]"
                  style={{ borderTop: `1px solid ${themeConfig.border}`, color: themeConfig.textTertiary }}
                >
                  <span>{rightPanelTab === "cola" ? "Anterior / Actual / Siguiente" : "Escuchas recientes"}</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => sendAction({ type: "toggleShuffle" })}
                      className="p-1 rounded border-0 bg-transparent cursor-pointer"
                      style={{ color: state.shuffle ? `rgb(${accentRgb})` : themeConfig.textTertiary }}
                      title="Aleatorio"
                    >
                      <LuShuffle size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => sendAction({ type: "toggleRepeat" })}
                      className="p-1 rounded border-0 bg-transparent cursor-pointer"
                      style={{
                        color: state.repeat && state.repeat !== "off" ? `rgb(${accentRgb})` : themeConfig.textTertiary,
                      }}
                      title="Repetir"
                    >
                      <LuRepeat size={13} />
                    </button>
                  </div>
                </div>
              </section>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div style={{ width: NOVA_WIDTHS[settings.size], maxWidth: "100%", height: 40, flexShrink: 0, padding: "1px 2px" }}>
        <NovaPill title={trackTitle} artist={trackArtist} cover={coverUrl} playing={isPlaying}
          theme={settings.theme} progress={progressRatio} onExpand={() => setIsExpanded(v => !v)}
          onTransport={type => sendAction({ type })}
          onSeek={state.durationMs > 0 ? fraction => sendAction({ type: "seek", payload: { positionMs: Math.round(fraction * state.durationMs) } }) : undefined} />
      </div>
    </div>
  );
}
