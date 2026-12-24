import type { ListeningSession } from '../state';
import { resolveTrackAudioStream } from '../spotifyAndAlbumAudio';

export interface WrappedTopItem {
  rank: number;
  title: string;
  subtitle: string;
  count: number;
  minutes: number;
  imageUrl?: string;
  rawCoverRef?: string;
  previewAudioUrl?: string;
  firstListenLabel?: string;
}

export interface WrappedPayload {
  signature: string;
  userId: string;
  username: string;
  year: number;
  periodLabel: string;
  theme: {
    primary: string;
    accent: string;
    meshColors: [string, string, string];
    palette: string[];
  };
  metrics: {
    totalMinutes: number;
    totalHours: string;
    totalPlays: number;
    topPercentile: number;
    peakMonth: string;
    peakHour: number;
    nightRatio: number;
    longestStreakDays: number;
    uniqueArtists: number;
    uniqueTracks: number;
  };
  topArtist?: {
    name: string;
    minutes: number;
    plays: number;
    imageUrl?: string;
    firstListenLabel?: string;
    firstTrackTitle?: string;
  };
  topArtistsList?: Array<{
    rank: number;
    name: string;
    minutes: number;
    plays: number;
    firstListenLabel?: string;
  }>;
  topAlbum?: {
    title: string;
    artist: string;
    minutes: number;
    plays: number;
    imageUrl?: string;
    rawCoverRef?: string;
  };
  monthMinutes?: number[];
  topItems: WrappedTopItem[];
  archetype: {
    id: string;
    title: string;
    description: string;
  };
}

const MONTH_NAMES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

const SHORT_MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

const memoryPayloadCache = new Map<string, WrappedPayload>();

function cacheStorageKey(userId: string, year: number, period: 'year' | number): string {
  return `moodm.wrapped.v1.${userId}.${year}.${period === 'year' ? 'annual' : `m${period + 1}`}`;
}

function computeLongestStreakDays(dayTimestamps: number[]): number {
  if (dayTimestamps.length === 0) return 0;
  const sorted = [...new Set(dayTimestamps)].sort((a, b) => a - b);
  let best = 1;
  let cur = 1;
  for (let i = 1; i < sorted.length; i++) {
    const diffDays = Math.round((sorted[i] - sorted[i - 1]) / 86_400_000);
    if (diffDays === 1) {
      cur += 1;
      if (cur > best) best = cur;
    } else if (diffDays > 1) {
      cur = 1;
    }
  }
  return best;
}

function computeArchetype(input: {
  nightRatio: number;
  longestStreakDays: number;
  uniqueArtists: number;
  uniqueTracks: number;
  totalPlays: number;
  topArtistShare: number;
  peakHour: number;
}): WrappedPayload['archetype'] {
  if (input.nightRatio >= 45) {
    return {
      id: 'nocturnal_curator',
      title: 'Curador Nocturno',
      description: `El ${input.nightRatio}% de tu actividad musical ocurrió después de las 22:00 h, cuando todo queda en silencio.`,
    };
  }
  if (input.topArtistShare >= 0.36 && input.totalPlays >= 5) {
    return {
      id: 'auteur_devotee',
      title: 'Devoto de Autor',
      description: `Dedicaste el ${Math.round(input.topArtistShare * 100)}% de tu tiempo a profundizar en la obra de tu artista principal.`,
    };
  }
  if (input.longestStreakDays >= 10) {
    return {
      id: 'ritual_architect',
      title: 'Arquitecto del Ritual',
      description: `Mantuviste una racha continua de ${input.longestStreakDays} días seguidos acompañados de música.`,
    };
  }
  if (input.uniqueArtists >= 18) {
    return {
      id: 'sonic_cartographer',
      title: 'Cartógrafo Sonoro',
      description: `Recorriste ${input.uniqueArtists} artistas y ${input.uniqueTracks} obras distintas sin quedarte en una sola frontera.`,
    };
  }
  return {
    id: 'editorial_listener',
    title: 'Alquimista Sonoro',
    description: `Tu escucha alcanza su punto más alto a las ${String(input.peakHour).padStart(2, '0')}:00 h con equilibrio y selección cuidada.`,
  };
}

/**
 * Batch-precalculates & caches a lightweight WrappedPayload JSON BEFORE the user opens the Wrapped view,
 * filtering listens < 30s (with graceful fallback if all sessions are short) so opening Stories takes < 1ms.
 */
export function getOrPrecalculateWrappedPayload(params: {
  userId: string;
  username: string;
  year: number;
  period: 'year' | number;
  periodLabel: string;
  sessions: ListeningSession[];
  palette: string[];
}): WrappedPayload {
  const { userId, username, year, period, periodLabel, sessions, palette } = params;
  const start = new Date(year, period === 'year' ? 0 : period, 1).getTime();
  const end = new Date(year, period === 'year' ? 12 : period + 1, 1).getTime();

  const inRange = sessions.filter((s) => {
    if (!s || s.Excluded || !Number.isFinite(s.ListenedMs) || s.ListenedMs <= 0) return false;
    const ts = new Date(s.StartedAt).getTime();
    return Number.isFinite(ts) && ts >= start && ts < end;
  });

  // Filter noise < 30s (30,000 ms) per architecture spec; fallback to inRange only if every session was < 30s
  const over30s = inRange.filter((s) => s.ListenedMs >= 30_000);
  const effective = over30s.length > 0 ? over30s : inRange;

  const totalRawMs = effective.reduce((acc, s) => acc + s.ListenedMs, 0);
  const signature = `${effective.length}:${Math.round(totalRawMs / 1000)}:${palette.slice(0, 3).join(',')}`;
  const storageKey = cacheStorageKey(userId, year, period);

  const memHit = memoryPayloadCache.get(storageKey);
  if (memHit && memHit.signature === signature) {
    return memHit;
  }

  try {
    const rawSaved = localStorage.getItem(storageKey);
    if (rawSaved) {
      const parsed = JSON.parse(rawSaved) as WrappedPayload;
      if (parsed && parsed.signature === signature) {
        memoryPayloadCache.set(storageKey, parsed);
        return parsed;
      }
    }
  } catch {}

  // Global first listen lookup across ALL history
  const firstListenByArtist = new Map<string, { ts: number; title: string }>();
  for (const s of sessions) {
    if (!s || s.Excluded || !s.Artist) continue;
    const ts = new Date(s.StartedAt).getTime();
    if (!Number.isFinite(ts)) continue;
    const clean = s.Artist.split(/\s+[—–]\s+/)[0].trim().toLowerCase();
    if (!clean) continue;
    const prev = firstListenByArtist.get(clean);
    if (!prev || ts < prev.ts) {
      firstListenByArtist.set(clean, { ts, title: s.Title || '' });
    }
  }

  const monthBuckets = Array<number>(12).fill(0);
  const dayBuckets = new Map<number, number>();
  const dayMidnights: number[] = [];
  const hourBuckets = Array<number>(24).fill(0);
  let nightMs = 0;

  const trackMap = new Map<
    string,
    { title: string; artist: string; ms: number; count: number; rawCoverRef: string }
  >();
  const artistMap = new Map<
    string,
    { name: string; ms: number; plays: number; rawCoverRef: string }
  >();
  const albumMap = new Map<
    string,
    { title: string; artist: string; ms: number; plays: number; rawCoverRef: string }
  >();

  const seenIds = new Set<string>();
  for (const s of effective) {
    if (s.Id && seenIds.has(s.Id)) continue;
    if (s.Id) seenIds.add(s.Id);

    const d = new Date(s.StartedAt);
    const hr = d.getHours();
    hourBuckets[hr] += s.ListenedMs;
    if (hr >= 22 || hr < 6) nightMs += s.ListenedMs;

    monthBuckets[d.getMonth()] += s.ListenedMs;
    const dayNum = d.getDate();
    dayBuckets.set(dayNum, (dayBuckets.get(dayNum) || 0) + s.ListenedMs);
    dayMidnights.push(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime());

    const cleanArtist = (s.Artist || 'Artista').split(/\s+[—–]\s+/)[0].trim() || 'Artista';
    const title = (s.Title || 'Sin título').trim();
    const tKey = `${title.toLowerCase()}::${cleanArtist.toLowerCase()}`;
    const tEntry = trackMap.get(tKey) || {
      title,
      artist: cleanArtist,
      ms: 0,
      count: 0,
      rawCoverRef: s.ArtworkPath || '',
    };
    tEntry.ms += s.ListenedMs;
    tEntry.count += 1;
    if (!tEntry.rawCoverRef && s.ArtworkPath) tEntry.rawCoverRef = s.ArtworkPath;
    trackMap.set(tKey, tEntry);

    const aKey = cleanArtist.toLowerCase();
    const aEntry = artistMap.get(aKey) || {
      name: cleanArtist,
      ms: 0,
      plays: 0,
      rawCoverRef: s.ArtworkPath || '',
    };
    aEntry.ms += s.ListenedMs;
    aEntry.plays += 1;
    if (!aEntry.rawCoverRef && s.ArtworkPath) aEntry.rawCoverRef = s.ArtworkPath;
    artistMap.set(aKey, aEntry);

    const albumTitle = (s.Album || '').trim();
    if (albumTitle) {
      const alKey = `${albumTitle.toLowerCase()}::${aKey}`;
      const alEntry = albumMap.get(alKey) || {
        title: albumTitle,
        artist: cleanArtist,
        ms: 0,
        plays: 0,
        rawCoverRef: s.ArtworkPath || '',
      };
      alEntry.ms += s.ListenedMs;
      alEntry.plays += 1;
      if (!alEntry.rawCoverRef && s.ArtworkPath) alEntry.rawCoverRef = s.ArtworkPath;
      albumMap.set(alKey, alEntry);
    }
  }

  const orderedTracks = [...trackMap.values()].sort((a, b) => b.ms - a.ms);
  const orderedArtists = [...artistMap.values()].sort((a, b) => b.ms - a.ms);
  const orderedAlbums = [...albumMap.values()].sort((a, b) => b.ms - a.ms);

  let peakMonthLabel = period === 'year' ? 'Octubre' : periodLabel;
  if (period === 'year' && totalRawMs > 0) {
    let bestIdx = 0;
    monthBuckets.forEach((v, idx) => {
      if (v > monthBuckets[bestIdx]) bestIdx = idx;
    });
    peakMonthLabel = MONTH_NAMES[bestIdx];
  } else if (typeof period === 'number' && dayBuckets.size > 0) {
    let bestDay = 1;
    let bestVal = -1;
    for (const [day, val] of dayBuckets.entries()) {
      if (val > bestVal) {
        bestVal = val;
        bestDay = day;
      }
    }
    peakMonthLabel = `${bestDay} ${SHORT_MONTHS[period]}`;
  }

  let peakHour = 21;
  let bestHrVal = -1;
  hourBuckets.forEach((v, i) => {
    if (v > bestHrVal) {
      bestHrVal = v;
      peakHour = i;
    }
  });

  const totalMinutes = Math.round(totalRawMs / 60_000);
  const totalHours = (totalRawMs / 3_600_000).toFixed(1);
  const longestStreakDays = computeLongestStreakDays(dayMidnights);
  const nightRatio = totalRawMs > 0 ? Math.round((nightMs / totalRawMs) * 100) : 0;
  const topPercentile =
    totalMinutes >= 15000 ? 1 : totalMinutes >= 5000 ? 3 : totalMinutes >= 1500 ? 8 : totalMinutes >= 300 ? 15 : 25;

  const c1 = palette[0] || '#6E232A';
  const c2 = palette[1] || '#263238';
  const c3 = palette[2] || '#2B1B30';

  const topArt = orderedArtists[0];
  const topArtFirst = topArt ? firstListenByArtist.get(topArt.name.toLowerCase()) : undefined;
  const topAlb = orderedAlbums[0];
  const formatShortDate = (ts?: number) => {
    if (!ts) return undefined;
    const d = new Date(ts);
    return `${d.getDate()} ${SHORT_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  };

  const payload: WrappedPayload = {
    signature,
    userId,
    username: username || '@moodm',
    year,
    periodLabel,
    theme: {
      primary: '#11100F',
      accent: c1,
      meshColors: [c1, c2, c3],
      palette: palette.length ? palette : [c1, c2, c3],
    },
    metrics: {
      totalMinutes,
      totalHours,
      totalPlays: seenIds.size || effective.length,
      topPercentile,
      peakMonth: peakMonthLabel,
      peakHour,
      nightRatio,
      longestStreakDays,
      uniqueArtists: orderedArtists.length,
      uniqueTracks: orderedTracks.length,
    },
    topArtist: topArt
      ? {
          name: topArt.name,
          minutes: Math.round(topArt.ms / 60_000),
          plays: topArt.plays,
          imageUrl:
            topArt.rawCoverRef.startsWith('http') || topArt.rawCoverRef.startsWith('data:')
              ? topArt.rawCoverRef
              : undefined,
          firstListenLabel: formatShortDate(topArtFirst?.ts),
          firstTrackTitle: topArtFirst?.title || undefined,
        }
      : undefined,
    topArtistsList: orderedArtists.slice(0, 5).map((a, idx) => {
      const fl = firstListenByArtist.get(a.name.toLowerCase());
      return {
        rank: idx + 1,
        name: a.name,
        minutes: Math.round(a.ms / 60_000),
        plays: a.plays,
        firstListenLabel: formatShortDate(fl?.ts),
      };
    }),
    topAlbum: topAlb
      ? {
          title: topAlb.title,
          artist: topAlb.artist,
          minutes: Math.round(topAlb.ms / 60_000),
          plays: topAlb.plays,
          rawCoverRef: topAlb.rawCoverRef,
          imageUrl:
            topAlb.rawCoverRef.startsWith('http') || topAlb.rawCoverRef.startsWith('data:')
              ? topAlb.rawCoverRef
              : undefined,
        }
      : undefined,
    monthMinutes: monthBuckets.map((ms) => Math.round(ms / 60_000)),
    topItems: orderedTracks.slice(0, 8).map((t, idx) => ({
      rank: idx + 1,
      title: t.title,
      subtitle: t.artist,
      count: t.count,
      minutes: Math.round(t.ms / 60_000),
      rawCoverRef: t.rawCoverRef,
      imageUrl:
        t.rawCoverRef.startsWith('http') || t.rawCoverRef.startsWith('data:')
          ? t.rawCoverRef
          : undefined,
    })),
    archetype: computeArchetype({
      nightRatio,
      longestStreakDays,
      uniqueArtists: orderedArtists.length,
      uniqueTracks: orderedTracks.length,
      totalPlays: effective.length,
      topArtistShare: totalRawMs > 0 && topArt ? topArt.ms / totalRawMs : 0,
      peakHour,
    }),
  };

  memoryPayloadCache.set(storageKey, payload);
  try {
    localStorage.setItem(storageKey, JSON.stringify(payload));
  } catch {}
  return payload;
}

/**
 * Background enrichment job: resolves local artwork references and 15-30s preview audio URLs
 * ahead of time and persists them into the cached WrappedPayload JSON so opening Stories is instant.
 */
export async function enrichWrappedPayloadAssets(
  payload: WrappedPayload,
  period: 'year' | number,
  signal?: AbortSignal,
): Promise<WrappedPayload> {
  const storageKey = cacheStorageKey(payload.userId, payload.year, period);
  let mutated = false;
  const nextTopItems = await Promise.all(
    payload.topItems.map(async (item, idx) => {
      let imageUrl = item.imageUrl;
      let previewAudioUrl = item.previewAudioUrl;

      if (!imageUrl && item.rawCoverRef && window.moodmElectron?.moodmArtwork) {
        const art = await window.moodmElectron.moodmArtwork(item.rawCoverRef).catch(() => null);
        if (art) {
          imageUrl = art;
          mutated = true;
        }
      }

      // Pre-resolve audio previews across Top 6 items so multi-chapter film rotates diverse tracks
      if (idx < 6 && !previewAudioUrl) {
        const stream = await resolveTrackAudioStream(item.title, item.subtitle).catch(() => null);
        if (stream?.previewUrl) {
          previewAudioUrl = stream.previewUrl;
          if (!imageUrl && stream.coverUrl) imageUrl = stream.coverUrl;
          mutated = true;
        }
      }

      return { ...item, imageUrl, previewAudioUrl };
    }),
  );

  let topAlbumImageUrl = payload.topAlbum?.imageUrl;
  if (
    payload.topAlbum &&
    !topAlbumImageUrl &&
    payload.topAlbum.rawCoverRef &&
    window.moodmElectron?.moodmArtwork
  ) {
    const albumArt = await window.moodmElectron
      .moodmArtwork(payload.topAlbum.rawCoverRef)
      .catch(() => null);
    if (albumArt) {
      topAlbumImageUrl = albumArt;
      mutated = true;
    }
  }

  if (signal?.aborted || !mutated) return payload;

  const enriched: WrappedPayload = {
    ...payload,
    topItems: nextTopItems,
    topArtist: payload.topArtist
      ? {
          ...payload.topArtist,
          imageUrl: payload.topArtist.imageUrl || nextTopItems[0]?.imageUrl,
        }
      : undefined,
    topAlbum: payload.topAlbum
      ? {
          ...payload.topAlbum,
          imageUrl: topAlbumImageUrl || nextTopItems[0]?.imageUrl,
        }
      : undefined,
  };

  memoryPayloadCache.set(storageKey, enriched);
  try {
    localStorage.setItem(storageKey, JSON.stringify(enriched));
  } catch {}
  return enriched;
}
