import { useEffect } from "react";
import { useNovaSettingsStore } from "../store/novaSettingsStore";

export function useNovaSync() {
  useEffect(() => {
    const s = useNovaSettingsStore.getState();
    window.moodmElectron?.updateNovaSettings?.({
      enabled: s.enabled,
      position: s.position,
      size: s.size,
      manualCenter: s.manualCenter,
      theme: s.theme,
      solidBackground: s.solidBackground,
      shortcut: s.shortcut,
      autoShowOnPlay: s.autoShowOnPlay,
      alwaysOnTop: s.alwaysOnTop,
      offsetX: s.offsetX ?? 0,
      betweenSlot: s.betweenSlot ?? 1,
    });
  }, []);

  return null;
}
