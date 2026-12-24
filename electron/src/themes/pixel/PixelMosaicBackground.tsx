import { useEffect, useRef } from 'react';
import { useAppearance } from '../ThemeProvider';
import type { PixelPalette } from '../theme-types';

const BAYER_4X4 = [
  [0 / 16, 8 / 16, 2 / 16, 10 / 16],
  [12 / 16, 4 / 16, 14 / 16, 6 / 16],
  [3 / 16, 11 / 16, 1 / 16, 9 / 16],
  [15 / 16, 7 / 16, 13 / 16, 5 / 16],
];

const PALETTE_BASE_RGB: Record<PixelPalette, readonly [number, number, number]> = {
  midnight: [17, 18, 23],
  'warm-crt': [21, 17, 16],
  moss: [16, 21, 18],
  mono: [17, 17, 17],
};

function parseRgbString(value: string | undefined, fallback: readonly [number, number, number]): [number, number, number] {
  if (!value) return [fallback[0], fallback[1], fallback[2]];
  const parts = value
    .trim()
    .split(/[\s,]+/)
    .map((n) => Number.parseFloat(n));
  if (parts.length >= 3 && parts.slice(0, 3).every((n) => Number.isFinite(n))) {
    return [
      Math.max(0, Math.min(255, parts[0])),
      Math.max(0, Math.min(255, parts[1])),
      Math.max(0, Math.min(255, parts[2])),
    ];
  }
  return [fallback[0], fallback[1], fallback[2]];
}

/** Deterministic integer hash for subtle per-pixel tile variation. */
function tileHash(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) ^ 0x5bf03635;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

function quantizeChannel(value: number, ditherBias: number, step = 6): number {
  const adjusted = value + ditherBias * step;
  const q = Math.round(adjusted / step) * step;
  return Math.max(0, Math.min(255, q));
}

export interface PixelMosaicBackgroundProps {
  image?: string | null;
  primaryRgb?: string;
  secondaryRgb?: string;
  accentRgb?: string;
  variant?: 'shell' | 'immersive';
}

/**
 * Modern HD pixel-by-pixel mosaic background.
 * Samples the real background / album artwork per grid cell and renders each pixel
 * square with its own independent color, Bayer dithering, and subtle tile depth.
 */
export function PixelMosaicBackground({
  image,
  primaryRgb,
  secondaryRgb,
  accentRgb,
  variant = 'shell',
}: PixelMosaicBackgroundProps) {
  const { settings, isPixelEdition, isDocumentVisible } = useAppearance();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedImageRef = useRef<{ url: string; img: HTMLImageElement } | null>(null);

  const shouldAnimate =
    isPixelEdition &&
    settings.animatedBackground &&
    !settings.reduceMotion &&
    isDocumentVisible;

  useEffect(() => {
    if (!isPixelEdition) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      return;
    }
    if (!ctx) return;

    let cancelled = false;
    let timerId: number | null = null;
    let resizeRafId: number | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let frameStep = 0;

    const paletteBase = PALETTE_BASE_RGB[settings.pixelPalette] ?? PALETTE_BASE_RGB.midnight;
    const isMono = settings.pixelPalette === 'mono';

    const colPrimary = parseRgbString(primaryRgb, [86, 124, 156]);
    const colSecondary = parseRgbString(secondaryRgb, [118, 86, 146]);
    const colAccent = parseRgbString(accentRgb, colPrimary);

    // Precomputed static RGB channels per grid cell so animation frames only apply shimmer
    let cachedGridKey = '';
    let cachedCols = 0;
    let cachedRows = 0;
    let cachedBaseRgb: Uint8Array | null = null;

    const sampleArtworkGrid = (
      img: HTMLImageElement,
      cols: number,
      rows: number,
    ): Uint8ClampedArray | null => {
      try {
        const off = document.createElement('canvas');
        off.width = cols;
        off.height = rows;
        const offCtx = off.getContext('2d', { willReadFrequently: true });
        if (!offCtx) return null;

        const iw = img.naturalWidth || cols;
        const ih = img.naturalHeight || rows;
        const scale = Math.max(cols / iw, rows / ih);
        const dw = iw * scale;
        const dh = ih * scale;
        const dx = (cols - dw) / 2;
        const dy = (rows - dh) / 2;

        offCtx.imageSmoothingEnabled = true;
        offCtx.imageSmoothingQuality = 'low';
        offCtx.drawImage(img, dx, dy, dw, dh);
        return offCtx.getImageData(0, 0, cols, rows).data;
      } catch {
        return null;
      }
    };

    const computeGridDimensions = () => {
      const parent = canvas.parentElement;
      const w = Math.max(320, Math.round(parent?.clientWidth || window.innerWidth || 1200));
      const h = Math.max(200, Math.round(parent?.clientHeight || window.innerHeight || 780));
      // Low internal grid resolution scaled up smoothly via CSS `image-rendering: pixelated`
      const cols = Math.max(24, Math.min(48, Math.ceil(w / 28)));
      const rows = Math.max(16, Math.min(32, Math.ceil(h / 28)));
      return { cols, rows };
    };

    const ensureBaseGrid = (cols: number, rows: number) => {
      const activeImg =
        image && loadedImageRef.current?.url === image && loadedImageRef.current.img.complete
          ? loadedImageRef.current.img
          : null;
      const nextKey = `${cols}x${rows}|${activeImg ? image : ''}`;
      if (cachedBaseRgb && cachedGridKey === nextKey) return;

      cachedGridKey = nextKey;
      cachedCols = cols;
      cachedRows = rows;
      const base = new Uint8Array(cols * rows * 3);
      const artPixels = activeImg ? sampleArtworkGrid(activeImg, cols, rows) : null;
      const artMix = variant === 'immersive' ? 0.56 : 0.42;
      const fieldMix = variant === 'immersive' ? 0.34 : 0.28;

      for (let y = 0; y < rows; y++) {
        const ny = y / Math.max(1, rows - 1);
        for (let x = 0; x < cols; x++) {
          const nx = x / Math.max(1, cols - 1);

          const d1 = Math.max(0, 1 - Math.hypot((nx - 0.76) * 1.15, ny - 0.18) * 1.18);
          const d2 = Math.max(0, 1 - Math.hypot((nx - 0.16) * 1.15, ny - 0.82) * 1.18);
          const d3 = Math.max(0, 1 - Math.hypot(nx - 0.5, ny - 0.48) * 1.45);
          const wSum = d1 + d2 + d3 + 0.001;

          const fieldR = (colPrimary[0] * d1 + colSecondary[0] * d2 + colAccent[0] * d3) / wSum;
          const fieldG = (colPrimary[1] * d1 + colSecondary[1] * d2 + colAccent[1] * d3) / wSum;
          const fieldB = (colPrimary[2] * d1 + colSecondary[2] * d2 + colAccent[2] * d3) / wSum;

          let r = paletteBase[0];
          let g = paletteBase[1];
          let b = paletteBase[2];

          if (artPixels) {
            const idx = (y * cols + x) * 4;
            const ar = artPixels[idx];
            const ag = artPixels[idx + 1];
            const ab = artPixels[idx + 2];
            r = paletteBase[0] * (1 - artMix - fieldMix * 0.5) + ar * artMix + fieldR * (fieldMix * 0.5);
            g = paletteBase[1] * (1 - artMix - fieldMix * 0.5) + ag * artMix + fieldG * (fieldMix * 0.5);
            b = paletteBase[2] * (1 - artMix - fieldMix * 0.5) + ab * artMix + fieldB * (fieldMix * 0.5);
          } else {
            const glowStrength = Math.min(0.68, (d1 + d2 + d3 * 0.6) * fieldMix * 1.6);
            r = paletteBase[0] * (1 - glowStrength) + fieldR * glowStrength;
            g = paletteBase[1] * (1 - glowStrength) + fieldG * glowStrength;
            b = paletteBase[2] * (1 - glowStrength) + fieldB * glowStrength;
          }

          const edgeDist = Math.hypot((nx - 0.5) * 1.18, (ny - 0.48) * 1.12);
          const vignette = Math.max(0.46, 1 - Math.max(0, edgeDist - 0.25) * 0.62);
          const outIdx = (y * cols + x) * 3;
          base[outIdx] = Math.max(0, Math.min(255, Math.round(r * vignette)));
          base[outIdx + 1] = Math.max(0, Math.min(255, Math.round(g * vignette)));
          base[outIdx + 2] = Math.max(0, Math.min(255, Math.round(b * vignette)));
        }
      }
      cachedBaseRgb = base;
    };

    const drawMosaic = () => {
      if (cancelled) return;
      const { cols, rows } = computeGridDimensions();

      if (canvas.width !== cols || canvas.height !== rows) {
        canvas.width = cols;
        canvas.height = rows;
      }

      ensureBaseGrid(cols, rows);
      const base = cachedBaseRgb;
      if (!base) return;

      ctx.imageSmoothingEnabled = false;
      const phase = frameStep * 0.45;

      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const outIdx = (y * cols + x) * 3;
          const hVal = tileHash(x, y);
          const shimmer = shouldAnimate
            ? Math.sin(phase + hVal * 6.283 + (x + y) * 0.14) * (hVal > 0.72 ? 5.5 : 2.0)
            : 0;
          const pixelMicroBias = (hVal - 0.5) * 13 + shimmer;
          const bayer = BAYER_4X4[y & 3][x & 3] - 0.5;

          let r = quantizeChannel(base[outIdx] + pixelMicroBias, bayer, 5);
          let g = quantizeChannel(base[outIdx + 1] + pixelMicroBias, bayer, 5);
          let b = quantizeChannel(base[outIdx + 2] + pixelMicroBias, bayer, 5);

          if (isMono) {
            const luma = Math.round(r * 0.299 + g * 0.587 + b * 0.114);
            r = luma;
            g = luma;
            b = luma;
          }

          ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    };

    if (image && loadedImageRef.current?.url !== image) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (cancelled) return;
        loadedImageRef.current = { url: image, img };
        cachedGridKey = '';
        drawMosaic();
      };
      img.onerror = () => {
        if (cancelled) return;
        loadedImageRef.current = null;
        cachedGridKey = '';
        drawMosaic();
      };
      img.src = image;
    }

    drawMosaic();

    if (typeof ResizeObserver !== 'undefined' && canvas.parentElement) {
      resizeObserver = new ResizeObserver(() => {
        if (resizeRafId !== null) return;
        resizeRafId = window.requestAnimationFrame(() => {
          resizeRafId = null;
          if (cancelled) return;
          const { cols, rows } = computeGridDimensions();
          if (cols !== cachedCols || rows !== cachedRows) {
            drawMosaic();
          }
        });
      });
      resizeObserver.observe(canvas.parentElement);
    }

    if (shouldAnimate) {
      timerId = window.setInterval(() => {
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
        frameStep = (frameStep + 1) % 64;
        drawMosaic();
      }, 650);
    }

    return () => {
      cancelled = true;
      resizeObserver?.disconnect();
      if (resizeRafId !== null) window.cancelAnimationFrame(resizeRafId);
      if (timerId !== null) window.clearInterval(timerId);
    };
  }, [
    isPixelEdition,
    image,
    primaryRgb,
    secondaryRgb,
    accentRgb,
    variant,
    settings.pixelPalette,
    shouldAnimate,
  ]);

  if (!isPixelEdition) return null;

  return (
    <canvas
      ref={canvasRef}
      className="pixel-mosaic-canvas"
      style={{ imageRendering: 'pixelated' }}
      aria-hidden="true"
    />
  );
}
