/**
 * Suspends continuous requestAnimationFrame render loops and pauses CSS @keyframes / heavy backdrop-filters
 * whenever the window is minimized, hidden to tray, or document.hidden is true.
 */
let installed = false;

export function installBackgroundPerformanceGuard(): void {
  if (installed || typeof window === 'undefined' || typeof document === 'undefined') return;
  installed = true;

  let windowExplicitlyHidden = false;
  const nativeRaf = window.requestAnimationFrame.bind(window);
  const nativeCaf = window.cancelAnimationFrame.bind(window);
  const deferredCallbacks = new Map<number, FrameRequestCallback>();
  let syntheticIdCounter = 900_000_000;

  const isBackgrounded = () => document.hidden || windowExplicitlyHidden;

  const syncIdleFlag = () => {
    const idle = isBackgrounded();
    if (idle) {
      document.documentElement.dataset.appIdle = 'true';
    } else {
      delete document.documentElement.dataset.appIdle;
      if (deferredCallbacks.size > 0) {
        const queued = Array.from(deferredCallbacks.values());
        deferredCallbacks.clear();
        nativeRaf((ts) => {
          for (const cb of queued) {
            try {
              cb(ts);
            } catch {
              // Ignore individual frame callback errors
            }
          }
        });
      }
    }
  };

  window.requestAnimationFrame = ((callback: FrameRequestCallback): number => {
    if (!isBackgrounded()) {
      return nativeRaf(callback);
    }
    const id = ++syntheticIdCounter;
    deferredCallbacks.set(id, callback);
    return id;
  }) as typeof window.requestAnimationFrame;

  window.cancelAnimationFrame = ((handle: number): void => {
    if (deferredCallbacks.delete(handle)) return;
    nativeCaf(handle);
  }) as typeof window.cancelAnimationFrame;

  document.addEventListener('visibilitychange', syncIdleFlag, { passive: true });
  window.moodmElectron?.onWindowStateChange?.((state: any) => {
    windowExplicitlyHidden = Boolean(state?.isMinimized) || state?.isVisible === false;
    syncIdleFlag();
  });

  syncIdleFlag();
}
