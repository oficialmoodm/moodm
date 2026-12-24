export type RGB = readonly [number, number, number];
export type Palette = { primary: RGB; secondary: RGB };
const fallback: Palette = { primary: [86, 96, 88], secondary: [87, 73, 63] };
/** Select the most common visible color groups, avoiding nearly black/white pixels. */
export function paletteFromPixels(pixels: Uint8ClampedArray): Palette {
  const groups = new Map<string, { r: number; g: number; b: number; count: number }>();
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    const [r,g,b,a] = [pixels[i],pixels[i+1],pixels[i+2],pixels[i+3]];
    const light = (r + g + b) / 3;
    if (a < 128 || light < 20 || light > 235) continue;
    const key = `${r >> 5},${g >> 5},${b >> 5}`;
    const group = groups.get(key) || { r:0, g:0, b:0, count:0 };
    group.r += r; group.g += g; group.b += b; group.count++; groups.set(key,group);
  }
  const ordered = [...groups.values()].sort((a,b) => b.count-a.count);
  if (!ordered.length) return fallback;
  const color = (g: typeof ordered[number]): RGB => [Math.round(g.r/g.count),Math.round(g.g/g.count),Math.round(g.b/g.count)];
  const primary = color(ordered[0]);
  const second = ordered.find(g => { const c = color(g); return Math.abs(c[0]-primary[0]) + Math.abs(c[1]-primary[1]) + Math.abs(c[2]-primary[2]) > 65; });
  return { primary, secondary: second ? color(second) : primary };
}
const cache = new Map<string, Palette>();
const inFlight = new Map<string, Promise<Palette>>();

function isAutoCoverPaletteEnabled(): boolean {
  try {
    if (typeof localStorage !== 'undefined' && localStorage.getItem('moodm_auto_cover_palette') === 'false') {
      return false;
    }
  } catch {}
  return true;
}

export async function artworkPalette(url: string): Promise<Palette> {
  const key = typeof url === 'string' ? url.trim() : '';
  if (!key || !isAutoCoverPaletteEnabled()) return fallback;

  const found = cache.get(key);
  if (found) {
    // Refresh LRU order
    cache.delete(key);
    cache.set(key, found);
    return found;
  }

  const existing = inFlight.get(key);
  if (existing) return existing;

  const task = (async (): Promise<Palette> => {
    try {
      const image = new Image();
      image.crossOrigin = 'anonymous';
      image.src = key;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = 48;
      canvas.height = 48;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return fallback;
      ctx.drawImage(image, 0, 0, 48, 48);
      const result = paletteFromPixels(ctx.getImageData(0, 0, 48, 48).data);
      if (cache.size >= 48) {
        const oldestKey = cache.keys().next().value;
        if (oldestKey !== undefined) cache.delete(oldestKey);
      }
      cache.set(key, result);
      return result;
    } catch {
      return fallback;
    } finally {
      inFlight.delete(key);
    }
  })();

  inFlight.set(key, task);
  return task;
}
