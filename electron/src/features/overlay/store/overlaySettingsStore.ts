import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type { OverlayPosition, OverlaySettings, OverlayWidgetStyle, OverlayWidgetTheme } from "../contracts";
import { normalizeShortcutToEnglish } from "../lib/shortcutUtils";

interface OverlaySettingsState extends OverlaySettings {
  widgetStyle: OverlayWidgetStyle;
  widgetTheme: OverlayWidgetTheme;
  setEnabled: (enabled: boolean) => void;
  setPosition: (position: OverlayPosition) => void;
  setShortcut: (shortcut: string) => void;
  setAutoShowOnMinimize: (autoShowOnMinimize: boolean) => void;
  setAlwaysOnTop: (alwaysOnTop: boolean) => void;
  setWidgetStyle: (widgetStyle: OverlayWidgetStyle) => void;
  setWidgetTheme: (widgetTheme: OverlayWidgetTheme) => void;
}

const DEFAULT_SETTINGS: OverlaySettings & {
  widgetStyle: OverlayWidgetStyle;
  widgetTheme: OverlayWidgetTheme;
} = {
  enabled: true,
  position: "top-center",
  shortcut: "Control+0",
  autoShowOnMinimize: true,
  alwaysOnTop: true,
  widgetStyle: "capsule-base",
  widgetTheme: "dark",
};

function notifyElectron(patch: Partial<OverlaySettings>) {
  if (typeof window !== "undefined" && window.moodmElectron?.updateOverlaySettings) {
    window.moodmElectron.updateOverlaySettings(patch);
  }
}

export const useOverlaySettingsStore = create<OverlaySettingsState>()(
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
      setShortcut: (rawShortcut) => {
        const shortcut = normalizeShortcutToEnglish(rawShortcut) || DEFAULT_SETTINGS.shortcut;
        set({ shortcut });
        notifyElectron({ shortcut });
      },
      setAutoShowOnMinimize: (autoShowOnMinimize) => {
        set({ autoShowOnMinimize });
        notifyElectron({ autoShowOnMinimize });
      },
      setAlwaysOnTop: (alwaysOnTop) => {
        set({ alwaysOnTop });
        notifyElectron({ alwaysOnTop });
      },
      setWidgetStyle: (widgetStyle) => {
        set({ widgetStyle });
        try {
          localStorage.setItem("moodm_widget_style_v15", widgetStyle);
        } catch {}
        notifyElectron({ widgetStyle });
      },
      setWidgetTheme: (widgetTheme) => {
        set({ widgetTheme });
        try {
          localStorage.setItem("moodm_widget_theme_v15", widgetTheme);
        } catch {}
        notifyElectron({ widgetTheme });
      },
    }),
    {
      name: "moodm_overlay_settings_v1",
      storage: createJSONStorage(() => localStorage),
      onRehydrateStorage: () => (state) => {
        if (state?.shortcut) {
          state.shortcut = normalizeShortcutToEnglish(state.shortcut) || DEFAULT_SETTINGS.shortcut;
        }
      },
    }
  )
);
