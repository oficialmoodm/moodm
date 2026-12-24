export type RGB = [number, number, number]; // Valores 0..1 para WebGL
export type CoverPalette = [RGB, RGB, RGB, RGB, RGB]; // [Base oscura, Acento 1, Acento 2, Acento 3, Acento 4]

export const FALLBACK_COVER_PALETTE: CoverPalette = [
  [0.07, 0.06, 0.06],
  [0.82, 0.14, 0.18],
  [0.24, 0.48, 0.78],
  [0.42, 0.72, 0.22],
  [0.85, 0.62, 0.14],
];

const paletteCache = new Map<string, CoverPalette>();

function colorDistance(a: RGB, b: RGB): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function getSaturation(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
}

function getLuminance(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

async function resolveSafeCoverSrc(imageUrl: string): Promise<string> {
  if (!imageUrl) return '';
  if (imageUrl.startsWith('data:') || imageUrl.startsWith('blob:') || imageUrl.startsWith('moodm:')) {
    return imageUrl;
  }
  if (typeof window !== 'undefined' && /^https?:\/\//i.test(imageUrl)) {
    if (window.moodmElectron?.moodmImageProxy) {
      const proxied = await window.moodmElectron.moodmImageProxy(imageUrl).catch(() => null);
      if (proxied) return proxied;
    } else if (!window.moodmElectron) {
      return `/api/image-proxy?url=${encodeURIComponent(imageUrl)}`;
    }
  }
  return imageUrl;
}

/**
 * Extrae 5 colores optimizados para fondo animado desde cualquier URL de portada:
 * [Base oscura, Acento 1, Acento 2, Acento 3, Acento 4].
 * Descarta blancos/grises neutros quemados y pondera frecuencia + saturación.
 */
export async function extractCoverPalette(imageUrl: string): Promise<CoverPalette> {
  if (!imageUrl || typeof document === 'undefined') return FALLBACK_COVER_PALETTE;
  const cached = paletteCache.get(imageUrl);
  if (cached) return cached;

  const safeSrc = await resolveSafeCoverSrc(imageUrl);
  if (!safeSrc) return FALLBACK_COVER_PALETTE;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';

    img.onload = () => {
      try {
        const size = 64;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return resolve(FALLBACK_COVER_PALETTE);

        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        const buckets = new Map<
          string,
          { r: number; g: number; b: number; count: number; score: number }
        >();

        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 200) continue; // Ignorar píxeles transparentes

          const r = data[i] / 255;
          const g = data[i + 1] / 255;
          const b = data[i + 2] / 255;

          const lum = getLuminance(r, g, b);
          const sat = getSaturation(r, g, b);

          // Descartar blancos quemados (fondos de portada) y negros absolutos
          if ((lum > 0.92 && sat < 0.15) || lum < 0.03) continue;

          const key = `${Math.round(r * 10)}-${Math.round(g * 10)}-${Math.round(b * 10)}`;
          const entry = buckets.get(key) || { r: 0, g: 0, b: 0, count: 0, score: 0 };

          entry.r += r;
          entry.g += g;
          entry.b += b;
          entry.count += 1;
          // Pondera frecuencia + saturación para que destaquen los colores vivos
          entry.score += 1 + sat * 3.2;
          buckets.set(key, entry);
        }

        const candidates = Array.from(buckets.values())
          .map((b) => ({
            rgb: [b.r / b.count, b.g / b.count, b.b / b.count] as RGB,
            score: b.score,
            lum: getLuminance(b.r / b.count, b.g / b.count, b.b / b.count),
          }))
          .sort((a, b) => b.score - a.score);

        if (candidates.length === 0) return resolve(FALLBACK_COVER_PALETTE);

        // 1. Elegir 4 acentos visualmente distintos entre sí
        const accents: RGB[] = [];
        for (const c of candidates) {
          if (accents.length >= 4) break;
          const isDistinct = accents.every((chosen) => colorDistance(chosen, c.rgb) > 0.22);
          if (isDistinct) accents.push(c.rgb);
        }

        // Rellenar si la portada es monocromática (ej. blanco y negro)
        while (accents.length < 4) {
          const base = accents[0] || [0.35, 0.35, 0.38];
          const factor = 0.75 - accents.length * 0.12;
          accents.push([base[0] * factor, base[1] * factor, base[2] * factor]);
        }

        // 2. Generar color base oscuro derivado del acento principal (garantiza contraste para letras)
        const primary = accents[0];
        const darkBase: RGB = [
          Math.min(primary[0] * 0.22, 0.14),
          Math.min(primary[1] * 0.22, 0.14),
          Math.min(primary[2] * 0.22, 0.14),
        ];

        const result: CoverPalette = [darkBase, accents[0], accents[1], accents[2], accents[3]];
        if (paletteCache.size >= 48) {
          const firstKey = paletteCache.keys().next().value;
          if (firstKey) paletteCache.delete(firstKey);
        }
        paletteCache.set(imageUrl, result);
        resolve(result);
      } catch {
        resolve(FALLBACK_COVER_PALETTE);
      }
    };

    img.onerror = () => resolve(FALLBACK_COVER_PALETTE);
    img.src = safeSrc;
  });
}
