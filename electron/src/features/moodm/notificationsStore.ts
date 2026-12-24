import { create } from 'zustand';
import { APP_VERSION } from '@/shared/config/version';

export const MOODM_TELEGRAM_GROUP_URL = 'https://t.me/MoodmOficial';

export type MoodmNotificationKind = 'update' | 'track' | 'milestone' | 'social' | 'system';

export interface MoodmNotificationItem {
  id: string;
  kind: MoodmNotificationKind;
  title: string;
  body: string;
  createdAt: number;
  read: boolean;
  actionRoute?: string;
  actionUrl?: string;
  versionTag?: string;
}

export interface NotificationPrefs {
  enabled: boolean;
  windowsNative: boolean;
  onTrackChange: boolean;
  onMilestones: boolean;
  onUpdates: boolean;
}

const ITEMS_KEY = 'moodm.notifications.items.v1';
const PREFS_KEY = 'moodm.notifications.prefs.v1';
const SEEN_RELEASES_KEY = 'moodm.notifications.seen_releases.v1';

const RELEASE_FEED: Array<{ id: string; version: string; title: string; body: string }> = [
  {
    id: 'release-v15-13-2',
    version: '15.13.2',
    title: 'Moodm v15.13.2 · Restaurado el barrido en blanco por palabra',
    body: 'Se corrigió el bug de sincronización con pseudo-elementos WAAPI que impedía que las palabras se iluminaran en blanco durante la reproducción, manteniendo la cola de scroll GPU, filas memoizadas y el reloj PLL unificado.',
  },
  {
    id: 'release-v15-13-0',
    version: '15.13.0',
    title: 'Moodm v15.13.0 · Barrido GPU WAAPI, Scroll translate3d, SMTC PlaybackRate y HUD de Diagnóstico',
    body: 'Barrido de palabras migrado a clip-path GPU + WAAPI (re-sincronizando solo si |drift| > 40 ms), auto-scroll fluido por translate3d con offsets cacheados y transición sin saltos al scroll manual, soporte de PlaybackRate SMTC sin congelamiento a 3 s, y nuevo overlay opcional de diagnóstico (drift, jitter, latencia, FPS y long tasks).',
  },
  {
    id: 'release-v15-12-0',
    version: '15.12.0',
    title: 'Moodm v15.12.0 · Corrección de motores de fondo en vivo y adaptación por portada',
    body: 'Se corrigió el bug de WebGL que dejaba el fondo en negro al cambiar desde/hacia Album Canvas 2D, se sincronizó la vista previa en tiempo real con la portada activa (incluyendo título/artista y sliders en pausa), y se amplió el proxy CORS para URLs http/https en la extracción de paleta y textura difuminada.',
  },
  {
    id: 'release-v15-11-0',
    version: '15.11.0',
    title: 'Moodm v15.11.0 · Letras sin recuadro + Video Replay a pantalla completa estilo Moodm × Hydra',
    body: 'Se eliminó el recuadro oscuro superpuesto sobre las letras para dejarlas flotando limpias sobre el fondo vivo, y se rediseñó visualmente el Video Replay a pantalla completa sobre lienzo negro obsidiana con cintas luminosas dot-matrix reactivas, navegación con rueda del ratón y control MÚSICA minimalista.',
  },
  {
    id: 'release-v15-10-0',
    version: '15.10.0',
    title: 'Moodm v15.10.0 · Reloj Único de Letras (PLL Unificado, Cero Tirones y Latencia Real)',
    body: 'Motor de letras reconstruido sobre un solo LyricsClock PLL compartido para Apple Sync, InlineLyrics y RightDrawer: slew suave en audio, latencia Bluetooth real hasta 400 ms, adelantos separados entre cambio de línea (120 ms) y palabras (0 ms), re-tick inmediato al mover la barra en pausa, filas memoizadas sin --progress heredado ni mask-image en scroll, y signo estándar de [offset:] en LRC.',
  },
  {
    id: 'release-v15-9-0',
    version: '15.9.0',
    title: 'Moodm v15.9.0 · Video Replay Interactivo desde cero (Multi-Stem + Estética Moodm)',
    body: 'Reconstrucción total de Replay: al entrar vives de inmediato el Video Replay interactivo de 10 escenas con música multi-stem adaptativa, Día Uno, Top 5 con preview real, compuerta interactiva de horas, ritmo 24 h, carta 3D de arquetipo y exportación en 3 formatos (9:16, 1:1, 16:9), seguido de tus estadísticas completas.',
  },
  {
    id: 'release-v15-8-0',
    version: '15.8.0',
    title: 'Moodm v15.8.0 · Replay Reconstruido (Apple Music Highlight Reel + Banda Sonora)',
    body: 'Reconstrucción completa de Replay al estilo Apple Music: fondo aurora liquid-glass reactivo al ritmo, banda sonora dual-deck con previews reales + score cinematográfico, película interactiva de 7 capítulos, anillos circulares de logros y póster compartible.',
  },
  {
    id: 'release-v15-7-0',
    version: '15.7.0',
    title: 'Moodm v15.7.0 · Idiomas completos, Letras 60 FPS grandes, HUD ampliado y Perfil de Artista Editorial',
    body: 'Traducción completa en toda la app (8 idiomas + frases dinámicas y compuestas), letras mucho más grandes sin tirones GPU, barra HUD y controles ampliados, y rediseño editorial con vinilo animado y transiciones spring en Perfil de Artistas.',
  },
  {
    id: 'release-v15-6-0',
    version: '15.6.0',
    title: 'Moodm v15.6.0 · Agente SMTC concurrente, caché de carátula y seguridad IPC',
    body: 'Named Pipe concurrente (4 instancias, timeout 5 s), aislamiento de errores IPC vs backoff SMTC, eliminación de re-hashing SHA-256 repetitivo de carátulas, detección de punteros COM reciclados y lista blanca HTTPS en enlaces externos.',
  },
  {
    id: 'release-v15-5-0',
    version: '15.5.0',
    title: 'Moodm v15.5.0 · Sistema completo de idiomas (8 idiomas)',
    body: 'Soporte reactivo en tiempo real para Español, Inglés, Portugués, Italiano, Francés, Alemán, Coreano y Japonés, con selector rápido en la barra superior y en Ajustes → General.',
  },
  {
    id: 'release-v15-4-0',
    version: '15.4.0',
    title: 'Moodm v15.4.0 · Optimización profunda de CPU, RAM y SQLite',
    body: 'Agente SMTC por eventos con backoff exponencial, base de datos indexada sin sesiones fantasma, sandbox activo, suspensión automática en segundo plano y paquete reducido en ~189 MB.',
  },
  {
    id: 'release-v15-3-0',
    version: '15.3.0',
    title: 'Moodm v15.3.0 · Estabilidad, Playlists, Replay y Analítica',
    body: 'Playlists y Replay completos, corrección de Favoritos y Acerca de, exportación CSV, cola y velocidad en el reproductor, y mejoras de contraste y rendimiento.',
  },
  {
    id: 'release-v15-2-7',
    version: '15.2.7',
    title: 'Moodm v15.2.7 · Instalador in-app corregido',
    body: 'El reinicio tras actualizar ahora lanza el instalador de forma independiente fuera del árbol de Electron para aplicar siempre los cambios.',
  },
  {
    id: 'release-v15-2-6',
    version: '15.2.6',
    title: 'Moodm v15.2.6 · Conexión estable con la canción',
    body: 'Se corrigieron los cortes de señal con el agente de reproducción para mantener sincronizada la canción actual sin interrupciones.',
  },
  {
    id: 'release-v15-2-5',
    version: '15.2.5',
    title: 'Moodm v15.2.5 · Barra de reproducción con color de portada',
    body: 'La barra de reproducción inferior ahora adopta el color dinámico de la portada activa y se incluyen todas las mejoras de sincronización, letras y sesión.',
  },
  {
    id: 'release-v15-2-4',
    version: '15.2.4',
    title: 'Moodm v15.2.4 · Barra de actualizaciones y notificaciones',
    body: 'Icono de notificaciones reubicado fuera del HUD de ventana, diseño renovado acorde a Moodm sin cursivas y nueva tira superior de avisos de actualización.',
  },
  {
    id: 'release-v15-2-3',
    version: '15.2.3',
    title: 'Moodm v15.2.3 · Centro de Novedades renovado',
    body: 'Nueva UI de notificaciones estilo estudio y acceso directo al grupo oficial de Telegram para ver cada novedad al detalle.',
  },
];

const DEFAULT_PREFS: NotificationPrefs = {
  enabled: true,
  windowsNative: true,
  onTrackChange: false,
  onMilestones: true,
  onUpdates: true,
};

function loadPrefs(): NotificationPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) return { ...DEFAULT_PREFS, ...JSON.parse(raw) };
  } catch {}
  return DEFAULT_PREFS;
}

function loadItems(): MoodmNotificationItem[] {
  let existing: MoodmNotificationItem[] = [];
  try {
    const raw = localStorage.getItem(ITEMS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) existing = parsed.slice(0, 60);
    }
  } catch {}

  let seen: string[] = [];
  try {
    const rawSeen = localStorage.getItem(SEEN_RELEASES_KEY);
    if (rawSeen) {
      const parsed = JSON.parse(rawSeen);
      if (Array.isArray(parsed)) seen = parsed;
    }
  } catch {}

  const existingIds = new Set(existing.map((i) => i.id));
  const toPrepend: MoodmNotificationItem[] = [];
  const nextSeen = new Set(seen);

  for (const rel of RELEASE_FEED) {
    if (!nextSeen.has(rel.id) && !existingIds.has(rel.id)) {
      toPrepend.push({
        id: rel.id,
        kind: 'update',
        title: rel.title,
        body: rel.body,
        createdAt: Date.now(),
        read: false,
        actionUrl: MOODM_TELEGRAM_GROUP_URL,
        versionTag: `v${rel.version || APP_VERSION}`,
      });
      nextSeen.add(rel.id);
    }
  }

  if (toPrepend.length > 0) {
    const merged = [...toPrepend, ...existing].slice(0, 60);
    try {
      localStorage.setItem(SEEN_RELEASES_KEY, JSON.stringify([...nextSeen]));
      localStorage.setItem(ITEMS_KEY, JSON.stringify(merged));
    } catch {}
    return merged;
  }

  return existing;
}

function saveItems(items: MoodmNotificationItem[]) {
  try {
    localStorage.setItem(ITEMS_KEY, JSON.stringify(items.slice(0, 60)));
  } catch {}
}

function savePrefs(prefs: NotificationPrefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {}
}

interface NotificationsState {
  items: MoodmNotificationItem[];
  prefs: NotificationPrefs;
  pushNotification: (input: {
    kind: MoodmNotificationKind;
    title: string;
    body: string;
    actionRoute?: string;
    actionUrl?: string;
    versionTag?: string;
    forceNative?: boolean;
  }) => void;
  markRead: (id: string) => void;
  markAllRead: () => void;
  removeItem: (id: string) => void;
  clearAll: () => void;
  updatePrefs: (patch: Partial<NotificationPrefs>) => void;
}

export const useNotificationsStore = create<NotificationsState>((set, get) => ({
  items: loadItems(),
  prefs: loadPrefs(),
  pushNotification: ({ kind, title, body, actionRoute, actionUrl, versionTag, forceNative }) => {
    const { prefs, items } = get();
    if (!prefs.enabled && !forceNative) return;
    if (!forceNative) {
      if (kind === 'track' && !prefs.onTrackChange) return;
      if (kind === 'milestone' && !prefs.onMilestones) return;
      if (kind === 'update' && !prefs.onUpdates) return;
    }

    const nextItem: MoodmNotificationItem = {
      id: `ntf_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      kind,
      title,
      body,
      createdAt: Date.now(),
      read: false,
      actionRoute,
      actionUrl,
      versionTag,
    };

    const nextItems = [nextItem, ...items].slice(0, 60);
    saveItems(nextItems);
    set({ items: nextItems });

    if ((prefs.windowsNative || forceNative) && typeof window !== 'undefined' && 'Notification' in window) {
      try {
        if (Notification.permission === 'granted') {
          new Notification(title, { body, silent: false });
        } else if (Notification.permission !== 'denied') {
          void Notification.requestPermission().then((perm) => {
            if (perm === 'granted') {
              new Notification(title, { body, silent: false });
            }
          });
        }
      } catch {}
    }
  },
  markRead: (id) => {
    const next = get().items.map((item) => (item.id === id ? { ...item, read: true } : item));
    saveItems(next);
    set({ items: next });
  },
  markAllRead: () => {
    const next = get().items.map((item) => ({ ...item, read: true }));
    saveItems(next);
    set({ items: next });
  },
  removeItem: (id) => {
    const next = get().items.filter((item) => item.id !== id);
    saveItems(next);
    set({ items: next });
  },
  clearAll: () => {
    saveItems([]);
    set({ items: [] });
  },
  updatePrefs: (patch) => {
    const next = { ...get().prefs, ...patch };
    savePrefs(next);
    set({ prefs: next });
  },
}));
