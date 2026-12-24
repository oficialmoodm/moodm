'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowDown,
  ArrowRight,
  AudioLines,
  BookOpen,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Disc3,
  Film,
  Gauge,
  HardDrive,
  Languages,
  Layers,
  Monitor,
  Pause,
  Play,
  Radio,
  Search,
  ShieldCheck,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';

const CURRENT_VERSION = 'v15.13.9 · PULSE';
const PREVIOUS_VERSION = 'v15.2.8';

type ChapterId =
  | 'inicio'
  | 'letras'
  | 'letras-arquitectura'
  | 'motores'
  | 'motores-tecnica'
  | 'replay'
  | 'replay-datos'
  | 'spots'
  | 'descubrir'
  | 'ecosistema'
  | 'descargar';

const CHAPTERS: Array<{ id: ChapterId; num: string; label: string; route: string; nav?: boolean }> = [
  { id: 'inicio', num: '01', label: 'Inicio', route: '/#inicio', nav: true },
  { id: 'letras', num: '02', label: 'Letras', route: '/#letras', nav: true },
  { id: 'letras-arquitectura', num: '03', label: 'LRC', route: '/#letras-arquitectura', nav: true },
  { id: 'motores', num: '04', label: 'Motores', route: '/#motores', nav: true },
  { id: 'motores-tecnica', num: '05', label: 'Shaders', route: '/#motores-tecnica', nav: true },
  { id: 'replay', num: '06', label: 'Replay', route: '/#replay', nav: true },
  { id: 'replay-datos', num: '07', label: 'Métricas', route: '/#replay-datos', nav: true },
  { id: 'spots', num: '08', label: 'Spots', route: '/#spots', nav: true },
  { id: 'descubrir', num: '09', label: 'Descubrir', route: '/#descubrir', nav: true },
  { id: 'ecosistema', num: '10', label: 'Sistema', route: '/#ecosistema', nav: true },
  { id: 'descargar', num: '11', label: 'Descargar', route: '/#descargar', nav: true },
];

function PromoSpotCard({
  tag,
  title,
  description,
  src,
  poster,
  badge,
}: {
  tag: string;
  title: string;
  description: string;
  src: string;
  poster: string;
  badge: string;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(true);
  const [videoFailed, setVideoFailed] = useState(false);

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().catch(() => {});
      setPaused(false);
    } else {
      v.pause();
      setPaused(true);
    }
  };

  const toggleMute = () => {
    const v = videoRef.current;
    if (!v) return;
    const next = !muted;
    v.muted = next;
    setMuted(next);
  };

  return (
    <article className="mwx-spot-card">
      <div className="mwx-spot-head">
        <span className="mwx-mono">{tag}</span>
        <span className="mwx-spot-badge">{badge}</span>
      </div>
      <div className="mwx-spot-frame">
        {videoFailed ? (
          <img src={poster} alt={title} className="mwx-spot-video" />
        ) : (
          <video
            ref={videoRef}
            src={src}
            poster={poster}
            autoPlay
            loop
            muted={muted}
            playsInline
            preload="metadata"
            onError={() => setVideoFailed(true)}
            className="mwx-spot-video"
          />
        )}
        {!videoFailed && (
          <div className="mwx-spot-controls">
          <button
            type="button"
            className="mwx-spot-btn"
            onClick={togglePlay}
            aria-label={paused ? 'Reproducir spot' : 'Pausar spot'}
          >
            {paused ? <Play size={13} /> : <Pause size={13} />}
            <span>{paused ? 'Reproducir' : 'Pausar'}</span>
          </button>
          <button
            type="button"
            className="mwx-spot-btn"
            onClick={toggleMute}
            aria-label={muted ? 'Activar audio' : 'Silenciar audio'}
          >
            {muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
            <span>{muted ? 'Sin audio' : 'Audio ON'}</span>
          </button>
        </div>
        )}
      </div>
      <div className="mwx-spot-body">
        <h3>{title}</h3>
        <p>{description}</p>
      </div>
    </article>
  );
}

function WindowsMark() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true">
      <path d="M2 4.5 10.5 3.3v8H2zm10-1.4L22 1.7v9.6H12zM2 12.8h8.5v8L2 19.6zm10 0h10v9.6L12 21z" />
    </svg>
  );
}

type EngineMode = 'apple-fluid' | 'orbital-masses' | 'cover-blur' | 'live-pulse' | 'album-canvas';

const ENGINES: Array<{
  id: EngineMode;
  name: string;
  tag: string;
  tech: string;
  cost: string;
  desc: string;
  colors: [string, string, string, string];
}> = [
  {
    id: 'apple-fluid',
    name: 'Fluido · Olas WebGL',
    tag: 'Domain Warping',
    tech: 'GLSL Fragment · 5 colores',
    cost: 'GPU 60 FPS',
    desc: 'Ondas cromáticas de 5 colores con turbulencia orgánica e interpolación suave (Lerp) al cambiar de canción.',
    colors: ['#b82c3e', '#2d68b8', '#b8832c', '#1c2434'],
  },
  {
    id: 'orbital-masses',
    name: 'Masas Orbitales',
    tag: "Don't Be Dumb",
    tech: '5 masas gaussianas',
    cost: 'GPU 60 FPS',
    desc: 'Masas cromáticas en órbita lenta con contraste profundo, desenfoque suave y grano cinematográfico.',
    colors: ['#d43448', '#52a63c', '#d69c28', '#224c8a'],
  },
  {
    id: 'cover-blur',
    name: 'Portada Difuminada',
    tag: 'Apple Blur',
    tech: 'sampler2D u_tex',
    cost: 'GPU 60 FPS',
    desc: 'Textura real de la carátula ultra-difuminada con cuadrantes flotando en tiempo real sin tinte gris.',
    colors: ['#5a6fa8', '#8a4898', '#3c8896', '#181c28'],
  },
  {
    id: 'live-pulse',
    name: 'Pulso Adaptable',
    tag: 'BPM & Energía',
    tech: 'Shader reactivo BPM',
    cost: 'GPU 60 FPS',
    desc: 'Nubes cromáticas elásticas que laten sincronizadas al BPM y al perfil físico del género musical.',
    colors: ['#3296a8', '#c84e60', '#7c4ab8', '#141a24'],
  },
  {
    id: 'album-canvas',
    name: 'Album Canvas 2D',
    tag: 'Apple Mac / iOS',
    tech: 'Buffer 2D · Multiply/Screen',
    cost: 'Ultra ligero',
    desc: 'Portada difuminada en pan/zoom lentísimo combinada con manchas de color en composición multiply/screen.',
    colors: ['#c6b8a2', '#647c96', '#8c5652', '#1a1d22'],
  },
];

function LiveAtmosphereCanvas({
  mode,
  colors,
  speed = 1,
  saturation = 1.15,
  playing = true,
  className = '',
}: {
  mode: EngineMode;
  colors: readonly string[];
  speed?: number;
  saturation?: number;
  playing?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let t = 0;
    let last = performance.now();

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      canvas.width = Math.max(160, Math.round(rect.width * 0.45));
      canvas.height = Math.max(120, Math.round(rect.height * 0.45));
    };
    resize();
    window.addEventListener('resize', resize);

    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (playing) t += dt * speed;

      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#07080a';
      ctx.fillRect(0, 0, w, h);

      ctx.globalCompositeOperation = mode === 'album-canvas' ? 'lighter' : 'screen';
      const count = mode === 'orbital-masses' ? 5 : 4;
      for (let i = 0; i < count; i++) {
        const col = colors[i % colors.length];
        const angle = t * (0.28 + i * 0.11) + i * 1.7;
        const pulse =
          mode === 'live-pulse'
            ? 1 + 0.18 * Math.sin(t * 3.4 + i)
            : 1 + 0.08 * Math.sin(t * 0.9 + i);
        const cx = w * (0.5 + Math.cos(angle) * (mode === 'cover-blur' ? 0.22 : 0.34));
        const cy = h * (0.5 + Math.sin(angle * 0.85 + i) * (mode === 'album-canvas' ? 0.2 : 0.32));
        const radius = Math.max(w, h) * (0.42 + (i % 2) * 0.14) * pulse;

        const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
        grad.addColorStop(0, col);
        grad.addColorStop(0.55, `${col}55`);
        grad.addColorStop(1, 'transparent');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      }

      ctx.globalCompositeOperation = 'source-over';
      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [mode, colors, speed, playing]);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className={className}
      style={{ filter: `saturate(${saturation}) blur(24px)` }}
    />
  );
}

const DEMO_LYRICS: Array<{
  id: string;
  start: number;
  end: number;
  translation?: string;
  isInstrumental?: boolean;
  words?: Array<{ text: string; start: number; end: number }>;
}> = [
  {
    id: 'l0',
    start: 0,
    end: 3.6,
    translation: 'No puedo olvidar que brillo, ni hacia dónde voy',
    words: [
      { text: 'Can’t ', start: 0.0, end: 0.55 },
      { text: 'forget ', start: 0.55, end: 1.15 },
      { text: 'that ', start: 1.15, end: 1.55 },
      { text: 'I’m ', start: 1.55, end: 1.95 },
      { text: 'golden, ', start: 1.95, end: 2.65 },
      { text: 'going ', start: 2.65, end: 3.55 },
    ],
  },
  {
    id: 'l1',
    start: 3.6,
    end: 7.4,
    translation: 'Me verás volar sobre luces y ruido en la ciudad',
    words: [
      { text: 'Me ', start: 3.6, end: 4.1 },
      { text: 'verás ', start: 4.1, end: 4.75 },
      { text: 'volar ', start: 4.75, end: 5.45 },
      { text: 'por ', start: 5.45, end: 5.85 },
      { text: 'la ', start: 5.85, end: 6.15 },
      { text: 'ciudad ', start: 6.15, end: 6.75 },
      { text: 'de ', start: 6.75, end: 7.0 },
      { text: 'la ', start: 7.0, end: 7.15 },
      { text: 'furia', start: 7.15, end: 7.4 },
    ],
  },
  { id: 'l2', start: 7.4, end: 10.2, isInstrumental: true },
  {
    id: 'l3',
    start: 10.2,
    end: 14.0,
    translation: 'Donde nadie me conoce y aun así soy parte de todos',
    words: [
      { text: 'Donde ', start: 10.2, end: 10.8 },
      { text: 'nadie ', start: 10.8, end: 11.45 },
      { text: 'sabe ', start: 11.45, end: 12.1 },
      { text: 'de ', start: 12.1, end: 12.5 },
      { text: 'mí, ', start: 12.5, end: 13.0 },
      { text: 'soy ', start: 13.0, end: 13.45 },
      { text: 'parte', start: 13.45, end: 14.0 },
    ],
  },
];

const LYRIC_LAYERS = [
  {
    code: 'CAPA 01',
    title: 'Parser Enhanced LRC + .lrc local',
    desc: 'Soporta marcas [mm:ss.xx], tiempos palabra por palabra <mm:ss.xx>, fin explícito de verso, coros repetidos y pausas instrumentales automáticas.',
  },
  {
    code: 'CAPA 02',
    title: 'Reloj 60 FPS + búsqueda binaria O(log n)',
    desc: 'Lee el tiempo real de audio o SMTC en requestAnimationFrame con 80 ms de anticipación visual para caer exactamente sobre el golpe del beat.',
  },
  {
    code: 'CAPA 03',
    title: 'Cero re-renderizados por cuadro',
    desc: 'React solo cambia estado al pasar de verso. El barrido continuo (--progress y --w-prog) se inyecta directo en el nodo DOM.',
  },
  {
    code: 'CAPA 04',
    title: 'Auto-scroll inteligente y traducción clara',
    desc: 'Se pausa 4 segundos al detectar scroll manual, despeja el blur al pasar el puntero y mantiene la traducción en tipografía legible.',
  },
];

const REPLAY_SLIDES = [
  {
    tag: 'REPLAY 2026 · DATOS DE EJEMPLO',
    metric: '42,810',
    unit: 'minutos escuchados',
    title: 'Curador Nocturno',
    desc: 'El 68% de la actividad de ejemplo se concentró en horario nocturno (22:00–05:00), con sesiones largas y sin saltos.',
    artist: 'A$AP Rocky',
    firstListen: 'Primera escucha: 14 Oct 2025 · TESTING',
    image: '/images/rocky-editorial.jpg',
  },
  {
    tag: 'REPLAY 2026 · RACHA DE EJEMPLO',
    metric: '34',
    unit: 'días consecutivos',
    title: 'Ritmo Constante',
    desc: 'Tu mes más intenso fue octubre, con un promedio de 2 h 18 min diarios verificados.',
    artist: 'The Weeknd',
    firstListen: 'Primera escucha: 02 Nov 2025 · After Hours',
    image: '/images/artist-weeknd.jpg',
  },
  {
    tag: 'REPLAY 2026 · TOP 1% (DEMO)',
    metric: '412',
    unit: 'reproducciones completas',
    title: 'Obsesión del Año',
    desc: 'Fukk Sleep lideró tus sesiones nocturnas con letras sincronizadas activas el 91% de las veces.',
    artist: 'Kendrick Lamar',
    firstListen: 'Primera escucha: 19 Dic 2025 · DAMN.',
    image: '/images/artist-kendrick.jpg',
  },
];

const HOURLY_ACTIVITY = [
  84, 78, 66, 52, 38, 22, 12, 14, 18, 22, 26, 28, 30, 32, 34, 38, 44, 50, 58, 66, 76, 86, 94, 90,
];

const FIRST_LISTENS = [
  { artist: 'A$AP Rocky', date: '14 Oct 2025', track: 'Fukk Sleep (feat. FKA twigs)', plays: 184 },
  { artist: 'The Weeknd', date: '02 Nov 2025', track: 'After Hours', plays: 142 },
  { artist: 'Kendrick Lamar', date: '19 Dic 2025', track: 'PRIDE.', plays: 119 },
  { artist: 'Soda Stereo', date: '08 Ene 2026', track: 'En la Ciudad de la Furia', plays: 96 },
];

const ARCHIVE_ITEMS = [
  {
    type: 'Artistas',
    title: 'A$AP Rocky',
    meta: 'Harlem, NY · Hip-Hop Experimental',
    year: '2011–2026',
    bio: 'Referente del cloud rap y la estética monocroma; discografía curada con créditos de producción, colaboraciones y evolución sonora.',
    facts: ['4 álbumes de estudio', 'Producción experimental', 'Estética monocroma'],
    image: '/images/rocky-editorial.jpg',
  },
  {
    type: 'Álbumes',
    title: 'TESTING (2018)',
    meta: '15 pistas · 52 min · A$AP Rocky',
    year: '2018',
    bio: 'Producción industrial y psicodélica grabada entre Londres y Nueva York con FKA twigs, Frank Ocean, Dev Hynes y Skepta.',
    facts: ['15 pistas', '52 min de duración', 'Grabado en Londres & NY'],
    image: '/images/album-testing.jpg',
  },
  {
    type: 'Canciones',
    title: 'Fukk Sleep (feat. FKA twigs)',
    meta: '3:12 · Enhanced LRC + Traducción',
    year: '2018',
    bio: 'Ritmo hipnótico de baja frecuencia con estructura dual, sintetizadores oscuros y sincronización palabra por palabra verificada.',
    facts: ['3:12 min', 'Enhanced LRC listo', 'BPM 112'],
    image: '/images/album-testing.jpg',
  },
  {
    type: 'Artistas',
    title: 'The Weeknd',
    meta: 'Toronto · R&B Alternativo / Synthwave',
    year: '2011–2026',
    bio: 'Evolución desde mixtapes atmosféricos nocturnos hasta trilogías cinematográficas de sintetizadores analógicos.',
    facts: ['Trilogía House of Balloons', 'Synthwave & R&B', 'Catálogo verificado'],
    image: '/images/artist-weeknd.jpg',
  },
  {
    type: 'Artistas',
    title: 'Kendrick Lamar',
    meta: 'Compton, CA · West Coast Hip-Hop',
    year: '2011–2026',
    bio: 'Obra conceptual ganadora del Premio Pulitzer con cronología detallada, samples documentados y análisis de discos.',
    facts: ['Premio Pulitzer 2018', 'Narrativa conceptual', 'Discografía completa'],
    image: '/images/artist-kendrick.jpg',
  },
  {
    type: 'Álbumes',
    title: 'AT.LONG.LAST.A$AP',
    meta: '18 pistas · 66 min · 2015',
    year: '2015',
    bio: 'Psicodelia urbana producida junto a Danger Mouse y Joe Fox, con ficha técnica y créditos completos en el archivo.',
    facts: ['18 pistas', '66 min de duración', 'Producción Danger Mouse'],
    image: '/images/album-at-long-last.jpg',
  },
  {
    type: 'Álbumes',
    title: 'Blonde — Frank Ocean',
    meta: '17 pistas · 60 min · Avant-Soul',
    year: '2016',
    bio: 'Obra minimalista de guitarra eléctrica, sintetizadores cálidos y modulaciones vocales íntimas sin percusión convencional.',
    facts: ['17 pistas', 'Álbum de culto', 'Letras sincronizadas'],
    image: '/images/frank-ocean-blonde.png',
  },
  {
    type: 'Artistas',
    title: 'Tyler, The Creator',
    meta: 'Los Ángeles, CA · Alt-Rap / Neo-Soul',
    year: '2009–2026',
    bio: 'Productor, compositor y director visual ganador del Grammy, célebre por sus puentes armónicos y narrativa conceptual.',
    facts: ['IGOR & CHROMAKOPIA', 'Producción propia', '7 álbumes'],
    image: '/images/artist-tyler.jpg',
  },
  {
    type: 'Artistas',
    title: 'Travis Scott',
    meta: 'Houston, TX · Psychedelic Trap',
    year: '2013–2026',
    bio: 'Arquitecto de paisajes sonoros densos, cambios abruptos de beat y diseño acústico envolvente en ASTROWORLD y UTOPIA.',
    facts: ['UTOPIA & ASTROWORLD', 'Graves profundos', 'Diseño espacial'],
    image: '/images/artist-travis.jpg',
  },
  {
    type: 'Canciones',
    title: 'Lovers Rock — TV Girl',
    meta: '3:33 · Indie Pop / Sample Soul',
    year: '2014',
    bio: 'Clásico nocturno construido sobre loops hipnóticos de soul sesentero, sintetizadores lo-fi y lírica melancólica.',
    facts: ['French Exit', '3:33 min', 'Favorita nocturna'],
    image: '/images/tv-girl-french-exit.png',
  },
];

export function Campaign() {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [activeChapter, setActiveChapter] = useState<ChapterId>('inicio');

  const [lyricsPlaying, setLyricsPlaying] = useState(true);
  const [lyricsRate, setLyricsRate] = useState(1);
  const [demoTime, setDemoTime] = useState(4.4);
  const demoTimeRef = useRef(4.4);

  const [engine, setEngine] = useState(ENGINES[0]);
  const [engineSpeed, setEngineSpeed] = useState(1.0);
  const [engineSat, setEngineSat] = useState(1.2);

  const [replayIdx, setReplayIdx] = useState(0);

  const [archiveFilter, setArchiveFilter] = useState<'Todo' | 'Artistas' | 'Álbumes' | 'Canciones'>('Todo');
  const [archiveQuery, setArchiveQuery] = useState('');
  const [selectedArchive, setSelectedArchive] = useState(ARCHIVE_ITEMS[0]);

  useEffect(() => {
    if (!lyricsPlaying) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      demoTimeRef.current = (demoTimeRef.current + dt * lyricsRate) % 14.0;
      setDemoTime(demoTimeRef.current);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [lyricsPlaying, lyricsRate]);

  useEffect(() => {
    const root = scrollerRef.current;
    if (!root) return;

    const initialHash = window.location.hash.replace('#', '') as ChapterId;
    if (CHAPTERS.some((c) => c.id === initialHash)) {
      const target = root.querySelector<HTMLElement>(`[data-chapter="${initialHash}"]`);
      if (target) {
        target.scrollIntoView({ behavior: 'auto' });
        setActiveChapter(initialHash);
      }
    }

    const sections = Array.from(root.querySelectorAll<HTMLElement>('[data-chapter]'));
    const syncActiveByScroll = () => {
      const viewportMid = window.innerHeight * 0.45;
      let bestId: ChapterId | null = null;
      let bestDist = Number.POSITIVE_INFINITY;
      for (const sec of sections) {
        const rect = sec.getBoundingClientRect();
        const dist = Math.abs(rect.top + rect.height * 0.35 - viewportMid);
        if (dist < bestDist) {
          bestDist = dist;
          bestId = sec.getAttribute('data-chapter') as ChapterId | null;
        }
      }
      if (bestId) {
        setActiveChapter((prev) => {
          if (prev !== bestId) {
            const nextHash = `#${bestId}`;
            if (window.location.hash !== nextHash) {
              window.history.replaceState(null, '', `/${nextHash}`);
            }
          }
          return bestId!;
        });
      }
    };

    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (!visible) return;
        const id = visible.target.getAttribute('data-chapter') as ChapterId | null;
        if (id) {
          setActiveChapter(id);
          const nextHash = `#${id}`;
          if (window.location.hash !== nextHash) {
            window.history.replaceState(null, '', `/${nextHash}`);
          }
        }
      },
      { root: window.innerWidth > 1024 ? root : null, threshold: [0.25, 0.5, 0.75] },
    );

    sections.forEach((s) => io.observe(s));
    root.addEventListener('scroll', syncActiveByScroll, { passive: true });
    window.addEventListener('scroll', syncActiveByScroll, { passive: true });
    return () => {
      io.disconnect();
      root.removeEventListener('scroll', syncActiveByScroll);
      window.removeEventListener('scroll', syncActiveByScroll);
    };
  }, []);

  const jumpToChapter = useCallback((id: ChapterId) => {
    const root = scrollerRef.current;
    const target = root?.querySelector<HTMLElement>(`[data-chapter="${id}"]`);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth' });
      window.history.replaceState(null, '', `/#${id}`);
      setActiveChapter(id);
    }
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === 'INPUT') return;
      const idx = CHAPTERS.findIndex((c) => c.id === activeChapter);
      if (e.key === 'ArrowDown' || e.key === 'PageDown') {
        if (idx < CHAPTERS.length - 1) {
          e.preventDefault();
          jumpToChapter(CHAPTERS[idx + 1].id);
        }
      } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
        if (idx > 0) {
          e.preventDefault();
          jumpToChapter(CHAPTERS[idx - 1].id);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeChapter, jumpToChapter]);

  const filteredArchive = useMemo(() => {
    const q = archiveQuery.trim().toLowerCase();
    return ARCHIVE_ITEMS.filter((item) => {
      const okType = archiveFilter === 'Todo' || item.type === archiveFilter;
      const okQ =
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.meta.toLowerCase().includes(q) ||
        item.bio.toLowerCase().includes(q);
      return okType && okQ;
    });
  }, [archiveFilter, archiveQuery]);

  useEffect(() => {
    if (filteredArchive.length > 0 && !filteredArchive.some((it) => it.title === selectedArchive.title)) {
      setSelectedArchive(filteredArchive[0]);
    }
  }, [filteredArchive, selectedArchive.title]);

  const currentChapterObj = CHAPTERS.find((c) => c.id === activeChapter) || CHAPTERS[0];
  const currentSlide = REPLAY_SLIDES[replayIdx];

  return (
    <div className="mwx-root">
      {/* TOP BAR */}
      <header className="mwx-topbar">
        <button type="button" className="mwx-brand" onClick={() => jumpToChapter('inicio')}>
          <span className="mwx-serif-mark">moodm.</span>
          <span className="mwx-pill">{CURRENT_VERSION}</span>
        </button>

        <nav className="mwx-nav" aria-label="Capítulos principales">
          {CHAPTERS.filter((c) => c.nav).map((ch) => (
            <button
              key={ch.id}
              type="button"
              className={activeChapter === ch.id ? 'active' : ''}
              onClick={() => jumpToChapter(ch.id)}
            >
              <span>{ch.num}</span>
              {ch.label}
            </button>
          ))}
        </nav>

        <a className="mwx-cta-sm" href="/descargar/">
          <WindowsMark />
          Descargar
        </a>
      </header>

      {/* RAIL LATERAL DE 10 CAPÍTULOS */}
      <aside className="mwx-rail" aria-label="Indicador de capítulo actual">
        <span className="mwx-rail-route">{currentChapterObj.route}</span>
        <div className="mwx-rail-dots">
          {CHAPTERS.map((ch) => (
            <button
              key={ch.id}
              type="button"
              title={`${ch.num} · ${ch.label} (${ch.route})`}
              aria-label={`Ir a ${ch.label}`}
              className={activeChapter === ch.id ? 'active' : ''}
              onClick={() => jumpToChapter(ch.id)}
            />
          ))}
        </div>
        <span className="mwx-rail-count">
          {currentChapterObj.num} / {CHAPTERS.length}
        </span>
      </aside>

      {/* CONTENEDOR CON SCROLL-SNAP DE 10 CAPÍTULOS */}
      <div className="mwx-scroller" ref={scrollerRef}>
        {/* 01 · INICIO */}
        <section className="mwx-chapter mwx-hero" data-chapter="inicio" id="inicio">
          <LiveAtmosphereCanvas
            mode="apple-fluid"
            colors={['#8f2938', '#2a4d82', '#7a5c32', '#12151e']}
            speed={0.65}
            saturation={1.05}
            className="mwx-bg-canvas"
          />
          <div className="mwx-hero-vignette" aria-hidden="true" />

          <motion.div
            className="mwx-hero-content"
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
          >
            <span className="mwx-mono">MOODM PARA WINDOWS · {CURRENT_VERSION} · 11 CAPÍTULOS</span>
            <h1>
              Escucha en <em>alta</em>
              <br />
              atmósfera.
            </h1>
            <p>
              Letras sincronizadas palabra por palabra a 60 FPS, cinco motores de fondo en vivo,
              Replay 9:16 con primera escucha por artista y archivo editorial monográfico.
            </p>
            <div className="mwx-actions">
              <a href="/descargar/" className="mwx-btn mwx-btn-light">
                <WindowsMark />
                Descargar {CURRENT_VERSION}
              </a>
              <button type="button" className="mwx-btn mwx-btn-ghost" onClick={() => jumpToChapter('letras')}>
                Explorar recorrido
                <ArrowDown size={15} />
              </button>
            </div>
          </motion.div>

          <button type="button" className="mwx-scroll-cue" onClick={() => jumpToChapter('letras')}>
            <span>01 / 11 · Desliza para recorrer cada apartado en su propia ruta</span>
            <ArrowDown size={14} />
          </button>
        </section>

        {/* 02 · LETRAS 60 FPS (DEMO EN VIVO) */}
        <section className="mwx-chapter" data-chapter="letras" id="letras">
          <div className="mwx-chapter-grid">
            <div className="mwx-copy">
              <span className="mwx-mono">02 · LETRAS · DEMOSTRACIÓN EN VIVO</span>
              <h2>
                Cada palabra cae
                <br />
                <em>exacto en el beat.</em>
              </h2>
              <p>
                Pulsa cualquier verso para saltar, cambia la velocidad (0.75× a 1.5×) y observa el
                barrido palabra por palabra, la pausa instrumental (• • •) y la traducción legible.
              </p>
              <div className="mwx-inline-controls">
                <button
                  type="button"
                  className="mwx-btn mwx-btn-light"
                  onClick={() => setLyricsPlaying((p) => !p)}
                >
                  {lyricsPlaying ? <Pause size={14} /> : <Play size={14} />}
                  {lyricsPlaying ? 'Pausar' : 'Reanudar'}
                </button>
                <div className="mwx-rate-group" aria-label="Velocidad de letras">
                  <Gauge size={13} />
                  {[0.75, 1, 1.25, 1.5].map((r) => (
                    <button
                      key={r}
                      type="button"
                      className={lyricsRate === r ? 'active' : ''}
                      onClick={() => setLyricsRate(r)}
                    >
                      {r}×
                    </button>
                  ))}
                </div>
              </div>
              <button
                type="button"
                className="mwx-next-link"
                onClick={() => jumpToChapter('letras-arquitectura')}
              >
                Ver arquitectura Enhanced LRC <ArrowDown size={14} />
              </button>
            </div>

            <div
              className="mwx-glass-panel mwx-lyrics-demo"
              style={{ '--rate': String(lyricsRate) } as CSSProperties}
            >
              <div className="mwx-lyrics-demo-head">
                <span className="mwx-mono">ENHANCED LRC · {demoTime.toFixed(1)}s</span>
                <span className="mwx-mono">LEAD +80ms · {lyricsRate}×</span>
              </div>

              <div className="mwx-lyrics-lines">
                {DEMO_LYRICS.map((line) => {
                  const isActive = demoTime >= line.start && demoTime < line.end;
                  const isPast = demoTime >= line.end;
                  return (
                    <button
                      key={line.id}
                      type="button"
                      className={`mwx-lrc-line ${isActive ? 'is-active' : isPast ? 'is-past' : ''}`}
                      onClick={() => {
                        demoTimeRef.current = line.start;
                        setDemoTime(line.start);
                      }}
                    >
                      {line.isInstrumental ? (
                        <span className="mwx-dots" aria-label="Pausa instrumental">
                          <span />
                          <span />
                          <span />
                        </span>
                      ) : (
                        <>
                          <span className="mwx-lrc-words">
                            {line.words?.map((w, wi) => {
                              const wp = Math.max(
                                0,
                                Math.min(1, (demoTime - w.start) / Math.max(0.08, w.end - w.start)),
                              );
                              return (
                                <span
                                  key={wi}
                                  className="mwx-word"
                                  data-active={isActive && wp > 0.01 && wp < 0.99 ? 'true' : undefined}
                                  style={{ '--wp': `${(wp * 100).toFixed(1)}%` } as CSSProperties}
                                >
                                  {w.text}
                                </span>
                              );
                            })}
                          </span>
                          {line.translation && <span className="mwx-lrc-tr">{line.translation}</span>}
                        </>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* 03 · APARTADO COMPLETO: ARQUITECTURA ENHANCED LRC */}
        <section className="mwx-chapter" data-chapter="letras-arquitectura" id="letras-arquitectura">
          <div className="mwx-chapter-stack">
            <div className="mwx-stack-head">
              <div>
                <span className="mwx-mono">03 · APARTADO TÉCNICO · SISTEMA DE LETRAS</span>
                <h2>
                  Cuatro capas desacopladas
                  <br />
                  <em>para 60 FPS sin lag.</em>
                </h2>
              </div>
              <a href="/letras" className="mwx-btn mwx-btn-ghost">
                <Languages size={15} />
                Explorar vista de Letras
              </a>
            </div>

            <div className="mwx-two-col-detail">
              <div className="mwx-detail-grid-2">
                {LYRIC_LAYERS.map((layer) => (
                  <article key={layer.code} className="mwx-detail-card">
                    <span className="mwx-mono">{layer.code}</span>
                    <h3>{layer.title}</h3>
                    <p>{layer.desc}</p>
                  </article>
                ))}
              </div>

              <div className="mwx-code-panel">
                <span className="mwx-mono">FORMATO ENHANCED LRC SOPORTADO</span>
                <pre>{`[00:00.00]
[00:51.20]<00:51.20>Me <00:51.65>verás <00:52.30>volar<00:53.80>
[00:54.50]<00:54.50>por <00:54.85>la <00:55.10>ciudad<00:58.20>
[00:58.20]
[01:05.10]Donde nadie sabe de mí`}</pre>
                <p>
                  También puedes cargar cualquier archivo <code>.lrc</code> local desde el menú de
                  Letras y combinarlo con traducción instantánea y pronunciación fonética.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 04 · 5 MOTORES DE FONDO EN VIVO */}
        <section className="mwx-chapter" data-chapter="motores" id="motores">
          <LiveAtmosphereCanvas
            mode={engine.id}
            colors={engine.colors}
            speed={engineSpeed}
            saturation={engineSat}
            className="mwx-bg-canvas mwx-bg-canvas-strong"
          />
          <div className="mwx-hero-vignette" aria-hidden="true" />

          <div className="mwx-chapter-stack">
            <div className="mwx-stack-head">
              <div>
                <span className="mwx-mono">04 · PANTALLA · ESTUDIO EN VIVO</span>
                <h2>
                  {engine.name}
                  <br />
                  <em>extraído de cada portada.</em>
                </h2>
                <p>{engine.desc}</p>
              </div>

              <div className="mwx-sliders">
                <label>
                  <span>Velocidad ({engineSpeed.toFixed(1)}×)</span>
                  <input
                    type="range"
                    min={0.3}
                    max={2.2}
                    step={0.1}
                    value={engineSpeed}
                    onChange={(e) => setEngineSpeed(Number(e.target.value))}
                  />
                </label>
                <label>
                  <span>Saturación ({Math.round(engineSat * 100)}%)</span>
                  <input
                    type="range"
                    min={0.6}
                    max={1.8}
                    step={0.1}
                    value={engineSat}
                    onChange={(e) => setEngineSat(Number(e.target.value))}
                  />
                </label>
              </div>
            </div>

            <div className="mwx-engine-cards">
              {ENGINES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`mwx-engine-btn ${engine.id === item.id ? 'active' : ''}`}
                  onClick={() => setEngine(item)}
                >
                  <span
                    className="mwx-swatch"
                    style={{
                      background: `radial-gradient(circle at 30% 30%, ${item.colors[0]}, ${item.colors[1]}, ${item.colors[3]})`,
                    }}
                  />
                  <div>
                    <strong>{item.name}</strong>
                    <small>{item.tag}</small>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* 05 · APARTADO COMPLETO: SHADERS, PALETA Y RENDIMIENTO */}
        <section className="mwx-chapter" data-chapter="motores-tecnica" id="motores-tecnica">
          <div className="mwx-chapter-stack">
            <div className="mwx-stack-head">
              <div>
                <span className="mwx-mono">05 · APARTADO TÉCNICO · MOTORES VISUALES</span>
                <h2>
                  Color real sin grises,
                  <br />
                  <em>acelerado en GPU y 2D.</em>
                </h2>
              </div>
              <span className="mwx-pill">Extractor 64×64 · Proxy CORS · Lerp suave</span>
            </div>

            <div className="mwx-table-wrap">
              <table className="mwx-spec-table">
                <thead>
                  <tr>
                    <th>Motor</th>
                    <th>Arquitectura</th>
                    <th>Comportamiento</th>
                    <th>Perfil</th>
                  </tr>
                </thead>
                <tbody>
                  {ENGINES.map((eng) => (
                    <tr key={eng.id}>
                      <td><strong>{eng.name}</strong></td>
                      <td className="mwx-mono-cell">{eng.tech}</td>
                      <td>{eng.desc}</td>
                      <td className="mwx-mono-cell">{eng.cost}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* 06 · REPLAY 9:16 (DEMO INTERACTIVA) */}
        <section className="mwx-chapter" data-chapter="replay" id="replay">
          <div className="mwx-chapter-grid">
            <div className="mwx-copy">
              <span className="mwx-mono">06 · REPLAY 9:16 · HISTORIA INTERACTIVA</span>
              <h2>
                Tu historia sonora,
                <br />
                <em>capítulo a capítulo.</em>
              </h2>
              <p>
                Formato vertical 9:16 estilo Apple Music con contadores tabulares, arquetipos
                calculados desde tu historial y la fecha exacta de la primera escucha de cada artista.
              </p>
              <div className="mwx-inline-controls">
                <button
                  type="button"
                  className="mwx-icon-btn"
                  aria-label="Slide anterior"
                  onClick={() => setReplayIdx((i) => (i - 1 + REPLAY_SLIDES.length) % REPLAY_SLIDES.length)}
                >
                  <ChevronLeft size={16} />
                </button>
                <span className="mwx-mono">
                  0{replayIdx + 1} / 0{REPLAY_SLIDES.length}
                </span>
                <button
                  type="button"
                  className="mwx-icon-btn"
                  aria-label="Siguiente slide"
                  onClick={() => setReplayIdx((i) => (i + 1) % REPLAY_SLIDES.length)}
                >
                  <ChevronRight size={16} />
                </button>
                <a href="/replay" className="mwx-text-link">
                  Ir a Replay <ArrowRight size={14} />
                </a>
              </div>
            </div>

            <div className="mwx-story-wrap">
              <AnimatePresence mode="wait">
                <motion.div
                  key={replayIdx}
                  className="mwx-story"
                  initial={{ opacity: 0, y: 14, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -14, scale: 0.98 }}
                  transition={{ duration: 0.35 }}
                >
                  <div className="mwx-story-progress">
                    {REPLAY_SLIDES.map((_, i) => (
                      <span key={i} className={i <= replayIdx ? 'filled' : ''} />
                    ))}
                  </div>
                  <div>
                    <span className="mwx-mono">{currentSlide.tag}</span>
                    <div className="mwx-story-metric">{currentSlide.metric}</div>
                    <div className="mwx-story-unit">{currentSlide.unit}</div>
                  </div>
                  <div>
                    <h3>{currentSlide.title}</h3>
                    <p>{currentSlide.desc}</p>
                  </div>
                  <div className="mwx-story-artist">
                    <img src={currentSlide.image} alt={currentSlide.artist} />
                    <div>
                      <strong>{currentSlide.artist}</strong>
                      <small>
                        <Calendar size={11} /> {currentSlide.firstListen}
                      </small>
                    </div>
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </section>

        {/* 07 · APARTADO COMPLETO: MÉTRICAS & PRIMERA ESCUCHA */}
        <section className="mwx-chapter" data-chapter="replay-datos" id="replay-datos">
          <div className="mwx-chapter-stack">
            <div className="mwx-stack-head">
              <div>
                <span className="mwx-mono">07 · APARTADO DE DATOS · PRIMERA ESCUCHA &amp; HÁBITOS</span>
                <h2>
                  Cada sesión verificada,
                  <br />
                  <em>sin ruido ni saltos.</em>
                </h2>
              </div>
              <span className="mwx-pill">Datos de ejemplo · Filtro &gt; 30s · Exportable CSV</span>
            </div>

            <div className="mwx-two-col-detail">
              <div className="mwx-glass-panel">
                <span className="mwx-mono">CRONOLOGÍA DE PRIMERAS ESCUCHAS · EJEMPLO</span>
                <div className="mwx-first-list">
                  {FIRST_LISTENS.map((item) => (
                    <div key={item.artist} className="mwx-first-row">
                      <div>
                        <strong>{item.artist}</strong>
                        <small>{item.track}</small>
                      </div>
                      <div className="mwx-first-right">
                        <span className="mwx-mono">{item.date}</span>
                        <small>{item.plays} escuchas</small>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="mwx-glass-panel">
                <span className="mwx-mono">ACTIVIDAD NOCTURNA POR HORA (00h – 23h · EJEMPLO)</span>
                <div className="mwx-bars" aria-label="Gráfica de actividad por hora">
                  {HOURLY_ACTIVITY.map((val, idx) => (
                    <div key={idx} className="mwx-bar-col" title={`${String(idx).padStart(2, '0')}:00 · ${val}%`}>
                      <span style={{ height: `${val}%` }} />
                    </div>
                  ))}
                </div>
                <div className="mwx-bars-axis">
                  <span>00:00</span>
                  <span>06:00</span>
                  <span>12:00</span>
                  <span>18:00</span>
                  <span>23:00</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 08 · SPOTS OFICIALES (PLAYLISTS & REPLAY) */}
        <section className="mwx-chapter" data-chapter="spots" id="spots">
          <div className="mwx-chapter-stack">
            <div className="mwx-stack-head">
              <div>
                <span className="mwx-mono">08 · CAMPAÑA OFICIAL · SPOTS EN VIDEO</span>
                <h2>
                  Playlists &amp; Replay,
                  <br />
                  <em>en pantalla grande.</em>
                </h2>
              </div>
              <p className="mwx-spots-lead">
                Dos adelantos oficiales de 40 segundos con música original: tus colecciones de
                Playlists y el recorrido anual de Replay.
              </p>
            </div>

            <div className="mwx-spots-grid">
              <PromoSpotCard
                tag="SPOT 01 · PLAYLISTS"
                badge="40s · CON MÚSICA"
                title="Playlists diseñadas a tu ritmo"
                description="Organiza tus colecciones por momento, deja que el color siga a tu música y reproduce sin interrupciones."
                src="/media/moodm-playlists-soon.mp4"
                poster="/media/demo-playlists.jpg"
              />
              <PromoSpotCard
                tag="SPOT 02 · REPLAY"
                badge="40s · CON MÚSICA"
                title="Todo lo que escuchaste en tu año"
                description="Tus minutos, tu canción número uno, tus artistas esenciales y el ritmo de cada mes reunidos en un solo lugar."
                src="/media/moodm-replay-soon.mp4"
                poster="/media/replay-editorial.jpg"
              />
            </div>
          </div>
        </section>

        {/* 09 · DESCUBRIR (ARCHIVO EDITORIAL MONOGRÁFICO) */}
        <section className="mwx-chapter" data-chapter="descubrir" id="descubrir">
          <div className="mwx-chapter-stack">
            <div className="mwx-stack-head">
              <div>
                <span className="mwx-mono">09 · DESCUBRIR · ARCHIVO MONOGRÁFICO</span>
                <h2>
                  Artistas y discos,
                  <br />
                  <em>con bibliografía y datos.</em>
                </h2>
              </div>

              <div className="mwx-archive-tools">
                <div className="mwx-search-box">
                  <Search size={14} />
                  <input
                    type="search"
                    placeholder="Buscar artista, álbum o canción…"
                    value={archiveQuery}
                    onChange={(e) => setArchiveQuery(e.target.value)}
                    aria-label="Buscar en el archivo"
                  />
                </div>
                <div className="mwx-filter-pills">
                  {(['Todo', 'Artistas', 'Álbumes', 'Canciones'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      className={archiveFilter === f ? 'active' : ''}
                      onClick={() => setArchiveFilter(f)}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="mwx-discover-split">
              {filteredArchive.length === 0 ? (
                <div
                  className="mwx-glass-panel"
                  style={{
                    padding: '36px 28px',
                    textAlign: 'center',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '14px',
                  }}
                >
                  <span className="mwx-mono">SIN COINCIDENCIAS EN ESTA SELECCIÓN</span>
                  <h3 style={{ fontSize: '22px', fontWeight: 600 }}>
                    No encontramos «{archiveQuery}» en la muestra editorial
                  </h3>
                  <p style={{ maxWidth: '420px', color: 'rgba(243,242,239,0.75)', fontSize: '14px', lineHeight: 1.6 }}>
                    Puedes limpiar el filtro actual o abrir el buscador abierto de Moodm para consultar cualquier artista, banda o disco del mundo.
                  </p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', justifyContent: 'center', marginTop: '6px' }}>
                    <button
                      type="button"
                      className="mwx-btn mwx-btn-ghost"
                      onClick={() => {
                        setArchiveQuery('');
                        setArchiveFilter('Todo');
                      }}
                    >
                      Mostrar toda la selección
                    </button>
                    <a
                      href={`/artistas?q=${encodeURIComponent(archiveQuery.trim())}`}
                      className="mwx-btn mwx-btn-light"
                    >
                      Buscar «{archiveQuery.trim()}» en catálogo global <ArrowRight size={14} />
                    </a>
                  </div>
                </div>
              ) : (
                <div className="mwx-archive-grid mwx-archive-grid-2">
                  {filteredArchive.map((item) => (
                    <button
                      key={item.title}
                      type="button"
                      className={`mwx-archive-card ${selectedArchive.title === item.title ? 'selected' : ''}`}
                      onClick={() => setSelectedArchive(item)}
                    >
                      <img src={item.image} alt={item.title} />
                      <div>
                        <span className="mwx-mono">{item.meta}</span>
                        <h3>{item.title}</h3>
                        <p>{item.bio}</p>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              <aside className="mwx-glass-panel mwx-dossier">
                {filteredArchive.length === 0 ? (
                  <>
                    <span className="mwx-mono">DIRECTORIO GLOBAL DE ARTISTAS</span>
                    <h3>Más de 130 perfiles y búsqueda mundial</h3>
                    <p>
                      El buscador completo de artistas genera perfiles al instante con canciones principales, álbumes y métricas para cualquier artista.
                    </p>
                    <a
                      href={`/artistas?q=${encodeURIComponent(archiveQuery.trim())}`}
                      className="mwx-text-link"
                    >
                      Ir al buscador libre de artistas <ArrowRight size={14} />
                    </a>
                  </>
                ) : (
                  <>
                    <img src={selectedArchive.image} alt={selectedArchive.title} />
                    <span className="mwx-mono">{selectedArchive.type} · {selectedArchive.year}</span>
                    <h3>{selectedArchive.title}</h3>
                    <p>{selectedArchive.bio}</p>
                    <div className="mwx-dossier-tags">
                      {selectedArchive.facts.map((fact) => (
                        <span key={fact}>{fact}</span>
                      ))}
                    </div>
                    <a href="/artistas" className="mwx-text-link">
                      Abrir catálogo completo <ArrowRight size={14} />
                    </a>
                  </>
                )}
              </aside>
            </div>
          </div>
        </section>

        {/* 10 · ECOSISTEMA, HUD TRANSPARENTE Y PRIVACIDAD */}
        <section className="mwx-chapter" data-chapter="ecosistema" id="ecosistema">
          <div className="mwx-chapter-stack">
            <div className="mwx-stack-head">
              <div>
                <span className="mwx-mono">10 · ECOSISTEMA · HUD &amp; PRIVACIDAD</span>
                <h2>
                  Integrado con Windows,
                  <br />
                  <em>privado por diseño.</em>
                </h2>
              </div>
            </div>

            <div className="mwx-eco-grid">
              <article className="mwx-detail-card">
                <Radio size={18} />
                <h3>Puente nativo Windows SMTC</h3>
                <p>
                  Detecta automáticamente lo que reproduces en Spotify, Apple Music, navegadores y
                  reproductores locales sin plugins externos ni grabación de micrófono.
                </p>
              </article>
              <article className="mwx-detail-card">
                <Layers size={18} />
                <h3>HUD inferior transparente</h3>
                <p>
                  Controles limpios sin marcos pesados, integrados directamente sobre el fondo vivo
                  de la aplicación para una lectura sin distracciones.
                </p>
              </article>
              <article className="mwx-detail-card">
                <HardDrive size={18} />
                <h3>Datos 100% locales en tu PC</h3>
                <p>
                  Tu historial, favoritos, offsets por canción y estadísticas viven en tu equipo con
                  exportación completa y control total de privacidad.
                </p>
              </article>
              <article className="mwx-detail-card">
                <Cpu size={18} />
                <h3>Optimizado para bajo consumo</h3>
                <p>
                  Renderizado adaptativo que pausa automáticamente cuando la ventana está oculta y
                  mantiene animaciones fluidas sin saturar CPU ni GPU.
                </p>
              </article>
            </div>
          </div>
        </section>

        {/* 11 · DESCARGAR & VERSIONADO */}
        <section className="mwx-chapter mwx-download-chapter" data-chapter="descargar" id="descargar">
          <div className="mwx-download-box">
            <span className="mwx-mono">
              11 · ACTUALIZACIÓN · {PREVIOUS_VERSION} → {CURRENT_VERSION}
            </span>
            <h2>
              Moodm {CURRENT_VERSION}
              <br />
              <em>listo para tu escritorio.</em>
            </h2>
            <p>
              Compatible con Windows 10 (2004+) y Windows 11 de 64 bits. Instalación rápida y lista
              para sincronizar tus canciones desde el primer segundo.
            </p>
            <div className="mwx-actions">
              <a href="/descargar/" className="mwx-btn mwx-btn-light">
                <WindowsMark />
                Descargar {CURRENT_VERSION}
              </a>
              <a href="/funciones" className="mwx-btn mwx-btn-ghost">
                Ver todas las funciones
                <ArrowRight size={15} />
              </a>
            </div>

            <div className="mwx-feature-strip">
              <span><AudioLines size={14} /> Enhanced LRC 60 FPS</span>
              <span><Monitor size={14} /> 5 Motores GPU / 2D</span>
              <span><Sparkles size={14} /> Replay 3D + Voz</span>
              <span><Film size={14} /> Spots Playlists &amp; Replay</span>
              <span><BookOpen size={14} /> Archivo Editorial</span>
              <span><ShieldCheck size={14} /> Privacidad Local</span>
              <span><Disc3 size={14} /> HUD Transparente</span>
            </div>
          </div>

          <footer className="mwx-footer">
            <span className="mwx-serif-mark">moodm.</span>
            <div className="mwx-footer-links">
              <a href="/artistas">Artistas</a>
              <a href="/funciones">Funciones</a>
              <a href="/replay">Replay</a>
              <a href="/soporte">Soporte</a>
              <a href="/privacidad">Privacidad</a>
              <a href="/terminos">Términos</a>
            </div>
            <small>© 2026 Moodm · {CURRENT_VERSION}</small>
          </footer>
        </section>
      </div>
    </div>
  );
}
