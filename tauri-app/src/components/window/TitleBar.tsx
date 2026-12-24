import "./TitleBar.css";

export function TitleBar() {
  const handleMinimize = async () => {
    try {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      getCurrentWindow().minimize();
    } catch {
      console.log("Window minimize requested (browser mode)");
    }
  };

  const handleToggleMaximize = async () => {
    try {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      getCurrentWindow().toggleMaximize();
    } catch {
      console.log("Window maximize requested (browser mode)");
    }
  };

  const handleClose = async () => {
    try {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      getCurrentWindow().close();
    } catch {
      console.log("Window close requested (browser mode)");
    }
  };

  return (
    <header
      className="official-titlebar"
      data-tauri-drag-region
      onDoubleClick={handleToggleMaximize}
    >
      <div className="titlebar-left" data-tauri-drag-region />

      <div className="titlebar-right">
        <span className="titlebar-date" data-tauri-drag-region>
          Lunes, 22 de septiembre
        </span>

        <div className="window-controls">
          <button
            type="button"
            className="window-control-btn"
            aria-label="Minimizar"
            title="Minimizar"
            onClick={handleMinimize}
          >
            <svg viewBox="0 0 10 1" fill="currentColor">
              <rect width="10" height="1" />
            </svg>
          </button>
          <button
            type="button"
            className="window-control-btn"
            aria-label="Maximizar"
            title="Maximizar"
            onClick={handleToggleMaximize}
          >
            <svg viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1">
              <rect x="0.5" y="0.5" width="9" height="9" />
            </svg>
          </button>
          <button
            type="button"
            className="window-control-btn close"
            aria-label="Cerrar a la bandeja"
            title="Cerrar a la bandeja"
            onClick={handleClose}
          >
            <svg viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.2">
              <path d="M1 1L9 9M9 1L1 9" />
            </svg>
          </button>
        </div>
      </div>
    </header>
  );
}
