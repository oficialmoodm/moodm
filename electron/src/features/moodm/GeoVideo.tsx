import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import WindowControls from '@/features/navigation/ui/WindowControls';
import { playerEngine } from '../player/engine/playerEngine';
import {
  COMPANION_ANTHEMS,
  createGeoReplayMusicEngine,
  type ReplaySongCue,
} from './replay/geoReplayMusic';

// Video Replay interactivo de 3 minutos 100% pantalla completa.
// Fondo de mosaico geométrico Bauhaus animado + canciones reales que cambian en cada capítulo
// (combinando canciones de acompañamiento como "Love Me Harder" y "Adventure of a Lifetime"
// con las canciones y artistas reales del Replay del usuario).
const TOTAL = 180;
const INK = '#070a0c';
const PAPER = '#f4f4f1';
const MUTED = '#b5c1c5';

export interface VideoData {
  name: string;
  totalMs: number;
  totalPlays: number;
  activeDays: number;
  buckets: number[];
  isYear: boolean;
  tracks: { title: string; artist: string; plays: number }[];
  artists: { name: string; ms: number }[];
}

type Scene = { w: number; t0: number; d: number; intensity: number; song: ReplaySongCue } & (
  | { kind: 'title'; title: string; sub: string; badge?: string }
  | { kind: 'number'; value: number; label: string; note: string }
  | { kind: 'hero'; cover: number; round: boolean; kicker: string; title: string; note: string }
  | { kind: 'list'; title: string; round: boolean; rows: { cover: number; title: string; sub: string }[] }
  | { kind: 'bars'; title: string; note: string; values: number[] }
  | { kind: 'quiz'; question: string; options: string[]; answer: number }
  | { kind: 'wall'; title: string }
  | { kind: 'signature'; title: string; code: string; summary: string }
);

const num = (v: number) => Math.round(v).toLocaleString('es-MX');
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const ease = (v: number) => 1 - Math.pow(1 - clamp(v), 4);

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

function rng(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function formatClock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function userTrackCue(t?: { title: string; artist: string }): ReplaySongCue | null {
  if (!t?.title) return null;
  return { title: t.title, artist: t.artist || 'Artista', origin: 'user-track' };
}

function userArtistCue(
  artistName: string | undefined,
  tracks: { title: string; artist: string }[],
  fallbackIdx: number,
): ReplaySongCue {
  if (artistName) {
    const ownHit = tracks.find((tr) => tr.artist.toLowerCase().includes(artistName.toLowerCase()));
    if (ownHit) {
      return { title: ownHit.title, artist: ownHit.artist, origin: 'user-artist' };
    }
    return { title: artistName, artist: artistName, query: artistName, origin: 'user-artist' };
  }
  return COMPANION_ANTHEMS[fallbackIdx % COMPANION_ANTHEMS.length];
}

function buildScenes(d: VideoData, seed: number): Scene[] {
  const r = rng(seed + 7);
  const list: any[] = [];
  const add = (w: number, intensity: number, song: ReplaySongCue, scene: object) =>
    list.push({ w, intensity, song, ...scene });

  const [a0, a1, a2] = d.artists;
  const topTracks = d.tracks.slice(0, 5);
  const [t0] = topTracks;
  const sigHex = (seed >>> 0).toString(16).toUpperCase().padStart(8, '0');

  const adventure = COMPANION_ANTHEMS[0]; // Adventure of a Lifetime - Coldplay
  const loveMeHarder = COMPANION_ANTHEMS[1]; // Love Me Harder - Ariana Grande & The Weeknd
  const midnightCity = COMPANION_ANTHEMS[2]; // Midnight City - M83
  const instantCrush = COMPANION_ANTHEMS[3]; // Instant Crush - Daft Punk
  const blindingLights = COMPANION_ANTHEMS[4]; // Blinding Lights - The Weeknd
  const electricFeel = COMPANION_ANTHEMS[5]; // Electric Feel - MGMT

  const quiz = (question: string, names: string[], song: ReplaySongCue) => {
    if (names.length < 3) return;
    const options = names
      .slice(0, 3)
      .map((n) => ({ n, k: r() }))
      .sort((x, y) => x.k - y.k)
      .map((o) => o.n);
    add(10, 0.55, song, { kind: 'quiz', question, options, answer: options.indexOf(names[0]) });
  };

  // 1. Obertura con Adventure of a Lifetime
  add(9, 0.72, adventure, {
    kind: 'title',
    badge: `MOSAICO ÚNICO · #${sigHex.slice(0, 4)}`,
    title: `Tu ${d.name}`,
    sub: 'sonó así',
  });

  // 2. Minutos — canción #3 del usuario o Midnight City
  add(10, 0.78, userTrackCue(topTracks[2]) ?? midnightCity, {
    kind: 'number',
    value: d.totalMs / 60000,
    label: 'minutos de música',
    note: `Son ${num(d.totalMs / 3600000)} horas construyendo tu atmósfera.`,
  });

  // 3. Reproducciones — Love Me Harder
  add(9, 0.84, loveMeHarder, {
    kind: 'number',
    value: d.totalPlays,
    label: 'reproducciones',
    note: `Cerca de ${num(d.totalPlays / Math.max(1, d.activeDays))} por cada día con música.`,
  });

  // 4. Días con música — canción #4 del usuario o Electric Feel
  add(8, 0.76, userTrackCue(topTracks[3]) ?? electricFeel, {
    kind: 'number',
    value: d.activeDays,
    label: 'días con música',
    note: 'Cada sesión pintó una tesela de tu mosaico.',
  });

  // 5. Quiz #1 — Instant Crush
  quiz('¿Quién fue tu artista número 1?', d.artists.map((a) => a.name), instantCrush);

  // 6. Artista #1 — canción real de tu Artista #1
  if (a0) {
    add(14, 0.96, userArtistCue(a0.name, d.tracks, 1), {
      kind: 'hero',
      cover: 5,
      round: true,
      kicker: 'Quien más te acompañó',
      title: a0.name,
      note: `${num(a0.ms / 60000)} minutos juntos`,
    });
  }

  // 7. Top 5 Artistas — canción real de tu Artista #2
  if (d.artists.length > 1) {
    add(12, 0.85, userArtistCue(a1?.name, d.tracks, 2), {
      kind: 'list',
      title: 'Tus artistas principales',
      round: true,
      rows: d.artists.slice(0, 5).map((a, i) => ({
        cover: 5 + i,
        title: a.name,
        sub: `${num(a.ms / 60000)} min`,
      })),
    });
  }

  // 8. Quiz #2 — Blinding Lights
  quiz('¿Cuál canción escuchaste más?', d.tracks.map((t) => t.title), blindingLights);

  // 9. Cuenta regresiva Top 5 -> #1: cada canción suena con SU PROPIA música
  for (let i = topTracks.length - 1; i >= 0; i--) {
    const t = topTracks[i];
    add(i === 0 ? 15 : 8.5, i === 0 ? 1.0 : 0.82 + (4 - i) * 0.04, userTrackCue(t) ?? loveMeHarder, {
      kind: 'hero',
      cover: i,
      round: false,
      kicker: i === 0 ? 'La canción que no soltaste' : `Tu canción número ${i + 1}`,
      title: t.title,
      note: `${t.artist} · ${num(t.plays)} ${t.plays === 1 ? 'vez' : 'veces'}`,
    });
  }

  // 10. Lista Top 5 Canciones — Love Me Harder
  if (topTracks.length > 1) {
    add(11, 0.88, loveMeHarder, {
      kind: 'list',
      title: 'Tus canciones principales',
      round: false,
      rows: topTracks.map((t, i) => ({
        cover: i,
        title: t.title,
        sub: `${t.artist} · ${num(t.plays)} plays`,
      })),
    });
  }

  // 11. Tu Ritmo — Artista #3 o Midnight City
  add(12, 0.9, userArtistCue(a2?.name, d.tracks, 2), {
    kind: 'bars',
    title: 'Tu ritmo',
    note: d.isYear ? 'Minutos por mes · Pasa el cursor para explorar' : 'Minutos por día · Pasa el cursor para explorar',
    values: d.buckets,
  });

  // 12. Muro sonoro — Canción #1 del usuario
  if (t0) {
    add(11, 0.92, userTrackCue(t0) ?? adventure, {
      kind: 'wall',
      title: `Todo esto fue tu ${d.name}`,
    });
  }

  // 13. Tu Firma Visual — Love Me Harder / Electric Feel
  add(11, 0.8, electricFeel, {
    kind: 'signature',
    title: 'Tu mosaico único',
    code: `REPLAY-${sigHex.slice(0, 4)}-${sigHex.slice(4, 8)}`,
    summary: `${num(d.totalMs / 60000)} min · ${num(d.totalPlays)} plays · ${d.artists[0]?.name ?? 'Moodm'}`,
  });

  // 14. Cierre Moodm — Adventure of a Lifetime
  add(9, 0.72, adventure, {
    kind: 'title',
    badge: 'MOODM STUDIO',
    title: 'Moodm',
    sub: `Replay de ${d.name}`,
  });

  // Escalar todas las escenas para sumar exactamente 180 s (3:00).
  const sum = list.reduce((n, s) => n + s.w, 0);
  let at = 0;
  return list.map((s) => {
    const dur = (s.w / sum) * TOTAL;
    const scene = { ...s, t0: at, d: dur };
    at += dur;
    return scene as Scene;
  });
}

// Dibuja una tesela geométrica Bauhaus (idéntica al lenguaje de mosaicos del Replay).
function drawBauhausTileShape(c: CanvasRenderingContext2D, shape: number, s: number, fill: string, accent: string) {
  const h = s / 2;
  const k = ((shape % 9) + 9) % 9;
  c.fillStyle = fill;
  c.beginPath();
  if (k === 0) {
    // Cuarto de círculo Bauhaus (s0)
    c.moveTo(-h, -h);
    c.arc(-h, -h, s, 0, Math.PI / 2);
  } else if (k === 1) {
    // Círculo centrado con margen (s1)
    c.arc(0, 0, h * 0.76, 0, Math.PI * 2);
  } else if (k === 2) {
    // Triángulo pleno (s2)
    c.moveTo(0, -h);
    c.lineTo(h, h);
    c.lineTo(-h, h);
  } else if (k === 3) {
    // Arco semicircular (s3)
    c.arc(0, h, h, Math.PI, 0);
  } else if (k === 4) {
    // Mitad diagonal (s4)
    c.moveTo(-h, -h);
    c.lineTo(h, h);
    c.lineTo(-h, h);
  } else if (k === 5) {
    // Círculo completo borde a borde (s5)
    c.arc(0, 0, h, 0, Math.PI * 2);
  } else if (k === 6) {
    // Anillo concéntrico Bauhaus
    c.arc(0, 0, h * 0.86, 0, Math.PI * 2);
    c.arc(0, 0, h * 0.44, 0, Math.PI * 2, true);
  } else if (k === 7) {
    // Doble cuarto opuesto
    c.moveTo(-h, -h);
    c.arc(-h, -h, h, 0, Math.PI / 2);
    c.closePath();
    c.fill();
    c.beginPath();
    c.moveTo(h, h);
    c.arc(h, h, h, Math.PI, Math.PI * 1.5);
  } else {
    // Rombo geométrico
    c.moveTo(0, -h * 0.88);
    c.lineTo(h * 0.88, 0);
    c.lineTo(0, h * 0.88);
    c.lineTo(-h * 0.88, 0);
  }
  c.closePath();
  c.fill();

  // Detalle interior sutil en algunas teselas
  if (k === 1 || k === 5) {
    c.fillStyle = accent;
    c.globalAlpha *= 0.35;
    c.beginPath();
    c.arc(0, 0, h * 0.28, 0, Math.PI * 2);
    c.fill();
  }
}

// Figuras sueltas para chispas, coronas, quizzes y mandala.
function figure(c: CanvasRenderingContext2D, kind: number, s: number, strokeOnly = false) {
  const h = s / 2;
  const k = ((kind % 10) + 10) % 10;
  c.beginPath();
  if (k === 0) c.arc(0, 0, h, 0, Math.PI * 2);
  else if (k === 1) c.rect(-h * 0.82, -h * 0.82, s * 0.82, s * 0.82);
  else if (k === 2) {
    c.moveTo(0, -h);
    c.lineTo(h * 0.92, h * 0.82);
    c.lineTo(-h * 0.92, h * 0.82);
  } else if (k === 3) {
    c.arc(0, 0, h, 0, Math.PI * 2);
    c.arc(0, 0, h * 0.56, 0, Math.PI * 2, true);
  } else if (k === 4) c.arc(0, h * 0.35, h, Math.PI, 0);
  else if (k === 5) {
    c.moveTo(-h, -h);
    c.arc(-h, -h, s, 0, Math.PI / 2);
  } else if (k === 6) {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const rad = i % 2 ? h * 0.44 : h;
      c[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rad, Math.sin(a) * rad);
    }
  } else if (k === 7) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 - Math.PI / 6;
      c[i ? 'lineTo' : 'moveTo'](Math.cos(a) * h, Math.sin(a) * h);
    }
  } else if (k === 8) {
    c.moveTo(0, -h);
    c.lineTo(h * 0.72, 0);
    c.lineTo(0, h);
    c.lineTo(-h * 0.72, 0);
  } else {
    const rx = h * 0.44;
    c.roundRect(-h, -rx, s, rx * 2, rx);
  }
  c.closePath();
  if (strokeOnly) {
    c.lineWidth = Math.max(1.5, s * 0.045);
    c.stroke();
  } else {
    c.fill();
  }
}

type Box = { x: number; y: number; w: number; h: number };

interface MosaicCell {
  bgOffset: number;
  fgOffset: number;
  shape: number;
  angle: number;
  targetAngle: number;
  scalePulse: number;
  phase: number;
}

export function GeoVideo({
  data,
  covers,
  colors,
  seedKey,
  fileName,
  onClose,
}: {
  data: VideoData;
  covers: () => string[];
  colors: string[];
  seedKey: string;
  fileName: string;
  onClose: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [idle, setIdle] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [variant, setVariant] = useState(0);
  const [message, setMessage] = useState('');
  const api = useRef({
    toggle() {},
    seek(_: number) {},
    mute() {},
    save() {},
    jump(_: number) {},
    burst() {},
    toggleFs() {},
  });

  const frozen = useRef({ data, colors, seedKey, fileName });
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    document.body.classList.add('is-replay-video-open');
    // Pausa el reproductor interno de Moodm mientras suena la banda sonora del Replay
    try {
      playerEngine.pause();
    } catch {
      // ignore
    }
    return () => {
      document.body.classList.remove('is-replay-video-open');
    };
  }, []);

  useEffect(() => {
    const el = canvas.current!;
    const box = root.current!;
    const c = el.getContext('2d')!;
    const { data: d, colors: rawPalette, seedKey: key, fileName: file } = frozen.current;
    const palette =
      rawPalette.length >= 4
        ? rawPalette
        : ['#7e4ea3', '#4da870', '#c29370', '#3f6fa8', '#98b146', '#9b4a76'];
    const seed = hash(`${key}::v${variant}`);
    const r = rng(seed);
    const scenes = buildScenes(d, seed);
    const turn = Math.floor(r() * palette.length);
    const col = (i: number) => palette[(((i + turn) % palette.length) + palette.length) % palette.length];

    // 4 formas principales de este Replay (únicas por semilla)
    const kinds = Array.from({ length: 10 }, (_, k) => ({ k, o: r() }))
      .sort((a, b) => a.o - b.o)
      .slice(0, 4)
      .map((x) => x.k);
    const tilePaletteShapes = Array.from({ length: 9 }, (_, k) => ({ k, o: r() }))
      .sort((a, b) => a.o - b.o)
      .slice(0, 6)
      .map((x) => x.k);
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.15 : 1;

    // Mosaico geométrico Bauhaus que cubre el 100% de la pantalla (cuadrícula viva)
    let mosaicCols = 10;
    let mosaicRows = 6;
    let mosaicTile = 160;
    let cells: MosaicCell[] = [];

    const buildMosaicGrid = (w: number, h: number) => {
      mosaicCols = w >= h ? 10 : 6;
      mosaicTile = Math.ceil(w / mosaicCols);
      mosaicRows = Math.ceil(h / mosaicTile);
      const count = mosaicCols * mosaicRows;
      const rr = rng(seed + 313);
      cells = Array.from({ length: count }, (_, idx) => {
        const bgOffset = Math.floor(rr() * palette.length);
        const fgOffset = (bgOffset + 1 + Math.floor(rr() * Math.max(1, palette.length - 1))) % palette.length;
        const rotSteps = Math.floor(rr() * 4);
        const angle = (rotSteps * Math.PI) / 2;
        return {
          bgOffset,
          fgOffset,
          shape: tilePaletteShapes[(idx * 5 + Math.floor(rr() * 6)) % tilePaletteShapes.length],
          angle,
          targetAngle: angle,
          scalePulse: 0,
          phase: rr() * Math.PI * 2,
        };
      });
    };

    const sparks: {
      x: number;
      y: number;
      vx: number;
      vy: number;
      life: number;
      maxLife: number;
      k: number;
      c: number;
      stroke: boolean;
    }[] = [];
    const ripples: { x: number; y: number; r: number; maxR: number; life: number; c: number }[] = [];
    const answers = new Map<number, number>();
    const mouse = { x: -9999, y: -9999, nx: 0.5, ny: 0.5 };
    let hits: (Box & { i: number; type: 'quiz' | 'row' | 'wall' })[] = [];
    let imgs: (HTMLImageElement | null)[] = [];
    let now = 0;
    let last = performance.now();
    let frame = 0;
    let running = true;
    let dead = false;
    let idleTimer = 0;
    let quiet = false;
    let lastSceneIndex = -1;
    let lastBeatTick = -1;
    let recorder: MediaRecorder | null = null;
    let W = 0;
    let H = 0;
    let u = 1;

    const music = createGeoReplayMusicEngine(seed);
    music.preloadSongs(scenes.map((s) => s.song));

    const resize = () => {
      if (recorder) return;
      const rect = box.getBoundingClientRect();
      const cssW = Math.max(1, rect.width || window.innerWidth);
      const cssH = Math.max(1, rect.height || window.innerHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, 2, 2560 / cssW);
      W = el.width = Math.round(cssW * dpr);
      H = el.height = Math.round(cssH * dpr);
      u = Math.min(W / 1600, H / 900);
      buildMosaicGrid(W, H);
    };
    resize();

    const ro = new ResizeObserver(resize);
    ro.observe(box);

    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
      resize();
    };
    document.addEventListener('fullscreenchange', onFsChange);

    const triggerMosaicWave = (originX: number, originY: number, colorOffset = 0, radiusTiles = 4.2) => {
      ripples.push({ x: originX, y: originY, r: 12 * u, maxR: Math.max(W, H) * 0.42, life: 1, c: colorOffset });
      for (let row = 0; row < mosaicRows; row++) {
        for (let colIdx = 0; colIdx < mosaicCols; colIdx++) {
          const cx = (colIdx + 0.5) * mosaicTile;
          const cy = (row + 0.5) * mosaicTile;
          const distTiles = Math.hypot(cx - originX, cy - originY) / Math.max(1, mosaicTile);
          if (distTiles <= radiusTiles) {
            const cell = cells[row * mosaicCols + colIdx];
            if (cell) {
              cell.targetAngle += Math.PI / 2;
              cell.scalePulse = Math.max(cell.scalePulse, 1 - distTiles / (radiusTiles + 0.5));
            }
          }
        }
      }
    };

    const emitBurst = (x: number, y: number, count = 22, colorOffset = 0) => {
      triggerMosaicWave(x, y, colorOffset);
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
        const v = (220 + (i % 5) * 115) * u;
        sparks.push({
          x,
          y,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v - 140 * u,
          life: 1.25,
          maxLife: 1.25,
          k: kinds[i % 4],
          c: i + colorOffset,
          stroke: i % 3 === 0,
        });
      }
    };

    const text = (
      value: string,
      x: number,
      y: number,
      size: number,
      weight: number,
      color: string,
      max: number,
      align: CanvasTextAlign = 'left',
    ) => {
      let px = size * u;
      c.textAlign = align;
      c.font = `${weight} ${px}px Jost, sans-serif`;
      while (c.measureText(value).width > max && px > size * u * 0.45) {
        c.font = `${weight} ${--px}px Jost, sans-serif`;
      }
      let out = value;
      while (out.length > 1 && c.measureText(out).width > max) out = out.slice(0, -2) + '…';
      c.fillStyle = color;
      c.fillText(out, x, y);
    };

    const picture = (i: number, x: number, y: number, s: number, round: boolean) => {
      const img = imgs[i];
      c.save();
      c.beginPath();
      if (round) c.arc(x + s / 2, y + s / 2, s / 2, 0, Math.PI * 2);
      else c.roundRect(x, y, s, s, 18 * u);
      c.clip();
      c.fillStyle = col(i + 1);
      c.fillRect(x, y, s, s);
      if (img?.complete && img.naturalWidth) {
        const side = Math.min(img.naturalWidth, img.naturalHeight);
        c.drawImage(
          img,
          (img.naturalWidth - side) / 2,
          (img.naturalHeight - side) / 2,
          side,
          side,
          x,
          y,
          s,
          s,
        );
      }
      c.restore();
    };

    // Fondo de mosaico geométrico Bauhaus 100% pantalla completa vivo y reactivo al ritmo y al cursor
    const drawBauhausMosaicBg = (index: number, sceneT: number, dt: number, pulse: number, bins: number[]) => {
      c.globalAlpha = 1;
      c.fillStyle = INK;
      c.fillRect(0, 0, W, H);

      const parX = (mouse.nx - 0.5) * 18 * u;
      const parY = (mouse.ny - 0.5) * 14 * u;
      const beatStep = Math.floor(now / Math.max(0.25, music.beat * 2));
      if (running && beatStep !== lastBeatTick && cells.length > 0) {
        lastBeatTick = beatStep;
        // En cada 2 pulsos gira suavemente 3 teselas del mosaico al ritmo de la canción
        for (let k = 0; k < 3; k++) {
          const idx = (beatStep * 7 + k * 13 + index * 5) % cells.length;
          cells[idx].targetAngle += (k % 2 === 0 ? 1 : -1) * (Math.PI / 2);
          cells[idx].scalePulse = 0.85;
        }
      }

      const overCol = Math.floor(mouse.x / Math.max(1, mosaicTile));
      const overRow = Math.floor(mouse.y / Math.max(1, mosaicTile));

      for (let row = 0; row < mosaicRows; row++) {
        for (let colIdx = 0; colIdx < mosaicCols; colIdx++) {
          const idx = row * mosaicCols + colIdx;
          const cell = cells[idx];
          if (!cell) continue;

          // Interpolación suave de rotación Bauhaus y pulso
          cell.angle += (cell.targetAngle - cell.angle) * Math.min(1, dt * 7 * still + (1 - still));
          cell.scalePulse = Math.max(0, cell.scalePulse - dt * 1.6);

          const x = colIdx * mosaicTile - parX * 0.35;
          const y = row * mosaicTile - parY * 0.35;
          const isHover = row === overRow && colIdx === overCol;
          const binVal = bins[idx % bins.length] || 0;
          const baseColor = col(cell.bgOffset + index);
          const shapeColor = col(cell.fgOffset + index);
          const accentColor = col(cell.fgOffset + index + 2);

          // Barrido diagonal de transición al iniciar cada escena nueva
          const diagDelay = (colIdx + row) * 0.032;
          const waveProg = index > 0 && sceneT < 1.1 ? clamp((sceneT - diagDelay) / 0.38) : 1;
          const flipScale = index > 0 && sceneT < 1.1 ? 0.55 + 0.45 * ease(waveProg) : 1;

          c.save();
          c.translate(x + mosaicTile / 2, y + mosaicTile / 2);
          c.beginPath();
          c.rect(-mosaicTile / 2 - 0.5, -mosaicTile / 2 - 0.5, mosaicTile + 1, mosaicTile + 1);
          c.clip();

          // Fondo sólido de tesela (estética Bauhaus del mosaico Replay)
          c.globalAlpha = isHover ? 0.72 : 0.42 + binVal * 0.16 + cell.scalePulse * 0.14;
          c.fillStyle = baseColor;
          c.fillRect(-mosaicTile / 2 - 1, -mosaicTile / 2 - 1, mosaicTile + 2, mosaicTile + 2);

          // Figura geométrica interior con rotación suave y latido musical
          c.rotate(cell.angle + (isHover ? Math.sin(now * 4) * 0.08 : 0));
          const shapeScale = (1 + pulse * 0.07 + cell.scalePulse * 0.09 + (isHover ? 0.06 : 0)) * flipScale;
          c.scale(shapeScale, shapeScale);
          c.globalAlpha = isHover ? 0.92 : 0.54 + pulse * 0.16 + cell.scalePulse * 0.2;
          drawBauhausTileShape(c, cell.shape, mosaicTile + 1, shapeColor, accentColor);
          c.restore();
        }
      }

      // Velo editorial oscuro radial para contraste nítido del contenido dejando el mosaico vivo alrededor
      c.save();
      c.globalAlpha = 1;
      const vg = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.1, W / 2, H / 2, Math.max(W, H) * 0.72);
      vg.addColorStop(0, 'rgba(7, 10, 12, 0.78)');
      vg.addColorStop(0.58, 'rgba(7, 10, 12, 0.60)');
      vg.addColorStop(1, 'rgba(7, 10, 12, 0.34)');
      c.fillStyle = vg;
      c.fillRect(0, 0, W, H);
      c.restore();

      // Espectro sutil al ritmo de la música sobre la línea de tiempo
      c.save();
      const specCount = 40;
      const specW = (W - 72 * u) / specCount;
      for (let i = 0; i < specCount; i++) {
        const val = bins[i % bins.length] || 0;
        const bh = Math.max(2 * u, (val * 46 + pulse * 12) * u);
        c.globalAlpha = 0.22 + val * 0.36;
        c.fillStyle = col(index + (i % 3));
        c.fillRect(36 * u + i * specW, H - 36 * u - bh, specW * 0.54, bh);
      }
      c.restore();
      c.globalAlpha = 1;
    };

    const content = (s: Scene, index: number, t: number, pulse: number) => {
      const cx = W / 2;
      const cy = H / 2;
      const show = (delay: number) => {
        const p = ease((t - delay) / 0.82);
        c.globalAlpha = p * clamp((s.d - t) / 0.45);
        return (1 - p) * 82 * u;
      };
      c.textBaseline = 'alphabetic';

      if (s.kind === 'title') {
        // Corona de 8 teselas geométricas Bauhaus arriba del título
        const n = 8;
        const size = Math.min(W / 14, H / 5.8);
        for (let i = 0; i < n; i++) {
          show(i * 0.07);
          c.save();
          c.translate(cx + (i - (n - 1) / 2) * size * 1.12, H * 0.22);
          c.fillStyle = col(i + index + 1);
          c.fillRect(-size / 2, -size / 2, size, size);
          c.rotate((((i + index) % 4) * Math.PI) / 2 + now * (i % 2 ? 0.35 : -0.35) * still);
          drawBauhausTileShape(c, tilePaletteShapes[i % tilePaletteShapes.length], size * (0.9 + pulse * 0.08), col(i + index), PAPER);
          c.restore();
        }
        if (s.badge) {
          text(s.badge, cx, cy - 130 * u + show(0.15), 25, 600, col(index), W * 0.8, 'center');
        }
        text(s.title, cx, cy + show(0.26) + 34 * u, 224, 600, PAPER, W * 0.9, 'center');
        text(s.sub, cx, cy + show(0.72) + 178 * u, 96, 300, PAPER, W * 0.9, 'center');
      } else if (s.kind === 'number') {
        const y = show(0);
        c.save();
        c.translate(cx, cy - 34 * u);
        c.rotate(now * 0.16 * still);
        c.globalAlpha *= 0.42;
        c.fillStyle = col(index);
        figure(c, kinds[index % 4], 610 * u * (1 + pulse * 0.1) * ease(t / 1.3));
        c.rotate(-now * 0.32 * still);
        c.strokeStyle = col(index + 1);
        figure(c, kinds[(index + 1) % 4], 740 * u * (1 + pulse * 0.06) * ease(t / 1.5), true);
        c.restore();
        show(0);
        text(num(s.value * ease(t / 2.6)), cx, cy + y + 40 * u, 280, 600, PAPER, W * 0.9, 'center');
        text(s.label, cx, cy + show(0.55) + 158 * u, 72, 300, PAPER, W * 0.9, 'center');
        text(s.note, cx, cy + show(2.4) + 258 * u, 38, 400, MUTED, W * 0.9, 'center');
      } else if (s.kind === 'hero') {
        const size = Math.min(W * 0.38, H * 0.6);
        const x = W * 0.09;
        const y = cy - size / 2;
        const rise = show(0);

        c.save();
        c.translate(x + size / 2, y + size / 2 + rise);
        c.rotate(now * 0.24 * still);
        c.fillStyle = col(index + 2);
        c.globalAlpha *= 0.82;
        figure(c, s.round ? 6 : kinds[index % 4], size * (1.26 + pulse * 0.12));
        c.rotate(-now * 0.48 * still);
        c.strokeStyle = PAPER + '77';
        figure(c, kinds[(index + 2) % 4], size * (1.42 + pulse * 0.08), true);
        c.restore();

        picture(s.cover, x, y + rise, size, s.round);
        hits.push({ x, y: y + rise, w: size, h: size, i: s.cover, type: 'wall' });

        const left = x + size + W * 0.075;
        const max = W - left - W * 0.05;
        text(s.kicker, left, cy - 104 * u + show(0.45), 42, 400, col(index), max);
        text(s.title, left, cy + 36 * u + show(0.72), 116, 600, PAPER, max);
        text(s.note, left, cy + 126 * u + show(1.25), 40, 400, MUTED, max);
      } else if (s.kind === 'list') {
        text(s.title, W * 0.11, H * 0.16 + show(0), 88, 600, PAPER, W * 0.78);
        s.rows.forEach((row, i) => {
          const h = H * 0.132;
          const y = H * 0.22 + i * h;
          const slide = show(0.35 + i * 0.42);
          const over = mouse.x > W * 0.1 && mouse.x < W * 0.9 && mouse.y > y && mouse.y < y + h * 0.9;
          c.save();
          c.fillStyle = over ? 'rgba(244,244,241,0.16)' : 'rgba(7,10,12,0.52)';
          c.beginPath();
          c.roundRect(W * 0.1, y - 6 * u, W * 0.8, h * 0.92, 16 * u);
          c.fill();
          c.restore();
          picture(row.cover, W * 0.18 + slide * 2.5, y, h * 0.8, s.round);
          text(String(i + 1), W * 0.12 + slide, y + h * 0.54, 56, 600, col(i + index), W * 0.05);
          const left = W * 0.18 + h + slide * 2.5;
          text(row.title, left, y + h * 0.4, 48, 600, PAPER, W * 0.88 - left);
          text(row.sub, left, y + h * 0.72, 30, 400, MUTED, W * 0.88 - left);
          hits.push({ x: W * 0.1, y, w: W * 0.8, h: h * 0.9, i, type: 'row' });
        });
      } else if (s.kind === 'bars') {
        text(s.title, W * 0.08, H * 0.17 + show(0), 106, 600, PAPER, W * 0.84);
        text(s.note, W * 0.08, H * 0.24 + show(0.35), 36, 300, MUTED, W * 0.84);
        const max = Math.max(1, ...s.values);
        const step = (W * 0.84) / Math.max(1, s.values.length);
        show(0);
        s.values.forEach((v, i) => {
          const x = W * 0.08 + i * step;
          const hovered = mouse.x >= x && mouse.x < x + step && mouse.y > H * 0.28 && mouse.y < H * 0.88;
          const h =
            Math.max(10 * u, (v / max) * H * 0.52 * (1 + (v === max || hovered ? pulse * 0.08 : 0))) *
            ease((t - 0.5 - i * (2.2 / Math.max(1, s.values.length))) / 1.15);
          c.fillStyle = hovered ? PAPER : col(v === max ? 0 : 1 + (i % 3));
          c.beginPath();
          c.roundRect(x, H * 0.84 - h, step * 0.72, h, [step, step, 0, 0]);
          c.fill();
          if (hovered) {
            text(
              `${d.isYear ? 'Mes' : 'Día'} ${i + 1}: ${num(v / 60000)} min`,
              W * 0.92,
              H * 0.24,
              42,
              600,
              PAPER,
              W * 0.42,
              'right',
            );
          }
        });
      } else if (s.kind === 'quiz') {
        const chosen = answers.get(index);
        const reveal = chosen !== undefined || t > s.d * 0.72;
        text(s.question, cx, H * 0.25 + show(0), 80, 600, PAPER, W * 0.9, 'center');
        text(
          chosen === undefined
            ? reveal
              ? 'Era esta.'
              : 'Haz clic en tu respuesta.'
            : chosen === s.answer
              ? 'Sí, la tenías clarísima.'
              : 'Casi — era la iluminada.',
          cx,
          H * 0.33 + show(0.3),
          38,
          300,
          col(index),
          W * 0.9,
          'center',
        );
        const w = Math.min(W * 0.27, 470 * u);
        const h = H * 0.32;
        const gap = W * 0.028;
        s.options.forEach((option, i) => {
          const x = cx - (w * 3 + gap * 2) / 2 + i * (w + gap);
          const y = H * 0.44 + show(0.55 + i * 0.22);
          const over = !reveal && mouse.x > x && mouse.x < x + w && mouse.y > y && mouse.y < y + h;
          const right = reveal && i === s.answer;
          const lift = over ? 18 * u : right ? 10 * u : 0;
          c.fillStyle = right ? PAPER : col(index + i);
          c.beginPath();
          c.roundRect(x, y - lift, w, h, 24 * u);
          c.fill();
          c.save();
          c.translate(x + w / 2, y + h * 0.34 - lift);
          c.rotate(now * (over || right ? 1.8 : 0.35) * still);
          c.fillStyle = right ? col(index) : PAPER;
          c.strokeStyle = right ? col(index) : PAPER;
          figure(c, kinds[i % 4], h * 0.3, i % 2 === 1 && !right);
          c.restore();
          text(option, x + w / 2, y + h * 0.78 - lift, 40, 600, INK, w * 0.86, 'center');
          hits.push({ x, y: y - lift, w, h, i, type: 'quiz' });
        });
      } else if (s.kind === 'signature') {
        const yOff = show(0);
        // Mosaico 4x4 gigante único del usuario girando suavemente en el centro
        const sq = Math.min(W, H) * 0.46;
        const cellSz = sq / 4;
        c.save();
        c.translate(cx - sq / 2, cy - sq / 2 - 42 * u + yOff);
        for (let gi = 0; gi < 16; gi++) {
          const gx = (gi % 4) * cellSz;
          const gy = Math.floor(gi / 4) * cellSz;
          c.save();
          c.translate(gx + cellSz / 2, gy + cellSz / 2);
          c.fillStyle = col(gi + index + 1);
          c.fillRect(-cellSz / 2, -cellSz / 2, cellSz, cellSz);
          c.rotate((((gi * 3 + index) % 4) * Math.PI) / 2 + Math.sin(now * 0.8 + gi) * 0.1 * still);
          drawBauhausTileShape(
            c,
            tilePaletteShapes[(gi * 5 + index) % tilePaletteShapes.length],
            cellSz * (0.94 + pulse * 0.06),
            col(gi + index),
            PAPER,
          );
          c.restore();
        }
        c.restore();
        text(s.code, cx, H * 0.14 + show(0.2), 28, 600, col(index), W * 0.8, 'center');
        text(s.title, cx, H * 0.78 + show(0.5), 86, 600, PAPER, W * 0.9, 'center');
        text(s.summary, cx, H * 0.85 + show(0.9), 36, 400, MUTED, W * 0.9, 'center');
      } else {
        const cols = 5;
        const size = Math.min(W / 6.6, H / 3.4);
        const gap = 14 * u;
        const totalW = cols * size + (cols - 1) * gap;
        for (let i = 0; i < 10; i++) {
          const row = Math.floor(i / cols);
          const x = cx - totalW / 2 + (i % cols) * (size + gap);
          const y = H * 0.13 + row * (size + gap);
          show(i * 0.14);
          c.save();
          c.translate(x + size / 2, y + size / 2);
          const grow = ease((t - i * 0.14) / 0.85) * (1 + Math.sin(now * 2.2 + i) * 0.03 * still + pulse * 0.04);
          c.scale(grow, grow);
          picture(i, -size / 2, -size / 2, size, i >= 5);
          c.restore();
          hits.push({ x, y, w: size, h: size, i, type: 'wall' });
        }
        text(s.title, cx, H * 0.85 + show(1.5), 76, 600, PAPER, W * 0.9, 'center');
      }
      c.globalAlpha = 1;
    };

    const sceneAt = (t: number) => Math.max(0, scenes.findIndex((s) => t < s.t0 + s.d));

    const draw = (dt: number) => {
      const index = now >= TOTAL ? scenes.length - 1 : sceneAt(now);
      const s = scenes[index];
      const t = now - s.t0;

      // Al cambiar de capítulo/parte: cambia de canción con crossfade suave y dispara ola geométrica
      if (index !== lastSceneIndex) {
        lastSceneIndex = index;
        music.setIntensity(s.intensity);
        music.setChapterSong(s.song);
        for (let i = 0; i < cells.length; i++) {
          cells[i].targetAngle += ((i + index) % 2 === 0 ? 1 : -1) * (Math.PI / 2);
        }
      }

      const { pulse, bins } = music.readPulse(running);

      hits = [];
      drawBauhausMosaicBg(index, t, dt, pulse, bins);
      content(s, index, t, pulse);

      // Ondas expansivas al hacer clic
      for (let i = ripples.length - 1; i >= 0; i--) {
        const rp = ripples[i];
        rp.r += (rp.maxR - rp.r) * Math.min(1, dt * 6);
        rp.life -= dt * 1.45;
        if (rp.life <= 0) {
          ripples.splice(i, 1);
          continue;
        }
        c.save();
        c.globalAlpha = clamp(rp.life) * 0.65;
        c.strokeStyle = col(rp.c + index);
        c.lineWidth = Math.max(2, 4.5 * u * rp.life);
        c.beginPath();
        c.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
        c.stroke();
        c.restore();
      }

      // Chispas geométricas
      for (let i = sparks.length - 1; i >= 0; i--) {
        const p = sparks[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 640 * u * dt;
        p.life -= dt;
        if (p.life <= 0) {
          sparks.splice(i, 1);
          continue;
        }
        c.save();
        c.translate(p.x, p.y);
        c.rotate(p.life * 6);
        c.globalAlpha = clamp(p.life / p.maxLife);
        c.fillStyle = col(p.c);
        c.strokeStyle = col(p.c);
        figure(c, p.k, 32 * u, p.stroke);
        c.restore();
      }

      // Línea de tiempo de 3:00 y etiqueta discreta de canción sonando en este capítulo
      c.globalAlpha = 1;
      const padX = 28 * u;
      const seg = (W - padX * 2) / TOTAL;
      scenes.forEach((q) => {
        const x = padX + q.t0 * seg;
        const w = Math.max(2, q.d * seg - 5 * u);
        c.fillStyle = '#ffffff2e';
        c.beginPath();
        c.roundRect(x, H - 18 * u, w, 6 * u, 4 * u);
        c.fill();
        const prog = clamp((now - q.t0) / q.d);
        if (prog > 0) {
          c.fillStyle = PAPER;
          c.beginPath();
          c.roundRect(x, H - 18 * u, w * prog, 6 * u, 4 * u);
          c.fill();
        }
      });

      const np = music.getNowPlaying();
      const npLabel = np.artist && np.artist !== np.title ? `♪  ${np.title} — ${np.artist}` : `♪  ${np.title}`;
      text(npLabel, padX, H - 32 * u, 22, 500, PAPER + 'cc', W * 0.52, 'left');

      text(
        `${formatClock(now)} / ${formatClock(TOTAL)}`,
        W - padX,
        H - 32 * u,
        22,
        500,
        MUTED,
        W * 0.24,
        'right',
      );
    };

    const loop = (stamp: number) => {
      const dt = Math.min(0.1, (stamp - last) / 1000);
      last = stamp;
      if (running) now = Math.min(TOTAL, now + dt);
      draw(dt);
      if (now >= TOTAL && running) {
        if (recorder) {
          recorder.stop();
          running = false;
        } else {
          close.current();
          return;
        }
      }
      frame = requestAnimationFrame(loop);
    };

    const setRunning = (value: boolean) => {
      running = value;
      setPaused(!value);
      if (value) music.resume();
      else music.pause();
    };

    const seek = (t: number) => {
      if (!recorder) {
        now = Math.min(TOTAL - 0.05, Math.max(0, t));
        sparks.length = 0;
      }
    };

    api.current = {
      toggle() {
        if (!recorder) setRunning(!running);
      },
      seek,
      jump(step: number) {
        const idx = Math.min(scenes.length - 1, Math.max(0, sceneAt(now) + step));
        seek(scenes[idx].t0);
      },
      mute() {
        quiet = !quiet;
        music.mute(quiet && !recorder);
        setMuted(quiet);
      },
      burst() {
        if (running) music.resume();
        emitBurst(
          W * (0.25 + Math.random() * 0.5),
          H * (0.25 + Math.random() * 0.5),
          26,
          Math.floor(Math.random() * 6),
        );
        music.sparkle(Math.random());
      },
      toggleFs() {
        if (document.fullscreenElement) {
          void document.exitFullscreen().catch(() => undefined);
        } else {
          void box.requestFullscreen?.().catch(() => undefined);
        }
      },
      save() {
        if (recorder) return;
        try {
          const type = [
            'video/mp4;codecs=avc1,mp4a.40.2',
            'video/webm;codecs=vp9,opus',
            'video/webm',
          ].find((m) => MediaRecorder.isTypeSupported(m))!;
          const chunks: Blob[] = [];
          const stream = new MediaStream([
            ...el.captureStream(30).getVideoTracks(),
            ...music.stream.getAudioTracks(),
          ]);
          recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 5_500_000 });
          recorder.ondataavailable = (e) => {
            if (e.data.size) chunks.push(e.data);
          };
          recorder.onstop = () => {
            if (dead) return;
            const url = URL.createObjectURL(new Blob(chunks, { type }));
            const a = document.createElement('a');
            a.href = url;
            a.download = `${file}.${type.includes('mp4') ? 'mp4' : 'webm'}`;
            a.click();
            window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
            recorder = null;
            setSaving(false);
            setMessage('Video de 3 minutos guardado');
          };
          now = 0;
          lastSceneIndex = -1;
          answers.clear();
          music.mute(false);
          music.restart();
          setRunning(true);
          recorder.start(1000);
          setSaving(true);
          setMessage('Grabando 3:00 min. Mantén esta ventana visible.');
        } catch {
          recorder = null;
          setMessage('No se pudo grabar el video en este equipo.');
        }
      },
    };

    const point = (e: PointerEvent) => {
      const b = el.getBoundingClientRect();
      const nx = clamp((e.clientX - b.left) / Math.max(1, b.width));
      const ny = clamp((e.clientY - b.top) / Math.max(1, b.height));
      mouse.nx = nx;
      mouse.ny = ny;
      mouse.x = nx * W;
      mouse.y = ny * H;
    };

    const wake = () => {
      setIdle(false);
      window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => setIdle(true), 2200);
    };

    const move = (e: PointerEvent) => {
      point(e);
      wake();
    };

    const down = (e: PointerEvent) => {
      point(e);
      wake();
      if (running) music.resume();
      const { x, y } = mouse;
      if (y > H - 46 * u) {
        const padX = 28 * u;
        seek(((x - padX) / Math.max(1, W - padX * 2)) * TOTAL);
        return;
      }
      const hit = hits.find((h) => x > h.x && x < h.x + h.w && y > h.y && y < h.y + h.h);
      const index = sceneAt(now);
      const scene = scenes[index];
      if (hit && hit.type === 'quiz' && scene.kind === 'quiz' && !answers.has(index)) {
        answers.set(index, hit.i);
        music.ding(hit.i === scene.answer);
        emitBurst(x, y, hit.i === scene.answer ? 34 : 14, hit.i);
        return;
      }
      emitBurst(x, y, 22, index);
      music.sparkle(mouse.nx);
    };

    const keys = (e: KeyboardEvent) => {
      wake();
      if (e.key === 'Escape') close.current();
      else if (e.key === ' ') {
        e.preventDefault();
        api.current.toggle();
      } else if (e.key === 'ArrowRight') api.current.jump(1);
      else if (e.key === 'ArrowLeft') api.current.jump(-1);
      else if (e.key.toLowerCase() === 'm') api.current.mute();
      else if (e.key.toLowerCase() === 'f') api.current.toggleFs();
      else if (e.key.toLowerCase() === 'r') api.current.burst();
      else if (e.key.toLowerCase() === 'v' && !recorder) setVariant((v) => v + 1);
    };

    el.addEventListener('pointermove', move);
    el.addEventListener('pointerdown', down);
    window.addEventListener('keydown', keys);
    window.addEventListener('resize', resize);
    box.focus();
    wake();
    box.requestFullscreen?.().catch(() => undefined);
    music.resume();

    const start = async () => {
      await Promise.all([300, 400, 500, 600].map((w) => document.fonts?.load(`${w} 100px Jost`))).catch(
        () => undefined,
      );
      for (let i = 0; i < 20 && !dead && covers().some((src) => !src); i++) {
        await new Promise((done) => window.setTimeout(done, 100));
      }
      imgs = covers().map((src) => {
        if (!src) return null;
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.src = src;
        return img;
      });
      if (dead) return;
      last = performance.now();
      frame = requestAnimationFrame(loop);
    };
    void start();

    return () => {
      dead = true;
      cancelAnimationFrame(frame);
      window.clearTimeout(idleTimer);
      ro.disconnect();
      document.removeEventListener('fullscreenchange', onFsChange);
      if (recorder && recorder.state !== 'inactive') recorder.stop();
      music.close();
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerdown', down);
      window.removeEventListener('keydown', keys);
      window.removeEventListener('resize', resize);
      if (document.fullscreenElement === box) void document.exitFullscreen().catch(() => undefined);
    };
  }, [variant]);

  const keep = (e: { preventDefault(): void }) => e.preventDefault();

  return createPortal(
    <div
      ref={root}
      tabIndex={-1}
      className={`geo-video${idle ? ' is-idle' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="Video Replay a pantalla completa"
    >
      <canvas ref={canvas} />

      {/* Franja superior exclusiva (auto-ocultable en inactividad) */}
      <div className="geo-video-topbar" onMouseDown={keep}>
        <div className="geo-video-drag-zone">
          <span className="geo-video-brand-pill">MOODM REPLAY · {data.name.toUpperCase()}</span>
        </div>
        <div className="geo-video-top-right">
          <button type="button" onClick={() => api.current.toggleFs()} title="Pantalla completa (F)">
            {isFullscreen ? 'Ventana' : 'Pantalla completa'}
          </button>
          <button type="button" onClick={onClose} title="Salir (Esc)">
            Salir
          </button>
          {!isFullscreen && (
            <>
              <span className="geo-video-divider" aria-hidden="true" />
              <WindowControls />
            </>
          )}
        </div>
      </div>

      {/* Barra interactiva inferior flotante (auto-ocultable en inactividad) */}
      <div className="geo-video-hud" onMouseDown={keep}>
        <div className="geo-video-actions">
          <button type="button" onClick={() => api.current.jump(-1)} disabled={saving}>
            Anterior
          </button>
          <button type="button" onClick={() => api.current.toggle()} disabled={saving}>
            {paused ? 'Seguir' : 'Pausa'}
          </button>
          <button type="button" onClick={() => api.current.jump(1)} disabled={saving}>
            Siguiente
          </button>
          <button type="button" onClick={() => api.current.burst()}>
            Efecto
          </button>
          <button
            type="button"
            onClick={() => setVariant((v) => v + 1)}
            disabled={saving}
            title="Cambiar mosaico único (V)"
          >
            Mosaico
          </button>
          <button type="button" onClick={() => api.current.mute()}>
            {muted ? 'Activar música' : 'Silenciar'}
          </button>
          <button type="button" onClick={() => api.current.save()} disabled={saving}>
            {saving ? 'Grabando 3:00…' : 'Guardar video'}
          </button>
        </div>
        {message && <p role="status">{message}</p>}
      </div>
    </div>,
    document.body,
  );
}
