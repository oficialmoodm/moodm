'use client';

/* --- motor AlbumCanvas (inline, sin imports) --- */
/**
 * AlbumCanvas v1.1
 * Fondo animado tipo Apple Music (vista de letras en Mac / iOS).
 *
 * - La portada se difumina y "se mueve" (pan/zoom lentísimo).
 * - La paleta real se extrae en runtime y genera manchas de color que deambulan.
 * - Render en capas pre-calculadas (todo se compone en un buffer de baja
 *   resolución y se sube de una sola pasada): muy barato, incluso en GPU.
 * - Sin dependencias. React / Next.js / Vue / HTML plano.
 *
 * Uso mínimo:
 *   const ac = new AlbumCanvas(document.querySelector('canvas')!, { src: '/cover.jpg' });
 *   ac.setArtwork('/otra-portada.jpg');
 */

type AlbumCanvasMode = 'blend' | 'artwork' | 'color';

interface PaletteColor {
  rgb: [number, number, number];
  hex: string;
  weight: number;
}

interface AlbumCanvasTheme {
  /** true si la portada es clara -> la UI debería usar texto oscuro. */
  light: boolean;
  text: string;
  sub: string;
  accent: string;
}

interface AlbumCanvasOptions {
  /** 'blend' = portada difuminada + manchas de color (efecto Apple Music). */
  mode?: AlbumCanvasMode;
  /** Fuerza de las manchas de color (0..1). */
  intensity?: number;
  /** Multiplicador de velocidad de la animación (1 = natural). */
  speed?: number;
  /** Opacidad de la portada difuminada (0..1). */
  artworkAlpha?: number;
  /** Saturación del fondo (1 = natural). */
  saturation?: number;
  /** Grano fino (0 = apagado). */
  grain?: number;
  /** Viñeta (0 = apagado). */
  vignette?: number;
  /** 'low' | 'medium' | 'high' -> resolución interna del canvas. */
  quality?: 'low' | 'medium' | 'high';
  maxDpr?: number;
  /** Cuántos colores dominantes se extraen. */
  paletteSize?: number;
  /** Cuántas manchas de color se mueven. */
  blobCount?: number;
  seed?: number;
  /** Respeta prefers-reduced-motion. */
  reducedMotion?: boolean;
  /** Paleta usada si la imagen no se puede leer (CORS). */
  fallbackPalette?: string[];
  /** 'auto' = multiply en portadas claras, screen en oscuras. */
  composite?: 'auto' | 'multiply' | 'screen';
  /** URL de la portada. */
  src?: string;
}

type ResolvedOptions = Required<Omit<AlbumCanvasOptions, 'src'>>;

interface AlbumCanvasPaletteEvent {
  colors: PaletteColor[];
  theme: AlbumCanvasTheme;
}

interface AlbumCanvasReadyEvent {
  palette: PaletteColor[];
  theme: AlbumCanvasTheme;
}

interface Blob {
  color: [number, number, number];
  base: { x: number; y: number };
  r: number;
  ax: number;
  ay: number;
  sx: number;
  sy: number;
  px: number;
  py: number;
  sr: number;
  pr: number;
  alpha: number;
  order: number;
}

const DEFAULTS: ResolvedOptions = {
  mode: 'blend',
  intensity: 0.8,
  speed: 1,
  artworkAlpha: 0.92,
  saturation: 1.25,
  grain: 0,
  vignette: 0.28,
  quality: 'medium',
  maxDpr: 2,
  paletteSize: 6,
  blobCount: 6,
  seed: 20251202,
  reducedMotion: false,
  fallbackPalette: ['#E01020', '#8AADC3', '#374552', '#8B5652', '#FAF5EA', '#F0C000'],
  composite: 'auto',
};

const QUALITY_PX: Record<'low' | 'medium' | 'high', number> = {
  low: 450000,
  medium: 900000,
  high: 1800000,
};

/* ---------------------------------------------------------------- color --- */

const clamp = (v: number, a = 0, b = 1): number => (v < a ? a : v > b ? b : v);

function hexToRgb(hex: string): [number, number, number] {
  const h = String(hex).replace('#', '');
  const v = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return [
    parseInt(v.slice(0, 2), 16),
    parseInt(v.slice(2, 4), 16),
    parseInt(v.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const p = (n: number) => Math.round(clamp(n, 0, 255)).toString(16).padStart(2, '0');
  return `#${p(r)}${p(g)}${p(b)}`;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  return [h, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  h = ((h % 1) + 1) % 1;
  if (s === 0) { const v = l * 255; return [v, v, v]; }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue = (t: number): number => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [hue(h + 1 / 3) * 255, hue(h) * 255, hue(h - 1 / 3) * 255];
}

const relLuma = (r: number, g: number, b: number): number => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
const colorDist = (a: number[], b: number[]): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const rgba = (rgb: number[], a: number): string =>
  `rgba(${Math.round(rgb[0])},${Math.round(rgb[1])},${Math.round(rgb[2])},${a})`;

/* -------------------------------------------------------------- palette --- */

/** Extrae los colores dominantes de una imagen ya cargada (canvas 2D). */
function extractPalette(image: HTMLImageElement, size = 6): PaletteColor[] {
  const cv = document.createElement('canvas');
  cv.width = 80; cv.height = 80;
  const ctx = cv.getContext('2d', { willReadFrequently: true })!;
  const s = Math.max(cv.width / image.naturalWidth, cv.height / image.naturalHeight);
  const dw = image.naturalWidth * s, dh = image.naturalHeight * s;
  ctx.drawImage(image, (cv.width - dw) / 2, (cv.height - dh) / 2, dw, dh);

  const { data } = ctx.getImageData(0, 0, cv.width, cv.height);
  const buckets = new Map<number, { r: number; g: number; b: number; n: number }>();
  let total = 0;

  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 200) continue;
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const cur = buckets.get(key);
    if (cur) { cur.r += r; cur.g += g; cur.b += b; cur.n++; }
    else buckets.set(key, { r, g, b, n: 1 });
    total++;
  }
  if (!total) return [];

  const entries = [...buckets.values()]
    .map((e) => ({ rgb: [e.r / e.n, e.g / e.n, e.b / e.n] as number[], n: e.n }))
    .sort((a, b) => b.n - a.n);

  const merged: { rgb: number[]; n: number }[] = [];
  for (const e of entries) {
    if (merged.some((m) => colorDist(m.rgb, e.rgb) < 52)) continue;
    merged.push(e);
    if (merged.length >= size) break;
  }
  return merged.map((e) => ({
    rgb: [Math.round(e.rgb[0]), Math.round(e.rgb[1]), Math.round(e.rgb[2])] as [number, number, number],
    hex: rgbToHex(e.rgb[0], e.rgb[1], e.rgb[2]),
    weight: e.n / total,
  }));
}

/** Manchas de color: acentos saturados de la paleta (+ variantes de tono si hace falta). */
function buildBlobs(palette: PaletteColor[], count: number, seed: number): Blob[] {
  let rnd = seed >>> 0;
  const rand = (): number => {
    rnd ^= rnd << 13; rnd >>>= 0;
    rnd ^= rnd >> 17;
    rnd ^= rnd << 5; rnd >>>= 0;
    return rnd / 4294967296;
  };

  const accents = palette
    .filter((c) => {
      const [, s, l] = rgbToHsl(c.rgb[0], c.rgb[1], c.rgb[2]);
      return s > 0.2 && l > 0.1 && l < 0.93;
    })
    .sort((a, b) => rgbToHsl(b.rgb[0], b.rgb[1], b.rgb[2])[1] - rgbToHsl(a.rgb[0], a.rgb[1], a.rgb[2])[1]);

  const seeds: [number, number, number][] = [];
  const hues: number[] = [];
  for (const c of accents) {
    const [h] = rgbToHsl(c.rgb[0], c.rgb[1], c.rgb[2]);
    if (hues.every((x) => Math.abs(x - h) > 0.07)) {
      hues.push(h);
      seeds.push(c.rgb);
    }
    if (seeds.length >= 3) break;
  }

  if (seeds.length && accents.length) {
    const base = accents[0].rgb;
    const [bh, bs] = rgbToHsl(base[0], base[1], base[2]);
    const turns = [-0.12, 0.12, 0.26, -0.26, 0.4, -0.4, 0.55];
    for (let i = seeds.length; i < count; i++) {
      const [r, g, b] = hslToRgb(bh + turns[(i - seeds.length) % turns.length], clamp(bs * 1.15, 0.26, 0.9), 0.56);
      seeds.push([r, g, b]);
    }
  }
  while (seeds.length < count) seeds.push(seeds[0] ?? [200, 200, 200]);

  return seeds.slice(0, count).map((rgb, i) => ({
    color: rgb,
    base: { x: 0.1 + rand() * 0.8, y: 0.1 + rand() * 0.8 },
    r: 0.44 + rand() * 0.4,
    ax: 0.05 + rand() * 0.17,
    ay: 0.05 + rand() * 0.17,
    sx: 0.1 + rand() * 0.22,
    sy: 0.1 + rand() * 0.22,
    px: rand() * Math.PI * 2,
    py: rand() * Math.PI * 2,
    sr: 0.08 + rand() * 0.18,
    pr: rand() * Math.PI * 2,
    alpha: 0.5 + rand() * 0.45,
    order: i,
  }));
}

/* --------------------------------------------------------------- engine --- */

class AlbumCanvasEngine {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  options: ResolvedOptions;
  palette: PaletteColor[] = [];
  blobs: Blob[] = [];
  image: HTMLImageElement | null = null;
  theme: AlbumCanvasTheme = { light: true, text: '#151517', sub: 'rgba(21,21,23,.58)', accent: '#E01020' };

  private _listeners: Record<string, ((payload: any) => void)[]> = {};
  private _raf = 0;
  private _t = 0;
  private _last = 0;
  private _running = false;
  private _autoPlay = false;
  private _visible = true;
  private _cssW = 0;
  private _cssH = 0;
  private _avgLum: number | null = null;

  private field: HTMLCanvasElement;
  private fieldCtx: CanvasRenderingContext2D;
  private blurred: HTMLCanvasElement;
  private blurredCtx: CanvasRenderingContext2D;
  private blobLayer: HTMLCanvasElement;
  private blobCtx: CanvasRenderingContext2D;
  private buf: HTMLCanvasElement;
  private bufCtx: CanvasRenderingContext2D;
  private grainLayer: HTMLCanvasElement;
  private grainCtx: CanvasRenderingContext2D;
  private vignetteLayer: HTMLCanvasElement;
  private vignetteCtx: CanvasRenderingContext2D;

  private _supportsFilter: boolean;
  private _ro?: ResizeObserver;
  private _io?: IntersectionObserver;
  private _onVis: () => void;

  constructor(canvas: HTMLCanvasElement, options: AlbumCanvasOptions = {}) {
    if (!canvas || !canvas.getContext) {
      throw new Error('[AlbumCanvas] Necesitas un elemento <canvas>.');
    }
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.options = { ...DEFAULTS, ...(options as Partial<ResolvedOptions>) };

    // Capa 1: portada -> campo chiquito (se reescala grande = difuminado gratis).
    this.field = document.createElement('canvas');
    this.field.width = 160; this.field.height = 160;
    this.fieldCtx = this.field.getContext('2d')!;

    // Capa 1b: campo ya difuminado (se calcula UNA vez por portada).
    this.blurred = document.createElement('canvas');
    this.blurred.width = 720; this.blurred.height = 720;
    this.blurredCtx = this.blurred.getContext('2d')!;

    // Capa 2: manchas de color, renderizadas a baja resolución.
    this.blobLayer = document.createElement('canvas');
    this.blobLayer.width = 320; this.blobLayer.height = 200;
    this.blobCtx = this.blobLayer.getContext('2d')!;

    // Buffer de trabajo: todo se compone aquí (baja resolución) y se sube de una vez.
    this.buf = document.createElement('canvas');
    this.buf.width = 480; this.buf.height = 300;
    this.bufCtx = this.buf.getContext('2d')!;

    // Capa 3: grano (estático) y capa 4: viñeta (estática).
    this.grainLayer = document.createElement('canvas');
    this.grainLayer.width = 256; this.grainLayer.height = 256;
    this.grainCtx = this.grainLayer.getContext('2d')!;
    this.vignetteLayer = document.createElement('canvas');
    this.vignetteCtx = this.vignetteLayer.getContext('2d')!;

    this._supportsFilter = typeof this.blurredCtx.filter === 'string';
    this._makeGrain();

    if (typeof ResizeObserver !== 'undefined') {
      this._ro = new ResizeObserver(() => this.resize());
      this._ro.observe(canvas);
    }
    if (typeof IntersectionObserver !== 'undefined') {
      this._io = new IntersectionObserver(([e]) => { this._visible = e.isIntersecting; });
      this._io.observe(canvas);
    }
    this._onVis = () => { if (document.hidden) this.pause(); else if (this._autoPlay) this.play(); };
    document.addEventListener('visibilitychange', this._onVis);

    this.resize();
    if (options.src) this.setArtwork(options.src);
  }

  /* ------------------------------------------------------------ eventos --- */

  on(event: string, cb: (payload: any) => void): () => void {
    (this._listeners[event] ||= []).push(cb);
    return () => this.off(event, cb);
  }

  off(event: string, cb: (payload: any) => void): void {
    const l = this._listeners[event];
    if (l) this._listeners[event] = l.filter((f) => f !== cb);
  }

  private _emit(event: string, payload: unknown): void {
    (this._listeners[event] || []).forEach((cb) => cb(payload));
  }

  /* ------------------------------------------------------------ setters --- */

  setMode(mode: AlbumCanvasMode): void {
    if (!['blend', 'artwork', 'color'].includes(mode)) return;
    this.options.mode = mode;
    this.renderOnce();
  }

  setIntensity(v: number): void {
    this.options.intensity = clamp(Number(v));
    this.renderOnce();
  }

  setSpeed(v: number): void {
    this.options.speed = Math.max(0, Number(v) || 0);
  }

  setPalette(colors: (string | { rgb: number[] })[]): void {
    const list = colors.map((c) => (typeof c === 'string' ? hexToRgb(c) : (c.rgb as number[])));
    this.palette = list.map((rgb) => ({
      rgb: [Math.round(rgb[0]), Math.round(rgb[1]), Math.round(rgb[2])] as [number, number, number],
      hex: rgbToHex(rgb[0], rgb[1], rgb[2]),
      weight: 1 / Math.max(1, list.length),
    }));
    this.blobs = buildBlobs(this.palette, this.options.blobCount, this.options.seed);
    this._computeTheme();
    this._emit('palette', { colors: this.palette, theme: this.theme } satisfies AlbumCanvasPaletteEvent);
  }

  /** Carga una portada (URL, Image o Canvas) y extrae su paleta. */
  setArtwork(src: string | HTMLImageElement | HTMLCanvasElement): void {
    const done = (img: HTMLImageElement): void => {
      this.image = img;
      this._drawField();
      try {
        const p = extractPalette(img, this.options.paletteSize);
        this._avgLum = this._avgLuminance(img);
        if (p.length) this.setPalette(p);
      } catch (err) {
        // Canvas contaminado (imagen sin CORS): seguimos dibujando, sin paleta real.
        console.warn('[AlbumCanvas] No se pudo extraer la paleta (CORS):', (err as Error).message);
        this.setPalette(this.options.fallbackPalette);
      }
      this._emit('ready', { palette: this.palette, theme: this.theme } satisfies AlbumCanvasReadyEvent);
      this.renderOnce();
      if (this._autoPlay) this.play();
    };

    if (typeof src === 'string' || src instanceof HTMLImageElement) {
      const img = src instanceof HTMLImageElement ? src : new Image();
      if (typeof src === 'string') {
        img.crossOrigin = 'anonymous';
        img.src = src;
      }
      if (img.complete && img.naturalWidth) { done(img); return; }
      img.onload = () => done(img);
      img.onerror = () => {
        console.warn('[AlbumCanvas] No se pudo cargar la portada:', src);
        this.setPalette(this.options.fallbackPalette);
        this.renderOnce();
      };
    } else {
      const img = new Image();
      img.onload = () => done(img);
      img.src = src.toDataURL();
    }
  }

  /* ------------------------------------------------------------- layout --- */

  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width || this.canvas.clientWidth || 300));
    const h = Math.max(1, Math.round(rect.height || this.canvas.clientHeight || 300));
    const dpr = Math.min(window.devicePixelRatio || 1, this.options.maxDpr);
    const maxPx = QUALITY_PX[this.options.quality] ?? QUALITY_PX.medium;

    let sw = w * dpr, sh = h * dpr;
    const px = sw * sh;
    if (px > maxPx) {
      const f = Math.sqrt(maxPx / px);
      sw *= f; sh *= f;
    }

    this._cssW = w; this._cssH = h;
    this.canvas.width = Math.round(sw);
    this.canvas.height = Math.round(sh);
    this.ctx.setTransform(this.canvas.width / w, 0, 0, this.canvas.height / h, 0, 0);

    // Buffer de trabajo a baja resolución: el fondo es borroso, no necesitamos más.
    const bw = Math.max(240, Math.min(620, Math.round(w * 0.42)));
    const bh = Math.max(160, Math.round(bw * (h / w)));
    this.buf.width = bw; this.buf.height = bh;
    this.blobLayer.width = bw; this.blobLayer.height = bh;

    this._drawVignette();
    this.renderOnce();
  }

  /* ------------------------------------------------------------- capas --- */

  private _drawField(): void {
    if (!this.image) return;
    const f = this.field, ctx = this.fieldCtx;
    ctx.clearRect(0, 0, f.width, f.height);
    const s = Math.max(f.width / this.image.naturalWidth, f.height / this.image.naturalHeight);
    const dw = this.image.naturalWidth * s, dh = this.image.naturalHeight * s;
    ctx.drawImage(this.image, (f.width - dw) / 2, (f.height - dh) / 2, dw, dh);

    // Difuminado definitivo (una sola vez por portada).
    const b = this.blurred, bctx = this.blurredCtx;
    bctx.clearRect(0, 0, b.width, b.height);
    if (this._supportsFilter) {
      bctx.filter = `blur(${Math.round(b.width * 0.045)}px) saturate(${this.options.saturation})`;
      bctx.drawImage(this.field, 0, 0, b.width, b.height);
      bctx.filter = 'none';
    } else {
      // Fallback sin ctx.filter: doble reescalado (mini -> medio -> grande).
      const tmp = document.createElement('canvas');
      tmp.width = 60; tmp.height = 60;
      tmp.getContext('2d')!.drawImage(this.field, 0, 0, 60, 60);
      bctx.imageSmoothingEnabled = true;
      bctx.drawImage(tmp, 0, 0, b.width, b.height);
    }
  }

  private _makeGrain(): void {
    const n = this.grainLayer, ctx = this.grainCtx;
    const img = ctx.createImageData(n.width, n.height);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 105 + Math.random() * 100;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }

  private _drawVignette(): void {
    const w = this._cssW, h = this._cssH;
    if (!w || !h) return;
    const v = this.vignetteLayer;
    v.width = Math.max(1, Math.round(w / 2));
    v.height = Math.max(1, Math.round(h / 2));
    const ctx = this.vignetteCtx;
    ctx.clearRect(0, 0, v.width, v.height);
    const g = ctx.createRadialGradient(
      v.width / 2, v.height / 2, Math.min(v.width, v.height) * 0.3,
      v.width / 2, v.height / 2, Math.max(v.width, v.height) * 0.78,
    );
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, `rgba(0,0,0,${this.options.vignette})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, v.width, v.height);
  }

  private _avgLuminance(image: HTMLImageElement): number {
    const c = document.createElement('canvas');
    c.width = 32; c.height = 32;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    const s = Math.max(c.width / image.naturalWidth, c.height / image.naturalHeight);
    const dw = image.naturalWidth * s, dh = image.naturalHeight * s;
    ctx.drawImage(image, (c.width - dw) / 2, (c.height - dh) / 2, dw, dh);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let sum = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 200) continue;
      sum += relLuma(d[i], d[i + 1], d[i + 2]);
      n++;
    }
    return n ? sum / n : 0.5;
  }

  private _computeTheme(): void {
    if (!this.palette.length) return;
    let r = 0, g = 0, b = 0;
    this.palette.forEach((c) => { r += c.rgb[0]; g += c.rgb[1]; b += c.rgb[2]; });
    const n = this.palette.length;
    const lum = this._avgLum != null ? this._avgLum : relLuma(r / n, g / n, b / n);
    const light = lum > 0.5;
    const accent = [...this.palette].sort((a, c) => {
      const sa = rgbToHsl(a.rgb[0], a.rgb[1], a.rgb[2])[1];
      const sc = rgbToHsl(c.rgb[0], c.rgb[1], c.rgb[2])[1];
      return sc - sa;
    })[0];
    this.theme = {
      light,
      text: light ? '#151517' : '#ffffff',
      sub: light ? 'rgba(21,21,23,.58)' : 'rgba(255,255,255,.62)',
      accent: accent ? accent.hex : '#E01020',
    };
  }

  private _composite(): GlobalCompositeOperation {
    const forced = this.options.composite;
    if (forced !== 'auto') return forced;
    return this.theme.light ? 'multiply' : 'screen';
  }

  /* ------------------------------------------------------------ render --- */

  renderOnce(): void {
    if (!this._running) this._paint(this._t);
  }

  private _paintBlobs(t: number): void {
    const ctx = this.blobCtx;
    const w = this.blobLayer.width, h = this.blobLayer.height;
    ctx.clearRect(0, 0, w, h);
    const o = this.options;
    const k = o.intensity;
    for (const b of this.blobs) {
      const x = b.base.x * w + Math.sin(t * b.sx * o.speed + b.px) * b.ax * w;
      const y = b.base.y * h + Math.cos(t * b.sy * o.speed + b.py) * b.ay * h;
      const r = b.r * Math.min(w, h) * (1 + 0.14 * Math.sin(t * b.sr * o.speed + b.pr));
      const a = b.alpha * k * (o.mode === 'color' ? 0.9 : 0.5);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, rgba(b.color, a));
      g.addColorStop(0.45, rgba(b.color, a * 0.5));
      g.addColorStop(0.78, rgba(b.color, a * 0.16));
      g.addColorStop(1, rgba(b.color, 0));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
  }

  private _paint(t: number): void {
    const ctx = this.ctx;
    const w = this._cssW, h = this._cssH;
    if (!w || !h) return;
    const o = this.options;

    // Todo se compone en el buffer (baja resolución) y se sube en una sola pasada.
    const b = this.buf, bctx = this.bufCtx;
    const bw = b.width, bh = b.height;
    bctx.clearRect(0, 0, bw, bh);

    // 1) Portada difuminada en movimiento --------------------------------------
    if (o.mode !== 'color' && this.image) {
      const img = this.blurred;
      const zoom = 1.22 + 0.12 * Math.sin(t * 0.11 * o.speed);
      const panX = Math.sin(t * 0.07 * o.speed) * 0.045;
      const panY = Math.cos(t * 0.05 * o.speed) * 0.04;
      const scale = Math.max(bw / img.width, bh / img.height) * zoom;
      const dw = img.width * scale, dh = img.height * scale;
      bctx.save();
      bctx.globalAlpha = o.artworkAlpha;
      bctx.drawImage(img, (bw - dw) / 2 + panX * bw, (bh - dh) / 2 + panY * bh, dw, dh);
      bctx.restore();
    } else {
      const base = this.palette[0]?.rgb ?? [18, 18, 20];
      const g = bctx.createLinearGradient(0, 0, bw, bh);
      g.addColorStop(0, rgba(base, 0.95));
      g.addColorStop(1, rgba(base.map((v) => v * 0.55), 0.95));
      bctx.fillStyle = g;
      bctx.fillRect(0, 0, bw, bh);
    }

    // 2) Manchas de color en movimiento -----------------------------------------
    if (o.mode !== 'artwork' && this.blobs.length) {
      this._paintBlobs(t);
      bctx.save();
      bctx.globalCompositeOperation = this._composite();
      bctx.drawImage(this.blobLayer, 0, 0);
      bctx.restore();
    }

    // 3) Viñeta + grano (dentro del buffer: sale gratis al subir) --------------
    if (o.vignette > 0) bctx.drawImage(this.vignetteLayer, 0, 0, bw, bh);
    if (o.grain > 0) {
      bctx.save();
      bctx.globalCompositeOperation = 'overlay';
      bctx.globalAlpha = o.grain;
      bctx.drawImage(this.grainLayer, 0, 0, bw, bh);
      bctx.restore();
    }

    // 4) Subida final: una sola operación a resolución completa ------------------
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(b, 0, 0, w, h);
  }

  /* ----------------------------------------------------------- play loop --- */

  play(): void {
    this._autoPlay = true;
    if (this._running) return;
    const reduced = this.options.reducedMotion ||
      (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (reduced) { this._paint(0); return; }
    this._running = true;
    this._last = performance.now();
    const loop = (now: number): void => {
      if (!this._running) return;
      const dt = Math.min(64, now - this._last) / 1000;
      this._last = now;
      this._t += dt * this.options.speed;
      if (this._visible) this._paint(this._t);
      this._raf = requestAnimationFrame(loop);
    };
    this._raf = requestAnimationFrame(loop);
  }

  pause(): void {
    this._running = false;
    cancelAnimationFrame(this._raf);
  }

  destroy(): void {
    this.pause();
    this._ro?.disconnect();
    this._io?.disconnect();
    document.removeEventListener('visibilitychange', this._onVis);
    this._listeners = {};
  }
}




import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  type CSSProperties,
  type ReactNode,
} from 'react';



export interface AlbumCanvasHandle {
  play(): void;
  pause(): void;
  setMode(mode: AlbumCanvasMode): void;
  setIntensity(v: number): void;
  setSpeed(v: number): void;
  getPalette(): PaletteColor[];
  getTheme(): AlbumCanvasTheme;
}

export interface AlbumCanvasProps {
  /** URL de la portada. Cambiarla recarga el fondo y re-extrae la paleta. */
  src?: string;
  /** 'blend' = portada difuminada + manchas de color (efecto Apple Music). */
  mode?: AlbumCanvasMode;
  /** Fuerza de las manchas de color (0..1). */
  intensity?: number;
  /** Multiplicador de velocidad de la animación (1 = natural). */
  speed?: number;
  /** Grano fino (0..0.2). */
  grain?: number;
  /** Viñeta (0..1). */
  vignette?: number;
  /** Saturación del fondo (1 = natural). */
  saturation?: number;
  /** 'low' | 'medium' | 'high' -> resolución interna del canvas. */
  quality?: 'low' | 'medium' | 'high';
  className?: string;
  style?: CSSProperties;
  /** Recibe la paleta real extraída de la portada + el tema claro/oscuro. */
  onPalette?: (info: AlbumCanvasPaletteEvent) => void;
  /** Contenido que se pinta ENCIMA del fondo (por ejemplo, la letra). */
  children?: ReactNode;
}

/**
 * Fondo animado tipo Apple Music para la vista de letras.
 *
 * El contenedor debe tener tamaño (el canvas lo ocupa al 100%):
 *   <div style={{ position: 'relative', width: '100%', height: '100%' }}>
 *     <AlbumCanvas src="/portada.jpg">{"letras aquí"}</AlbumCanvas>
 *   </div>
 */
export const AlbumCanvas = forwardRef<AlbumCanvasHandle, AlbumCanvasProps>(
  function AlbumCanvas(
    {
      src,
      mode = 'blend',
      intensity = 0.8,
      speed = 1,
      grain = 0,
      vignette = 0.28,
      saturation = 1.25,
      quality = 'medium',
      className,
      style,
      onPalette,
      children,
    },
    ref,
  ) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const engineRef = useRef<AlbumCanvasEngine | null>(null);
    const onPaletteRef = useRef(onPalette);
    onPaletteRef.current = onPalette;

    // Crear el motor una sola vez.
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const engine = new AlbumCanvasEngine(canvas, {
        mode,
        intensity,
        speed,
        grain,
        vignette,
        saturation,
        quality,
      });
      engineRef.current = engine;

      const off = engine.on('palette', (info: AlbumCanvasPaletteEvent) => {
        onPaletteRef.current?.(info);
      });
      engine.play();

      return () => {
        off();
        engine.destroy();
        engineRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Cambiar la portada.
    useEffect(() => {
      if (!src) return;
      engineRef.current?.setArtwork(src);
    }, [src]);

    // Ajustes en vivo.
    useEffect(() => {
      const e = engineRef.current;
      if (!e) return;
      e.options.mode = mode;
      e.options.intensity = intensity;
      e.options.speed = speed;
      e.options.grain = grain;
      e.options.vignette = vignette;
      e.options.saturation = saturation;
      e.options.quality = quality;
      e.renderOnce();
    }, [mode, intensity, speed, grain, vignette, saturation, quality]);

    useImperativeHandle(ref, () => ({
      play: () => engineRef.current?.play(),
      pause: () => engineRef.current?.pause(),
      setMode: (m: AlbumCanvasMode) => engineRef.current?.setMode(m),
      setIntensity: (v: number) => engineRef.current?.setIntensity(v),
      setSpeed: (v: number) => engineRef.current?.setSpeed(v),
      getPalette: () => engineRef.current?.palette ?? [],
      getTheme: () => engineRef.current?.theme!,
    }));

    return (
      <>
        <canvas
          ref={canvasRef}
          className={className}
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            display: 'block',
            pointerEvents: 'none',
            ...style,
          }}
        />
        {children}
      </>
    );
  },
);

export default AlbumCanvas;

export { AlbumCanvasEngine, extractPalette };
export type { AlbumCanvasMode, AlbumCanvasTheme, PaletteColor, AlbumCanvasPaletteEvent, AlbumCanvasReadyEvent };
