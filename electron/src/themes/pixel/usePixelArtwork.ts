import { useEffect } from 'react';

const STYLE_ELEMENT_ID = 'moodm-pixel-artwork-css';

/**
 * Lightweight Pixel Edition artwork styling via GPU/compositor `image-rendering: pixelated`
 * without `MutationObserver` on `document.body`, layout reflows (`getBoundingClientRect`),
 * or synchronous canvas `getImageData` / `toDataURL` loops.
 */
export function usePixelArtwork(enabled: boolean) {
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    if (!enabled) {
      root.removeAttribute('data-pixel-covers');
      document.getElementById(STYLE_ELEMENT_ID)?.remove();
      return;
    }

    root.setAttribute('data-pixel-covers', 'true');
    let styleEl = document.getElementById(STYLE_ELEMENT_ID) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = STYLE_ELEMENT_ID;
      styleEl.textContent =
        ':root[data-pixel-covers="true"] :is(.moodm-shell, .moodm-widget, .moodm-access) img:not([data-no-pixel="true"]):not(.moodm-lyrics-bg-art) { image-rendering: pixelated; image-rendering: crisp-edges; }';
      document.head.appendChild(styleEl);
    }

    return () => {
      root.removeAttribute('data-pixel-covers');
      document.getElementById(STYLE_ELEMENT_ID)?.remove();
    };
  }, [enabled]);
}
