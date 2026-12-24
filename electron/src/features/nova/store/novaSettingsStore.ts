import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type { NovaPosition, NovaSize, NovaTheme, NovaSettings } from "../contracts";

interface NovaSettingsState extends NovaSettings {
  setEnabled: (enabled: boolean) => void;
  setPosition: (position: NovaPosition) => void;
  placeAt: (center: number) => void;
  setSize: (size: NovaSize) => void;
  setTheme: (theme: NovaTheme) => void;
  setSolidBackground: (solid: boolean) => void;
  setShortcut: (shortcut: string) => void;
  setAutoShowOnPlay: (autoShow: boolean) => void;
  setAlwaysOnTop: (alwaysOnTop: boolean) => void;
  setOffsetX: (offsetX: number) => void;
  setBetweenSlot: (slot: number) => void;
}

const DEFAULT_SETTINGS: NovaSettings = {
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
};

function notifyElectron(patch: Partial<NovaSettings>) {
  if (typeof window !== "undefined" && window.moodmElectron?.updateNovaSettings) {
    window.moodmElectron.updateNovaSettings(patch);
  }
}

export const useNovaSettingsStore = create<NovaSettingsState>()(
  persist(
    (set) => ({
      ...DEFAULT_SETTINGS,
      setEnabled: (enabled) => {
        set({ enabled });
        notifyElectron({ enabled });
      },
      setPosition: (position) => {
        set({ position });
        notifyElectron({ position });
      },
      placeAt: (center) => {
        if (!Number.isFinite(center)) return;
        const patch = { position: "manual" as const, manualCenter: Math.max(0, Math.min(1, center)), offsetX: 0 };
        set(patch);
        notifyElectron(patch);
      },
      setSize: (size) => {
        set({ size });
        notifyElectron({ size });
      },
      setTheme: (theme) => {
        set({ theme });
        notifyElectron({ theme });
      },
      setSolidBackground: (solidBackground) => {
        set({ solidBackground });
        notifyElectron({ solidBackground });
      },
      setShortcut: (shortcut) => {
        set({ shortcut });
        notifyElectron({ shortcut });
      },
      setAutoShowOnPlay: (autoShowOnPlay) => {
        set({ autoShowOnPlay });
        notifyElectron({ autoShowOnPlay });
      },
      setAlwaysOnTop: (alwaysOnTop) => {
        set({ alwaysOnTop });
        notifyElectron({ alwaysOnTop });
      },
      setOffsetX: (offsetX) => {
        const clamped = Math.max(-400, Math.min(400, Math.round(offsetX)));
        set({ offsetX: clamped });
        notifyElectron({ offsetX: clamped });
      },
      setBetweenSlot: (slot) => {
        const clean = Math.max(0, Math.min(20, Math.round(slot)));
        set({ betweenSlot: clean });
        notifyElectron({ betweenSlot: clean });
      },
    }),
    {
      name: "moodm_nova_settings_v1",
      storage: createJSONStorage(() => localStorage),
    },
  ),
);
