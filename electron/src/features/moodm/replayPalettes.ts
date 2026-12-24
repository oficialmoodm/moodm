import { artworkPalette, type RGB } from './atmosphere';

export interface MonthlyPaletteRecord {
  key: string; // YYYY-MM
  coverSwatches: string[];
  randomSwatches: string[];
  colors: string[]; // 5 mixed unique hex colors
  signature: string;
  coverSeedHash: string;
}

const STORAGE_PREFIX = 'moodm:replay-palettes:v1:';

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

export function rgbToHex([r, g, b]: readonly [number, number, number]): string {
  return `#${clampByte(r).toString(16).padStart(2, '0')}${clampByte(g).toString(16).padStart(2, '0')}${clampByte(b).toString(16).padStart(2, '0')}`;
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (clean.length !== 6) return [120, 140, 200];
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [
    Number.isFinite(r) ? r : 120,
    Number.isFinite(g) ? g : 140,
    Number.isFinite(b) ? b : 200,
  ];
}

export function hexToRgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function hslToHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(100, s)) / 100;
  const lig = Math.max(0, Math.min(100, l)) / 100;
  const c = (1 - Math.abs(2 * lig - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = lig - c / 2;
  let rp = 0;
  let gp = 0;
  let bp = 0;
  if (hue < 60) [rp, gp, bp] = [c, x, 0];
  else if (hue < 120) [rp, gp, bp] = [x, c, 0];
  else if (hue < 180) [rp, gp, bp] = [0, c, x];
  else if (hue < 240) [rp, gp, bp] = [0, x, c];
  else if (hue < 300) [rp, gp, bp] = [x, 0, c];
  else [rp, gp, bp] = [c, 0, x];
  return rgbToHex([(rp + m) * 255, (gp + m) * 255, (bp + m) * 255]);
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mixRgb(a: RGB, b: RGB, weightB: number): RGB {
  const wa = 1 - weightB;
  return [
    clampByte(a[0] * wa + b[0] * weightB),
    clampByte(a[1] * wa + b[1] * weightB),
    clampByte(a[2] * wa + b[2] * weightB),
  ];
}

function colorDistance(a: readonly [number, number, number], b: readonly [number, number, number]): number {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

function paletteSignature(colors: string[]): string {
  return colors
    .slice(0, 5)
    .map((hex) => {
      const [r, g, b] = hexToRgb(hex);
      return `${r >> 3}.${g >> 3}.${b >> 3}`;
    })
    .join('|');
}

function isPaletteTooClose(candidate: string[], existingRecords: MonthlyPaletteRecord[], currentKey: string): boolean {
  const sig = paletteSignature(candidate);
  const candRgb = candidate.slice(0, 5).map(hexToRgb);
  for (const rec of existingRecords) {
    if (rec.key === currentKey) continue;
    if (rec.signature === sig) return true;
    const recRgb = rec.colors.slice(0, 5).map(hexToRgb);
    if (candRgb.length >= 3 && recRgb.length >= 3) {
      let totalDist = 0;
      const count = Math.min(candRgb.length, recRgb.length);
      for (let i = 0; i < count; i++) {
        totalDist += colorDistance(candRgb[i], recRgb[i]);
      }
      if (totalDist / count < 44) return true;
    }
  }
  return false;
}

function loadStore(owner: string): Record<string, MonthlyPaletteRecord> {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${owner || 'local'}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveStore(owner: string, map: Record<string, MonthlyPaletteRecord>) {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${owner || 'local'}`, JSON.stringify(map));
  } catch {}
}

/** Generate 5 truly random, vivid hex colors (using crypto.getRandomValues when available). */
function generateFiveRandomColors(salt: number): string[] {
  const randFloats: number[] = [];
  try {
    const arr = new Uint32Array(10);
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      crypto.getRandomValues(arr);
      for (let i = 0; i < 10; i++) randFloats.push(arr[i] / 0xffffffff);
    }
  } catch {}

  while (randFloats.length < 10) {
    randFloats.push(Math.random());
  }

  const baseHue = ((randFloats[0] * 360) + (salt * 137.508)) % 360;
  const out: string[] = [];
  for (let i = 0; i < 5; i++) {
    const hueOffset = i * 68 + (randFloats[(i * 2) % 10] * 34 - 17);
    const sat = 58 + randFloats[(i * 2 + 1) % 10] * 34; // 58-92%
    const lig = 44 + randFloats[(i + 3) % 10] * 24; // 44-68%
    out.push(hslToHex(baseHue + hueOffset, sat, lig));
  }
  return out;
}

/** Synthesize deterministic fallback swatches from cover identifiers when offline or uncached. */
function fallbackCoverSwatches(coverIds: string[], monthKey: string): string[] {
  const seeds = coverIds.length > 0 ? coverIds : [`moodm-${monthKey}`];
  const out: string[] = [];
  for (let i = 0; i < 10; i++) {
    const token = seeds[i % seeds.length] || `${monthKey}-${i}`;
    const h = hashString(`${token}:${i}`);
    const hue = (h % 360);
    const sat = 48 + ((h >> 8) % 38);
    const lig = 36 + ((h >> 16) % 28);
    out.push(hslToHex(hue, sat, lig));
  }
  return out;
}

/**
 * Resolve extracted RGB colors from up to 10 top cover URLs, mix with 5 random colors,
 * and guarantee uniqueness across ALL months and ALL years for this account.
 */
export async function ensureMonthlyPalette(
  owner: string,
  year: number,
  monthIndex: number, // 0..11
  topCoverUrls: string[],
): Promise<MonthlyPaletteRecord> {
  const key = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
  const store = loadStore(owner);
  const cleanCovers = topCoverUrls.filter(Boolean).slice(0, 10);
  const coverSeedHash = cleanCovers.join(',');

  const existing = store[key];
  const allOthers = Object.values(store);

  // Return stored unique palette if already created for this month with matching covers (or covers unavailable)
  if (
    existing &&
    Array.isArray(existing.colors) &&
    existing.colors.length >= 5 &&
    (!coverSeedHash || existing.coverSeedHash === coverSeedHash) &&
    !isPaletteTooClose(existing.colors, allOthers, key)
  ) {
    return existing;
  }

  // Extract real dominant swatches from the top 10 covers
  const extractedHexes: string[] = [];
  await Promise.all(
    cleanCovers.map(async (url) => {
      if (url.startsWith('http') || url.startsWith('data:') || url.startsWith('blob:') || url.startsWith('/')) {
        try {
          const pal = await artworkPalette(url);
          if (pal) {
            extractedHexes.push(rgbToHex(pal.primary));
            if (extractedHexes.length < 10) extractedHexes.push(rgbToHex(pal.secondary));
          }
        } catch {}
      }
    }),
  );

  const coverSwatches =
    extractedHexes.length >= 5
      ? extractedHexes.slice(0, 10)
      : [...extractedHexes, ...fallbackCoverSwatches(cleanCovers, key)].slice(0, 10);

  let randomSwatches: string[] = [];
  let mixedColors: string[] = [];
  const baseSalt = year * 37 + (monthIndex + 1) * 19;

  for (let attempt = 0; attempt < 40; attempt++) {
    randomSwatches = generateFiveRandomColors(baseSalt + attempt * 53);
    mixedColors = randomSwatches.map((randHex, idx) => {
      const coverA = hexToRgb(coverSwatches[(idx * 2) % coverSwatches.length]);
      const coverB = hexToRgb(coverSwatches[(idx * 2 + 1) % coverSwatches.length]);
      const randRgb = hexToRgb(randHex);
      const coverBlend = mixRgb(coverA, coverB, 0.42);
      // Blend extracted cover palette (55%) with random color (45%) + uniqueness perturbation
      const mixed = mixRgb(coverBlend, randRgb, 0.45);
      return rgbToHex(mixed);
    });
    if (!isPaletteTooClose(mixedColors, allOthers, key)) {
      break;
    }
  }

  // Final hard uniqueness salt if RNG ever collided in synthetic environment
  if (isPaletteTooClose(mixedColors, allOthers, key)) {
    mixedColors = mixedColors.map((hex, i) => {
      const [r, g, b] = hexToRgb(hex);
      const shift = (year * 17 + (monthIndex + 1) * 29 + i * 41) % 90;
      return rgbToHex([(r + shift) % 240 + 10, (g + shift * 2) % 240 + 10, (b + shift * 3) % 240 + 10]);
    });
  }

  const record: MonthlyPaletteRecord = {
    key,
    coverSwatches,
    randomSwatches,
    colors: mixedColors,
    signature: paletteSignature(mixedColors),
    coverSeedHash,
  };

  store[key] = record;
  saveStore(owner, store);
  return record;
}

/** Synchronous deterministic accessor so initial UI renders immediately before async cover decode completes. */
export function getOrInitMonthlyPaletteSync(
  owner: string,
  year: number,
  monthIndex: number,
  coverSeeds: string[] = [],
): MonthlyPaletteRecord {
  const key = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
  const store = loadStore(owner);
  if (store[key] && store[key].colors.length >= 5) return store[key];

  const allOthers = Object.values(store);
  const coverSwatches = fallbackCoverSwatches(coverSeeds, key);
  let randomSwatches: string[] = [];
  let mixedColors: string[] = [];
  const baseSalt = year * 37 + (monthIndex + 1) * 19;

  for (let attempt = 0; attempt < 30; attempt++) {
    randomSwatches = generateFiveRandomColors(baseSalt + attempt * 53);
    mixedColors = randomSwatches.map((randHex, idx) => {
      const cA = hexToRgb(coverSwatches[(idx * 2) % coverSwatches.length]);
      const cB = hexToRgb(coverSwatches[(idx * 2 + 1) % coverSwatches.length]);
      const rRgb = hexToRgb(randHex);
      return rgbToHex(mixRgb(mixRgb(cA, cB, 0.42), rRgb, 0.45));
    });
    if (!isPaletteTooClose(mixedColors, allOthers, key)) break;
  }

  const record: MonthlyPaletteRecord = {
    key,
    coverSwatches,
    randomSwatches,
    colors: mixedColors,
    signature: paletteSignature(mixedColors),
    coverSeedHash: '',
  };
  store[key] = record;
  saveStore(owner, store);
  return record;
}

/**
 * Combine all 12 monthly Replay palettes of a given year into the Annual Replay palette.
 */
export function buildAnnualCombinedPalette(owner: string, year: number): {
  months: MonthlyPaletteRecord[];
  combined12: string[];
  allSwatches: string[];
} {
  const months: MonthlyPaletteRecord[] = [];
  for (let m = 0; m < 12; m++) {
    months.push(getOrInitMonthlyPaletteSync(owner, year, m));
  }
  const combined12 = months.map((m, i) => m.colors[i % m.colors.length] || m.colors[0]);
  const allSwatches = months.flatMap((m) => m.colors);
  return { months, combined12, allSwatches };
}
