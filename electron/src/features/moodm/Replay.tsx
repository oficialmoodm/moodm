import { memo, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  LuCheck,
  LuDownload,
  LuListMusic,
  LuPlay,
  LuPlus,
  LuRotateCcw,
  LuSparkles,
  LuZap,
} from 'react-icons/lu';
import { useAuthStore } from '../auth/store/authStore';
import { playerEngine } from '../player/engine/playerEngine';
import type { Track } from '@/shared/types';
import { normalizeTrackKey, useAccountPlaylists } from './collectionsStore';
import { formatTime, useArtwork, useMoodm, type ListeningSession } from './state';
import {
  choosePreferredAlbumTitle,
  isNonMusicArtistName,
  isPromotionalOrNonMusicSession,
  normalizeAlbumCanonicalKey,
} from './catalogSanitizer';
import {
  buildAnnualCombinedPalette,
  ensureMonthlyPalette,
  getOrInitMonthlyPaletteSync,
  hexToRgba,
  type MonthlyPaletteRecord,
} from './replayPalettes';
import './archive.css';
import './replayRedesign.css';
import './replay/apple-replay.css';
import './replay/moodm-replay-journey.css';
import './replay/apple-2026.css';
import { PulseReplaySection } from '../pulse/PulseWidgets';
import { GeoReplay } from './GeoReplay';
import type { JourneyDayOne } from './replay/MoodmReplayJourney';
import { shareOrDownloadWrappedCard } from './wrapped/exportWrappedCard';
import {
  enrichWrappedPayloadAssets,
  getOrPrecalculateWrappedPayload,
  type WrappedPayload,
} from './wrapped/wrappedPayload';

export interface PlayEvent {
  timestamp: string | number | Date;
  secondsListened: number;
  trackId: string;
}

export interface ReplayTrack {
  id: string;
  title: string;
  artist: string;
  album?: string;
  genre?: string;
  duration?: number;
  cover?: string;
}

type Props = {
  plays?: PlayEvent[];
  tracks?: ReplayTrack[];
  onPlayTrack?: (trackId: string) => void;
  accountProfile?: { email?: string; handle?: string; displayName?: string };
};

const MONTH_FULL = [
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
const MONTH_SHORT = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const WEEKDAY_SHORT = ['DOM', 'LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB'];

const CoverImage = memo(function CoverImage({ pathOrUrl, alt }: { pathOrUrl?: string; alt: string }) {
  const isDirect =
    !pathOrUrl ||
    pathOrUrl.startsWith('http') ||
    pathOrUrl.startsWith('data:') ||
    pathOrUrl.startsWith('blob:') ||
    pathOrUrl.startsWith('/');
  const resolved = useArtwork(isDirect ? undefined : pathOrUrl);
  const src = isDirect ? pathOrUrl : resolved;

  if (!src) {
    return (
      <div className="playlist-art-fallback" aria-label={alt}>
        <span>♪</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', filter: 'none' }}
    />
  );
});

interface AggTrack {
  key: string;
  id: string;
  title: string;
  artist: string;
  album: string;
  coverRef: string;
  ms: number;
  plays: number;
  durationMs: number;
}

interface AggArtist {
  name: string;
  ms: number;
  plays: number;
  topTrack: string;
  coverRef: string;
  uniqueTracks: number;
  firstListenAt?: number;
  firstTrack?: string;
}

function formatFirstListenDate(ts?: number): string {
  if (!ts || !Number.isFinite(ts)) return '';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getDate()} ${MONTH_SHORT[d.getMonth()].toLowerCase()} ${d.getFullYear()}`;
}

interface AggAlbum {
  title: string;
  artist: string;
  ms: number;
  plays: number;
  coverRef: string;
  tracks: AggTrack[];
}

interface ReplayAggregate {
  totalMs: number;
  totalPlays: number;
  activeDays: number;
  nightRatio: number;
  buckets: number[];
  hourlyMs: number[];
  tracks: AggTrack[];
  artists: AggArtist[];
  albums: AggAlbum[];
  genres: { name: string; ms: number; pct: number }[];
  peakHour: number;
  longestSessionMin: number;
  favoriteWeekday: string;
  latestNightLabel?: string;
  dayOne: JourneyDayOne | null;
}

function buildPeriodAggregate(
  sessions: ListeningSession[],
  year: number,
  month?: number,
): ReplayAggregate {
  const start = new Date(year, month ?? 0, 1).getTime();
  const end = new Date(year, month === undefined ? 12 : month + 1, 1).getTime();
  const bucketCount = month === undefined ? 12 : new Date(year, month + 1, 0).getDate();
  const buckets = Array<number>(bucketCount).fill(0);
  const days = new Set<string>();
  const seen = new Set<string>();
  const hours = Array<number>(24).fill(0);
  const weekdays = Array<number>(7).fill(0);

  let longestSessionMs = 0;
  let earliestSession: {
    ts: number;
    date: Date;
    title: string;
    artist: string;
    coverRef: string;
    ms: number;
  } | null = null;
  let latestNight: {
    score: number;
    date: Date;
  } | null = null;

  const trackMap = new Map<string, AggTrack>();
  const artistMap = new Map<
    string,
    { name: string; ms: number; plays: number; topTrack: string; topTrackMs: number; coverRef: string; trackKeys: Set<string> }
  >();
  const albumMap = new Map<string, AggAlbum>();
  const genreMap = new Map<string, number>();
  const globalFirstListen = new Map<string, { ts: number; title: string }>();

  for (const s of sessions) {
    if (!s || s.Excluded || !s.Artist) continue;
    const ts = new Date(s.StartedAt).getTime();
    if (!Number.isFinite(ts)) continue;
    const cleanArtist = (s.Artist || '').split(/\s+[—–]\s+/)[0].trim().toLowerCase();
    if (!cleanArtist) continue;
    const prev = globalFirstListen.get(cleanArtist);
    if (!prev || ts < prev.ts) {
      globalFirstListen.set(cleanArtist, { ts, title: s.Title || '' });
    }
  }

  let totalMs = 0;
  let totalPlays = 0;
  let nightMs = 0;

  for (const s of sessions) {
    if (!s || s.Excluded || !Number.isFinite(s.ListenedMs) || s.ListenedMs <= 0) continue;
    if (isPromotionalOrNonMusicSession(s)) continue;
    const date = new Date(s.StartedAt);
    const ts = date.getTime();
    if (!Number.isFinite(ts) || ts < start || ts >= end || seen.has(s.Id)) continue;
    seen.add(s.Id);

    totalMs += s.ListenedMs;
    totalPlays += 1;
    const hr = date.getHours();
    hours[hr] += s.ListenedMs;
    weekdays[date.getDay()] += s.ListenedMs;
    if (hr >= 22 || hr < 6) nightMs += s.ListenedMs;
    if (s.ListenedMs > longestSessionMs) longestSessionMs = s.ListenedMs;

    if (hr >= 0 && hr < 6) {
      const score = hr * 60 + date.getMinutes() + 1000;
      if (!latestNight || score > latestNight.score) {
        latestNight = { score, date };
      }
    } else if (hr >= 22) {
      const score = (hr - 22) * 60 + date.getMinutes();
      if (!latestNight || score > latestNight.score) {
        latestNight = { score, date };
      }
    }

    days.add(`${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`);
    const bIdx = month === undefined ? date.getMonth() : date.getDate() - 1;
    if (bIdx >= 0 && bIdx < buckets.length) buckets[bIdx] += s.ListenedMs;

    const cleanArtist = (s.Artist || 'Artista desconocido').split(/\s+[—–]\s+/)[0].trim() || 'Artista';
    if (isNonMusicArtistName(cleanArtist)) continue;

    if (!earliestSession || ts < earliestSession.ts) {
      earliestSession = {
        ts,
        date,
        title: s.Title || 'Sin título',
        artist: cleanArtist,
        coverRef: s.ArtworkPath || '',
        ms: s.ListenedMs,
      };
    }

    const tKey = normalizeTrackKey(s.Title, cleanArtist);
    const existingTrack = trackMap.get(tKey);
    if (existingTrack) {
      existingTrack.ms += s.ListenedMs;
      existingTrack.plays += 1;
      if (!existingTrack.coverRef && s.ArtworkPath) existingTrack.coverRef = s.ArtworkPath;
      if (!existingTrack.album && s.Album) existingTrack.album = s.Album;
    } else {
      trackMap.set(tKey, {
        key: tKey,
        id: s.TrackId || `replay:${tKey}`,
        title: s.Title || 'Sin título',
        artist: cleanArtist,
        album: s.Album || '',
        coverRef: s.ArtworkPath || '',
        ms: s.ListenedMs,
        plays: 1,
        durationMs: s.DurationMs || 180000,
      });
    }

    const aEntry = artistMap.get(cleanArtist.toLowerCase()) || {
      name: cleanArtist,
      ms: 0,
      plays: 0,
      topTrack: s.Title || '',
      topTrackMs: 0,
      coverRef: s.ArtworkPath || '',
      trackKeys: new Set<string>(),
    };
    aEntry.ms += s.ListenedMs;
    aEntry.plays += 1;
    aEntry.trackKeys.add(tKey);
    if (!aEntry.coverRef && s.ArtworkPath) aEntry.coverRef = s.ArtworkPath;
    if (s.ListenedMs > aEntry.topTrackMs && s.Title) {
      aEntry.topTrack = s.Title;
      aEntry.topTrackMs = s.ListenedMs;
    }
    artistMap.set(cleanArtist.toLowerCase(), aEntry);

    if (s.Album && s.Album.trim()) {
      const albKey = normalizeAlbumCanonicalKey(cleanArtist, s.Album) || `${s.Album.trim().toLowerCase()}::${cleanArtist.toLowerCase()}`;
      const albEntry = albumMap.get(albKey);
      if (albEntry) {
        albEntry.title = choosePreferredAlbumTitle(albEntry.title, s.Album.trim());
        albEntry.ms += s.ListenedMs;
        albEntry.plays += 1;
        if (!albEntry.coverRef && s.ArtworkPath) albEntry.coverRef = s.ArtworkPath;
      } else {
        albumMap.set(albKey, {
          title: s.Album.trim(),
          artist: cleanArtist,
          ms: s.ListenedMs,
          plays: 1,
          coverRef: s.ArtworkPath || '',
          tracks: [],
        });
      }
    }

    const labels = [...new Set((s.Genres || []).filter(Boolean))];
    if (labels.length > 0) {
      for (const g of labels) {
        genreMap.set(g, (genreMap.get(g) || 0) + s.ListenedMs / labels.length);
      }
    }
  }

  const tracks = [...trackMap.values()].sort((a, b) => b.ms - a.ms);
  for (const tr of tracks) {
    if (!tr.album) continue;
    const albKey = normalizeAlbumCanonicalKey(tr.artist, tr.album) || `${tr.album.trim().toLowerCase()}::${tr.artist.toLowerCase()}`;
    const alb = albumMap.get(albKey);
    if (alb) alb.tracks.push(tr);
  }

  const artists: AggArtist[] = [...artistMap.values()]
    .sort((a, b) => b.ms - a.ms)
    .map((a) => {
      const first = globalFirstListen.get(a.name.toLowerCase());
      return {
        name: a.name,
        ms: a.ms,
        plays: a.plays,
        topTrack: a.topTrack,
        coverRef: a.coverRef,
        uniqueTracks: a.trackKeys.size,
        firstListenAt: first?.ts,
        firstTrack: first?.title,
      };
    });

  const albums = [...albumMap.values()].sort((a, b) => b.ms - a.ms);
  const genreTotal = [...genreMap.values()].reduce((acc, v) => acc + v, 0) || 1;
  const genres = [...genreMap.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([name, ms]) => ({ name, ms, pct: Math.round((ms / genreTotal) * 100) }));

  let peakHour = 21;
  let peakVal = -1;
  hours.forEach((v, i) => {
    if (v > peakVal) {
      peakVal = v;
      peakHour = i;
    }
  });

  let favDayIdx = 5;
  let favDayVal = -1;
  weekdays.forEach((v, i) => {
    if (v > favDayVal) {
      favDayVal = v;
      favDayIdx = i;
    }
  });

  const dayOne: JourneyDayOne | null = earliestSession
    ? {
        title: earliestSession.title,
        artist: earliestSession.artist,
        coverRef: earliestSession.coverRef,
        dateTimeLabel: `${earliestSession.date.getDate()} ${MONTH_SHORT[earliestSession.date.getMonth()].toLowerCase()} ${earliestSession.date.getFullYear()} · ${String(earliestSession.date.getHours()).padStart(2, '0')}:${String(earliestSession.date.getMinutes()).padStart(2, '0')}`,
        firstSessionMin: Math.max(1, Math.round(earliestSession.ms / 60000)),
      }
    : null;

  const latestNightLabel = latestNight
    ? `${String(latestNight.date.getHours()).padStart(2, '0')}:${String(latestNight.date.getMinutes()).padStart(2, '0')} · ${latestNight.date.getDate()} ${MONTH_SHORT[latestNight.date.getMonth()].toLowerCase()}`
    : undefined;

  return {
    totalMs,
    totalPlays,
    activeDays: days.size,
    nightRatio: totalMs > 0 ? Math.round((nightMs / totalMs) * 100) : 0,
    buckets,
    hourlyMs: hours,
    tracks,
    artists,
    albums,
    genres,
    peakHour,
    longestSessionMin: Math.max(1, Math.round(longestSessionMs / 60000)),
    favoriteWeekday: WEEKDAY_SHORT[favDayIdx] || 'VIE',
    latestNightLabel,
    dayOne,
  };
}

function ReplayOwnerView({ plays = [], tracks: injectedTracks = [], onPlayTrack, accountProfile }: Props) {
  const navigate = useNavigate();
  const authUser = useAuthStore((s: any) => s.user);
  const owner = authUser?.id || 'local';
  const { sessions: storeSessions } = useMoodm();
  const { create: createPlaylist, addTrack: addTrackToPlaylist, playlists } = useAccountPlaylists();

  // Merge injected PlayEvent props cleanly with real desktop ListeningSessions when needed
  const sessions = useMemo<ListeningSession[]>(() => {
    if (storeSessions && storeSessions.length > 0) return storeSessions;
    if (!plays.length) return [];
    const byId = new Map(injectedTracks.map((t) => [t.id, t]));
    return plays.map((p, idx) => {
      const tr = byId.get(p.trackId);
      return {
        Id: `prop-${idx}-${p.trackId}`,
        TrackId: p.trackId,
        Title: tr?.title || p.trackId,
        Artist: tr?.artist || 'Artista',
        Album: tr?.album || '',
        ArtworkPath: tr?.cover || '',
        Source: 'Moodm',
        StartedAt: new Date(p.timestamp).toISOString(),
        DurationMs: (tr?.duration || 180) * 1000,
        ListenedMs: Math.round((p.secondsListened || 0) * 1000),
        PositionEndMs: Math.round((p.secondsListened || 0) * 1000),
        Genres: tr?.genre ? [tr.genre] : [],
      };
    });
  }, [storeSessions, plays, injectedTracks]);

  const now = new Date();
  const years = useMemo(() => {
    const set = new Set<number>();
    set.add(now.getFullYear());
    for (const s of sessions) {
      const y = new Date(s.StartedAt).getFullYear();
      if (Number.isFinite(y) && y > 2000 && y < 2100) set.add(y);
    }
    return [...set].sort((a, b) => b - a);
  }, [sessions]);

  const [year, setYear] = useState<number>(() => years[0] ?? now.getFullYear());
  const [period, setPeriod] = useState<'year' | number>('year');
  const [viewMode, setViewMode] = useState<'geo' | 'stats'>('geo');
  // El video abre una vez por cada entrada a Replay; volver desde estadísticas no lo repite.
  const [intro, setIntro] = useState(true);
  const [manualSelection, setManualSelection] = useState<Record<string, boolean>>({});
  const [autoAppendOnListen, setAutoAppendOnListen] = useState(true);
  const [customPlaylistName, setCustomPlaylistName] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [monthlyPalette, setMonthlyPalette] = useState<MonthlyPaletteRecord | null>(null);

  // Build aggregate for selected year or month
  const aggregate = useMemo(
    () => buildPeriodAggregate(sessions, year, period === 'year' ? undefined : period),
    [sessions, year, period],
  );

  // Per-month activity summary for the selected year
  const monthActivityCounts = useMemo(() => {
    const counts = Array.from({ length: 12 }, (_, month) => ({ month, totalMs: 0, plays: 0 }));
    const seen = new Set<string>();
    for (const session of sessions) {
      if (!session || session.Excluded || !Number.isFinite(session.ListenedMs) || session.ListenedMs <= 0 || seen.has(session.Id)) continue;
      const date = new Date(session.StartedAt);
      if (!Number.isFinite(date.getTime()) || date.getFullYear() !== year) continue;
      seen.add(session.Id);
      const month = counts[date.getMonth()];
      month.totalMs += session.ListenedMs;
      month.plays += 1;
    }
    return counts;
  }, [sessions, year]);

  // All 12 monthly palettes for the selected year (plus Annual combined palette!)
  const annualSpectrum = useMemo(
    () => buildAnnualCombinedPalette(owner, year),
    [owner, year, monthlyPalette],
  );

  // Resolve top 10 cover URLs and compute genuinely unique non-repeating palette for any selected month
  useEffect(() => {
    if (period === 'year') {
      setMonthlyPalette(null);
      return;
    }
    let cancelled = false;
    const syncInitial = getOrInitMonthlyPaletteSync(
      owner,
      year,
      period,
      aggregate.tracks.slice(0, 10).map((t) => t.coverRef || t.title),
    );
    setMonthlyPalette(syncInitial);

    const resolveAndEnsure = async () => {
      const topRefs = aggregate.tracks
        .slice(0, 10)
        .map((t) => t.coverRef)
        .filter(Boolean);
      const resolvedUrls: string[] = [];
      for (const ref of topRefs) {
        if (ref.startsWith('http') || ref.startsWith('data:') || ref.startsWith('/')) {
          resolvedUrls.push(ref);
        } else if (window.moodmElectron?.moodmArtwork) {
          try {
            const url = await window.moodmElectron.moodmArtwork(ref);
            if (url) resolvedUrls.push(url);
          } catch {}
        }
      }
      const ensured = await ensureMonthlyPalette(owner, year, period, resolvedUrls);
      if (!cancelled) setMonthlyPalette(ensured);
    };

    void resolveAndEnsure();
    return () => {
      cancelled = true;
    };
  }, [owner, year, period, aggregate.tracks]);

  const activeColors = useMemo(() => {
    if (period === 'year') return annualSpectrum.combined12;
    return monthlyPalette?.colors || getOrInitMonthlyPaletteSync(owner, year, period).colors;
  }, [period, annualSpectrum.combined12, monthlyPalette, owner, year]);

  const periodLabel = period === 'year' ? `Año ${year}` : `${MONTH_FULL[period]} ${year}`;

  // Pre-fill manual track checkboxes cleanly with top 10
  useEffect(() => {
    const initial: Record<string, boolean> = {};
    aggregate.tracks.slice(0, 10).forEach((t) => {
      initial[t.key] = true;
    });
    setManualSelection(initial);
  }, [year, period, aggregate.tracks.length]);

  const convertToTrack = (t: AggTrack): Track => ({
    id: t.id,
    title: t.title,
    artists: t.artist,
    album: t.album ? { id: '', title: t.album } : undefined,
    coverUrl: t.coverRef || '',
    durationMs: t.durationMs || 180000,
    playCount: t.plays,
  });

  const handlePlayReplayTrack = (t: AggTrack, queueSource: AggTrack[]) => {
    if (onPlayTrack) {
      onPlayTrack(t.id);
      return;
    }
    const queue = queueSource.map(convertToTrack);
    void playerEngine.playTrack(convertToTrack(t), queue, `moodm:replay:${year}:${period}`);
  };

  const notify = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((prev) => (prev === msg ? null : prev)), 3200);
  };

  const handleCreateAutoReplayPlaylist = () => {
    const topTracks = aggregate.tracks.slice(0, 25).map(convertToTrack);
    const listName =
      customPlaylistName.trim() ||
      (period === 'year' ? `Replay Anual ${year}` : `Replay · ${MONTH_FULL[period]} ${year}`);

    const res = createPlaylist({
      name: listName,
      description: `Generada automáticamente con tus mayores escuchas de ${periodLabel}`,
      coverUrl: topTracks.find((x) => x.coverUrl)?.coverUrl || undefined,
      bannerUrl: topTracks.find((x) => x.coverUrl)?.coverUrl || undefined,
      palette: activeColors.slice(0, 12),
      autoRule: {
        kind: period === 'year' ? 'replay-year' : 'replay-month',
        year,
        month: period === 'year' ? undefined : period + 1,
        autoAppendOnListen,
      },
      tracks: topTracks,
    });
    if (res.ok) {
      setCustomPlaylistName('');
      notify(`Playlist automática «${listName}» guardada (${topTracks.length} pistas)`);
    }
  };

  const handleCreateManualReplayPlaylist = () => {
    const picked = aggregate.tracks.filter((t) => manualSelection[t.key]).map(convertToTrack);
    const listName = customPlaylistName.trim() || `Selección ${periodLabel}`;
    const res = createPlaylist({
      name: listName,
      description: `Selección manual desde Replay ${periodLabel}${autoAppendOnListen ? ' · Auto-añadir activo' : ''}`,
      coverUrl: picked.find((x) => x.coverUrl)?.coverUrl || undefined,
      bannerUrl: picked.find((x) => x.coverUrl)?.coverUrl || undefined,
      palette: activeColors.slice(0, 12),
      autoRule: {
        kind: autoAppendOnListen ? (period === 'year' ? 'replay-year' : 'replay-month') : 'manual',
        year,
        month: period === 'year' ? undefined : period + 1,
        autoAppendOnListen,
      },
      tracks: picked,
    });
    if (res.ok) {
      setCustomPlaylistName('');
      notify(`Playlist manual «${listName}» creada con ${picked.length} pistas`);
    }
  };

  const totalMinutes = Math.round(aggregate.totalMs / 60000);
  const totalHours = (aggregate.totalMs / 3600000).toFixed(1);
  const maxBucket = Math.max(...aggregate.buckets, 1);

  const c1 = activeColors[0] || '#5b8cff';
  const c2 = activeColors[1] || '#e879f9';
  const c3 = activeColors[2] || '#34d399';
  const c4 = activeColors[3] || '#fbbf24';

  const resolvedUsername = useMemo(() => {
    const raw =
      accountProfile?.handle ||
      authUser?.username ||
      accountProfile?.displayName ||
      authUser?.displayName ||
      authUser?.email?.split('@')[0] ||
      'moodm';
    return raw.startsWith('@') ? raw : `@${raw}`;
  }, [accountProfile, authUser]);

  // Precalculated & cached WrappedPayload (computed ahead of time, never recalculated on open)
  const baseWrappedPayload = useMemo(
    () =>
      getOrPrecalculateWrappedPayload({
        userId: owner,
        username: resolvedUsername,
        year,
        period,
        periodLabel,
        sessions,
        palette: activeColors,
      }),
    [owner, resolvedUsername, year, period, periodLabel, sessions, activeColors],
  );
  const [wrappedPayload, setWrappedPayload] = useState<WrappedPayload>(baseWrappedPayload);

  useEffect(() => {
    setWrappedPayload(baseWrappedPayload);
    const ac = new AbortController();
    void enrichWrappedPayloadAssets(baseWrappedPayload, period, ac.signal).then((enriched) => {
      if (!ac.signal.aborted) setWrappedPayload(enriched);
    });
    return () => ac.abort();
  }, [baseWrappedPayload, period]);

  const handleDownloadPoster = () => {
    void shareOrDownloadWrappedCard({
      year,
      periodLabel: `REPLAY · ${periodLabel}`,
      brandName: 'MOODM',
      username: wrappedPayload.username,
      archetypeTitle: wrappedPayload.archetype.title,
      totalMinutes: wrappedPayload.metrics.totalMinutes,
      topPercentile: wrappedPayload.metrics.topPercentile,
      peakMonth: wrappedPayload.metrics.peakMonth,
      longestStreakDays: wrappedPayload.metrics.longestStreakDays,
      coverImageUrl: wrappedPayload.topItems[0]?.imageUrl || wrappedPayload.topArtist?.imageUrl,
      meshColors: wrappedPayload.theme.meshColors,
      topItems: wrappedPayload.topItems.slice(0, 5).map((t) => ({
        rank: t.rank,
        title: t.title,
        subtitle: t.subtitle,
      })),
    });
  };

  const topArtist = aggregate.artists[0];
  const topTrack = aggregate.tracks[0];

  // Replay milestone tiers for the full statistics view
  const minMilestone = totalMinutes >= 2500 ? 5000 : totalMinutes >= 1000 ? 2500 : totalMinutes >= 500 ? 1000 : totalMinutes >= 100 ? 500 : 100;
  const artistMilestone = aggregate.artists.length >= 50 ? 100 : aggregate.artists.length >= 25 ? 50 : aggregate.artists.length >= 10 ? 25 : 10;
  const trackMilestone = aggregate.tracks.length >= 100 ? 250 : aggregate.tracks.length >= 50 ? 100 : aggregate.tracks.length >= 25 ? 50 : 25;

  if (viewMode === 'geo') {
    return (
      <GeoReplay
        year={year} years={years} period={period} colors={activeColors}
        monthColors={Array.from({ length: 12 }, (_, i) => getOrInitMonthlyPaletteSync(owner, year, i).colors)}
        totalMs={aggregate.totalMs} totalPlays={aggregate.totalPlays} activeDays={aggregate.activeDays}
        buckets={aggregate.buckets} tracks={aggregate.tracks} artists={aggregate.artists}
        onYear={setYear} onPeriod={setPeriod} onPlay={handlePlayReplayTrack}
        onStats={() => setViewMode('stats')} intro={intro} onIntroDone={() => setIntro(false)}
        art={(ref, alt) => <CoverImage pathOrUrl={ref} alt={alt} />}
      />
    );
  }
  return (
    <section
      className={`archive-page am-replay-shell am-replay-v2 is-stats-mode`}
      style={
        {
          '--replay-c1': c1,
          '--replay-c2': c2,
          '--replay-c3': c3,
          '--replay-c1-alpha': hexToRgba(c1, 0.28),
          '--replay-c2-alpha': hexToRgba(c2, 0.18),
          '--replay-c3-alpha': hexToRgba(c3, 0.14),
        } as React.CSSProperties
      }
    >
      {/* ── 1. PERSISTENT TOP BAR (SHOWN IN STATS MODE; IN JOURNEY MODE IT LIVES FULLSCREEN INSIDE JOURNEY) ── */}
      {viewMode === 'stats' && (
        <header className="am-replay-topbar am-v2-topbar">
          <div className="am-replay-brand am-v2-brand">
            <span className="am-v2-apple-dot" />
            <span>MOODM REPLAY + PLAYLISTS</span>
          </div>

          <div className="am-replay-top-actions">
            <label htmlFor="replay-year-select" className="artist-v12-telemetry-sr">
              Año del Replay
            </label>
            <select
              id="replay-year-select"
              className="am-year-select"
              aria-label="Año del Replay"
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
            >
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>

            <button
              type="button"
              className="am-pill-btn is-primary"
              onClick={() => setViewMode('geo')}
              title="Volver a Replay"
            >
              <LuRotateCcw size={13} />
              <span>Volver a Replay</span>
            </button>

            <button
              type="button"
              className="am-pill-btn"
              onClick={handleDownloadPoster}
              title="Descargar póster PNG con la paleta única de este periodo"
            >
              <LuDownload size={13} />
              <span>Póster</span>
            </button>
          </div>
        </header>
      )}

      {notice && (
        <div className="playlists-toast-pill" role="status" style={{ alignSelf: 'flex-start' }}>
          <LuCheck size={14} />
          <span>{notice}</span>
        </div>
      )}

      {/* ── 2. VIDEO REPLAY INICIAL (DIRECTO AL ENTRAR) → DESPUÉS ESTADÍSTICAS COMPLETAS ── */}
      <AnimatePresence mode="wait">
        {(
          <motion.div
            key={`stats-${year}`}
            className="mj-stats-stage"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.36, ease: [0.16, 1, 0.3, 1] }}
            style={{ display: 'flex', flexDirection: 'column', gap: 28 }}
          >
            {/* ── MONTH / YEAR PILL SELECTOR ── */}
            <div className="am-month-bar" role="tablist" aria-label="Meses y Replay anual">
              <button
                type="button"
                className={`am-month-tab ${period === 'year' ? 'active' : ''}`}
                onClick={() => setPeriod('year')}
              >
                {period === 'year' && (
                  <motion.div
                    layoutId="am-replay-period"
                    className="am-month-tab-bg"
                    transition={{ type: 'spring', stiffness: 480, damping: 34 }}
                  />
                )}
                <span>Todo {year}</span>
              </button>

              {MONTH_SHORT.map((label, mIdx) => {
                const hasData = monthActivityCounts[mIdx]?.totalMs > 0;
                const selected = period === mIdx;
                return (
                  <button
                    key={label}
                    type="button"
                    className={`am-month-tab ${selected ? 'active' : ''}`}
                    style={!hasData && !selected ? { opacity: 0.48 } : undefined}
                    onClick={() => setPeriod(mIdx)}
                  >
                    {selected && (
                      <motion.div
                        layoutId="am-replay-period"
                        className="am-month-tab-bg"
                        transition={{ type: 'spring', stiffness: 480, damping: 34 }}
                      />
                    )}
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            {/* ── BANNER RESUMEN ESTUDIO + REPLAY AGAIN ── */}
            <div className="mj-stats-banner">
              <div>
                <span className="mj-stats-kicker">
                  <LuSparkles size={13} />
                  ESTADÍSTICAS COMPLETAS · {periodLabel.toUpperCase()}
                </span>
                <h1 className="mj-stats-heading">
                  Tu archivo sonoro <em>{period === 'year' ? year : MONTH_FULL[period]}</em>
                </h1>
                <p className="mj-stats-sub">
                  {aggregate.totalPlays > 0
                    ? `${totalMinutes.toLocaleString()} minutos · ${aggregate.artists.length} artistas · ${aggregate.tracks.length} canciones · Arquetipo: ${wrappedPayload.archetype.title}`
                    : 'Empieza a reproducir música para llenar tus estadísticas de Replay.'}
                </p>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                <button
                  type="button"
                  className="am-pill-btn is-primary"
                  onClick={() => setViewMode('geo')}
                >
                  <LuPlay size={13} fill="currentColor" />
                  <span>Volver a Replay</span>
                </button>
                {topTrack && (
                  <button
                    type="button"
                    className="am-pill-btn"
                    onClick={() => handlePlayReplayTrack(topTrack, aggregate.tracks)}
                  >
                    <LuSparkles size={13} />
                    <span>Reproducir Top {Math.min(25, aggregate.tracks.length)}</span>
                  </button>
                )}
              </div>
            </div>

      {/* ── 4. APPLE-STYLE CIRCULAR MILESTONE RINGS ("LOGROS") ── */}
      <section>
        <div className="am-section-head">
          <h2>Logros</h2>
          <span>{periodLabel}</span>
        </div>
        <div className="am-v2-rings-grid">
          {[
            {
              kicker: 'Minutos escuchados',
              val: totalMinutes.toLocaleString(),
              sub: `${totalHours} h · Meta: ${minMilestone.toLocaleString()} min`,
              pct: Math.min(100, Math.round((totalMinutes / minMilestone) * 100)),
              color: c1,
            },
            {
              kicker: 'Artistas escuchados',
              val: String(aggregate.artists.length),
              sub: `${aggregate.totalPlays.toLocaleString()} plays · Meta: ${artistMilestone}`,
              pct: Math.min(100, Math.round((aggregate.artists.length / artistMilestone) * 100)),
              color: c2,
            },
            {
              kicker: 'Canciones únicas',
              val: String(aggregate.tracks.length),
              sub: `${aggregate.albums.length} álbumes · Meta: ${trackMilestone}`,
              pct: Math.min(100, Math.round((aggregate.tracks.length / trackMilestone) * 100)),
              color: c3,
            },
            {
              kicker: 'Pulso y horario',
              val: `${aggregate.nightRatio}%`,
              sub: `Noche · Pico ${String(aggregate.peakHour).padStart(2, '0')}:00 h`,
              pct: Math.min(100, aggregate.nightRatio),
              color: c4,
            },
          ].map((m, i) => {
            const circ = 2 * Math.PI * 26;
            const offset = circ * (1 - Math.max(6, m.pct) / 100);
            return (
              <motion.div
                key={`${period}-${m.kicker}`}
                className="am-v2-ring-tile"
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.06, duration: 0.34 }}
              >
                <div className="am-v2-ring-mini-wrap">
                  <svg viewBox="0 0 64 64">
                    <circle cx="32" cy="32" r="26" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="5.5" />
                    <motion.circle
                      cx="32"
                      cy="32"
                      r="26"
                      fill="none"
                      stroke={m.color}
                      strokeWidth="5.5"
                      strokeLinecap="round"
                      strokeDasharray={circ}
                      initial={{ strokeDashoffset: circ }}
                      animate={{ strokeDashoffset: offset }}
                      transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1], delay: i * 0.06 }}
                      transform="rotate(-90 32 32)"
                    />
                  </svg>
                  <span className="am-v2-ring-pct">{m.pct}%</span>
                </div>
                <div className="am-v2-ring-info">
                  <small>{m.kicker}</small>
                  <strong>{m.val}</strong>
                  <small>{m.sub}</small>
                </div>
              </motion.div>
            );
          })}
        </div>
      </section>

      {/* ── 5. TOP ARTISTS (SPOTLIGHT #1 + RANKED LIST) ── */}
      <section>
        <div className="am-section-head">
          <h2>Artistas principales</h2>
          <span>{aggregate.artists.length} artistas</span>
        </div>
        {aggregate.artists.length === 0 ? (
          <p style={{ color: 'rgba(255,255,255,0.56)' }}>Sin escuchas registradas en {periodLabel}.</p>
        ) : (
          <div className="am-spotlight-grid">
            {topArtist && (
              <Link to={`/artist/${encodeURIComponent(topArtist.name)}`} className="am-spotlight-card">
                <div className="am-spotlight-cover">
                  <CoverImage pathOrUrl={topArtist.coverRef} alt={topArtist.name} />
                </div>
                <div>
                  <span className="am-spotlight-rank" style={{ color: c1 }}>#1 ARTISTA DEL PERIODO</span>
                  <h3 className="am-spotlight-title">{topArtist.name}</h3>
                  <span className="am-spotlight-meta">
                    {Math.round(topArtist.ms / 60000).toLocaleString()} minutos · {topArtist.plays} reproducciones · {topArtist.uniqueTracks} temas
                  </span>
                  {topArtist.firstListenAt && (
                    <span className="am-spotlight-meta" style={{ display: 'block', marginTop: 6, color: 'rgba(255,255,255,0.78)' }}>
                      Primera escucha: {formatFirstListenDate(topArtist.firstListenAt)}
                      {topArtist.firstTrack ? ` · «${topArtist.firstTrack}»` : ''}
                    </span>
                  )}
                </div>
              </Link>
            )}

            <div className="am-rank-list">
              {aggregate.artists.slice(1, 9).map((art, i) => (
                <Link key={art.name} to={`/artist/${encodeURIComponent(art.name)}`} className="am-rank-row">
                  <span className="am-rank-num">{i + 2}</span>
                  <div className="am-rank-thumb">
                    <CoverImage pathOrUrl={art.coverRef} alt={art.name} />
                  </div>
                  <div className="am-rank-info">
                    <strong>{art.name}</strong>
                    <small>
                      {art.uniqueTracks} canciones · {art.plays} plays
                      {art.firstListenAt ? ` · 1ª escucha: ${formatFirstListenDate(art.firstListenAt)}` : ''}
                    </small>
                  </div>
                  <span className="am-rank-stat">{Math.round(art.ms / 60000)} min</span>
                </Link>
              ))}
              {aggregate.artists.length <= 1 && (
                <p style={{ padding: '16px 10px', color: 'rgba(255,255,255,0.48)', fontSize: 13 }}>
                  Sigue escuchando más artistas para completar tu ranking de {periodLabel}.
                </p>
              )}
            </div>
          </div>
        )}
      </section>

      {/* ── 6. TOP SONGS (SPOTLIGHT #1 + INTERACTIVE RANKED LIST) ── */}
      <section>
        <div className="am-section-head">
          <h2>Canciones principales</h2>
          <span>{aggregate.tracks.length} pistas · selecciona para playlist manual</span>
        </div>
        {aggregate.tracks.length === 0 ? (
          <p style={{ color: 'rgba(255,255,255,0.56)' }}>Todavía no hay pistas en este periodo.</p>
        ) : (
          <div className="am-spotlight-grid">
            {topTrack && (
              <div className="am-spotlight-card">
                <div className="am-spotlight-cover">
                  <CoverImage pathOrUrl={topTrack.coverRef} alt={topTrack.title} />
                </div>
                <div>
                  <span className="am-spotlight-rank" style={{ color: c2 }}>#1 CANCIÓN MÁS SONADA</span>
                  <h3 className="am-spotlight-title">{topTrack.title}</h3>
                  <span className="am-spotlight-meta">
                    {topTrack.artist} · {topTrack.plays} reproducciones · {formatTime(topTrack.ms)}
                  </span>
                  <div style={{ marginTop: 14 }}>
                    <button
                      type="button"
                      className="am-pill-btn is-primary"
                      onClick={() => handlePlayReplayTrack(topTrack, aggregate.tracks)}
                    >
                      <LuPlay size={13} />
                      <span>Reproducir</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="am-rank-list">
              {aggregate.tracks.slice(0, 15).map((t, idx) => {
                const checked = Boolean(manualSelection[t.key]);
                const asTrack = convertToTrack(t);
                return (
                  <div key={t.key} className="am-rank-row">
                    <input
                      type="checkbox"
                      aria-label={`Seleccionar ${t.title} para playlist`}
                      checked={checked}
                      onChange={() => setManualSelection((m) => ({ ...m, [t.key]: !m[t.key] }))}
                      style={{ width: 15, height: 15, padding: 0, accentColor: c1, flexShrink: 0 }}
                    />
                    <span className="am-rank-num">{idx + 1}</span>
                    <div className="am-rank-thumb">
                      <CoverImage pathOrUrl={t.coverRef} alt={t.title} />
                    </div>
                    <div className="am-rank-info">
                      <strong>{t.title}</strong>
                      <small>
                        <Link to={`/artist/${encodeURIComponent(t.artist)}`} style={{ color: 'inherit', textDecoration: 'none' }}>
                          {t.artist}
                        </Link>
                        {t.album ? ` · ${t.album}` : ''}
                      </small>
                    </div>
                    <span className="am-rank-stat">{t.plays}×</span>
                    <button
                      type="button"
                      className="am-row-icon-btn"
                      title="Reproducir ahora"
                      onClick={() => handlePlayReplayTrack(t, aggregate.tracks)}
                    >
                      <LuPlay size={13} />
                    </button>
                    {playlists[0] && (
                      <button
                        type="button"
                        className="am-row-icon-btn"
                        title={`Añadir rápido a ${playlists[0].name}`}
                        onClick={() => {
                          addTrackToPlaylist(playlists[0].id, asTrack);
                          notify(`«${t.title}» añadida a ${playlists[0].name}`);
                        }}
                      >
                        <LuListMusic size={13} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* ── 7. TOP ALBUMS ── */}
      <section>
        <div className="am-section-head">
          <h2>Álbumes principales</h2>
          <span>{aggregate.albums.length} discos</span>
        </div>
        {aggregate.albums.length === 0 ? (
          <p style={{ color: 'rgba(255,255,255,0.56)' }}>Aún no hay álbumes detectados en este periodo.</p>
        ) : (
          <div className="am-albums-grid">
            {aggregate.albums.slice(0, 8).map((alb, i) => (
              <button
                key={`${alb.title}-${alb.artist}-${i}`}
                type="button"
                className="am-album-card"
                onClick={() => {
                  const first = alb.tracks[0];
                  if (first) handlePlayReplayTrack(first, alb.tracks);
                  else navigate(`/artist/${encodeURIComponent(alb.artist)}`);
                }}
              >
                <div className="am-album-cover">
                  <CoverImage pathOrUrl={alb.coverRef} alt={alb.title} />
                  <span className="am-album-rank">#{i + 1}</span>
                </div>
                <div className="am-rank-info">
                  <strong>{alb.title}</strong>
                  <small>{alb.artist} · {Math.round(alb.ms / 60000)} min</small>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* ── 8. TU PLAYLIST DE REPLAY ── */}
      <section>
        <div className="am-section-head">
          <h2>Tu playlist de Replay</h2>
          <Link to="/playlists" style={{ color: c1, fontWeight: 600, textDecoration: 'none', fontSize: 13 }}>
            Ver tus Playlists ({playlists.length}) →
          </Link>
        </div>

        <div className="am-playlist-card">
          <div className="am-playlist-mosaic">
            {[0, 1, 2, 3].map((slot) => {
              const tr = aggregate.tracks[slot];
              return (
                <div key={slot} style={{ width: '100%', height: '100%', overflow: 'hidden' }}>
                  {tr ? (
                    <CoverImage pathOrUrl={tr.coverRef} alt={tr.title} />
                  ) : (
                    <div style={{ width: '100%', height: '100%', background: activeColors[slot % activeColors.length] || c1, opacity: 0.4 }} />
                  )}
                </div>
              );
            })}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <strong style={{ fontSize: 20, color: '#ffffff', display: 'block', letterSpacing: '-0.02em' }}>
                {period === 'year' ? `Replay ${year}` : `Replay · ${MONTH_FULL[period]} ${year}`}
              </strong>
              <p style={{ margin: '4px 0 0', fontSize: 13, color: 'rgba(255,255,255,0.6)' }}>
                Guarda tus mayores escuchas como playlist permanente o crea una selección manual que se actualiza sola.
              </p>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
              <input
                className="am-playlist-input"
                value={customPlaylistName}
                onChange={(e) => setCustomPlaylistName(e.target.value)}
                placeholder={
                  period === 'year'
                    ? `Nombre (ej. Replay ${year})`
                    : `Nombre (ej. Replay ${MONTH_FULL[period]})`
                }
              />
              <label className="playlists-auto-checkbox" style={{ background: 'transparent', border: 'none', padding: '4px 6px' }}>
                <input
                  type="checkbox"
                  checked={autoAppendOnListen}
                  onChange={(e) => setAutoAppendOnListen(e.target.checked)}
                />
                <LuZap size={13} style={{ color: c1 }} />
                <span>Auto-actualizar al escuchar</span>
              </label>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <button
                type="button"
                className="am-pill-btn is-primary"
                disabled={aggregate.tracks.length === 0}
                onClick={handleCreateAutoReplayPlaylist}
              >
                <LuSparkles size={13} />
                <span>Crear automática (Top {Math.min(25, aggregate.tracks.length)})</span>
              </button>
              <button
                type="button"
                className="am-pill-btn"
                disabled={Object.values(manualSelection).filter(Boolean).length === 0}
                onClick={handleCreateManualReplayPlaylist}
              >
                <LuPlus size={13} />
                <span>Crear manual ({Object.values(manualSelection).filter(Boolean).length} elegidas)</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ── 9. CADENCE, GENRES & CHROMATIC DNA ── */}
      <section className="am-insights-grid">
        <div className="am-insight-card">
          <div className="am-section-head" style={{ marginBottom: 0 }}>
            <h2 style={{ fontSize: 20 }}>Cadencia de escucha</h2>
            <span>{period === 'year' ? '12 meses' : `${aggregate.buckets.length} días`}</span>
          </div>
          <div className="archive-chart" style={{ margin: '12px 0 18px' }}>
            {aggregate.buckets.map((val, idx) => (
              <div key={idx} title={`${period === 'year' ? MONTH_SHORT[idx] : `Día ${idx + 1}`}: ${Math.round(val / 60000)} min`}>
                <span
                  style={{
                    height: `${Math.max(4, Math.round((val / maxBucket) * 100))}%`,
                    background: `linear-gradient(180deg, ${activeColors[idx % activeColors.length] || c1}, ${hexToRgba(c2, 0.35)})`,
                  }}
                />
                {(period === 'year' || idx % 5 === 0) && (
                  <small>{period === 'year' ? MONTH_SHORT[idx] : idx + 1}</small>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="am-insight-card">
          <div className="am-section-head" style={{ marginBottom: 0 }}>
            <h2 style={{ fontSize: 20 }}>Géneros &amp; Paleta</h2>
            <span>{activeColors.length} colores</span>
          </div>
          {aggregate.genres.length > 0 && (
            <div className="archive-genres">
              {aggregate.genres.map((g, i) => (
                <div key={g.name}>
                  <strong style={{ fontSize: 13 }}>{g.name}</strong>
                  <span style={{ fontSize: 12, color: activeColors[i % activeColors.length] || c1 }}>{g.pct}%</span>
                  <meter value={g.pct} max={100} style={{ accentColor: activeColors[i % activeColors.length] || c1 }} />
                </div>
              ))}
            </div>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
            {activeColors.map((hex, i) => (
              <span
                key={`${hex}-${i}`}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '5px 10px',
                  borderRadius: 999,
                  background: 'rgba(255,255,255,0.06)',
                  fontSize: 10.5,
                  color: 'rgba(255,255,255,0.82)',
                }}
              >
                <i style={{ width: 9, height: 9, borderRadius: 99, background: hex, display: 'inline-block' }} />
                {period === 'year' ? `${MONTH_SHORT[i % 12]} ` : ''}
                {hex.toUpperCase()}
              </span>
            ))}
          </div>
        </div>
      </section>

      <PulseReplaySection year={year} />
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

export function Replay(props: Props) {
  return <ReplayOwnerView {...props} />;
}

export default Replay;
