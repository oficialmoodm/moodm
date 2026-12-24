import { NovaPlacementEditor } from "@/features/nova/NovaPlacementEditor";
import { NOVA_WIDTHS } from "@/features/nova/contracts";
import { useState, useRef, useEffect, useMemo, useCallback } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Refresh1Line } from "@mingcute/react";
import { useTranslation } from "@/languages";
import {
  useOverlaySettingsStore,
  type OverlayPosition,
  type OverlayWidgetStyle,
  type OverlayWidgetTheme,
  getEnglishKeyFromEvent,
  normalizeShortcutToEnglish,
} from "@/features/overlay";
import {
  useNovaSettingsStore,
  type NovaPosition,
  type NovaSize,
  type NovaTheme,
  type NovaTaskbarLayout,
} from "@/features/nova";
import { ToggleSwitch } from "@/shared/ui";
import { useArtwork, useMoodm } from "@/features/moodm/state";
import { useMeshBridge } from "@/features/moodm/useMeshBridge";
import { usePlayerStore } from "@/features/player/store/playerStore";
import { SettingRow, SettingSection, SettingBlock, SegmentedControl } from "../controls";

const POSITION_CONFIG = [
  { value: "top-left" as const, key: "settings.overlay.position.top_left", fallback: "Arriba Izquierda" },
  { value: "top-center" as const, key: "settings.overlay.position.top_center", fallback: "Arriba Centro" },
  { value: "top-right" as const, key: "settings.overlay.position.top_right", fallback: "Arriba Derecha" },
] as const;

const NOVA_POSITION_OPTIONS: { value: NovaPosition; label: string; hint: string }[] = [
  { value: "left", label: "Izquierda", hint: "Junto a Inicio" },
  { value: "before-apps", label: "Antes de apps", hint: "Inicio del dock" },
  { value: "between-apps", label: "Entre apps", hint: "En un espacio elegido" },
  { value: "center", label: "Centro", hint: "Centro de barra" },
  { value: "after-apps", label: "Después de apps", hint: "Fin del dock" },
  { value: "right", label: "Derecha", hint: "Junto al reloj" },
];

const NOVA_SIZE_OPTIONS: { value: NovaSize; label: string }[] = [
  { value: "compact", label: "Compacto" },
  { value: "standard", label: "Estándar" },
  { value: "wide", label: "Amplio" },
];

const NOVA_THEME_OPTIONS: { value: NovaTheme; label: string }[] = [
  { value: "obsidian", label: "Obsidian" },
  { value: "pure-black", label: "Puro Negro" },
  { value: "graphite", label: "Grafito" },
  { value: "titanium", label: "Titanio" },
  { value: "frost", label: "Claro" },
];

const DEFAULT_OVERLAY_SHORTCUT = "Alt+Shift+O";
const DEFAULT_NOVA_SHORTCUT = "Control+Shift+N";

function formatAcceleratorForDisplay(accelerator: string): string {
  if (!accelerator) return "Ninguno";
  return accelerator
    .split("+")
    .map((p) => {
      if (p === "Control" || p === "CommandOrControl") return "Ctrl";
      if (p === "Command") return "Cmd";
      return p;
    })
    .join(" + ");
}

export function OverlayTab({ searchQuery }: { searchQuery?: string }) {
  const { t } = useTranslation();

  // ─── CLASSIC OVERLAY STORE ────────────────────────────────────────────────
  const overlayEnabled = useOverlaySettingsStore((s) => s.enabled);
  const setOverlayEnabled = useOverlaySettingsStore((s) => s.setEnabled);
  const overlayPosition = useOverlaySettingsStore((s) => s.position);
  const setOverlayPosition = useOverlaySettingsStore((s) => s.setPosition);
  const overlayShortcut = useOverlaySettingsStore((s) => s.shortcut);
  const setOverlayShortcut = useOverlaySettingsStore((s) => s.setShortcut);
  const autoShowOnMinimize = useOverlaySettingsStore((s) => s.autoShowOnMinimize);
  const setAutoShowOnMinimize = useOverlaySettingsStore((s) => s.setAutoShowOnMinimize);
  const overlayAlwaysOnTop = useOverlaySettingsStore((s) => s.alwaysOnTop);
  const setOverlayAlwaysOnTop = useOverlaySettingsStore((s) => s.setAlwaysOnTop);
  const overlayWidgetStyle = useOverlaySettingsStore((s) => s.widgetStyle);
  const setOverlayWidgetStyle = useOverlaySettingsStore((s) => s.setWidgetStyle);
  const overlayWidgetTheme = useOverlaySettingsStore((s) => s.widgetTheme);
  const setOverlayWidgetTheme = useOverlaySettingsStore((s) => s.setWidgetTheme);

  // ─── NOVA TASKBAR WIDGET STORE ────────────────────────────────────────────
  const novaEnabled = useNovaSettingsStore((s) => s.enabled);
  const setNovaEnabled = useNovaSettingsStore((s) => s.setEnabled);
  const novaPosition = useNovaSettingsStore((s) => s.position);
  const setNovaPosition = useNovaSettingsStore((s) => s.setPosition);
  const novaSize = useNovaSettingsStore((s) => s.size);
  const placeNova = useNovaSettingsStore(s => s.placeAt);
  const manualCenter = useNovaSettingsStore(s => s.manualCenter ?? 0.5);
  const setNovaSize = useNovaSettingsStore((s) => s.setSize);
  const novaTheme = useNovaSettingsStore((s) => s.theme);
  const setNovaTheme = useNovaSettingsStore((s) => s.setTheme);
  const novaSolidBg = useNovaSettingsStore((s) => s.solidBackground);
  const setNovaSolidBg = useNovaSettingsStore((s) => s.setSolidBackground);
  const novaShortcut = useNovaSettingsStore((s) => s.shortcut);
  const setNovaShortcut = useNovaSettingsStore((s) => s.setShortcut);
  const novaAutoShow = useNovaSettingsStore((s) => s.autoShowOnPlay);
  const setNovaAutoShow = useNovaSettingsStore((s) => s.setAutoShowOnPlay);
  const novaOffsetX = useNovaSettingsStore((s) => s.offsetX ?? 0);
  const setNovaOffsetX = useNovaSettingsStore((s) => s.setOffsetX);
  const novaBetweenSlot = useNovaSettingsStore((s) => s.betweenSlot ?? 1);
  const setNovaBetweenSlot = useNovaSettingsStore((s) => s.setBetweenSlot);

  const { snapshot } = useMoodm();
  const { meshStatus, setMeshConfig } = useMeshBridge();
  const localTrack = usePlayerStore((s) => s.currentTrack);
  const localStatus = usePlayerStore((s) => s.status);
  const native = snapshot?.Observed || snapshot?.Current;
  const ownPlayback = Boolean(localTrack && localStatus !== "idle" && localStatus !== "error");
  const previewPlaying = ownPlayback ? localStatus === "playing" : snapshot?.Playback === "Playing";
  const previewTitle = (ownPlayback ? localTrack?.title : native?.Title) || "Moodm Nova";
  const rawPreviewArtist = ownPlayback ? localTrack?.artists : native?.Artist;
  const previewArtist = rawPreviewArtist ? rawPreviewArtist.split(/\s+[—–]\s+/)[0].trim() : "Barra de tareas en vivo";
  const previewAlbum = ownPlayback
    ? typeof localTrack?.album === "string"
      ? localTrack.album
      : localTrack?.album?.title || ""
    : native?.Album || "";
  const previewArt = useArtwork(ownPlayback ? localTrack?.coverUrl : native?.ArtworkPath, previewTitle, previewArtist, previewAlbum);

  const [taskbarLayout, setTaskbarLayout] = useState<NovaTaskbarLayout | null>(null);
  const [livePreviewBounds, setLivePreviewBounds] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const [inspectingTaskbar, setInspectingTaskbar] = useState(false);
  const refreshTaskbarLayout = useCallback(async () => {
    const captureFn = window.moodmElectron?.captureNovaTaskbar ?? window.moodmElectron?.inspectNovaTaskbar;
    if (!captureFn) return;
    setInspectingTaskbar(true);
    try {
      const res = await captureFn();
      if (res) {
        setTaskbarLayout(res);
        if (res.previewBounds) {
          setLivePreviewBounds(res.previewBounds);
        }
      }
    } catch {
      // ignore inspection errors outside Windows host
    } finally {
      setInspectingTaskbar(false);
    }
  }, []);

  useEffect(() => {
    if (novaEnabled) {
      void refreshTaskbarLayout();
    }
  }, [novaEnabled, refreshTaskbarLayout]);

  useEffect(() => {
    if (!novaEnabled || !window.moodmElectron?.getNovaPreviewBounds) return;

    let disposed = false;
    const syncLiveTaskbar = () => {
      void window.moodmElectron?.getNovaPreviewBounds?.().then((res: any) => {
        if (disposed) return;
        if (res?.previewBounds) {
          setLivePreviewBounds(res.previewBounds);
        }
        if (res?.taskbarInfo?.ok || res?.collision || res?.freeIntervals) {
          setTaskbarLayout((prev) => ({
            ...(prev || { ok: Boolean(res?.taskbarInfo?.ok) }),
            ...(res?.taskbarInfo || {}),
            freeIntervals: res?.freeIntervals ?? prev?.freeIntervals,
            collision: res?.collision ?? prev?.collision,
            snapshotDataUrl: prev?.snapshotDataUrl,
            screenSize: res?.screenSize || prev?.screenSize,
          }));
        }
      }).catch(() => {});
    };

    const firstSync = setTimeout(syncLiveTaskbar, 30);
    const liveSync = setInterval(syncLiveTaskbar, 900);
    return () => {
      disposed = true;
      clearTimeout(firstSync);
      clearInterval(liveSync);
    };
  }, [novaEnabled, novaPosition, novaSize, novaOffsetX, novaBetweenSlot, novaTheme, novaSolidBg]);

  const widgetMode =
    novaEnabled && overlayEnabled
      ? "both"
      : novaEnabled
        ? "nova"
        : overlayEnabled
          ? "overlay"
          : "none";

  const positionOptions = useMemo(
    () =>
      POSITION_CONFIG.map((opt) => ({
        value: opt.value,
        label: t(opt.key) || opt.fallback,
      })),
    [t],
  );

  // Keyboard shortcut recorder for classic overlay
  const [isRecordingOverlay, setIsRecordingOverlay] = useState(false);
  const [heldModifiersOverlay, setHeldModifiersOverlay] = useState<string[]>([]);
  const recordOverlayButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isRecordingOverlay) {
      setHeldModifiersOverlay([]);
      return;
    }

    const updateModifiers = (e: KeyboardEvent) => {
      const parts: string[] = [];
      if (e.ctrlKey) parts.push("Ctrl");
      if (e.altKey) parts.push("Alt");
      if (e.shiftKey) parts.push("Shift");
      if (e.metaKey) parts.push("Cmd");
      setHeldModifiersOverlay(parts);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      if (e.key === "Escape") {
        setHeldModifiersOverlay([]);
        setIsRecordingOverlay(false);
        return;
      }

      updateModifiers(e);
      if (["Control", "Shift", "Alt", "Meta"].includes(e.key)) return;

      const englishKey = getEnglishKeyFromEvent(e);
      if (!englishKey) return;

      const parts: string[] = [];
      if (e.ctrlKey) parts.push("Control");
      if (e.altKey) parts.push("Alt");
      if (e.shiftKey) parts.push("Shift");
      if (e.metaKey) parts.push("Command");

      if (parts.length === 0) return;
      parts.push(englishKey);
      setOverlayShortcut(parts.join("+"));
      setIsRecordingOverlay(false);
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      updateModifiers(e);
    };

    const handleWindowBlur = () => {
      setHeldModifiersOverlay([]);
      setIsRecordingOverlay(false);
    };

    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("keyup", handleKeyUp, true);
    window.addEventListener("blur", handleWindowBlur);

    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("keyup", handleKeyUp, true);
      window.removeEventListener("blur", handleWindowBlur);
    };
  }, [isRecordingOverlay, setOverlayShortcut]);

  // Keyboard shortcut recorder for Nova
  const [isRecordingNova, setIsRecordingNova] = useState(false);
  const [heldModifiersNova, setHeldModifiersNova] = useState<string[]>([]);
  const recordNovaButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isRecordingNova) {
      setHeldModifiersNova([]);
      return;
    }

    const updateModifiers = (e: KeyboardEvent) => {
      const parts: string[] = [];
      if (e.ctrlKey) parts.push("Ctrl");
      if (e.altKey) parts.push("Alt");
      if (e.shiftKey) parts.push("Shift");
      if (e.metaKey) parts.push("Cmd");
      setHeldModifiersNova(parts);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      if (e.key === "Escape") {
        setHeldModifiersNova([]);
        setIsRecordingNova(false);
        return;
      }

      updateModifiers(e);
      if (["Control", "Shift", "Alt", "Meta"].includes(e.key)) return;

      const englishKey = getEnglishKeyFromEvent(e);
      if (!englishKey) return;

      const parts: string[] = [];
      if (e.ctrlKey) parts.push("Control");
      if (e.altKey) parts.push("Alt");
      if (e.shiftKey) parts.push("Shift");
      if (e.metaKey) parts.push("Command");

      if (parts.length === 0) return;
      parts.push(englishKey);
      setNovaShortcut(parts.join("+"));
      setIsRecordingNova(false);
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      updateModifiers(e);
    };

    const handleWindowBlur = () => {
      setHeldModifiersNova([]);
      setIsRecordingNova(false);
    };

    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("keyup", handleKeyUp, true);
    window.addEventListener("blur", handleWindowBlur);

    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("keyup", handleKeyUp, true);
      window.removeEventListener("blur", handleWindowBlur);
    };
  }, [isRecordingNova, setNovaShortcut]);

  const windowsDesktop = window.moodmElectron?.platform === "win32";
  const nativeButton = windowsDesktop && novaPosition === "between-apps";
  const detectedItems = taskbarLayout?.items ?? [];
  const previewApps =
    detectedItems.length > 0
      ? detectedItems.map((item, idx) => ({
          slotIndex: idx,
          label: item.name || `App ${idx + 1}`,
          short: (item.name || `A${idx + 1}`).trim().slice(0, 2).toUpperCase(),
          x: item.x,
          width: item.width,
        }))
      : [
          { slotIndex: 0, label: "Explorador", short: "EX", x: 760, width: 44 },
          { slotIndex: 1, label: "Navegador", short: "WB", x: 808, width: 44 },
          { slotIndex: 2, label: "Moodm", short: "MD", x: 856, width: 44 },
          { slotIndex: 3, label: "Terminal", short: "TM", x: 904, width: 44 },
        ];

  const renderWidgetModelPreview = (style: OverlayWidgetStyle) => {
    if (style === "moodm-archive") {
      return (
        <div aria-hidden="true" className="flex h-[50px] items-center gap-2 rounded-lg border-l-2 border-[#baa58f] bg-[#141311] px-2 text-[#eee8df]">
          <img className="h-7 w-7 object-cover" src="./images/album-testing.jpg" alt="" />
          <span className="min-w-0 flex-1"><i className="block truncate font-serif text-[10px]">TESTING</i><span className="block text-[7px]">A$AP Rocky</span></span>
          <span className="text-[9px]">Ⅱ　 ▸　 ×</span>
        </div>
      );
    }
    if (style === "original") {
      return (
        <div className="relative flex h-[50px] w-full items-center gap-2 overflow-hidden rounded-[10px] bg-[#0c0d10] px-2.5">
          <div className="pointer-events-none absolute inset-y-0 left-0 bg-white/10 w-[45%]" />
          <span className="h-7 w-7 shrink-0 rounded-[6px] bg-gradient-to-br from-zinc-300 to-zinc-600 relative z-10" />
          <span className="min-w-0 flex-1 relative z-10">
            <span className="block truncate text-[7.5px] font-semibold text-white">Widget Original</span>
            <span className="block truncate text-[6.5px] text-white/50">Mood · Moodom</span>
          </span>
          <span className="relative z-10 text-[9px] text-white/80 flex items-center gap-1">♫ ♡ ◀ <span className="inline-block w-4 h-4 rounded-full bg-white text-black text-center leading-4 text-[7px] font-bold">▶</span> ▶</span>
        </div>
      );
    }
    const isWindow = style.startsWith("window-");
    const isExpanded = style === "window-expanded";
    const isOriginal = style === "capsule-base";
    const isWave = style === "capsule-wave";
    const isControls = style === "capsule-controls";
    const previewProgress = (
      <span className="absolute bottom-1.5 left-2 right-2 h-px overflow-hidden rounded-full bg-white/15">
        <span className="block h-full w-[42%] bg-gradient-to-r from-[#c1a7ff] to-white" />
      </span>
    );

    if (isWindow) {
      return (
        <div className={`relative w-full overflow-hidden rounded-lg border border-white/15 bg-[#17191d] ${isExpanded ? "h-[72px]" : "h-[54px]"}`}>
          <div className="flex h-4 items-center justify-between border-b border-white/10 px-2 text-[6px] font-semibold text-white/80">
            <span>◌ moodm</span><span>•••  −  ×</span>
          </div>
          <div className="flex items-center gap-2 px-2 pt-1.5">
            <span className={`${isExpanded ? "h-8 w-8" : "h-6 w-6"} shrink-0 rounded-md bg-gradient-to-br from-zinc-300 to-zinc-600`} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[7px] font-semibold text-white">All My Tomorrows</span>
              <span className="block truncate text-[6px] text-white/45">Frank Sinatra</span>
            </span>
            <span className="text-[8px] text-white/85">◀　●　▶</span>
          </div>
          {previewProgress}
        </div>
      );
    }

    return (
      <div className={`relative flex w-full items-center gap-2 overflow-hidden border border-white/15 bg-[#17191d] px-2.5 pb-1.5 ${isOriginal ? "mx-auto h-[52px] max-w-[320px] rounded-xl" : "h-[48px] rounded-full"}`}>
        {isWave ? (
          <span className="flex flex-1 items-center justify-center gap-px" aria-hidden="true">
            {[5, 11, 7, 15, 9, 13, 6, 10].map((height, index) => (
              <i key={index} className="w-px rounded-full bg-white/80" style={{ height }} />
            ))}
          </span>
        ) : isControls ? (
          <span className="flex flex-1 items-center justify-around text-[10px] text-white/85">↝　◀　●　▶　↻</span>
        ) : (
          <>
            <span className="h-7 w-7 shrink-0 rounded-lg bg-gradient-to-br from-zinc-200 to-zinc-600" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[7px] font-semibold text-white">All My Tomorrows</span>
              <span className="block truncate text-[6px] text-white/45">Frank Sinatra</span>
            </span>
            <span className="text-[9px] text-white/85">{isOriginal ? "♫　♡　◀　●　▶" : "♡　●　▶"}</span>
          </>
        )}
        {previewProgress}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-6">
      {/* ════════════════════════════════════════════════════════════════════ */}
      {/* MODO DE WIDGETS (NOVA / FLOTANTE / AMBOS)                           */}
      {/* ════════════════════════════════════════════════════════════════════ */}
      <SettingSection>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-1">
          <div>
            <h3 className="text-text-primary text-[14px] font-semibold m-0">
              Modo de widgets de escritorio
            </h3>
            <p className="text-text-tertiary text-[12px] mt-0.5 mb-0">
              Elige entre usar únicamente Nova incrustado en la barra de tareas, solo el widget flotante normal, o ambos a la vez.
            </p>
          </div>
          <div className="inline-flex rounded-xl bg-border-alpha-14 p-1 border border-border-primary/50 shrink-0">
            {[
              {
                id: "nova" as const,
                label: "Solo Nova",
                apply: () => {
                  setNovaEnabled(true);
                  setOverlayEnabled(false);
                },
              },
              {
                id: "overlay" as const,
                label: "Solo Flotante",
                apply: () => {
                  setNovaEnabled(false);
                  setOverlayEnabled(true);
                },
              },
              {
                id: "both" as const,
                label: "Ambos",
                apply: () => {
                  setNovaEnabled(true);
                  setOverlayEnabled(true);
                },
              },
            ].map((mode) => {
              const active = widgetMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={mode.apply}
                  className={
                    "px-3 py-1.5 rounded-lg text-[12px] font-medium transition-all " +
                    (active
                      ? "bg-text-primary text-bg-primary shadow-sm"
                      : "text-text-secondary hover:text-text-primary")
                  }
                >
                  {mode.label}
                </button>
              );
            })}
          </div>
        </div>
      </SettingSection>

      {/* ════════════════════════════════════════════════════════════════════ */}
      {/* SECCIÓN 1: WIDGET NOVA (BARRA DE TAREAS)                            */}
      {/* ════════════════════════════════════════════════════════════════════ */}
      <SettingSection>
        <div className="mb-2">
          <h3 className="text-text-primary text-[14px] font-semibold flex items-center gap-2">
            Widget Nova (Barra de tareas de Windows)
          </h3>
          <p className="text-text-tertiary text-[12px] mt-0.5">
            Mini-reproductor incrustado directamente en la franja de la barra de tareas con HUD de 3 columnas (Ahora suena, Letra real e Historial/Cola).
          </p>
        </div>

        <SettingRow
          title="Activar Widget Nova"
          description="Incrustar la cápsula de reproducción Nova en la barra de tareas de Windows."
          searchQuery={searchQuery}
          control={
            <ToggleSwitch
              checked={novaEnabled}
              onChange={setNovaEnabled}
            />
          }
        />

        <div
          className={
            novaEnabled
              ? "flex flex-col divide-y divide-solid divide-border-primary transition-all duration-200"
              : "flex flex-col divide-y divide-solid divide-border-primary opacity-40 grayscale pointer-events-none select-none transition-all duration-200"
          }
        >
          {/* Ubicación en la barra de tareas + vista previa */}
          <SettingBlock
            title="Ubicación en la barra de tareas"
            description="Elige dónde anclar Nova en tu barra de Windows o colócalo entre aplicaciones abiertas."
            searchQuery={searchQuery}
          >
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {NOVA_POSITION_OPTIONS.map((opt) => {
                const selected = novaPosition === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={!novaEnabled}
                    onClick={() => setNovaPosition(opt.value)}
                    className={
                      "flex flex-col items-start rounded-xl border px-3 py-2 text-left transition-all " +
                      (selected
                        ? "border-emerald-400/70 bg-emerald-500/12 text-text-primary"
                        : "border-border-primary/60 bg-border-alpha-14 text-text-secondary hover:border-border-primary hover:text-text-primary")
                    }
                  >
                    <span className="text-[12.5px] font-semibold leading-tight">{opt.label}</span>
                    <span className="text-[11px] text-text-tertiary mt-0.5 leading-tight">{windowsDesktop && opt.value === "between-apps" ? "Botón propio de Nova" : opt.hint}</span>
                  </button>
                );
              })}
            </div>

            {nativeButton && (
              <p className="mt-3 text-[12px] text-text-secondary">Arrastra el botón Moodm Nova en la barra de Windows. El reproductor seguirá su posición por encima de las aplicaciones.</p>
            )}
            {!nativeButton && novaPosition === "between-apps" && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-primary/60 bg-border-alpha-14 px-3 py-2.5">
                <div className="text-[12px]">
                  <div className="font-medium text-text-primary">Hueco entre aplicaciones</div>
                  <div className="text-[11px] text-text-tertiary">
                    {detectedItems.length >= 2
                      ? `${detectedItems.length} iconos detectados en la barra`
                      : "Usa espacios interactivos o ajusta píxel a píxel"}
                  </div>
                </div>
                <select
                  aria-label="Espacio entre apps"
                  disabled={!novaEnabled}
                  value={novaBetweenSlot}
                  onChange={(e) => setNovaBetweenSlot(Number(e.target.value))}
                  className="rounded-lg border border-border-primary bg-bg-elevated px-2.5 py-1.5 text-[12px] text-text-primary outline-none"
                >
                  {previewApps.slice(0, Math.max(1, previewApps.length - 1)).map((app, i) => {
                    const nextApp = previewApps[i + 1];
                    const slotIdx = i + 1;
                    return (
                      <option key={slotIdx} value={slotIdx}>
                        {nextApp
                          ? `Espacio #${slotIdx}: entre "${app.label}" y "${nextApp.label}"`
                          : `Espacio #${slotIdx}`}
                      </option>
                    );
                  })}
                  <option value={Math.max(1, previewApps.length)}>Al final de las apps</option>
                </select>
              </div>
            )}

            <NovaPlacementEditor
              layout={taskbarLayout} bounds={livePreviewBounds} width={NOVA_WIDTHS[novaSize]}
              center={novaPosition === "manual" ? manualCenter : novaPosition === "left" ? 0.12 : novaPosition === "right" ? 0.84 : 0.56}
              pill={{ title: previewTitle, artist: previewArtist, cover: previewArt, playing: previewPlaying, theme: novaTheme }}
              desktop={windowsDesktop} enabled={novaEnabled} loading={inspectingTaskbar}
              onCapture={() => void refreshTaskbarLayout()} onPlace={placeNova}
            />
          </SettingBlock>

          {/* Ajuste horizontal fino */}
          <SettingRow
            title="Ajuste horizontal fino"
            description="Desplaza Nova píxel a píxel (-240 a +240 px) para evitar encimarse con íconos centrados o recorrer su lugar exacto."
            searchQuery={searchQuery}
            control={
              <div className="flex items-center gap-2.5">
                <input
                  type="range"
                  min={-240}
                  max={240}
                  step={4}
                  disabled={!novaEnabled}
                  value={novaOffsetX}
                  onChange={(e) => setNovaOffsetX(Number(e.target.value))}
                  aria-label="Ajuste horizontal de Nova"
                  className="w-[120px] accent-emerald-400 cursor-pointer"
                />
                <span className="min-w-[54px] text-right font-mono text-[11.5px] text-text-secondary">
                  {novaOffsetX > 0 ? `+${novaOffsetX}` : novaOffsetX} px
                </span>
                {novaOffsetX !== 0 && (
                  <button
                    type="button"
                    disabled={!novaEnabled}
                    onClick={() => setNovaOffsetX(0)}
                    className="rounded-md border border-border-primary px-2 py-0.5 text-[11px] text-text-tertiary hover:text-text-primary"
                  >
                    0 px
                  </button>
                )}
              </div>
            }
          />

          {/* Tamaño del widget */}
          <SettingRow
            title="Tamaño de la cápsula"
            description="Ajusta el ancho de la píldora en la barra de tareas de Windows."
            searchQuery={searchQuery}
            control={
              <SegmentedControl<NovaSize>
                options={NOVA_SIZE_OPTIONS}
                value={novaSize}
                onChange={setNovaSize}
                disabled={!novaEnabled}
                ariaLabel="Tamaño de Nova"
              />
            }
          />

          {/* Color y Tema visual */}
          <SettingRow
            title="Tema y Color (100% Sólido)"
            description="Selecciona la apariencia cromática de Nova. Fondo completamente opaco sin transparencias."
            searchQuery={searchQuery}
            control={
              <SegmentedControl<NovaTheme>
                options={NOVA_THEME_OPTIONS}
                value={novaTheme}
                onChange={setNovaTheme}
                disabled={!novaEnabled}
                ariaLabel="Tema de Nova"
              />
            }
          />

          {/* Fondo Sólido / No translúcido */}
          <SettingRow
            title="Fondo 100% Sólido (No translúcido)"
            description="Garantiza que la píldora y el HUD no sean transparentes y no dejen ver las ventanas de fondo."
            searchQuery={searchQuery}
            control={
              <ToggleSwitch
                checked={novaSolidBg}
                onChange={setNovaSolidBg}
                disabled={!novaEnabled}
              />
            }
          />

          {/* Auto mostrar al reproducir */}
          <SettingRow
            title="Mostrar automáticamente al reproducir"
            description="Muestra Nova en la barra de tareas en cuanto comienza la reproducción de música."
            searchQuery={searchQuery}
            control={
              <ToggleSwitch
                checked={novaAutoShow}
                onChange={setNovaAutoShow}
                disabled={!novaEnabled}
              />
            }
          />

          {/* Atajo global de Nova */}
          <SettingRow
            title="Atajo global de Nova"
            description="Alternar o enfocar el widget de barra de tareas desde cualquier aplicación."
            searchQuery={searchQuery}
            control={
              <div className="flex items-center gap-1.5">
                <AnimatePresence>
                  {novaShortcut !== DEFAULT_NOVA_SHORTCUT && novaEnabled && (
                    <motion.button
                      type="button"
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.9 }}
                      transition={{ duration: 0.1, ease: "easeOut" }}
                      title="Restablecer a Ctrl+Shift+N"
                      aria-label="Restablecer atajo de Nova"
                      onClick={() => {
                        setHeldModifiersNova([]);
                        setIsRecordingNova(false);
                        setNovaShortcut(DEFAULT_NOVA_SHORTCUT);
                      }}
                      className="h-[28px] w-[28px] rounded-lg border-0 outline-none flex items-center justify-center bg-border-alpha-14 hover:bg-border-alpha-20 text-text-secondary hover:text-text-primary transition-colors cursor-pointer select-none active:scale-[0.95]"
                    >
                      <Refresh1Line size={15} />
                    </motion.button>
                  )}
                </AnimatePresence>

                <button
                  ref={recordNovaButtonRef}
                  type="button"
                  disabled={!novaEnabled}
                  onClick={() => {
                    if (novaEnabled) {
                      setHeldModifiersNova([]);
                      setIsRecordingNova((prev) => !prev);
                    }
                  }}
                  className={`h-[28px] px-3 rounded-lg text-[12.5px] font-medium transition-colors flex items-center justify-center border-0 outline-none select-none ${
                    !novaEnabled
                      ? "bg-border-alpha-10 text-text-tertiary cursor-not-allowed opacity-50"
                      : isRecordingNova
                        ? "bg-border-alpha-20 text-text-primary cursor-pointer"
                        : "bg-border-alpha-14 hover:bg-border-alpha-20 text-text-primary cursor-pointer active:scale-[0.99]"
                  }`}
                  style={{ fontFamily: "var(--font-inter), sans-serif" }}
                >
                  <AnimatePresence mode="wait" initial={false}>
                    {isRecordingNova ? (
                      <motion.span
                        key={heldModifiersNova.length > 0 ? heldModifiersNova.join("+") : "waiting"}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.08, ease: "easeOut" }}
                        className={heldModifiersNova.length > 0 ? "leading-none" : "tracking-widest leading-none"}
                      >
                        {heldModifiersNova.length > 0 ? `${heldModifiersNova.join(" + ")} + ...` : "···"}
                      </motion.span>
                    ) : (
                      <motion.span
                        key="display-nova"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.1, ease: "easeOut" }}
                        className="leading-none"
                      >
                        {formatAcceleratorForDisplay(novaShortcut)}
                      </motion.span>
                    )}
                  </AnimatePresence>
                </button>
              </div>
            }
          />
        </div>
      </SettingSection>

      {/* ════════════════════════════════════════════════════════════════════ */}
      {/* SECCIÓN 2: WIDGET FLOTANTE CLÁSICO (OVERLAY)                         */}
      {/* ════════════════════════════════════════════════════════════════════ */}
      <SettingSection>
        <div className="mb-2">
          <h3 className="text-text-primary text-[14px] font-semibold flex items-center gap-2">
            Widget Flotante Clásico (Desktop Overlay)
          </h3>
          <p className="text-text-tertiary text-[12px] mt-0.5">
            Cápsula flotante tradicional en la parte superior de la pantalla. Puedes usarla sola o junto a Nova.
          </p>
        </div>

        <SettingRow
          title={t("settings.overlay.enabled.title") || "Activar widget flotante"}
          description={
            t("settings.overlay.enabled.description") ||
            "Mostrar el reproductor en miniatura flotando en el escritorio."
          }
          titleKey="settings.overlay.enabled.title"
          descKey="settings.overlay.enabled.description"
          searchQuery={searchQuery}
          control={
            <ToggleSwitch
              checked={overlayEnabled}
              onChange={setOverlayEnabled}
            />
          }
        />

        <div
          className={
            overlayEnabled
              ? "flex flex-col divide-y divide-solid divide-border-primary transition-all duration-200"
              : "flex flex-col divide-y divide-solid divide-border-primary opacity-40 grayscale pointer-events-none select-none transition-all duration-200"
          }
        >
          <SettingRow
            title={t("settings.overlay.position.title") || "Posición en el escritorio"}
            description={
              t("settings.overlay.position.description") ||
              "Elige dónde aparece el widget flotante en la pantalla."
            }
            titleKey="settings.overlay.position.title"
            descKey="settings.overlay.position.description"
            searchQuery={searchQuery}
            control={
              <SegmentedControl<OverlayPosition>
                options={positionOptions}
                value={overlayPosition}
                onChange={setOverlayPosition}
                disabled={!overlayEnabled}
                ariaLabel="Posición del Overlay"
              />
            }
          />

          <SettingRow
            title={t("settings.overlay.shortcut.title") || "Atajo global"}
            description={
              t("settings.overlay.shortcut.description") ||
              "Alternar el widget flotante desde cualquier aplicación del sistema."
            }
            titleKey="settings.overlay.shortcut.title"
            descKey="settings.overlay.shortcut.description"
            searchQuery={searchQuery}
            control={
              <div className="flex items-center gap-1.5">
                <AnimatePresence>
                  {overlayShortcut !== DEFAULT_OVERLAY_SHORTCUT && overlayEnabled && (
                    <motion.button
                      type="button"
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.9 }}
                      transition={{ duration: 0.1, ease: "easeOut" }}
                      title={t("settings.overlay.shortcut.reset") || "Restablecer a Alt+Shift+O"}
                      aria-label={t("settings.overlay.shortcut.reset") || "Restablecer atajo"}
                      onClick={() => {
                        setHeldModifiersOverlay([]);
                        setIsRecordingOverlay(false);
                        setOverlayShortcut(DEFAULT_OVERLAY_SHORTCUT);
                      }}
                      className="h-[28px] w-[28px] rounded-lg border-0 outline-none flex items-center justify-center bg-border-alpha-14 hover:bg-border-alpha-20 text-text-secondary hover:text-text-primary transition-colors cursor-pointer select-none active:scale-[0.95]"
                    >
                      <Refresh1Line size={15} />
                    </motion.button>
                  )}
                </AnimatePresence>

                <button
                  ref={recordOverlayButtonRef}
                  type="button"
                  disabled={!overlayEnabled}
                  onClick={() => {
                    if (overlayEnabled) {
                      setHeldModifiersOverlay([]);
                      setIsRecordingOverlay((prev) => !prev);
                    }
                  }}
                  className={`h-[28px] px-3 rounded-lg text-[12.5px] font-medium transition-colors flex items-center justify-center border-0 outline-none select-none ${
                    !overlayEnabled
                      ? "bg-border-alpha-10 text-text-tertiary cursor-not-allowed opacity-50"
                      : isRecordingOverlay
                        ? "bg-border-alpha-20 text-text-primary cursor-pointer"
                        : "bg-border-alpha-14 hover:bg-border-alpha-20 text-text-primary cursor-pointer active:scale-[0.99]"
                  }`}
                  style={{ fontFamily: "var(--font-inter), sans-serif" }}
                >
                  <AnimatePresence mode="wait" initial={false}>
                    {isRecordingOverlay ? (
                      <motion.span
                        key={heldModifiersOverlay.length > 0 ? heldModifiersOverlay.join("+") : "waiting"}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.08, ease: "easeOut" }}
                        className={heldModifiersOverlay.length > 0 ? "leading-none" : "tracking-widest leading-none"}
                      >
                        {heldModifiersOverlay.length > 0 ? `${heldModifiersOverlay.join(" + ")} + ...` : "···"}
                      </motion.span>
                    ) : (
                      <motion.span
                        key="display-overlay"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.1, ease: "easeOut" }}
                        className="leading-none"
                      >
                        {formatAcceleratorForDisplay(overlayShortcut)}
                      </motion.span>
                    )}
                  </AnimatePresence>
                </button>
              </div>
            }
          />

          <SettingRow
            title={
              t("settings.overlay.auto_show_on_minimize.title") ||
              "Auto-mostrar al minimizar"
            }
            description={
              t("settings.overlay.auto_show_on_minimize.description") ||
              "Mostrar automáticamente el widget flotante al minimizar Moodm."
            }
            titleKey="settings.overlay.auto_show_on_minimize.title"
            descKey="settings.overlay.auto_show_on_minimize.description"
            searchQuery={searchQuery}
            control={
              <ToggleSwitch
                checked={autoShowOnMinimize}
                onChange={setAutoShowOnMinimize}
                disabled={!overlayEnabled}
              />
            }
          />

          <SettingRow
            title="Versión visual del widget"
            description="Elige entre la versión Oscura (estudio) o la versión Clara (editorial compacto)."
            searchQuery={searchQuery}
            control={
              <SegmentedControl<OverlayWidgetTheme>
                options={[
                  { value: "dark", label: "Oscuro" },
                  { value: "light", label: "Claro" },
                ]}
                value={overlayWidgetTheme}
                onChange={setOverlayWidgetTheme}
                disabled={!overlayEnabled}
                ariaLabel="Versión visual del widget flotante"
              />
            }
          />

          <SettingBlock
            title="Modelos de Widgets Flotantes"
            description="Elige el diseño que quieres usar en el escritorio."
            searchQuery={searchQuery}
          >
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-2">
              {(
                [
                  { id: "moodm-archive", name: "Moodm original", hint: "Carátula y controles · Pulsa el título para ampliar las letras" },
                  { id: "original", name: "Mood / Moodom", hint: "Cápsula clásica con letras" },
                  { id: "capsule-base", name: "Cápsula", hint: "Píldora completa · Carátula + Controles" },
                  { id: "capsule-mini", name: "Cápsula Compacta", hint: "Píldora · Título + Play" },
                  { id: "capsule-wave", name: "Cápsula Onda", hint: "Píldora · Ecualizador dinámico" },
                  { id: "capsule-controls", name: "Cápsula Controles", hint: "Píldora · Transporte puro" },
                  { id: "window-mini", name: "Reproductor Mini", hint: "Ventana clásica · Control rápido" },
                  { id: "window-expanded", name: "Reproductor Expandido", hint: "Ventana clásica · Barra y controles" },
                ] as { id: OverlayWidgetStyle; name: string; hint: string }[]
              ).map((item) => {
                const active = overlayWidgetStyle === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={!overlayEnabled}
                    onClick={() => setOverlayWidgetStyle(item.id)}
                    aria-pressed={active}
                    className={`text-left rounded-xl p-3 border transition-all cursor-pointer ${
                      active
                        ? "border-white/50 bg-white/12 text-white"
                        : "border-white/10 bg-white/[0.03] text-white/75 hover:bg-white/[0.07]"
                    }`}
                  >
                    <div className="mb-2.5">{renderWidgetModelPreview(item.id)}</div>
                    <div className="text-[12.5px] font-semibold">{item.name}</div>
                    <div className="text-[10.5px] text-white/50 mt-0.5">{item.hint}</div>
                  </button>
                );
              })}
            </div>
          </SettingBlock>

          <SettingBlock
            title="Atajos de comandos del widget"
            description="Comandos rápidos disponibles con el widget flotante abierto o desde Moodm."
            searchQuery={searchQuery}
          >
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2 text-[11px]">
              {[
                ["Ctrl + M / " + formatAcceleratorForDisplay(overlayShortcut), "Mostrar / Ocultar widget"],
                ["Espacio", "Reproducir / Pausar"],
                ["J / K", "Anterior / Siguiente"],
                ["← / →", "Retroceder / Adelantar 5s"],
                ["↑ / ↓", "Subir / Bajar volumen"],
                ["L", "Me gusta / Favorito"],
                ["S / R", "Aleatorio / Repetir"],
                ["E", "Mini ↔ Expandido"],
                ["V", "Cambiar modelo de widget"],
                ["T", "Versión Claro ↔ Oscuro"],
                ["F", "Enfocar ventana Moodm"],
                ["Esc", "Cerrar widget"],
              ].map(([keys, desc]) => (
                <div
                  key={keys}
                  className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5"
                >
                  <span className="text-white/70 truncate">{desc}</span>
                  <kbd className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-white">
                    {keys}
                  </kbd>
                </div>
              ))}
            </div>
          </SettingBlock>

          <SettingRow
            title={t("settings.overlay.always_on_top.title") || "Siempre encima"}
            description={
              t("settings.overlay.always_on_top.description") ||
              "Mantener el widget flotando por encima de otras ventanas."
            }
            titleKey="settings.overlay.always_on_top.title"
            descKey="settings.overlay.always_on_top.description"
            searchQuery={searchQuery}
            control={
              <ToggleSwitch
                checked={overlayAlwaysOnTop}
                onChange={setOverlayAlwaysOnTop}
                disabled={!overlayEnabled}
              />
            }
          />
        </div>
      </SettingSection>

      {/* MOODM MESH 0.7 — Kill Switch & Live Bridge Status */}
      <SettingSection label="MOODM MESH 0.7 (Puente nativo)">
        <div className="space-y-3">
          <SettingRow
            title="Activar MOODM MESH (Kill Switch)"
            description="Desactivado por defecto. Al apagarlo, Moodm regresa al sistema legacy inmediatamente sin reiniciar."
            searchQuery={searchQuery}
            control={
              <ToggleSwitch
                checked={Boolean(meshStatus?.enabled)}
                onChange={(next) => {
                  void setMeshConfig({ enabled: next });
                }}
              />
            }
          />

          <SettingRow
            title="Modo solo lectura (Read-Only)"
            description="Bloquea controles multimedia en MESH mientras validas la sincronización del widget. Nunca modifica moodm.db."
            searchQuery={searchQuery}
            control={
              <ToggleSwitch
                checked={meshStatus ? meshStatus.readOnly : true}
                onChange={(next) => {
                  void setMeshConfig({ readOnly: next });
                }}
                disabled={!meshStatus?.enabled}
              />
            }
          />

          <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-[11px] text-white/75 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-white">Estado del puente</span>
              <span
                className={
                  meshStatus?.status === "connected" && !meshStatus?.fallbackActive
                    ? "rounded-full bg-emerald-500/20 px-2 py-0.5 text-emerald-300 font-medium"
                    : meshStatus?.fallbackActive || meshStatus?.status === "reconnecting"
                      ? "rounded-full bg-amber-500/20 px-2 py-0.5 text-amber-300 font-medium"
                      : "rounded-full bg-white/10 px-2 py-0.5 text-white/60 font-medium"
                }
              >
                {!meshStatus?.enabled
                  ? "Desactivado (Legacy)"
                  : meshStatus.status === "connected" && !meshStatus.fallbackActive
                    ? "Conectado (MESH)"
                    : meshStatus.status === "reconnecting"
                      ? `Reconectando (${meshStatus.restartCount}/${meshStatus.maxRestarts})`
                      : meshStatus.fallbackActive
                        ? "Fallback Legacy"
                        : meshStatus.status}
              </span>
            </div>
            {meshStatus?.snapshot ? (
              <div className="flex items-center justify-between gap-2 text-white/80">
                <span className="truncate">
                  {meshStatus.snapshot.sourceId}: <strong>{meshStatus.snapshot.title}</strong> — {meshStatus.snapshot.artist}
                </span>
                <span className="shrink-0 font-mono text-[10px] text-white/55">
                  {meshStatus.snapshot.state}
                  {typeof meshStatus.lastLatencyUs === "number"
                    ? ` · ${(meshStatus.lastLatencyUs / 1000).toFixed(1)} ms`
                    : ""}
                </span>
              </div>
            ) : (
              <div className="text-white/50">
                {meshStatus?.enabled
                  ? "Esperando sesión multimedia activa en Windows..."
                  : "Activa el interruptor para observar sesiones reales de Windows mediante MESH."}
              </div>
            )}
            {meshStatus?.lastError ? (
              <div className="text-[10px] text-amber-300/90 truncate">Último aviso: {meshStatus.lastError}</div>
            ) : null}
          </div>
        </div>
      </SettingSection>
    </div>
  );
}

export default OverlayTab;
