import { useEffect, useState } from "react";

export interface WindowControlsProps {
  className?: string;
  variant?: "default" | "glass" | "island";
  style?: React.CSSProperties;
  isFullscreen?: boolean;
}

export default function WindowControls({
  className = "",
  style,
}: WindowControlsProps) {
  const [isWindowFullScreen, setIsWindowFullScreen] = useState(false);
  const [isWindowMaximized, setIsWindowMaximized] = useState(false);

  useEffect(() => {
    if (!window.moodmElectron) return;

    // hydrate initial os window state
    window.moodmElectron.isFullScreen?.().then((fs) => {
      if (typeof fs === "boolean") setIsWindowFullScreen(fs);
    });
    window.moodmElectron.isMaximized?.().then((max) => {
      if (typeof max === "boolean") setIsWindowMaximized(max);
    });

    // live sync across os fullscreen transitions & maximize toggles
    const unsubscribe = window.moodmElectron.onWindowStateChange?.((state) => {
      setIsWindowFullScreen(state.isFullScreen);
      setIsWindowMaximized(state.isMaximized);
    });

    return () => {
      unsubscribe?.();
    };
  }, []);

  const isHyprland = window.moodmElectron?.isHyprland ?? false;

  const handleMinimize = () => {
    // macos fullscreen spaces and hyprland tiling wm prohibit/ignore minimizing
    if (isWindowFullScreen || isHyprland) return;
    window.moodmElectron?.minimize();
  };

  const handleMaximize = () => {
    window.moodmElectron?.toggleMaximize();
  };

  const handleClose = () => {
    window.moodmElectron?.close();
  };

  const isMinimizeDisabled = isWindowFullScreen || isHyprland;

  return (
    <div
      style={style}
      className={`moodm-window-controls ${className}`.trim()}
    >
      <div
        data-no-window-drag
        className="moodm-wc-strip"
      >
        <button
          type="button"
          onClick={isMinimizeDisabled ? undefined : handleMinimize}
          disabled={isMinimizeDisabled}
          aria-disabled={isMinimizeDisabled}
          className={`moodm-wc-btn moodm-wc-min${isMinimizeDisabled ? " is-disabled" : ""}`}
          aria-label="Minimize"
          title={isMinimizeDisabled ? undefined : "Minimizar"}
        >
          <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
            <path d="M2 6.5H10" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
          </svg>
        </button>
        <button
          type="button"
          onClick={handleMaximize}
          className="moodm-wc-btn moodm-wc-max"
          aria-label={
            isWindowFullScreen
              ? "Exit Fullscreen"
              : isWindowMaximized
                ? "Restore"
                : "Maximize"
          }
          title={
            isWindowFullScreen
              ? "Salir de pantalla completa"
              : isWindowMaximized
                ? "Restaurar"
                : "Maximizar"
          }
        >
          {isWindowMaximized ? (
            <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <rect x="2" y="3.8" width="6.2" height="6.2" rx="1.4" stroke="currentColor" strokeWidth="1.25" />
              <path d="M4.2 3.8V2.8C4.2 2.25 4.65 1.8 5.2 1.8H9.2C9.75 1.8 10.2 2.25 10.2 2.8V6.8C10.2 7.35 9.75 7.8 9.2 7.8H8.2" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
            </svg>
          ) : (
            <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <rect x="2.1" y="2.1" width="7.8" height="7.8" rx="1.8" stroke="currentColor" strokeWidth="1.25" />
            </svg>
          )}
        </button>
        <button
          type="button"
          onClick={handleClose}
          className="moodm-wc-btn moodm-wc-close"
          aria-label="Close"
          title="Cerrar"
        >
          <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
            <path d="M2.6 2.6L9.4 9.4M9.4 2.6L2.6 9.4" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
          </svg>
        </button>
      </div>
    </div>
  );
}
