import type { ListeningSession } from './state';

export type MusicAppId =
  | 'spotify'
  | 'apple_music'
  | 'youtube'
  | 'youtube_music'
  | 'moodm'
  | 'tidal'
  | 'soundcloud'
  | 'deezer'
  | 'amazon_music'
  | 'other';

export interface MusicAppMeta {
  id: MusicAppId;
  name: string;
  shortName: string;
  accent: string;
  launchUrl: string;
  description: string;
  supportsOAuth?: boolean;
}

export const MUSIC_APPS_CATALOG: MusicAppMeta[] = [
  {
    id: 'spotify',
    name: 'Spotify',
    shortName: 'Spotify',
    accent: '#1DB954',
    launchUrl: 'https://open.spotify.com',
    description: 'Importa tus playlists, Liked Songs, escuchado recientemente y Top artistas.',
    supportsOAuth: true,
  },
  {
    id: 'apple_music',
    name: 'Apple Music',
    shortName: 'Apple Music',
    accent: '#FA2D48',
    launchUrl: 'https://music.apple.com',
    description: 'Detección automática de reproducción y conteo exacto de tiempo en Windows.',
  },
  {
    id: 'youtube',
    name: 'YouTube',
    shortName: 'YouTube',
    accent: '#FF2D20',
    launchUrl: 'https://www.youtube.com',
    description: 'Registra sesiones musicales reproducidas desde YouTube en tu navegador.',
  },
  {
    id: 'youtube_music',
    name: 'YouTube Music',
    shortName: 'YT Music',
    accent: '#FF4E45',
    launchUrl: 'https://music.youtube.com',
    description: 'Seguimiento automático de pistas, tiempo y sesiones de YouTube Music.',
  },
  {
    id: 'moodm',
    name: 'Moodm',
    shortName: 'Moodm',
    accent: '#7498A8',
    launchUrl: 'https://moodm.app',
    description: 'Reproductor nativo integrado en Moodm Desktop.',
  },
  {
    id: 'tidal',
    name: 'TIDAL',
    shortName: 'TIDAL',
    accent: '#28D7D7',
    launchUrl: 'https://listen.tidal.com',
    description: 'Audio Hi-Fi detectado vía Windows Media Transport Controls.',
  },
  {
    id: 'soundcloud',
    name: 'SoundCloud',
    shortName: 'SoundCloud',
    accent: '#FF5500',
    launchUrl: 'https://soundcloud.com',
    description: 'Mezclas, remixes y pistas independientes detectadas en vivo.',
  },
  {
    id: 'deezer',
    name: 'Deezer',
    shortName: 'Deezer',
    accent: '#A238FF',
    launchUrl: 'https://www.deezer.com',
    description: 'Seguimiento automático de reproducción y estadísticas.',
  },
  {
    id: 'amazon_music',
    name: 'Amazon Music',
    shortName: 'Amazon Music',
    accent: '#00A8E1',
    launchUrl: 'https://music.amazon.com',
    description: 'Seguimiento de tiempo y canciones en Amazon Music.',
  },
  {
    id: 'other',
    name: 'Otras apps / Navegador',
    shortName: 'Otras',
    accent: '#8E94A0',
    launchUrl: '',
    description: 'Reproductores locales, navegadores y otras fuentes multimedia.',
  },
];

export function getAppMeta(id: MusicAppId): MusicAppMeta {
  return MUSIC_APPS_CATALOG.find((a) => a.id === id) ?? MUSIC_APPS_CATALOG[MUSIC_APPS_CATALOG.length - 1];
}

export function normalizeSourceToAppId(sourceRaw?: string | null): MusicAppId {
  const s = String(sourceRaw || '').trim().toLowerCase();
  if (!s) return 'other';
  if (s.includes('spotify')) return 'spotify';
  if (s.includes('apple') || s.includes('itunes') || s.includes('cider')) return 'apple_music';
  if (s.includes('ytmusic') || s.includes('youtube music') || s.includes('music.youtube')) return 'youtube_music';
  if (s.includes('youtube') || s.includes('youtu.be')) return 'youtube';
  if (s.includes('moodm') || s.includes('undertone') || s === 'local') return 'moodm';
  if (s.includes('tidal')) return 'tidal';
  if (s.includes('soundcloud')) return 'soundcloud';
  if (s.includes('deezer')) return 'deezer';
  if (s.includes('amazon')) return 'amazon_music';
  return 'other';
}

export type UsageTimeRange = 'today' | '7d' | '30d' | 'all';

export interface AppUsageSummary {
  appId: MusicAppId;
  meta: MusicAppMeta;
  totalMs: number;
  sessionsCount: number;
  uniqueTracks: number;
  uniqueArtists: number;
  sharePct: number;
  lastUsedAt: number | null;
  isLive: boolean;
}

export function computeAppUsageStats(
  sessions: ListeningSession[],
  range: UsageTimeRange,
  liveSource?: string | null,
): { totalMs: number; totalSessions: number; apps: AppUsageSummary[] } {
  const now = Date.now();
  const cutoff =
    range === 'today'
      ? new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate()).getTime()
      : range === '7d'
        ? now - 7 * 86_400_000
        : range === '30d'
          ? now - 30 * 86_400_000
          : 0;

  const liveAppId = liveSource ? normalizeSourceToAppId(liveSource) : null;

  const buckets = new Map<
    MusicAppId,
    {
      totalMs: number;
      sessionsCount: number;
      tracks: Set<string>;
      artists: Set<string>;
      lastUsedAt: number | null;
    }
  >();

  let grandTotalMs = 0;
  let grandSessions = 0;

  for (const s of sessions || []) {
    if (!s || s.Excluded) continue;
    const ts = Date.parse(s.StartedAt || '') || 0;
    if (cutoff > 0 && ts < cutoff) continue;
    const ms = Math.max(0, Number(s.ListenedMs || 0));
    const appId = normalizeSourceToAppId(s.Source);
    let b = buckets.get(appId);
    if (!b) {
      b = { totalMs: 0, sessionsCount: 0, tracks: new Set(), artists: new Set(), lastUsedAt: null };
      buckets.set(appId, b);
    }
    b.totalMs += ms;
    b.sessionsCount += 1;
    if (s.Title) b.tracks.add(s.Title.toLowerCase().trim());
    if (s.Artist) b.artists.add(s.Artist.toLowerCase().trim());
    if (ts && (!b.lastUsedAt || ts > b.lastUsedAt)) b.lastUsedAt = ts;
    grandTotalMs += ms;
    grandSessions += 1;
  }

  // Always include the core 4 platforms (Spotify, Apple Music, YouTube, YouTube Music) + any other with usage
  const coreIds: MusicAppId[] = ['spotify', 'apple_music', 'youtube', 'youtube_music', 'moodm'];
  const allIds = new Set<MusicAppId>([...coreIds, ...buckets.keys()]);
  if (liveAppId) allIds.add(liveAppId);

  const apps: AppUsageSummary[] = [...allIds].map((appId) => {
    const b = buckets.get(appId);
    const totalMs = b?.totalMs || 0;
    return {
      appId,
      meta: getAppMeta(appId),
      totalMs,
      sessionsCount: b?.sessionsCount || 0,
      uniqueTracks: b?.tracks.size || 0,
      uniqueArtists: b?.artists.size || 0,
      sharePct: grandTotalMs > 0 ? Math.round((totalMs / grandTotalMs) * 1000) / 10 : 0,
      lastUsedAt: b?.lastUsedAt ?? null,
      isLive: liveAppId === appId,
    };
  });

  apps.sort((a, b) => Number(b.isLive) - Number(a.isLive) || b.totalMs - a.totalMs || b.sessionsCount - a.sessionsCount);

  return { totalMs: grandTotalMs, totalSessions: grandSessions, apps };
}

export function formatUsageDuration(ms: number): string {
  const totalMin = Math.floor(Math.max(0, ms) / 60_000);
  if (totalMin < 1) {
    const sec = Math.floor(Math.max(0, ms) / 1000);
    return sec > 0 ? `${sec} s` : '0 min';
  }
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hours === 0) return `${mins} min`;
  return mins > 0 ? `${hours} h ${mins} min` : `${hours} h`;
}

export interface LinkedAppConfig {
  linked: boolean;
  handle: string;
  linkedAt?: string;
}

export type LinkedAppsMap = Partial<Record<MusicAppId, LinkedAppConfig>>;

const LINKED_APPS_STORAGE_KEY = 'moodm_linked_music_apps_v1';

export function loadLinkedApps(): LinkedAppsMap {
  try {
    const raw = localStorage.getItem(LINKED_APPS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as LinkedAppsMap) : {};
  } catch {
    return {};
  }
}

export function saveLinkedApps(map: LinkedAppsMap): void {
  try {
    localStorage.setItem(LINKED_APPS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export interface DetailedAppStats {
  topTracks: { title: string; artist: string; coverUrl: string; plays: number; totalMs: number; durationMs: number }[];
  topArtists: { artist: string; plays: number; totalMs: number }[];
  recentSessions: ListeningSession[];
  avgSessionMs: number;
}

export function computeDetailedAppStats(
  sessions: ListeningSession[],
  appId: MusicAppId,
  range: UsageTimeRange,
): DetailedAppStats {
  const now = Date.now();
  const cutoff =
    range === 'today'
      ? new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate()).getTime()
      : range === '7d'
        ? now - 7 * 86_400_000
        : range === '30d'
          ? now - 30 * 86_400_000
          : 0;

  const filtered = (sessions || []).filter((s) => {
    if (!s || s.Excluded) return false;
    if (normalizeSourceToAppId(s.Source) !== appId) return false;
    const ts = Date.parse(s.StartedAt || '') || 0;
    return cutoff === 0 || ts >= cutoff;
  });

  const trackMap = new Map<
    string,
    { title: string; artist: string; coverUrl: string; plays: number; totalMs: number; durationMs: number }
  >();
  const artistMap = new Map<string, { artist: string; plays: number; totalMs: number }>();
  let totalMs = 0;

  for (const s of filtered) {
    const ms = Math.max(0, Number(s.ListenedMs || 0));
    totalMs += ms;
    const artist = (s.Artist || 'Artista').split(/\s+[—–]\s+/)[0].trim() || 'Artista';
    const tKey = `${(s.Title || '').toLowerCase().trim()}__${artist.toLowerCase()}`;
    const prevT = trackMap.get(tKey);
    if (prevT) {
      prevT.plays += 1;
      prevT.totalMs += ms;
      if (!prevT.coverUrl && s.ArtworkPath) prevT.coverUrl = s.ArtworkPath;
    } else if (s.Title) {
      trackMap.set(tKey, {
        title: s.Title,
        artist,
        coverUrl: s.ArtworkPath || '',
        plays: 1,
        totalMs: ms,
        durationMs: s.DurationMs || 180_000,
      });
    }

    const aKey = artist.toLowerCase();
    const prevA = artistMap.get(aKey);
    if (prevA) {
      prevA.plays += 1;
      prevA.totalMs += ms;
    } else {
      artistMap.set(aKey, { artist, plays: 1, totalMs: ms });
    }
  }

  const topTracks = [...trackMap.values()]
    .sort((a, b) => b.totalMs - a.totalMs || b.plays - a.plays)
    .slice(0, 15);
  const topArtists = [...artistMap.values()]
    .sort((a, b) => b.totalMs - a.totalMs || b.plays - a.plays)
    .slice(0, 10);
  const recentSessions = [...filtered]
    .sort((a, b) => (Date.parse(b.StartedAt || '') || 0) - (Date.parse(a.StartedAt || '') || 0))
    .slice(0, 12);

  return {
    topTracks,
    topArtists,
    recentSessions,
    avgSessionMs: filtered.length ? Math.round(totalMs / filtered.length) : 0,
  };
}
