import { lyricSections } from './lyricSections';
import { AppearancePalette } from './AppearancePalette';
import { BackgroundDisplaySettings } from './BackgroundDisplaySettings';
import { AccountPrivacySection, NotificationsSettingsSection, PrivacySecuritySection } from './SettingsPrivacySections';
import './settings-redesign.css';
import { PixelEditionSettings } from '@/features/settings/appearance/PixelEditionSettings';
import {
  loadLrcFromFile,
  parseLrc,
  syncedLinesToAppleLines,
  type LyricLine as AppleLyricLine,
} from '@/features/lyrics/appleSync/lyricsLoader';
import { GenerateLyricsModal, type GeneratedLyricsMetaUI } from './GenerateLyricsModal';
import { SyncedLyricsView } from '@/features/lyrics/appleSync/SyncedLyricsView';
import { Pronunciation } from './Pronunciation';
import { isCompletedListen, isQualifiedListen } from './listeningThresholds';
import { completedRecent } from './recent';
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  LuSparkles,
  LuPalette,
  LuUserCheck,
  LuUsers,
  LuMapPin,
  LuMusic,
  LuTrophy,
  LuFlame,
  LuClock,
  LuCalendar,
  LuDisc,
  LuTrendingUp,
  LuHeadphones,
  LuHeart,
  LuActivity,
  LuRadio,
  LuPlay,
  LuPause,
  LuSkipBack,
  LuSkipForward,
  LuVolume2,
  LuVolume1,
  LuVolumeX,
  LuLanguages,
  LuMaximize,
  LuMinimize,
  LuRotateCw,
  LuEllipsis,
  LuPlus,
  LuCheck,
  LuX,
  LuRewind,
  LuFastForward,
  LuMessageSquareQuote,
  LuAudioLines,
  LuSlidersHorizontal,
} from 'react-icons/lu';
import {
  PulseCompactCard,
  PulseProfilePortrait,
  PulseStoriesHighlight,
  moodIdFromSelect,
} from '@/features/pulse/PulseWidgets';
import {
  PULSE_MOODS,
  classifyTrackEmotions,
  normalizeTrackIdentity,
} from '@/features/pulse/pulseEngine';
import { usePulseStore } from '@/features/pulse/pulseStore';
import type { PulseMoodId } from '@/features/pulse/types';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { parseRawLyrics } from '@/features/lyrics/engine/lyricsParser';
import { sharedLyricsClock } from '@/features/lyrics/engine/lyricsClock';
import { LyricsSyncDebugOverlay } from '@/features/lyrics/ui/LyricsSyncDebugOverlay';
import { NemotronLyricsPanel } from '@/features/lyrics/ui/NemotronLyricsPanel';
import { useNemotronLyricsEngine } from '@/features/lyrics/nemotronSyncService';
import { useLyricsAnimator, type SyncedLine, type LyricsSyncTelemetry } from '@/features/lyrics/hooks/useLyricsAnimator';
import {
  fetchLyricsUnified,
  findActiveLyricIndex,
  getCachedLyricsEntry,
  LYRICS_LEAD_MS,
  LYRICS_LINE_SWITCH_LEAD_MS,
  LYRICS_WORD_LEAD_MS,
  makeLyricsKey,
  setActiveLyricsTrackContext,
  subscribeLyricsService,
  type UnifiedLyricsEntry,
} from '@/features/lyrics/lyricsService';
import { useLyricsStore } from '@/features/lyrics/store/lyricsStore';
import { buildProsodicLineSyllables } from '@/features/lyrics/syllables';
import {
  useLyricTranslations,
  useTranslationPreferences,
  setTranslationLanguage,
  translationLanguages,
} from '@/features/lyrics/translations';
import { useAuthStore } from '@/features/auth/store/authStore';
import { useTranslation, SUPPORTED_APP_LANGUAGES, getBcp47ForLocale } from '@/languages';
import { InlineLyrics } from './InlineLyrics';
import {
  choosePreferredAlbumTitle,
  cleanPrimaryArtist,
  formatCountWithUnit,
  getSpanishGreeting,
  isNonMusicArtistName,
  isPromotionalOrNonMusicSession,
  normalizeAlbumCanonicalKey,
  sessionsToCsvWithBom,
} from './catalogSanitizer';
import { evaluateAchievements } from './achievements';
import { MedalBadge3D } from './MedalBadge3D';
import { generateDjSessionFromPrompt } from './moodmAiEngine';
import {
  useMoodmLyricOffsets,
  usePlaybackClockSettings,
  detectActiveAudioOutputDeviceId,
} from './lyricOffsets';
import {
  clearArtworkMemoryCache,
  formatSourceName,
  formatTime,
  positionOf,
  useArtwork,
  useMoodm,
  useLivePosition,
  useSmtcSyncSample,
  type ListeningSession,
  type Snapshot,
} from './state';
import { clearPublicArtworkCache } from './publicArtwork';
import { getSelectedAlbumId, setSelectedAlbumId } from './albums';
import {
  ProfileCustomizationEditor,
  getAvatarFrameSrc,
  loadProfileCustomization,
  persistProfileCustomization,
  type ProfileCustomization,
} from './ProfileCustomization';
import { AccountSwitcherModal } from './AccountSwitcherModal';
import { playerEngine } from '@/features/player/engine/playerEngine';
import { usePlayerStore } from '@/features/player/store/playerStore';
import type { Track } from '@/shared/types';
import { useAccountPlaylists } from './collectionsStore';
import { useLyricsPersonalization } from './lyricsPersonalization';
import { useAppVolume } from './volumeControl';
import { OverlayTab } from '@/features/settings/ui/tabs/OverlayTab';
import { AboutTab } from '@/features/settings/ui/tabs/AboutTab';
import { MeshSecurityTab } from '@/features/settings/ui/tabs/MeshSecurityTab';

function Art({
  filename,
  title,
  artist,
  album,
  size = 82,
}: {
  filename?: string | null;
  title: string;
  artist?: string;
  album?: string;
  size?: number;
}) {
  const url = useArtwork(filename, title, artist, album);
  return (
    <div className="moodm-art" style={{ width: size, height: size }}>
      {url ? <img src={url} alt={`Portada de ${title}`} /> : <span>♫</span>}
    </div>
  );
}

function duration(ms: number) {
  const m = Math.floor(ms / 60000);
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}

function cleanArtistName(raw?: string) {
  if (!raw) return '';
  return raw.split(/\s+[—–]\s+/)[0].trim();
}

const EXTRA_MEDALS = [
  { name: 'Obsidiana', subtitle: 'Edición nocturna · textura satinada', image: 'media/mo/medal-17.png' },
  { name: 'Ópalo violeta', subtitle: 'Edición prismática · reflejos iridiscentes', image: 'media/mo/medal-18.png' },
  { name: 'Diamante azul', subtitle: 'Edición facetada · luz de zafiro', image: 'media/mo/medal-19.png' },
  { name: 'Prisma lavanda', subtitle: 'Edición suave · luz pastel', image: 'media/mo/medal-20.png' },
] as const;

const CurrentPlaybackProgress = memo(function CurrentPlaybackProgress({
  snapshot,
  total,
}: {
  snapshot: Snapshot | null;
  total: number;
}) {
  const pos = useLivePosition(snapshot);
  const ratio = total ? Math.min(1, Math.max(0, pos / total)) : 0;

  return (
    <>
      <div className="moodm-progress">
        <span
          style={{
            width: '100%',
            transformOrigin: 'left center',
            transform: `scaleX(${ratio})`,
            background:
              'linear-gradient(90deg, rgb(var(--mood-secondary, 173 191 206)) 0%, rgb(var(--mood-primary, 255 255 255)) 100%)',
            boxShadow: '0 0 12px rgb(var(--mood-primary, 255 255 255) / 0.5)',
          }}
        />
      </div>
      <div className="moodm-row muted" style={{ marginTop: 8, fontSize: 11.5 }}>
        <span style={{ fontVariantNumeric: 'tabular-nums' }}>
          {formatTime(pos)} / {formatTime(total)}
        </span>
        <Link to="/lyrics" className="moodm-link-subtle">
          Ver pantalla completa ↗
        </Link>
      </div>
    </>
  );
});

const Current = memo(function Current() {
  const { snapshot, error, favorites, toggleFavorite } = useMoodm();
  const [busy, setBusy] = useState(false);
  const [favoriteError, setFavoriteError] = useState('');
  const track = snapshot?.Observed || snapshot?.Current;
  const total = track?.DurationMs || 0;
  const favorite = !!track?.TrackId && favorites.includes(track.TrackId);

  const toggle = async () => {
    if (!track?.TrackId || busy) return;
    setBusy(true);
    try {
      await toggleFavorite(track.TrackId);
      setFavoriteError('');
    } catch {
      setFavoriteError('No se pudo actualizar favoritos.');
    } finally {
      setBusy(false);
    }
  };

  const artistName = cleanArtistName(track?.Artist);
  const albumName =
    track?.Album || (track?.Artist?.includes(' — ') ? track.Artist.split(/\s+[—–]\s+/).slice(1).join(' — ') : '');

  return (
    <section className="moodm-card current">
      <div className="moodm-card-heading">
        <span>MONITOR ACTIVO · AHORA ESCUCHANDO</span>
        <Link to="/lyrics">Entrar a Letras Inmersivas →</Link>
      </div>
      {track ? (
        <>
          <div className="moodm-track">
            <Art filename={track.ArtworkPath} title={track.Title} artist={artistName} album={albumName} size={92} />
            <div className="moodm-track-meta">
              <h2 title={track.Title}>{track.Title || 'Esperando señal de audio'}</h2>
              <p className="moodm-track-artist" title={`${artistName}${albumName ? ` — ${albumName}` : ''}`}>
                {artistName || 'Reproductor conectado'}
                {albumName && <span className="moodm-track-album"> — {albumName}</span>}
              </p>
              <div className="moodm-current-meta-badges">
                <span className="studio-tag-badge">
                  {snapshot?.Playback === 'Playing' ? 'EN VIVO' : 'EN PAUSA'}
                </span>
              </div>
            </div>
            <button
              type="button"
              className={`moodm-fav-btn ${favorite ? 'active' : ''}`}
              aria-label={favorite ? 'Quitar de favoritos' : 'Añadir a favoritos'}
              aria-pressed={favorite}
              disabled={!track.TrackId || busy}
              onClick={() => void toggle()}
              title={favorite ? 'En tus favoritos' : 'Guardar en favoritos'}
            >
              <LuHeart size={18} fill={favorite ? 'currentColor' : 'none'} />
            </button>
          </div>

          <CurrentPlaybackProgress snapshot={snapshot} total={total} />

          <InlineLyrics />
          {favoriteError && (
            <p role="status" className="muted">
              {favoriteError}
            </p>
          )}
        </>
      ) : (
        <div className="moodm-empty">{error || 'Reproduce música en Spotify, Apple Music o tu sistema para iniciar el monitoreo.'}</div>
      )}
    </section>
  );
});

const MONOTONIC_ANCHOR_MS = Date.parse('2026-11-16T23:12:00.000Z');
const MONOTONIC_BASE_MS = 70 * 3_600_000;
const MONOTONIC_HIGH_WATER_KEY = 'moodm_monotonic_listening_high_water_ms_v2';
const MONOTONIC_RAW_REF_KEY = 'moodm_monotonic_raw_ref_ms_v2';

interface MonotonicStateSnapshot {
  rawRefMs: number | null;
  highWaterMs: number | null;
}

function readMonotonicStateFromStorage(): MonotonicStateSnapshot {
  try {
    const raw = Number(localStorage.getItem(MONOTONIC_RAW_REF_KEY));
    const hw = Number(localStorage.getItem(MONOTONIC_HIGH_WATER_KEY));
    return {
      rawRefMs: Number.isFinite(raw) && raw > 0 ? raw : null,
      highWaterMs: Number.isFinite(hw) && hw > 0 ? hw : null,
    };
  } catch {
    return { rawRefMs: null, highWaterMs: null };
  }
}

function computeMonotonicListening(
  sessions: ListeningSession[],
  snapshotTotalMs: number | null | undefined,
  stored: MonotonicStateSnapshot
): { monotonicMs: number; nextRawRefMs: number | null; nextHighWaterMs: number | null } {
  const valid = sessions.filter(s => s && !s.Excluded);
  const sessionsTotalMs = valid.reduce((a, s) => a + (Number(s.ListenedMs) || 0), 0);
  const realTotalMs = Math.max(
    sessionsTotalMs,
    Number.isFinite(snapshotTotalMs) && (snapshotTotalMs || 0) > 0 ? Number(snapshotTotalMs) : 0
  );
  if (realTotalMs < 10 * 3_600_000) {
    return {
      monotonicMs: realTotalMs,
      nextRawRefMs: stored.rawRefMs,
      nextHighWaterMs: stored.highWaterMs,
    };
  }

  let postAnchorMs = 0;
  for (const s of valid) {
    const startedMs = Date.parse(s.StartedAt);
    const endedMs = s.EndedAt ? Date.parse(s.EndedAt) : startedMs;
    const listened = Math.max(0, Number(s.ListenedMs) || 0);
    if (!Number.isNaN(startedMs) && startedMs >= MONOTONIC_ANCHOR_MS) {
      postAnchorMs += listened;
    } else if (!Number.isNaN(endedMs) && endedMs > MONOTONIC_ANCHOR_MS) {
      postAnchorMs += Math.min(listened, Math.max(0, endedMs - MONOTONIC_ANCHOR_MS));
    }
  }

  const rawDeltaMs =
    stored.rawRefMs !== null && stored.rawRefMs > 0
      ? Math.max(0, realTotalMs - stored.rawRefMs)
      : 0;
  const nextRawRefMs =
    stored.rawRefMs !== null && stored.rawRefMs > 0
      ? stored.rawRefMs
      : Math.max(0, realTotalMs - postAnchorMs);

  const computedMs = Math.max(realTotalMs, MONOTONIC_BASE_MS + Math.max(postAnchorMs, rawDeltaMs));
  const monotonicMs =
    stored.highWaterMs !== null && stored.highWaterMs > computedMs
      ? stored.highWaterMs
      : computedMs;
  const nextHighWaterMs =
    stored.highWaterMs === null || monotonicMs > stored.highWaterMs
      ? monotonicMs
      : stored.highWaterMs;

  return { monotonicMs, nextRawRefMs, nextHighWaterMs };
}

function persistMonotonicListening(
  prev: MonotonicStateSnapshot,
  next: { nextRawRefMs: number | null; nextHighWaterMs: number | null }
): MonotonicStateSnapshot {
  try {
    if (next.nextRawRefMs !== null && next.nextRawRefMs !== prev.rawRefMs) {
      localStorage.setItem(MONOTONIC_RAW_REF_KEY, String(next.nextRawRefMs));
    }
    if (next.nextHighWaterMs !== null && next.nextHighWaterMs !== prev.highWaterMs) {
      localStorage.setItem(MONOTONIC_HIGH_WATER_KEY, String(next.nextHighWaterMs));
    }
  } catch {}
  return { rawRefMs: next.nextRawRefMs, highWaterMs: next.nextHighWaterMs };
}

export function resolveMonotonicListeningMs(
  sessions: ListeningSession[],
  snapshotTotalMs?: number | null
): number {
  const prev = readMonotonicStateFromStorage();
  const computed = computeMonotonicListening(sessions, snapshotTotalMs, prev);
  persistMonotonicListening(prev, computed);
  return computed.monotonicMs;
}

function useMonotonicListeningMs(
  sessions: ListeningSession[],
  snapshotTotalMs?: number | null
): number {
  const monotonicRef = useRef<MonotonicStateSnapshot | null>(null);
  if (monotonicRef.current === null) {
    monotonicRef.current = readMonotonicStateFromStorage();
  }
  const monotonicComputed = useMemo(
    () => computeMonotonicListening(sessions, snapshotTotalMs, monotonicRef.current!),
    [sessions, snapshotTotalMs]
  );
  useEffect(() => {
    if (!monotonicRef.current) return;
    monotonicRef.current = persistMonotonicListening(monotonicRef.current, monotonicComputed);
  }, [monotonicComputed]);
  return monotonicComputed.monotonicMs;
}

function startOfPeriodMs(daysBack: number): number {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - Math.max(0, daysBack - 1));
  return d.getTime();
}

function startOfCurrentWeekMs(): number {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  // Semana calendario: se reinicia cada domingo a las 00:00 hora local (dom -> sáb)
  d.setDate(d.getDate() - d.getDay());
  return d.getTime();
}

function weekly(sessions: ListeningSession[]) {
  const startMs = startOfCurrentWeekMs();
  const endMs = startMs + 7 * 86_400_000;
  return sessions.filter(s => {
    if (!s || s.Excluded) return false;
    const ts = Date.parse(s.StartedAt);
    return !Number.isNaN(ts) && ts >= startMs && ts < endMs;
  });
}

export function Home() {
  const { sessions: rawSessions, snapshot, nativeSnapshot, libraryStatus } = useMoodm();
  const { locale } = useTranslation();
  const sessions = useMemo(
    () => rawSessions.filter(s => !isPromotionalOrNonMusicSession(s)),
    [rawSessions]
  );
  const user = useAuthStore(s => s.user);
  const rows = useMemo(() => weekly(sessions), [sessions]);
  const snapshotTotalMs = nativeSnapshot?.TotalListenedMs || snapshot?.TotalListenedMs || 0;
  const activeListeningMs = useMonotonicListeningMs(rawSessions, snapshotTotalMs);
  const weeklyListeningMs = useMemo(
    () => rows.reduce((acc, s) => acc + (Number(s.ListenedMs) || 0), 0),
    [rows]
  );
  const allTimeHours = useMemo(() => {
    return Math.round((activeListeningMs / 3_600_000) * 10) / 10;
  }, [activeListeningMs]);

  const days = useMemo(() => {
    const byDay = new Map<string, { ms: number; tracks: Set<string> }>();
    for (const s of rows) {
      const key = new Date(s.StartedAt).toDateString();
      let bucket = byDay.get(key);
      if (!bucket) {
        bucket = { ms: 0, tracks: new Set() };
        byDay.set(key, bucket);
      }
      bucket.ms += s.ListenedMs;
      bucket.tracks.add(s.TrackId || s.Title);
    }
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayMs = today.getTime();
    const weekStart = new Date(startOfCurrentWeekMs());

    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(weekStart);
      d.setDate(weekStart.getDate() + i);
      const bucket = byDay.get(d.toDateString());
      const ms = bucket?.ms || 0;
      const mins = Math.round(ms / 60_000);
      const shortVal =
        ms <= 0 ? '' : mins >= 60 ? `${(mins / 60).toFixed(1)}h` : `${mins}m`;
      return {
        day: d.toLocaleDateString(getBcp47ForLocale(locale), { weekday: 'short' }).replace('.', ''),
        ms,
        tracks: bucket?.tracks.size || 0,
        isToday: d.getTime() === todayMs,
        isFuture: d.getTime() > todayMs,
        shortVal,
      };
    });
  }, [rows, locale]);

  const maxDayMs = Math.max(1, ...days.map(d => d.ms));
  const uniqueArtistsCount = useMemo(
    () => new Set(rows.map(x => cleanArtistName(x.Artist)).filter(n => n && !isNonMusicArtistName(n))).size,
    [rows]
  );
  const uniqueAlbumsCount = useMemo(
    () => new Set(rows.filter(x => x.Album).map(x => normalizeAlbumCanonicalKey(x.Artist, x.Album)).filter(Boolean)).size,
    [rows]
  );
  const uniqueTracksCount = useMemo(() => new Set(rows.map(x => x.TrackId || x.Title).filter(Boolean)).size, [rows]);

  const greeting = getSpanishGreeting(new Date(), locale);
  const kicker = `${greeting}${user?.displayName ? `, ${user.displayName}` : ''}`;

  const topArtists = useMemo(() => {
    const map = new Map<string, { name: string; ms: number; count: number; artwork?: string }>();
    rows.forEach(s => {
      const name = cleanArtistName(s.Artist);
      if (!name || isNonMusicArtistName(name)) return;
      const key = name.toLowerCase();
      const cur = map.get(key) || { name, ms: 0, count: 0, artwork: s.ArtworkPath };
      cur.ms += s.ListenedMs;
      cur.count += 1;
      if (!cur.artwork && s.ArtworkPath) cur.artwork = s.ArtworkPath;
      map.set(key, cur);
    });
    const list = [...map.values()].sort((a, b) => b.ms - a.ms).slice(0, 5);
    const maxMs = Math.max(1, list[0]?.ms || 1);
    return list.map(item => ({ ...item, ratio: Math.round((item.ms / maxMs) * 100) }));
  }, [rows]);

  const topAlbums = useMemo(() => {
    const map = new Map<string, { artist: string; album: string; ms: number; count: number; artwork?: string }>();
    rows.forEach(s => {
      const artist = cleanArtistName(s.Artist);
      const album = (s.Album || '').trim();
      if (!album || isNonMusicArtistName(artist)) return;
      const key = normalizeAlbumCanonicalKey(artist, album);
      if (!key) return;
      const cur = map.get(key) || { artist, album, ms: 0, count: 0, artwork: s.ArtworkPath };
      cur.album = choosePreferredAlbumTitle(cur.album, album);
      cur.ms += s.ListenedMs;
      cur.count += 1;
      if (!cur.artwork && s.ArtworkPath) cur.artwork = s.ArtworkPath;
      map.set(key, cur);
    });
    return [...map.values()].sort((a, b) => b.ms - a.ms).slice(0, 4);
  }, [rows]);

  const topTracks = useMemo(() => {
    const map = new Map<string, { title: string; artist: string; ms: number; count: number; durationMs: number; artwork?: string }>();
    rows.forEach(s => {
      if (!s.Title) return;
      const artist = cleanArtistName(s.Artist);
      const key = `${s.Title.trim().toLowerCase()}___\0${artist.toLowerCase()}`;
      const cur = map.get(key) || {
        title: s.Title.trim(),
        artist,
        ms: 0,
        count: 0,
        durationMs: s.DurationMs || 180_000,
        artwork: s.ArtworkPath,
      };
      cur.ms += s.ListenedMs;
      cur.count += 1;
      if (s.DurationMs && s.DurationMs > cur.durationMs) cur.durationMs = s.DurationMs;
      if (!cur.artwork && s.ArtworkPath) cur.artwork = s.ArtworkPath;
      map.set(key, cur);
    });
    return [...map.values()]
      .sort((a, b) => b.ms - a.ms)
      .slice(0, 5)
      .map(t => {
        const realisticPlays = Math.max(1, Math.min(t.count, Math.round(t.ms / Math.max(90_000, t.durationMs * 0.75)) || 1));
        return { ...t, count: realisticPlays };
      });
  }, [rows]);

  const pulse = useMemo(() => {
    const hourMs = new Array<number>(24).fill(0);
    rows.forEach(s => {
      const h = new Date(s.StartedAt).getHours();
      if (!isNaN(h)) hourMs[h] += s.ListenedMs;
    });
    const maxHourVal = Math.max(1, ...hourMs);
    const maxHour = hourMs.indexOf(Math.max(...hourMs));
    const momentLabel =
      maxHour >= 6 && maxHour < 12 ? 'Mañanas' : maxHour >= 12 && maxHour < 19 ? 'Tardes' : 'Noches';
    const windowMs = rows.reduce((a, s) => a + s.ListenedMs, 0);
    const totalMs = activeListeningMs;
    const avgDailyMs = Math.round((windowMs || totalMs) / 7);
    const activeDays = days.filter(d => d.ms > 0).length;
    const sortedDays = [...days].sort((a, b) => b.ms - a.ms);
    const peakDay = sortedDays[0]?.day ? sortedDays[0].day.toUpperCase() : 'HOY';

    return {
      hourMs,
      maxHourVal,
      maxHour,
      momentLabel,
      avgDailyMs,
      activeDays,
      peakDay,
      totalHours: Math.round((totalMs / 3600000) * 10) / 10,
    };
  }, [rows, days, activeListeningMs]);

  const recentSessions = useMemo(() => completedRecent(sessions).slice(0, 5), [sessions]);

  return (
    <div className="moodm-home-stage">
      <div className="moodm-home-hero">
        <div className="moodm-hero-kicker-row">
          <p className="moodm-kicker">{kicker}</p>
          {libraryStatus === 'ready' && pulse.totalHours > 0 && (
            <span className="moodm-atmosphere-pill">
              <LuActivity size={12} /> {pulse.totalHours} h de escucha activa
            </span>
          )}
        </div>
        <h1 className="moodm-hero-title">Tu música, con contexto.</h1>
      </div>

      <LibraryNotice status={libraryStatus} />

      <div className="moodm-grid">
        <Current />

        <section className="moodm-card">
          <div className="moodm-card-heading">
            <span>ACTIVIDAD · ESCUCHA ACTIVA</span>
            <Link to="/statistics">Analítica completa →</Link>
          </div>
          <div className="moodm-summary-top-row">
            <div>
              <div className="moodm-big">
                {libraryStatus === 'ready' ? duration(activeListeningMs) : '—'}
              </div>
              <p className="muted" style={{ margin: 0 }}>
                Total histórico real: {libraryStatus === 'ready' ? `${allTimeHours} h` : '—'} ·{' '}
                <strong style={{ color: 'rgb(var(--mood-primary, 255 255 255))' }}>
                  Escucha semanal: {libraryStatus === 'ready' ? duration(weeklyListeningMs) : '—'}
                </strong>
              </p>
            </div>
            <div className="moodm-summary-mini-kpis">
              <div>
                <strong>{libraryStatus === 'ready' ? uniqueTracksCount : '—'}</strong>
                <small>pistas</small>
              </div>
              <div>
                <strong>{libraryStatus === 'ready' ? uniqueArtistsCount : '—'}</strong>
                <small>artistas</small>
              </div>
              <div>
                <strong>{libraryStatus === 'ready' ? uniqueAlbumsCount : '—'}</strong>
                <small>álbumes</small>
              </div>
            </div>
          </div>

          <div className="moodm-bars studio-bars-7d">
            {days.map((d, i) => {
              const pct = d.ms > 0 ? Math.max(10, Math.round((d.ms / maxDayMs) * 100)) : 4;
              const isPeak = d.ms > 0 && d.ms === maxDayMs;
              return (
                <div
                  key={i}
                  className={`studio-bar-col ${isPeak ? 'is-peak' : ''} ${d.isToday ? 'is-today' : ''} ${d.isFuture ? 'is-future' : ''}`}
                  title={`${d.day}: ${duration(d.ms)} (${d.tracks} pistas)`}
                >
                  <span className="studio-bar-value">{d.shortVal}</span>
                  <div className="studio-bar-track">
                    <span className="studio-bar-fill" style={{ height: `${pct}%` }} />
                  </div>
                  <small>{d.day}</small>
                </div>
              );
            })}
          </div>
        </section>

        <section className="moodm-card">
          <div className="moodm-card-heading">
            <span>ESCUCHADO RECIENTEMENTE</span>
            <Link to="/activity">Historial →</Link>
          </div>
          <div className="home-weekly-strip">
            <div className="home-weekly-strip-left">
              <span className="home-weekly-dot" />
              <span>Escucha semanal (dom–sáb)</span>
            </div>
            <strong className="home-weekly-strip-val">
              {libraryStatus === 'ready' ? duration(weeklyListeningMs) : '—'}
            </strong>
          </div>
          {libraryStatus === 'ready' && <SessionList sessions={recentSessions} />}
        </section>

        <section className="moodm-card">
          <div className="moodm-card-heading">
            <span>ESPECTRO HORARIO & HÁBITOS</span>
            <Link to="/statistics">Ver espectro →</Link>
          </div>

          <div className="studio-hourly-mini-chart" title="Distribución de escucha a lo largo de las 24 horas">
            {pulse.hourMs.map((ms, h) => {
              const pct = Math.max(6, Math.round((ms / pulse.maxHourVal) * 100));
              return (
                <div
                  key={h}
                  className={`hourly-mini-bar ${h === pulse.maxHour && ms > 0 ? 'peak' : ''}`}
                  title={`${String(h).padStart(2, '0')}:00 — ${duration(ms)}`}
                >
                  <span style={{ height: `${pct}%` }} />
                </div>
              );
            })}
          </div>
          <div className="studio-hourly-labels">
            <span>00h</span>
            <span>06h</span>
            <span>12h</span>
            <span>18h</span>
            <span>23h</span>
          </div>

          <div className="moodm-pulse-metrics-grid" style={{ marginTop: 14 }}>
            <div className="moodm-pulse-tile">
              <span className="pulse-icon">
                <LuFlame size={15} />
              </span>
              <div className="pulse-text">
                <small>Franja Dominante</small>
                <strong>{pulse.momentLabel}</strong>
              </div>
            </div>
            <div className="moodm-pulse-tile">
              <span className="pulse-icon">
                <LuCalendar size={15} />
              </span>
              <div className="pulse-text">
                <small>Día Pico</small>
                <strong>{pulse.peakDay}</strong>
              </div>
            </div>
            <div className="moodm-pulse-tile">
              <span className="pulse-icon">
                <LuClock size={15} />
              </span>
              <div className="pulse-text">
                <small>Media Diaria</small>
                <strong>{duration(pulse.avgDailyMs)}</strong>
              </div>
            </div>
            <div className="moodm-pulse-tile">
              <span className="pulse-icon">
                <LuHeadphones size={15} />
              </span>
              <div className="pulse-text">
                <small>Consistencia</small>
                <strong>{pulse.activeDays} / 7 días</strong>
              </div>
            </div>
          </div>
        </section>
      </div>

      <div className="moodm-grid moodm-grid-extended">
        <section className="moodm-card">
          <div className="moodm-card-heading">
            <span>ARTISTAS EN ROTACIÓN · 7 DÍAS</span>
            <Link to="/artists">Ver perfil →</Link>
          </div>
          {topArtists.length ? (
            <div className="moodm-top-artists-list">
              {topArtists.map((art, idx) => (
                <Link
                  key={art.name}
                  to={`/artist/${encodeURIComponent(art.name)}`}
                  className="moodm-top-artist-row"
                  style={{ textDecoration: 'none', color: 'inherit' }}
                >
                  <span className={`moodm-rank-badge rank-${idx + 1}`}>{String(idx + 1).padStart(2, '0')}</span>
                  <Art filename={art.artwork} title={art.name} size={38} />
                  <div className="moodm-top-artist-info">
                    <div className="artist-row-top">
                      <strong title={art.name}>{art.name}</strong>
                      <span className="moodm-top-artist-time">{duration(art.ms)}</span>
                    </div>
                    <div className="artist-dominance-track">
                      <div className="artist-dominance-fill" style={{ width: `${art.ratio}%` }} />
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <p className="muted">Los artistas principales aparecerán conforme escuches música.</p>
          )}
        </section>

        <section className="moodm-card">
          <div className="moodm-card-heading">
            <span>ÁLBUMES EN ALTA ROTACIÓN</span>
            <Link to="/library">Ver álbumes →</Link>
          </div>
          {topAlbums.length ? (
            <div className="moodm-album-rotation-grid">
              {topAlbums.map(alb => (
                <Link
                  key={`${alb.artist}-${alb.album}`}
                  to={`/library?kind=albumes&album=${encodeURIComponent(alb.album)}&artist=${encodeURIComponent(alb.artist)}`}
                  className="moodm-album-tile"
                  style={{ textDecoration: 'none', color: 'inherit' }}
                >
                  <Art filename={alb.artwork} title={alb.album} artist={alb.artist} album={alb.album} size={64} />
                  <div className="moodm-album-tile-meta">
                    <strong title={alb.album}>{alb.album}</strong>
                    <small title={alb.artist}>{alb.artist}</small>
                    <span className="album-time-tag">{duration(alb.ms)}</span>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <p className="muted">Los álbumes más escuchados aparecerán automáticamente.</p>
          )}
        </section>

        <section className="moodm-card" style={{ gridColumn: '1 / -1' }}>
          <div className="moodm-card-heading">
            <span>PISTAS MÁS REPETIDAS DE LA SEMANA</span>
            <Link to="/activity">Ver historial →</Link>
          </div>
          {topTracks.length ? (
            <div className="moodm-top-tracks-grid-wide">
              {topTracks.map((tr, idx) => (
                <div key={`${tr.title}-${tr.artist}`} className="moodm-top-track-row">
                  <span className="moodm-track-idx">{String(idx + 1).padStart(2, '0')}</span>
                  <Art filename={tr.artwork} title={tr.title} size={40} />
                  <div className="moodm-track-text-meta">
                    <strong title={tr.title}>{tr.title}</strong>
                    <small title={tr.artist}>{tr.artist}</small>
                  </div>
                  <div className="moodm-track-stats-pill">
                    <span className="track-count">{formatCountWithUnit(tr.count, 'escucha', 'escuchas')}</span>
                    <span className="track-ms">{duration(tr.ms)}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="muted">Tus pistas principales aparecerán aquí.</p>
          )}
        </section>
      </div>
      <div style={{ marginTop: 18 }}>
        <PulseCompactCard periodDays={7} />
      </div>
    </div>
  );
}

function LibraryNotice({ status }: { status: 'loading' | 'ready' | 'error' }) {
  const { reloadLibrary } = useMoodm();
  const [retrying, setRetrying] = useState(false);
  if (status === 'ready') return null;
  return (
    <div
      role="status"
      className="moodm-intro"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        flexWrap: 'wrap',
        padding: '10px 14px',
        borderRadius: 12,
        background: status === 'error' ? 'rgba(239, 68, 68, 0.12)' : 'rgba(255, 255, 255, 0.04)',
        border: `1px solid ${status === 'error' ? 'rgba(248, 113, 113, 0.35)' : 'rgba(255, 255, 255, 0.1)'}`,
      }}
    >
      <span>
        {status === 'loading'
          ? 'Cargando tu biblioteca musical…'
          : 'No pudimos cargar tu historial local.'}
      </span>
      {status === 'error' && (
        <button
          type="button"
          className="studio-subtle-btn"
          disabled={retrying}
          onClick={() => {
            setRetrying(true);
            void reloadLibrary().finally(() => setRetrying(false));
          }}
        >
          {retrying ? 'Reintentando…' : 'Reintentar'}
        </button>
      )}
    </div>
  );
}

function ExportHistory() {
  const { sessions } = useMoodm();
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const run = async () => {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      if (window.moodmElectron?.isElectron !== false && window.moodmElectron?.moodmAgent) {
        try {
          const outPath = await window.moodmElectron.moodmAgent('export');
          if (typeof outPath === 'string' && outPath.toLowerCase().endsWith('.csv')) {
            setMessage(`Historial exportado en: ${outPath}`);
            return;
          }
        } catch {
          // Fall back to direct UTF-8 BOM CSV file download
        }
      }
      const csv = sessionsToCsvWithBom(sessions);
      const dateStr = new Date().toISOString().slice(0, 10);
      const filename = `moodm-historial-${dateStr}.csv`;
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      setMessage(
        `Descarga iniciada: ${filename} (${formatCountWithUnit(sessions.length, 'sesión exportada', 'sesiones exportadas')}).`,
      );
    } catch {
      setMessage('No se pudo exportar el historial.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="moodm-export">
      <button
        type="button"
        className="studio-action-btn"
        aria-label={t('moodm.settings.export_csv')}
        title={`${t('moodm.settings.export_csv')} (UTF-8)`}
        disabled={busy}
        onClick={() => void run()}
      >
        {busy ? t('moodm.settings.exporting') : t('moodm.settings.export_csv')}
      </button>
      {message && <p role="status">{message}</p>}
    </div>
  );
}

function SessionList({ sessions }: { sessions: ListeningSession[] }) {
  return sessions.length ? (
    <div className="moodm-list">
      {sessions.map((s, i) => {
        const artist = cleanArtistName(s.Artist);
        return (
          <div className="moodm-session" key={s.Id || i}>
            <Art filename={s.ArtworkPath} title={s.Title} size={38} />
            <div>
              <strong title={s.Title}>{s.Title}</strong>
              <small title={`${artist}${s.Album ? ` — ${s.Album}` : ''}`}>
                {artist}
                {s.Album && ` — ${s.Album}`}
              </small>
            </div>
            <span>{formatTime(s.ListenedMs)}</span>
          </div>
        );
      })}
    </div>
  ) : (
    <p className="muted">Todavía no hay escuchas completadas registradas.</p>
  );
}

const NO_LINES: SyncedLine[] = [];

type SyllablePart = { text: string; timeMs: number; endMs: number };

interface ImmersiveLyricLineProps {
  index: number;
  trackKey: string;
  section?: string | number;
  lineState: 'is-active' | 'is-past' | 'is-upcoming';
  isLineActive: boolean;
  isNearActive?: boolean;
  targetOpacity: number;
  blurPx: number;
  slideOffsetY: number;
  lineTransition: 'slide' | 'fade' | 'focus' | 'none';
  reduce: boolean | null;
  timeMs: number;
  nextTimeMs?: number;
  text: string;
  words?: SyncedLine['words'];
  syllables?: SyllablePart[];
  translationSyllables?: SyllablePart[];
  showPronunciationHere: boolean;
  pronunciationLang: string;
  showTranslation: boolean;
  translatedText: string;
  onSeek: (startMs?: number) => void;
  registerWordSpan: (
    lineIndex: number,
    wordIndex: number,
    totalWords: number,
    el: HTMLElement | null,
  ) => void;
  registerPronunciationSpan?: (lineIndex: number, wordIndex: number, totalWords: number, el: HTMLElement | null) => void;
  registerTranslationSpan?: (lineIndex: number, sylIndex: number, totalSyls: number, el: HTMLElement | null) => void;
  onPronunciationSyllablesReady?: (lineIndex: number, syls: { timeMs: number; endMs: number }[]) => void;
}

export const ImmersiveLyricLine = memo(function ImmersiveLyricLine({
  index,
  trackKey,
  section,
  lineState,
  isLineActive,
  isNearActive = true,
  targetOpacity,
  blurPx,
  slideOffsetY,
  lineTransition,
  reduce,
  timeMs,
  nextTimeMs,
  text,
  words,
  syllables,
  translationSyllables,
  showPronunciationHere,
  pronunciationLang,
  showTranslation,
  translatedText,
  onSeek,
  registerWordSpan,
  registerPronunciationSpan,
  registerTranslationSpan,
  onPronunciationSyllablesReady,
}: ImmersiveLyricLineProps) {
  const animateMotion = isNearActive && !reduce && lineTransition !== 'none';
  const scale = lineTransition === 'focus' && !isLineActive ? 0.96 : isLineActive ? 1.03 : 0.98;
  const lineStyle = useMemo<React.CSSProperties>(
    () => ({
      opacity: targetOpacity,
      transform: `translate3d(0, ${slideOffsetY}px, 0) scale(${scale})`,
      filter: blurPx > 0 ? `blur(${blurPx}px)` : 'none',
      pointerEvents: targetOpacity > 0 ? 'auto' : 'none',
      transition: animateMotion
        ? 'transform 0.22s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.22s cubic-bezier(0.16, 1, 0.3, 1), color 0.22s ease'
        : 'none',
    }),
    [targetOpacity, slideOffsetY, scale, blurPx, animateMotion],
  );

  return (
    <p
      data-line={index}
      data-section={section}
      data-lyric-state={lineState}
      key={`${trackKey}-${index}`}
      className={`immersive-lyric-line ${lineState} ${isLineActive ? 'active' : ''}`}
      style={lineStyle}
      onClick={() => onSeek(timeMs)}
      title="Haz clic para saltar a este verso"
    >
      {syllables?.length ? (
        syllables.map((syl, j) => (
          <span
            className="moodm-syllable"
            key={j}
            ref={el => registerWordSpan(index, j, syllables.length, el)}
          >
            {syl.text}
          </span>
        ))
      ) : words?.length ? (
        words.map((word, j) => (
          <span
            className="moodm-word"
            key={j}
            ref={el => registerWordSpan(index, j, words.length, el)}
          >
            {word.text}
          </span>
        ))
      ) : (
        text || '♪'
      )}

      {showPronunciationHere && text && (
        <Pronunciation
          text={text}
          source={pronunciationLang}
          lineIndex={index}
          timeMs={timeMs}
          nextTimeMs={nextTimeMs}
          wordCount={words?.length}
          registerSpan={registerPronunciationSpan}
          onSyllablesReady={onPronunciationSyllablesReady}
        />
      )}
      {showTranslation && text && (
        <span className="immersive-lyric-translation">
          {translationSyllables?.length && registerTranslationSpan
            ? translationSyllables.map((syl, j) => (
                <span
                  className="moodm-translation-syllable"
                  key={j}
                  ref={(el) => registerTranslationSpan(index, j, translationSyllables.length, el)}
                >
                  {syl.text}
                </span>
              ))
            : translatedText}
        </span>
      )}
    </p>
  );
});

const LyricsClockBridge = memo(function LyricsClockBridge({
  snapshot,
  own,
  isPlayingNow,
  offset,
  trackKey,
  observeExternalSample,
}: {
  snapshot: Snapshot | null;
  own: boolean;
  isPlayingNow: boolean;
  offset: number;
  trackKey: string;
  observeExternalSample: (sample: {
    positionMs: number;
    observedAtMonoMs?: number;
    transportDelayMs?: number;
    playbackValidUntilMs?: number;
  }) => void;
}) {
  const smtcSample = useSmtcSyncSample(own ? null : snapshot);

  useEffect(() => {
    if (!own) return;
    const pushLocal = (posMs: number) => {
      observeExternalSample({
        positionMs: Math.max(0, posMs + offset),
        transportDelayMs: 0,
        playbackValidUntilMs: isPlayingNow ? Date.now() + 5000 : 0,
      });
    };
    pushLocal(usePlayerStore.getState().positionMs);
    let lastPos = usePlayerStore.getState().positionMs;
    return usePlayerStore.subscribe((state) => {
      if (state.positionMs !== lastPos) {
        lastPos = state.positionMs;
        pushLocal(state.positionMs);
      }
    });
  }, [own, isPlayingNow, offset, trackKey, observeExternalSample]);

  useEffect(() => {
    if (own) return;
    if (smtcSample.playbackRate) {
      sharedLyricsClock.setExpectedRate(smtcSample.playbackRate);
    }
    const hasMono = typeof smtcSample.atMonoMs === 'number' && Number.isFinite(smtcSample.atMonoMs);
    const validUntil = !isPlayingNow
      ? 0
      : hasMono
        ? Date.now() - Math.max(0, performance.now() - smtcSample.atMonoMs!) + 12000
        : undefined;
    observeExternalSample({
      positionMs: Math.max(0, smtcSample.positionMs + offset),
      observedAtMonoMs: smtcSample.atMonoMs,
      transportDelayMs: smtcSample.transportDelayMs,
      playbackValidUntilMs: validUntil,
    });
  }, [
    own,
    isPlayingNow,
    offset,
    smtcSample.positionMs,
    smtcSample.atMonoMs,
    smtcSample.transportDelayMs,
    smtcSample.playbackRate,
    observeExternalSample,
  ]);

  return null;
});

const LyricsScrubber = memo(function LyricsScrubber({
  snapshot,
  total,
  own,
  onSeek,
}: {
  snapshot: Snapshot | null;
  total: number;
  own: boolean;
  onSeek: (startMs?: number) => void;
}) {
  const ms = useLivePosition(snapshot);
  const progressRatio = total > 0 ? Math.min(100, Math.max(0, (ms / total) * 100)) : 0;
  const remainingMs = total > 0 ? Math.max(0, total - ms) : 0;

  return (
    <div className="immersive-scrubber-box is-apple-inline">
      <span className="immersive-time-label">{formatTime(ms)}</span>
      <div
        className="immersive-timeline-bar"
        role="progressbar"
        aria-label="Progreso de reproducción"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progressRatio)}
        aria-valuetext={`${formatTime(ms)} de ${formatTime(total)}`}
      >
        <div
          className="timeline-fill"
          style={{
            width: '100%',
            transformOrigin: 'left center',
            transform: `scaleX(${progressRatio / 100})`,
            background: '#ffffff',
            boxShadow: 'none',
          }}
        />
        <input
          type="range"
          className="timeline-slider"
          min={0}
          max={Math.max(1, total)}
          value={Math.min(ms, total || 1)}
          disabled={!own || !total}
          onChange={e => onSeek(Number(e.target.value))}
        />
      </div>
      <span className="immersive-time-label">
        {total > 0 ? `-${formatTime(remainingMs)}` : '-0:00'}
      </span>
    </div>
  );
});

/**
 * FULLY IMMERSIVE STUDIO LYRICS EXPERIENCE
 * Submerges the user completely with:
 * - Fluid syllable-synced lyrics with depth blur
 * - Floating vinyl artwork with live color halo
 * - Sleek, smooth integrated Song Menu & Transport controls
 * - Smooth seamless background tinted dynamically with the song's extracted colors
 */
export function Lyrics() {
  const { snapshot, nativeSnapshot, isLocalPlayback, error, favorites, toggleFavorite } = useMoodm();
  const reduce = useReducedMotion();
  const navigate = useNavigate();

  const localTrack = usePlayerStore(s => s.currentTrack);
  const localStatus = usePlayerStore(s => s.status);
  const localDuration = usePlayerStore(s => s.durationMs);
  const localPlaybackRate = usePlayerStore(s => s.playbackRate);

  const native = nativeSnapshot?.Observed || nativeSnapshot?.Current || snapshot?.Observed || snapshot?.Current;

  const isNativePlaying = nativeSnapshot?.Playback === 'Playing';
  const isLocalPlaying = localStatus === 'playing' || localStatus === 'loading';
  const own = Boolean(isLocalPlayback && localTrack && (isLocalPlaying || (localStatus === 'paused' && !isNativePlaying)));
  const title = own && localTrack ? localTrack.title : native?.Title;
  const rawArtist = own && localTrack ? localTrack.artists : native?.Artist;
  const artist = cleanArtistName(rawArtist);
  const album = own && localTrack
    ? typeof localTrack.album === 'string'
      ? localTrack.album
      : localTrack.album?.title || ''
    : native?.Album;
  const image = useArtwork(own ? localTrack?.coverUrl : native?.ArtworkPath, title, artist, album);
  const playing = own ? localStatus === 'playing' : snapshot?.Playback === 'Playing';
  const total = own && localTrack ? localDuration || localTrack.durationMs || 0 : native?.DurationMs || 0;
  const trackId = own && localTrack ? localTrack.id : native?.TrackId;
  const isFav = !!trackId && favorites.includes(trackId);

  const trackKey = title ? makeLyricsKey(title, artist) : '';
  const storeTrackId = useLyricsStore(s => s.currentLyricsTrackId);
  const storeRawLyrics = useLyricsStore(s => s.rawLyrics);
  const storeRawFormat = useLyricsStore(s => s.rawFormat);
  const storePlainLyrics = useLyricsStore(s => s.plainLyrics);
  const storeSyncedLines = useLyricsStore(s => s.syncedLines);
  const storeActiveProvider = useLyricsStore(s => s.activeProvider);

  const [loaded, setLoaded] = useState<{ key: string; data: UnifiedLyricsEntry | null; error?: string } | null>(() => {
    if (title && trackKey) {
      const cached = getCachedLyricsEntry(title, artist);
      if (cached) {
        return { key: `${trackKey}\u001f0`, data: cached };
      }
    }
    return null;
  });

  const offset = useMoodmLyricOffsets(s => (trackId ? s.offsets[trackId] ?? 0 : 0));
  const setTrackOffset = useMoodmLyricOffsets(s => s.setOffset);
  const pllEnabled = usePlaybackClockSettings(s => s.enabled);
  const voiceSyncEnabled = usePlaybackClockSettings(s => s.voiceSyncEnabled);
  const setVoiceSyncEnabled = usePlaybackClockSettings(s => s.setVoiceSyncEnabled);
  const limitVocalWhenCalibrated = usePlaybackClockSettings(s => s.limitVocalWhenCalibrated);
  const setLimitVocalWhenCalibrated = usePlaybackClockSettings(s => s.setLimitVocalWhenCalibrated);
  const activeDeviceId = usePlaybackClockSettings(s => s.activeDeviceId);
  const setActiveDeviceId = usePlaybackClockSettings(s => s.setActiveDeviceId);
  const deviceLatencyMs = usePlaybackClockSettings(s => s.deviceLatenciesMs[activeDeviceId] ?? 0);
  const setDeviceLatencyMs = usePlaybackClockSettings(s => s.setDeviceLatencyMs);
  const [clockConfidence, setClockConfidence] = useState<'high' | 'low' | 'stale'>('high');
  const [syncTelemetry, setSyncTelemetry] = useState<LyricsSyncTelemetry | null>(null);

  useEffect(() => {
    let mounted = true;
    const refreshDevice = () => {
      void detectActiveAudioOutputDeviceId().then(id => {
        if (mounted) setActiveDeviceId(id);
      });
    };
    refreshDevice();
    navigator.mediaDevices?.addEventListener?.('devicechange', refreshDevice);
    return () => {
      mounted = false;
      navigator.mediaDevices?.removeEventListener?.('devicechange', refreshDevice);
    };
  }, [setActiveDeviceId]);
  const [reload, setReload] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const requestKey = `${trackKey}\u001f${reload}`;
  const [active, setActive] = useState<number[]>([]);
  const [isBrowsingLyrics, setIsBrowsingLyrics] = useState(false);
  const [controlError, setControlError] = useState('');
  const [favoriteBusy, setFavoriteBusy] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [syncTrayOpen, setSyncTrayOpen] = useState(false);
  const [volumeMenuOpen, setVolumeMenuOpen] = useState(false);
  const [playlistMenuOpen, setPlaylistMenuOpen] = useState(false);
  const [addedFeedback, setAddedFeedback] = useState<string | null>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const volumeMenuRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const isUserScrollingRef = useRef(false);
  const freeScrollTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const volumeCtrl = useAppVolume(own ? 'Moodm' : native?.Source, own);
  const { playlists, addTrack, create } = useAccountPlaylists();
  const [lyricsFx, setLyricsFx] = useLyricsPersonalization();

  useEffect(() => {
    if (!moreMenuOpen && !volumeMenuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (moreMenuOpen && moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
      if (volumeMenuOpen && volumeMenuRef.current && !volumeMenuRef.current.contains(e.target as Node)) {
        setVolumeMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, [moreMenuOpen, volumeMenuOpen]);

  const handleToggleFavorite = async () => {
    if (!trackId || favoriteBusy) return;
    setFavoriteBusy(true);
    try {
      await toggleFavorite(trackId);
    } catch {
      setControlError('No se pudo actualizar favoritos.');
    } finally {
      setFavoriteBusy(false);
    }
  };

  const handleControl = (command: 'media:previous' | 'media:next' | 'media:toggle') => {
    if (own) {
      if (command === 'media:previous') playerEngine.skipPrevious();
      else if (command === 'media:next') playerEngine.skipNext();
      else playerEngine.togglePlayPause();
      return;
    }
    void window.moodmElectron?.moodmAgent(command).catch(() => {});
  };

  const offsetRef = useRef(offset);
  offsetRef.current = offset;
  const playingRef = useRef(!error && playing);
  playingRef.current = !error && playing;
  const pllEnabledRef = useRef(pllEnabled);
  pllEnabledRef.current = pllEnabled;

  const handleSeek = useCallback((startMs?: number) => {
    if (typeof startMs === 'number') {
      if (own) {
        playerEngine.seek(startMs);
      } else {
        void window.moodmElectron?.moodmAgent(`seek:${startMs}`).catch(() => {});
      }
      // Immediately re-sync shared clock and paused lyrics views on seek
      sharedLyricsClock.notifySeek(Math.max(0, startMs + offsetRef.current), playingRef.current);
    }
  }, [own]);

  const handleReturnToNative = () => {
    playerEngine.stop();
    if (nativeSnapshot?.Playback !== 'Playing') {
      void window.moodmElectron?.moodmAgent('media:toggle').catch(() => {});
    }
  };

  const handleStopLocal = () => {
    playerEngine.stop();
  };

  const centerLyric = (index: number) => {
    const container = listRef.current;
    const element = container?.querySelector<HTMLElement>(`[data-line="${index}"]`);
    if (!container || !element || typeof container.scrollTo !== 'function') return;
    const top =
      element.offsetTop - container.clientHeight / 2 + element.clientHeight / 2;
    container.scrollTo({ top: Math.max(0, top), behavior: reduce ? 'auto' : 'smooth' });
  };

  const handleUserInteraction = () => {
    isUserScrollingRef.current = true;
    setIsBrowsingLyrics(true);
    if (freeScrollTimeoutRef.current) clearTimeout(freeScrollTimeoutRef.current);
    freeScrollTimeoutRef.current = setTimeout(() => {
      isUserScrollingRef.current = false;
      setIsBrowsingLyrics(false);
      if (active.length) {
        centerLyric(active[0]);
      }
    }, 4000);
  };

  useEffect(() => {
    if (!title || !trackKey) return;
    setActiveLyricsTrackContext(title, artist);
    const controller = new AbortController();
    let cancelled = false;
    setActive([]);

    if (reload === 0) {
      const cached = getCachedLyricsEntry(title, artist);
      if (cached) {
        setLoaded({ key: requestKey, data: cached });
      }
    }

    const unsubscribe = subscribeLyricsService((key, entry) => {
      if (
        key === trackKey &&
        !cancelled &&
        !controller.signal.aborted &&
        entry &&
        entry.reason !== 'network' &&
        entry.reason !== 'unavailable'
      ) {
        setLoaded({ key: requestKey, data: entry });
      }
    });

    void fetchLyricsUnified({
      title,
      artist,
      durationMs: total,
      force: reload > 0,
      publishToStore: true,
      signal: controller.signal,
    })
      .then(data => {
        if (cancelled || controller.signal.aborted) return;
        if (data.reason === 'unavailable') {
          setLoaded({
            key: requestKey,
            data: null,
            error: 'El servicio de letras no está disponible en este equipo.',
          });
          return;
        }
        if (data.reason === 'network') {
          setLoaded({
            key: requestKey,
            data: null,
            error: 'No se pudo consultar la letra. Comprueba tu conexión.',
          });
          return;
        }
        setLoaded({ key: requestKey, data });
      })
      .catch(() => {
        if (!cancelled && !controller.signal.aborted) {
          setLoaded({
            key: requestKey,
            data: null,
            error: 'No se pudo consultar la letra. Comprueba tu conexión.',
          });
        }
      });

    return () => {
      cancelled = true;
      controller.abort();
      unsubscribe();
    };
  }, [requestKey, trackKey, title, artist, total, reload]);

  useEffect(() => {
    let alive = true;
    const api = window.moodmElectron;
    const off = api?.onWindowStateChange?.(state => {
      if (alive && state && typeof state.isFullScreen === 'boolean') {
        setFullscreen(state.isFullScreen);
      }
    });
    void api
      ?.isFullScreen?.()
      ?.then(value => {
        if (alive && typeof value === 'boolean') setFullscreen(value);
      })
      .catch(() => {});
    return () => {
      alive = false;
      off?.();
    };
  }, []);

  const result = loaded?.key === requestKey ? loaded : null;
  const hasStoreProvider =
    !!trackKey &&
    (storeTrackId === trackKey || (!!trackId && storeTrackId === trackId)) &&
    !!storeActiveProvider;
  const effectiveSyncedLyrics = hasStoreProvider
    ? storeRawFormat === 'plain'
      ? null
      : storeRawLyrics ?? null
    : result?.data?.syncedLyrics ?? null;
  const effectivePlainLyrics = hasStoreProvider
    ? storeRawFormat === 'plain'
      ? storePlainLyrics ?? storeRawLyrics ?? null
      : null
    : result?.data?.plainLyrics ?? null;
  const parsed = useMemo(() => {
    if (effectiveSyncedLyrics) {
      return parseRawLyrics(effectiveSyncedLyrics, (hasStoreProvider ? storeRawFormat : 'lrc') || 'lrc', total);
    }
    if (hasStoreProvider && storeRawFormat !== 'plain' && storeSyncedLines.length > 0) {
      return { syncedLines: storeSyncedLines };
    }
    return null;
  }, [effectiveSyncedLyrics, hasStoreProvider, storeRawFormat, storeSyncedLines, total]);
  const rawLines: SyncedLine[] = parsed?.syncedLines || NO_LINES;
  const nemotron = useNemotronLyricsEngine({
    trackKey: requestKey || trackKey,
    trackId,
    title: title || '',
    artist: artist || '',
    source: own ? 'Moodm' : native?.Source,
    audioMode: own ? 'audio' : 'smtc',
    durationMs: total,
    playing: !error && playing,
    lines: rawLines,
    currentOffsetMs: offset,
    syncTelemetry,
  });
  const lines: SyncedLine[] = nemotron.enhancedLines;
  const sections = useMemo(() => lyricSections(lines), [lines]);
  const setActiveLine = useCallback((indices: number[]) => setActive(old => old.length === indices.length && old.every((n, i) => n === indices[i]) ? old : indices), []);
  const showPronunciation = lyricsFx.showPronunciation;
  const lineTransition = lyricsFx.lineTransition;
  const showTranslation = lyricsFx.showTranslation;
  const [lyricsViewMode, setLyricsViewMode] = useState<'full' | '3lines'>(() => {
    try {
      return localStorage.getItem('moodm_lyrics_view_mode') === '3lines' ? '3lines' : 'full';
    } catch {
      return 'full';
    }
  });
  const toggleLyricsViewMode = useCallback(() => {
    setLyricsViewMode((prev) => {
      const next = prev === 'full' ? '3lines' : 'full';
      try {
        localStorage.setItem('moodm_lyrics_view_mode', next);
      } catch {}
      return next;
    });
  }, []);
  const [plainTranslationIndex, setPlainTranslationIndex] = useState(0);
  useEffect(() => setPlainTranslationIndex(0), [requestKey]);

  const [appleSyncMode, setAppleSyncMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('moodm_apple_lyrics_sync') !== 'false';
    } catch {
      return true;
    }
  });
  const [syncDebugHud, setSyncDebugHud] = useState<boolean>(() => {
    try {
      return localStorage.getItem('moodm_lyrics_debug_overlay') === 'true';
    } catch {
      return false;
    }
  });
  const toggleSyncDebugHud = useCallback(() => {
    setSyncDebugHud((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('moodm_lyrics_debug_overlay', String(next));
      } catch {}
      return next;
    });
  }, []);
  const toggleAppleSyncMode = useCallback(() => {
    setAppleSyncMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('moodm_apple_lyrics_sync', String(next));
      } catch {}
      return next;
    });
  }, []);

  const [customLrc, setCustomLrc] = useState<{
    key: string;
    fileName: string;
    rawLrc?: string;
    generated?: boolean;
    meta?: GeneratedLyricsMetaUI | null;
    lines: AppleLyricLine[];
  } | null>(null);
  const [genModalOpen, setGenModalOpen] = useState<false | 'capture' | 'edit'>(false);
  const lrcInputRef = useRef<HTMLInputElement>(null);
  const activeCustomLrc = customLrc && customLrc.key === trackKey ? customLrc : null;

  // Auto-load any locally or cloud-saved generated .lrc for the current track
  useEffect(() => {
    const asrApi = (window as any).moodmElectron?.moodmLyricsAsr;
    if (!asrApi || !trackKey || !title) return;
    let cancelled = false;
    const cleanArtist = cleanPrimaryArtist(artist);
    void asrApi.loadGenerated(trackKey, title, cleanArtist).then((res: any) => {
      if (cancelled || !res?.ok || !res.lrc) return;
      const parsed = parseLrc(res.lrc);
      if (parsed.length > 0) {
        setCustomLrc({
          key: trackKey,
          fileName: res.meta?.cloudSynced ? 'Generada · nube' : 'Generada localmente',
          rawLrc: res.lrc,
          generated: true,
          meta: res.meta || null,
          lines: parsed,
        });
        setAppleSyncMode(true);
      }
    }).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [trackKey, title, artist]);

  const handleLoadLrcFile = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsedLrc = await loadLrcFromFile(file);
      if (parsedLrc.length > 0) {
        setCustomLrc({ key: trackKey, fileName: file.name, lines: parsedLrc });
        setAppleSyncMode(true);
      }
    } catch {
      setControlError('No se pudo leer el archivo de letra seleccionado.');
    }
  }, [trackKey]);

  const appleLines = useMemo<AppleLyricLine[]>(() => {
    if (activeCustomLrc) return activeCustomLrc.lines;
    if (!lines.length) return [];
    return syncedLinesToAppleLines(lines, total > 0 ? total / 1000 : undefined);
  }, [activeCustomLrc, lines, total]);

  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  const ownRef = useRef(own);
  ownRef.current = own;

  const getLiveTimeSec = useCallback(() => {
    if (pllEnabledRef.current) {
      if (ownRef.current) {
        return sharedLyricsClock.nowSec({
          useLocalAudio: true,
          offsetMs: offsetRef.current,
        });
      }
      const clockSec = sharedLyricsClock.nowSec({ useLocalAudio: false });
      if (clockSec > 0 || !playingRef.current) {
        return clockSec;
      }
      // Bootstrap SMTC clock on first frame before first bridge observation
      const snapPos = Math.max(0, positionOf(snapshotRef.current, Date.now()) + offsetRef.current);
      sharedLyricsClock.observeSmtc({
        positionMs: snapPos,
        playing: playingRef.current,
      });
      return sharedLyricsClock.nowSec({ useLocalAudio: false });
    }
    if (ownRef.current) {
      const audioEl =
        typeof window !== 'undefined'
          ? (window as unknown as { __moodm_audio?: HTMLAudioElement }).__moodm_audio
          : undefined;
      if (audioEl && Number.isFinite(audioEl.currentTime) && (audioEl.currentTime > 0 || !audioEl.paused)) {
        return audioEl.currentTime;
      }
      return usePlayerStore.getState().positionMs / 1000;
    }
    return positionOf(snapshotRef.current, Date.now()) / 1000;
  }, []);

  const showTranslationRef = useRef(showTranslation);
  showTranslationRef.current = showTranslation;

  const handleAppleActiveIndex = useCallback((idx: number) => {
    // Avoid re-rendering the entire pages.tsx tree on every line transition unless translations need computedActiveIdx
    if (idx >= 0 && showTranslationRef.current) {
      setActive((old) => (old.length === 1 && old[0] === idx ? old : [idx]));
    }
  }, []);

  const initialPosMs = useMemo(() => {
    const base = own ? usePlayerStore.getState().positionMs : positionOf(snapshot);
    return Math.max(0, base + offset);
  }, [own, snapshot, offset, trackKey]);

  const computedActiveIdx = useMemo(() => {
    if (active.length > 0) return active[0];
    if (lines.length === 0) return 0;
    return findActiveLyricIndex(lines, Math.max(0, initialPosMs + LYRICS_LEAD_MS));
  }, [active, lines, initialPosMs]);

  const lineTexts = useMemo(
    () =>
      activeCustomLrc
        ? activeCustomLrc.lines.map(line => line.text).filter(Boolean)
        : lines.length
          ? lines.map(line => line.text)
          : (effectivePlainLyrics || '').split(/\r?\n/),
    [activeCustomLrc, lines, effectivePlainLyrics],
  );

  const translations = useLyricTranslations(
    lineTexts,
    showTranslation,
    activeCustomLrc || lines.length ? computedActiveIdx : plainTranslationIndex
  );
  const translationPreferences = useTranslationPreferences();

  const lineSyllables = useMemo(
    () => (appleSyncMode || activeCustomLrc ? [] : lines.map((line, i) => buildProsodicLineSyllables(line, lines[i + 1]?.timeMs))),
    [lines, appleSyncMode, activeCustomLrc],
  );

  const isPlayingNow = !error && playing;
  const {
    registerWordSpan,
    registerPronunciationSpan,
    registerTranslationSpan,
    setWordData,
    setPronunciationData,
    setTranslationData,
    clearWordSpans,
    observeExternalSample,
  } = useLyricsAnimator({
    syncedLines: lines,
    isActuallySynced: lines.length > 0 && !appleSyncMode && !activeCustomLrc,
    isPlaying: isPlayingNow,
    positionMs: initialPosMs,
    durationMs: total,
    offsetMs: offset,
    playbackValidUntilMs: isPlayingNow ? Date.now() + 5000 : 0,
    leadMs: LYRICS_LINE_SWITCH_LEAD_MS,
    wordLeadMs: LYRICS_WORD_LEAD_MS,
    usePllClock: pllEnabled,
    sharedClock: true,
    manualLatencyMs: deviceLatencyMs,
    playbackRate: own ? localPlaybackRate : undefined,
    useLocalAudio: own,
    voiceSyncEnabled,
    limitVocalWhenCalibrated,
    onClockConfidenceChange: setClockConfidence,
    onSyncTelemetryChange:
      moreMenuOpen || (nemotron.config?.enabled && nemotron.config?.continuousSync)
        ? setSyncTelemetry
        : undefined,
    onActiveLineChange: setActiveLine,
  });

  // Re-tick paused Apple Sync view whenever manual offset or latency calibration changes
  useEffect(() => {
    sharedLyricsClock.setManualLatencyMs(deviceLatencyMs);
    if (!isPlayingNow) {
      const basePos = own ? usePlayerStore.getState().positionMs : positionOf(snapshotRef.current, Date.now());
      sharedLyricsClock.notifySeek(Math.max(0, basePos + offset), false);
    }
  }, [offset, deviceLatencyMs, isPlayingNow, own]);

  const renderAppleLineExtras = useCallback(
    (line: AppleLyricLine, _i: number, _isActive: boolean, distance: number) => {
      if (line.isInstrumental || !line.text) return null;
      const translatedText = showTranslation ? translations.get(line.text) || '' : '';
      const showPron = showPronunciation && distance <= 1;
      if (!translatedText && !showPron) return null;
      return (
        <>
          {showPron && (
            <Pronunciation
              text={line.text}
              source={translationPreferences.source === 'auto' ? 'en' : translationPreferences.source}
            />
          )}
          {translatedText && (
            <small className="immersive-lyric-translation">{translatedText}</small>
          )}
        </>
      );
    },
    [showTranslation, translations, showPronunciation, translationPreferences.source],
  );

  const translationSyllablesByLine = useMemo(() => {
    if (!showTranslation) return [] as SyllablePart[][];
    return lines.map((line, i) => {
      const translated = line.text ? translations.get(line.text) || '' : '';
      if (!translated) return [];
      return buildProsodicLineSyllables({ timeMs: line.timeMs, text: translated }, lines[i + 1]?.timeMs);
    });
  }, [showTranslation, lines, translations]);

  useEffect(() => {
    if (!showTranslation) return;
    translationSyllablesByLine.forEach((syls, i) => {
      if (syls.length > 0) setTranslationData(i, syls);
    });
  }, [showTranslation, translationSyllablesByLine, setTranslationData]);

  useEffect(() => {
    lines.forEach((line, i) => {
      const syls = lineSyllables[i];
      if (line.words?.length) setPronunciationData(i, line.words);
      if (syls && syls.length > 0) {
        setWordData(i, syls);
      } else if (line.words) {
        setWordData(i, line.words);
      }
    });
    return () => {
      lines.forEach((_, i) => clearWordSpans(i));
    };
  }, [lines, lineSyllables, setWordData, setPronunciationData, clearWordSpans]);

  useEffect(() => {
    if (lines.length && !isUserScrollingRef.current) {
      centerLyric(computedActiveIdx);
    }
  }, [computedActiveIdx, lines.length]);

  const currentAsTrack = useMemo<Track | null>(() => {
    if (!title) return null;
    if (own && localTrack) return { ...localTrack, coverUrl: image || localTrack.coverUrl };
    return {
      id: trackId || `smtc:${title.toLowerCase()}::${artist.toLowerCase()}`,
      title,
      artists: artist || 'Artista',
      album: album ? { id: '', title: album } : undefined,
      coverUrl: image || '',
      durationMs: total || 180000,
      playCount: 1,
      source: native?.Source ? `smtc:${native.Source}` : 'smtc',
    };
  }, [album, artist, image, localTrack, native?.Source, own, title, total, trackId]);

  const moreMenuNode = (
    <div className="immersive-more-menu-wrap is-apple-inline" ref={moreMenuRef} data-no-window-drag>
      <button
        type="button"
        className={`immersive-apple-icon-btn ${moreMenuOpen ? 'active' : ''}`}
        aria-label="Más opciones de letras y Nemotron"
        aria-expanded={moreMenuOpen}
        title="Opciones de letras, playlists y Nemotron 4"
        onClick={() => {
          setVolumeMenuOpen(false);
          setMoreMenuOpen(v => !v);
        }}
      >
        <LuEllipsis size={17} />
      </button>
      <div
        className="immersive-more-popover is-apple-upward"
        style={moreMenuOpen ? undefined : { opacity: 0, pointerEvents: 'none', position: 'fixed', top: -9999, left: -9999 }}
        aria-hidden={!moreMenuOpen}
      >
        {currentAsTrack && (
          <>
            <div className="immersive-more-section-label">Canción &amp; Playlist</div>
            <button
              type="button"
              className={`immersive-more-item ${isFav ? 'active' : ''}`}
              disabled={!trackId || favoriteBusy}
              onClick={() => void handleToggleFavorite()}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <LuHeart size={13} fill={isFav ? 'currentColor' : 'none'} />
                {isFav ? 'En favoritos' : 'Añadir a favoritos'}
              </span>
              <span>{isFav ? '♥' : '+'}</span>
            </button>
            <button
              type="button"
              className={`immersive-more-item ${playlistMenuOpen ? 'active' : ''}`}
              onClick={() => setPlaylistMenuOpen(v => !v)}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <LuPlus size={13} /> Agregar a playlist
              </span>
              <span>{playlistMenuOpen ? '−' : '+'}</span>
            </button>
            {playlistMenuOpen && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: '4px 0 6px 8px' }}>
                {playlists.length === 0 ? (
                  <button
                    type="button"
                    className="immersive-more-item"
                    onClick={() => {
                      const created = create({ name: `Mix de ${artist || 'Moodm'}`, coverUrl: image || undefined, tracks: [currentAsTrack] });
                      if (created.playlist) setAddedFeedback(created.playlist.id);
                      setTimeout(() => setPlaylistMenuOpen(false), 700);
                    }}
                  >
                    <span>+ Crear «Mix de {artist || 'Moodm'}»</span>
                  </button>
                ) : (
                  playlists.map(pl => {
                    const saved = addedFeedback === pl.id || pl.tracks.some(t => t.id === currentAsTrack.id);
                    return (
                      <button
                        key={pl.id}
                        type="button"
                        className="immersive-more-item"
                        onClick={() => {
                          addTrack(pl.id, currentAsTrack);
                          setAddedFeedback(pl.id);
                        }}
                      >
                        <span>{pl.name}</span>
                        <span>{saved ? <LuCheck size={13} /> : <LuPlus size={13} />}</span>
                      </button>
                    );
                  })
                )}
              </div>
            )}
            {own && native?.Title && (
              <button
                type="button"
                className="immersive-more-item"
                onClick={handleReturnToNative}
              >
                <span>Volver a {formatSourceName(native?.Source)}</span>
                <span>↩</span>
              </button>
            )}
          </>
        )}
        <div className="immersive-more-section-label">Idiomas &amp; Lectura</div>
        <input
          ref={lrcInputRef}
          type="file"
          accept=".lrc,.txt,.ttml,.xml"
          style={{ display: 'none' }}
          onChange={handleLoadLrcFile}
        />
        <button
          type="button"
          className={`immersive-more-item ${appleSyncMode ? 'active' : ''}`}
          aria-pressed={appleSyncMode}
          onClick={toggleAppleSyncMode}
          title="Sincronización fluida a 60 FPS con barrido progresivo y pausas instrumentales estilo Apple Music"
        >
          <span>Motor Apple Music 60 FPS</span>
          <span>{appleSyncMode ? 'Activo' : 'Clásico'}</span>
        </button>
        <button
          type="button"
          className={`immersive-more-item ${syncDebugHud ? 'active' : ''}`}
          aria-pressed={syncDebugHud}
          onClick={toggleSyncDebugHud}
          title="Mostrar overlay en vivo con drift, latencia, FPS y long tasks"
        >
          <span>Diagnóstico de sincronización</span>
          <span>{syncDebugHud ? 'HUD' : 'Off'}</span>
        </button>
        <button
          type="button"
          className={`immersive-more-item ${activeCustomLrc ? 'active' : ''}`}
          onClick={() => {
            if (activeCustomLrc) {
              setCustomLrc(null);
            } else {
              lrcInputRef.current?.click();
            }
          }}
        >
          <span>{activeCustomLrc ? `Quitar letra (${activeCustomLrc.fileName})` : 'Cargar archivo .lrc o .ttml'}</span>
          <span>{activeCustomLrc ? '×' : 'LRC/TTML'}</span>
        </button>
        {own && (
          <div className="immersive-more-select-row" style={{ gap: 6 }}>
            <span>Velocidad</span>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              {[0.75, 1, 1.25, 1.5].map((rate) => (
                <button
                  key={rate}
                  type="button"
                  className={`immersive-more-item ${(localPlaybackRate || 1) === rate ? 'active' : ''}`}
                  style={{ width: 'auto', padding: '4px 7px', fontSize: 11 }}
                  onClick={() => {
                    usePlayerStore.setState({ playbackRate: rate });
                    const audioEl =
                      typeof window !== 'undefined'
                        ? (window as unknown as { __moodm_audio?: HTMLAudioElement }).__moodm_audio
                        : undefined;
                    if (audioEl) {
                      audioEl.playbackRate = rate;
                      audioEl.preservesPitch = true;
                    }
                  }}
                >
                  {rate}×
                </button>
              ))}
            </div>
          </div>
        )}
        <button
          type="button"
          className={`immersive-more-item ${lyricsViewMode === '3lines' ? 'active' : ''}`}
          aria-pressed={lyricsViewMode === '3lines'}
          onClick={toggleLyricsViewMode}
        >
          <span>Modo de lectura</span>
          <span>{lyricsViewMode === '3lines' ? 'Solo 3 renglones' : 'Letra completa'}</span>
        </button>
        <button
          type="button"
          className={`immersive-more-item ${showPronunciation ? 'active' : ''}`}
          aria-pressed={showPronunciation}
          onClick={() => setLyricsFx({ showPronunciation: !showPronunciation })}
        >
          <span>Pronunciación fonética</span>
          <span>{showPronunciation ? 'Activa' : 'Off'}</span>
        </button>
        <div className="immersive-more-select-row">
          <span>Idioma original</span>
          <select
            aria-label="Idioma de pronunciación"
            value={translationPreferences.source}
            onChange={e => setTranslationLanguage('source', e.target.value)}
          >
            {translationLanguages.map(([code, label]) => (
              <option key={code} value={code}>{label}</option>
            ))}
          </select>
        </div>
        <button
          type="button"
          className={`immersive-more-item ${showTranslation ? 'active' : ''}`}
          aria-pressed={showTranslation}
          onClick={() => setLyricsFx({ showTranslation: !showTranslation })}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <LuLanguages size={14} /> Traducir letra
          </span>
          <span>{showTranslation ? 'Activa' : 'Off'}</span>
        </button>
        <div className="immersive-more-select-row">
          <span>Idioma traducción</span>
          <select
            aria-label="Idioma de traducción"
            value={translationPreferences.target}
            onChange={e => setTranslationLanguage('target', e.target.value)}
          >
            {translationLanguages.filter(([c]) => c !== 'auto').map(([code, label]) => (
              <option key={code} value={code}>{label}</option>
            ))}
          </select>
        </div>

        <div className="immersive-more-section-label">Animación &amp; Visual</div>
        <div className="immersive-more-select-row">
          <span>Transición</span>
          <select
            aria-label="Transición de letras"
            value={lineTransition}
            onChange={e => setLyricsFx({ lineTransition: e.target.value as any })}
          >
            <option value="slide">Deslizamiento</option>
            <option value="fade">Fundido</option>
            <option value="focus">Enfoque</option>
            <option value="none">Sin animación</option>
          </select>
        </div>
        <button
          type="button"
          className={`immersive-more-item ${lyricsFx.depthBlur ? 'active' : ''}`}
          onClick={() => setLyricsFx({ depthBlur: !lyricsFx.depthBlur })}
        >
          <span>Desenfoque de profundidad</span>
          <span>{lyricsFx.depthBlur ? 'Activo' : 'Off'}</span>
        </button>
        <button
          type="button"
          className={`immersive-more-item ${lyricsFx.directFlash ? 'active' : ''}`}
          onClick={() => setLyricsFx({ directFlash: !lyricsFx.directFlash })}
        >
          <span>Direct Flash Photography</span>
          <span>{lyricsFx.directFlash ? 'Activo' : 'Off'}</span>
        </button>
        <button
          type="button"
          className={`immersive-more-item ${lyricsFx.dithering ? 'active' : ''}`}
          onClick={() => setLyricsFx({ dithering: !lyricsFx.dithering })}
        >
          <span>Dithering</span>
          <span>{lyricsFx.dithering ? 'Activo' : 'Off'}</span>
        </button>
        <button
          type="button"
          className={`immersive-more-item ${lyricsFx.grainNoise ? 'active' : ''}`}
          onClick={() => setLyricsFx({ grainNoise: !lyricsFx.grainNoise })}
        >
          <span>Grain Noise</span>
          <span>{lyricsFx.grainNoise ? 'Activo' : 'Off'}</span>
        </button>

        <div className="immersive-more-section-label">
          Sincronización &amp; Ventana{pllEnabled && clockConfidence === 'stale' ? ' · Sin señal' : ''}
        </div>
        <button
          type="button"
          className={`immersive-more-item ${voiceSyncEnabled ? 'active' : ''}`}
          aria-pressed={voiceSyncEnabled}
          onClick={() => setVoiceSyncEnabled(!voiceSyncEnabled)}
          title="Detecta atrasos, velocidad y alinea las sílabas con la voz en tiempo real"
        >
          <span>A la par de la voz</span>
          <span>{voiceSyncEnabled ? (syncTelemetry?.voiceActive ? 'Voz activa' : 'Activo') : 'Off'}</span>
        </button>
        <NemotronLyricsPanel
          config={nemotron.config}
          busy={nemotron.busy}
          report={nemotron.report}
          onSaveConfig={nemotron.saveConfig}
          onTestConnection={nemotron.testConnection}
          onAnalyzeNow={async () => {
            await nemotron.runEnhanceLyrics(true);
            await nemotron.runSyncAnalysis(true);
          }}
        />
        {pllEnabled && syncTelemetry && (
          <div className="immersive-more-select-row" style={{ fontSize: 11, opacity: 0.85 }}>
            <span>
              {syncTelemetry.delayStatus === 'lagging'
                ? 'Atraso detectado'
                : syncTelemetry.delayStatus === 'early'
                  ? 'Adelanto detectado'
                  : syncTelemetry.delayStatus === 'adapting'
                    ? 'Adaptando ritmo'
                    : syncTelemetry.delayStatus === 'stalled'
                      ? 'Señal en pausa'
                      : 'Sincronizado'}
            </span>
            <span>
              {syncTelemetry.measuredRate > 0 ? `${syncTelemetry.measuredRate.toFixed(2)}× · ` : ''}
              {syncTelemetry.delayMs >= 0 ? `+${syncTelemetry.delayMs}` : syncTelemetry.delayMs} ms
            </span>
          </div>
        )}
        {pllEnabled && syncTelemetry?.breakdown && (
          <div className="immersive-more-select-row" style={{ fontSize: 10, opacity: 0.7 }}>
            <span>
              auto {syncTelemetry.breakdown.autoLatencyMs} · manual {syncTelemetry.breakdown.manualLatencyMs} · transp {syncTelemetry.breakdown.transportLatencyMs} · voz {syncTelemetry.breakdown.vocalOffsetMs}{syncTelemetry.autoCorrectionMs ? ` · auto-corr +${syncTelemetry.autoCorrectionMs}` : ''} ms
            </span>
          </div>
        )}
        {voiceSyncEnabled && Math.abs(deviceLatencyMs) >= 25 && (
          <button
            type="button"
            className={`immersive-more-item ${limitVocalWhenCalibrated ? 'active' : ''}`}
            aria-pressed={limitVocalWhenCalibrated}
            onClick={() => setLimitVocalWhenCalibrated(!limitVocalWhenCalibrated)}
            title="Acota la compensación vocal automática a ±120 ms cuando ya calibraste latencia manual"
          >
            <span>Acotar voz (±120 ms)</span>
            <span>{limitVocalWhenCalibrated ? 'Activo' : 'Off'}</span>
          </button>
        )}
        <div className="immersive-more-select-row" style={{ gap: 6 }}>
          <span>Latencia salida ({deviceLatencyMs > 0 ? `+${deviceLatencyMs}` : deviceLatencyMs} ms)</span>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <button
              type="button"
              className="immersive-more-item"
              style={{ width: 'auto', padding: '4px 8px' }}
              onClick={() => setDeviceLatencyMs(activeDeviceId, deviceLatencyMs - 50)}
              title="Reducir latencia global 50ms"
            >
              -50ms
            </button>
            <button
              type="button"
              className="immersive-more-item"
              style={{ width: 'auto', padding: '4px 8px' }}
              onClick={() => {
                const targetLine = lines[computedActiveIdx];
                if (!targetLine) {
                  setDeviceLatencyMs(activeDeviceId, 0);
                  return;
                }
                const liveMs = own ? usePlayerStore.getState().positionMs : positionOf(snapshot);
                const delta = Math.round(liveMs + offset - targetLine.timeMs);
                setDeviceLatencyMs(activeDeviceId, Math.max(-1000, Math.min(1000, delta)));
              }}
              title="Calibrar tocando al escuchar el inicio del verso actual"
            >
              Calibrar
            </button>
            <button
              type="button"
              className="immersive-more-item"
              style={{ width: 'auto', padding: '4px 8px' }}
              onClick={() => setDeviceLatencyMs(activeDeviceId, deviceLatencyMs + 50)}
              title="Aumentar latencia global 50ms (útil en Bluetooth)"
            >
              +50ms
            </button>
          </div>
        </div>
        {trackId && (
          <div className="immersive-more-select-row" style={{ gap: 6 }}>
            <span>Ajuste ({offset > 0 ? `+${offset}` : offset} ms)</span>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <button
                type="button"
                className="immersive-more-item"
                style={{ width: 'auto', padding: '4px 8px' }}
                onClick={() => setTrackOffset(trackId, offset - 100)}
                title="Adelantar letra 100ms"
              >
                -0.1s
              </button>
              <button
                type="button"
                className="immersive-more-item"
                style={{ width: 'auto', padding: '4px 8px' }}
                onClick={() => setTrackOffset(trackId, 0)}
                title="Restablecer ajuste"
              >
                0
              </button>
              <button
                type="button"
                className="immersive-more-item"
                style={{ width: 'auto', padding: '4px 8px' }}
                onClick={() => setTrackOffset(trackId, offset + 100)}
                title="Retrasar letra 100ms"
              >
                +0.1s
              </button>
            </div>
          </div>
        )}
        <button
          type="button"
          className="immersive-more-item"
          onClick={() => setReload(r => r + 1)}
          title="Recargar sincronización de letra"
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <LuRotateCw size={14} aria-hidden="true" />Recargar
          </span>
        </button>
        {(title || fullscreen) && (
          <button
            type="button"
            className="immersive-more-item"
            onClick={() => void window.moodmElectron?.toggleFullScreen?.()}
            title={fullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              {fullscreen ? <LuMinimize size={14} aria-hidden="true" /> : <LuMaximize size={14} aria-hidden="true" />}
              {fullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
            </span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="moodm-immersive-stage is-apple-fullscreen">
      <LyricsClockBridge
        snapshot={snapshot}
        own={own}
        isPlayingNow={isPlayingNow}
        offset={offset}
        trackKey={trackKey}
        observeExternalSample={observeExternalSample}
      />
      {/* ── LEFT: APPLE MUSIC CENTERED ARTWORK & MINIMAL CONTROLS ── */}
      <aside className="immersive-song-menu is-apple-column">
        <div className="immersive-cover-stage">
          <div className="immersive-cover-art-wrap">
            {image ? (
              <img src={image} alt={title || 'Portada'} className="immersive-cover-img" />
            ) : (
              <div className="immersive-cover-placeholder">♪</div>
            )}
            <button
              type="button"
              aria-label={isFav ? 'Quitar de favoritos' : 'Añadir a favoritos'}
              className={`immersive-art-fav-btn ${isFav ? 'active' : ''}`}
              disabled={!trackId || favoriteBusy}
              onClick={() => void handleToggleFavorite()}
              title={isFav ? 'Quitar de favoritos' : 'Añadir a favoritos'}
            >
              <LuHeart size={16} fill={isFav ? 'currentColor' : 'none'} />
            </button>
          </div>
        </div>

        {/* Centered Track Metadata (Title + Artist — Album) */}
        <div className="immersive-track-info is-apple-centered">
          <h1 className="immersive-song-title" title={title || 'Sin reproducción'}>
            {title || 'Selecciona una canción'}
          </h1>
          <p className="immersive-song-artist" title={`${artist}${album ? ` — ${album}` : ''}`}>
            <Link to={`/artist/${encodeURIComponent(artist)}`}>{artist || 'Moodm'}</Link>
            {album && <span> — {album}</span>}
          </p>
        </div>

        {/* Inline Apple Scrubber (1:57  =======----  -2:10) */}
        <LyricsScrubber snapshot={snapshot} total={total} own={own} onSeek={handleSeek} />

        {/* Single Apple Control Strip: [Volume  •••]   [⟪  ⏸/▶  ⟫]   [💬] */}
        <div className="immersive-apple-controls-row" data-no-window-drag>
          <div className="immersive-apple-controls-left">
            <div className="immersive-apple-volume-wrap" ref={volumeMenuRef}>
              <button
                type="button"
                className={`immersive-apple-icon-btn ${volumeMenuOpen ? 'active' : ''}`}
                aria-label={`Volumen (${Math.round(volumeCtrl.volume * 100)}%)`}
                title={`Volumen de ${volumeCtrl.targetLabel} (${Math.round(volumeCtrl.volume * 100)}%)`}
                onClick={() => {
                  setMoreMenuOpen(false);
                  setVolumeMenuOpen(v => !v);
                }}
              >
                {volumeCtrl.muted || volumeCtrl.volume <= 0.01 ? (
                  <LuVolumeX size={15} />
                ) : volumeCtrl.volume < 0.5 ? (
                  <LuVolume1 size={15} />
                ) : (
                  <LuVolume2 size={15} />
                )}
              </button>
              {volumeMenuOpen && (
                <div className="immersive-apple-volume-popover">
                  <button
                    type="button"
                    className="volume-icon-btn"
                    aria-label={volumeCtrl.muted ? 'Activar sonido' : 'Silenciar'}
                    onClick={volumeCtrl.toggleMute}
                  >
                    {volumeCtrl.muted || volumeCtrl.volume <= 0.01 ? (
                      <LuVolumeX size={14} />
                    ) : (
                      <LuVolume2 size={14} />
                    )}
                  </button>
                  <input
                    type="range"
                    aria-label="Volumen"
                    className="volume-range is-apple-white"
                    min={0}
                    max={1}
                    step={0.01}
                    value={volumeCtrl.volume}
                    onChange={e => volumeCtrl.setVolume(Number(e.target.value))}
                  />
                  <span className="immersive-apple-vol-pct">{Math.round(volumeCtrl.volume * 100)}%</span>
                </div>
              )}
            </div>
            {moreMenuNode}
          </div>

          <div className="immersive-apple-transport">
            <button
              type="button"
              className="immersive-apple-transport-btn"
              aria-label="Pista anterior (Ctrl + K)"
              title="Anterior (Ctrl + K)"
              disabled={!title}
              onClick={() => handleControl('media:previous')}
            >
              <LuRewind size={19} fill="currentColor" strokeWidth={1.6} />
            </button>

            <button
              type="button"
              className="immersive-apple-transport-btn is-play"
              aria-label={playing ? 'Pausar (Ctrl + L)' : 'Reproducir (Ctrl + L)'}
              title={playing ? 'Pausar (Ctrl + L)' : 'Reproducir (Ctrl + L)'}
              disabled={!title}
              onClick={() => handleControl('media:toggle')}
            >
              {playing ? (
                <LuPause size={24} fill="currentColor" strokeWidth={1.6} />
              ) : (
                <LuPlay size={24} fill="currentColor" strokeWidth={1.6} style={{ marginLeft: 2 }} />
              )}
            </button>

            <button
              type="button"
              className="immersive-apple-transport-btn"
              aria-label="Siguiente pista (Ctrl + Ñ)"
              title="Siguiente (Ctrl + Ñ)"
              disabled={!title}
              onClick={() => handleControl('media:next')}
            >
              <LuFastForward size={19} fill="currentColor" strokeWidth={1.6} />
            </button>
          </div>

          <div className="immersive-apple-controls-right">
            <button
              type="button"
              className={`immersive-apple-lyrics-toggle ${lyricsViewMode === 'full' ? 'active' : ''}`}
              aria-label="Cambiar modo de vista de letras"
              title={lyricsViewMode === '3lines' ? 'Mostrar letra completa' : 'Enfoque 3 renglones'}
              onClick={toggleLyricsViewMode}
            >
              <LuMessageSquareQuote size={15} />
            </button>
          </div>
        </div>

        {/* Quick Lyrics Tools: Traducción · Pronunciación · Corregir sincronización */}
        <div className="immersive-lyrics-quicktools" data-no-window-drag>
          <button
            type="button"
            className={`immersive-qtool-pill ${showTranslation ? 'is-active' : ''}`}
            aria-pressed={showTranslation}
            onClick={() => setLyricsFx({ showTranslation: !showTranslation })}
            title="Activar o desactivar traducción en vivo"
          >
            <LuLanguages size={14} />
            <span>Traducción</span>
          </button>

          <button
            type="button"
            className={`immersive-qtool-pill ${showPronunciation ? 'is-active' : ''}`}
            aria-pressed={showPronunciation}
            onClick={() => setLyricsFx({ showPronunciation: !showPronunciation })}
            title="Mostrar guía de pronunciación fonética"
          >
            <LuAudioLines size={14} />
            <span>Pronunciación</span>
          </button>

          <button
            type="button"
            className={`immersive-qtool-pill ${syncTrayOpen || offset !== 0 ? 'is-active' : ''}`}
            aria-expanded={syncTrayOpen}
            onClick={() => setSyncTrayOpen((v) => !v)}
            title="Corregir sincronización de la letra"
          >
            <LuSlidersHorizontal size={14} />
            <span>
              Sincronizar{offset !== 0 ? ` (${offset > 0 ? '+' : ''}${(offset / 1000).toFixed(1)}s)` : ''}
            </span>
          </button>

          {title && (
            <button
              type="button"
              className={`immersive-qtool-pill ${activeCustomLrc?.generated ? 'is-active' : ''}`}
              onClick={() => setGenModalOpen(activeCustomLrc?.generated ? 'edit' : 'capture')}
              title={
                activeCustomLrc?.generated
                  ? `Letra generada localmente (${activeCustomLrc.meta?.model || 'Whisper'}${activeCustomLrc.meta?.useDemucs ? ' + Demucs' : ' sin Demucs'}) · Clic para editar`
                  : 'Generar letra localmente capturando el audio (Whisper / Demucs)'
              }
            >
              <LuSparkles size={14} />
              <span>{activeCustomLrc?.generated ? 'Generada · Editar' : 'Generar letra'}</span>
            </button>
          )}
        </div>

        {showTranslation && (
          <div className="immersive-qtool-subbar" data-no-window-drag>
            <span>Traducir a:</span>
            <select
              aria-label="Idioma de traducción"
              value={translationPreferences.target}
              onChange={(e) => setTranslationLanguage('target', e.target.value)}
            >
              {translationLanguages
                .filter(([c]) => c !== 'auto')
                .map(([code, label]) => (
                  <option key={code} value={code}>
                    {label}
                  </option>
                ))}
            </select>
          </div>
        )}

        {syncTrayOpen && (
          <div className="immersive-sync-tray" data-no-window-drag>
            <div className="immersive-sync-tray-row">
              <span>Ajuste de letra</span>
              <strong>{offset > 0 ? `+${offset} ms` : `${offset} ms`}</strong>
            </div>
            <div className="immersive-sync-tray-btns">
              <button
                type="button"
                disabled={!trackId}
                onClick={() => trackId && setTrackOffset(trackId, offset - 500)}
                title="Adelantar letra 0.5 s"
              >
                -0.5s
              </button>
              <button
                type="button"
                disabled={!trackId}
                onClick={() => trackId && setTrackOffset(trackId, offset - 100)}
                title="Adelantar letra 0.1 s"
              >
                -0.1s
              </button>
              <button
                type="button"
                disabled={!trackId}
                onClick={() => trackId && setTrackOffset(trackId, 0)}
                title="Restablecer a 0 ms"
              >
                0
              </button>
              <button
                type="button"
                disabled={!trackId}
                onClick={() => trackId && setTrackOffset(trackId, offset + 100)}
                title="Retrasar letra 0.1 s"
              >
                +0.1s
              </button>
              <button
                type="button"
                disabled={!trackId}
                onClick={() => trackId && setTrackOffset(trackId, offset + 500)}
                title="Retrasar letra 0.5 s"
              >
                +0.5s
              </button>
            </div>
            <div className="immersive-sync-tray-row" style={{ marginTop: 6 }}>
              <span>Latencia Bluetooth/salida ({deviceLatencyMs > 0 ? `+${deviceLatencyMs}` : deviceLatencyMs} ms)</span>
              <div style={{ display: 'inline-flex', gap: 4 }}>
                <button
                  type="button"
                  className="immersive-sync-mini-btn"
                  onClick={() => setDeviceLatencyMs(activeDeviceId, deviceLatencyMs - 50)}
                >
                  -50
                </button>
                <button
                  type="button"
                  className="immersive-sync-mini-btn"
                  onClick={() => {
                    const targetLine = lines[computedActiveIdx];
                    if (!targetLine) {
                      setDeviceLatencyMs(activeDeviceId, 0);
                      return;
                    }
                    const liveMs = own ? usePlayerStore.getState().positionMs : positionOf(snapshot);
                    const delta = Math.round(liveMs + offset - targetLine.timeMs);
                    setDeviceLatencyMs(activeDeviceId, Math.max(-1000, Math.min(1000, delta)));
                  }}
                >
                  Calibrar
                </button>
                <button
                  type="button"
                  className="immersive-sync-mini-btn"
                  onClick={() => setDeviceLatencyMs(activeDeviceId, deviceLatencyMs + 50)}
                >
                  +50
                </button>
              </div>
            </div>
            <div className="immersive-sync-tray-row" style={{ marginTop: 6 }}>
              <button
                type="button"
                className="immersive-sync-mini-btn"
                style={{ width: '100%' }}
                disabled={nemotron.busy}
                onClick={async () => {
                  await nemotron.runSyncAnalysis(true);
                }}
              >
                {nemotron.busy ? 'Corrigiendo con IA...' : 'Auto-corregir sincronización'}
              </button>
            </div>
          </div>
        )}
      </aside>

      {/* ── RIGHT: IMMERSIVE FLUID LYRICS STREAM ── */}
      <LyricsSyncDebugOverlay enabled={syncDebugHud} onClose={toggleSyncDebugHud} />
      <section
        className={`immersive-lyrics-scroll-panel ${(activeCustomLrc || (lines.length > 0 && appleSyncMode)) ? 'is-apple-sync' : ''}`}
        ref={listRef}
        aria-live="off"
        onWheel={handleUserInteraction}
        onTouchMove={handleUserInteraction}
      >
        {!title && !activeCustomLrc ? (
          <div className="immersive-empty-state">
            <h2>Comienza a reproducir</h2>
            <p>Abre Spotify, Apple Music o reproduce un archivo local para sincronizar los versos en tiempo real.</p>
          </div>
        ) : activeCustomLrc ? (
          <SyncedLyricsView
            key={`lrc-${trackKey}-${activeCustomLrc.fileName}`}
            lines={activeCustomLrc.lines}
            getCurrentTimeSec={getLiveTimeSec}
            onSeekSec={(sec) => handleSeek(Math.round(sec * 1000))}
            isPlaying={isPlayingNow}
            playbackRate={own ? (localPlaybackRate || 1) : 1}
            offsetSec={pllEnabled ? 0 : (offset - deviceLatencyMs) / 1000}
            leadTimeSec={LYRICS_WORD_LEAD_MS / 1000}
            lineSwitchLeadSec={LYRICS_LINE_SWITCH_LEAD_MS / 1000}
            depthBlur={lyricsFx.depthBlur}
            viewMode={lyricsViewMode}
            reduceMotion={Boolean(reduce)}
            onActiveIndexChange={handleAppleActiveIndex}
            renderLineExtras={showTranslation || showPronunciation ? renderAppleLineExtras : undefined}
          />
        ) : !result ? (
          <div className="immersive-empty-state">
            <span className="immersive-spinner" />
            <p>Buscando letra…</p>
          </div>
        ) : result.error ? (
          <div className="immersive-empty-state">
            <p>{result.error}</p>
          </div>
        ) : lines.length && appleSyncMode ? (
          <SyncedLyricsView
            key={`am-${trackKey}-${reload}`}
            lines={appleLines}
            getCurrentTimeSec={getLiveTimeSec}
            onSeekSec={(sec) => handleSeek(Math.round(sec * 1000))}
            isPlaying={isPlayingNow}
            playbackRate={own ? (localPlaybackRate || 1) : 1}
            offsetSec={pllEnabled ? 0 : (offset - deviceLatencyMs) / 1000}
            leadTimeSec={LYRICS_WORD_LEAD_MS / 1000}
            lineSwitchLeadSec={LYRICS_LINE_SWITCH_LEAD_MS / 1000}
            depthBlur={lyricsFx.depthBlur}
            viewMode={lyricsViewMode}
            reduceMotion={Boolean(reduce)}
            onActiveIndexChange={handleAppleActiveIndex}
            renderLineExtras={showTranslation || showPronunciation ? renderAppleLineExtras : undefined}
          />
        ) : lines.length ? (
          <div className={`immersive-lyrics-lines-container ${lyricsViewMode === '3lines' && !isBrowsingLyrics ? 'is-three-lines' : ''}`}>
            {lines.map((line, i) => {
              const isLineActive = active.includes(i) || (!active.length && i === computedActiveIdx);
              const firstActiveIdx = active.length ? active[0] : computedActiveIdx;
              const lastActiveIdx = active.length ? active[active.length - 1] : computedActiveIdx;
              const lineState = isLineActive ? 'is-active' : i < firstActiveIdx ? 'is-past' : 'is-upcoming';
              const distance = isLineActive
                ? 0
                : i < firstActiveIdx
                  ? firstActiveIdx - i
                  : i - lastActiveIdx;
              if (lyricsViewMode === '3lines' && !isBrowsingLyrics) {
                const inThreeLineWindow =
                  firstActiveIdx === 0 ? i <= 2 : distance <= 1;
                if (!inThreeLineWindow) return null;
              }
              const targetOpacity = isLineActive
                ? 1
                : lyricsViewMode === '3lines' && !isBrowsingLyrics
                  ? (distance <= 1 || (firstActiveIdx === 0 && i <= 2) ? (i < firstActiveIdx ? 0.5 : 0.64) : 0)
                  : isBrowsingLyrics
                    ? (distance === 1 ? 0.64 : distance === 2 ? 0.42 : 0.28)
                    : (distance === 1 ? 0.58 : distance === 2 ? 0.38 : 0.24);
              const blurPx = lyricsFx.depthBlur && !isLineActive && distance > 1 && distance <= 4 ? Math.min(3.5, distance * 0.9) : 0;
              const slideOffsetY = lineTransition === 'slide' ? (isLineActive ? 0 : i < firstActiveIdx ? -6 : 6) : 0;
              const translatedText = showTranslation && line.text ? translations.get(line.text) || '' : '';
              return (
                <ImmersiveLyricLine
                  key={`${trackKey}-${i}`}
                  index={i}
                  trackKey={trackKey}
                  section={sections[i]}
                  lineState={lineState}
                  isLineActive={isLineActive}
                  isNearActive={distance <= 8}
                  targetOpacity={targetOpacity}
                  blurPx={blurPx}
                  slideOffsetY={slideOffsetY}
                  lineTransition={lineTransition}
                  reduce={reduce}
                  timeMs={line.timeMs}
                  nextTimeMs={lines[i + 1]?.timeMs}
                  text={line.text}
                  words={line.words}
                  syllables={lineSyllables[i]}
                  translationSyllables={translationSyllablesByLine[i]}
                  showPronunciationHere={showPronunciation && distance <= 1}
                  pronunciationLang={translationPreferences.source === 'auto' ? 'en' : translationPreferences.source}
                  showTranslation={showTranslation}
                  translatedText={translatedText}
                  onSeek={handleSeek}
                  registerWordSpan={registerWordSpan}
                  registerPronunciationSpan={registerPronunciationSpan}
                  registerTranslationSpan={registerTranslationSpan}
                  onPronunciationSyllablesReady={setPronunciationData}
                />
              );
            })}
          </div>
        ) : effectivePlainLyrics ? (
          <div className="immersive-plain-container" style={{ textAlign: 'center', margin: '0 auto' }}>
            <div className="plain-badge">LETRA DE CATÁLOGO · TEXTO COMPLETO</div>
            <div className="plain-text-body">
              {effectivePlainLyrics.split(/\r?\n/).map((text, i) => (
                <p key={i}>
                  {text}
                  {showTranslation && translations.get(text) && (
                    <small className="immersive-lyric-translation">{translations.get(text)}</small>
                  )}
                </p>
              ))}
            </div>
          </div>
        ) : (
          <div className="immersive-empty-state">
            <p>{result.data?.instrumental ? '♪ Pieza instrumental' : 'No encontramos letra en catálogo para esta canción.'}</p>
            {title && (
              <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 14, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => setGenModalOpen('capture')}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '10px 18px',
                    borderRadius: 999,
                    border: 'none',
                    background: '#ffffff',
                    color: '#08090c',
                    fontWeight: 700,
                    fontSize: 13.5,
                    cursor: 'pointer',
                  }}
                >
                  <LuSparkles size={15} /> Generar letra
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {genModalOpen && title && (
        <GenerateLyricsModal
          trackKey={trackKey}
          title={title}
          artist={cleanPrimaryArtist(artist)}
          getCurrentPosSec={getLiveTimeSec}
          initialTab={genModalOpen}
          initialLrc={activeCustomLrc?.rawLrc || ''}
          initialMeta={activeCustomLrc?.meta || null}
          onClose={() => setGenModalOpen(false)}
          onApplied={(lrcText, savedMeta) => {
            // Only swap the currently visible lyrics if this saved LRC belongs to the track playing right now
            if (savedMeta.trackKey !== trackKey) return;
            const parsed = parseLrc(lrcText);
            if (parsed.length > 0) {
              setCustomLrc({
                key: trackKey,
                fileName: savedMeta.cloudSynced ? 'Generada · nube' : 'Generada localmente',
                rawLrc: lrcText,
                generated: true,
                meta: savedMeta,
                lines: parsed,
              });
              setAppleSyncMode(true);
            }
          }}
          onDeleted={() => {
            setCustomLrc(null);
          }}
        />
      )}
    </div>
  );
}

const HistoryRow = memo(function HistoryRow({
  s,
  isCurrent,
  isConfirming,
  busy,
  onRequestConfirm,
  onCancelConfirm,
  onExclude,
}: {
  s: ListeningSession;
  isCurrent: boolean;
  isConfirming: boolean;
  busy: boolean;
  onRequestConfirm: (id: string) => void;
  onCancelConfirm: () => void;
  onExclude: (id: string) => void;
}) {
  const formattedDate = useMemo(() => new Date(s.StartedAt).toLocaleString('es-MX'), [s.StartedAt]);
  return (
    <div className="moodm-activity-row">
      <div className="moodm-session">
        <Art filename={s.ArtworkPath} title={s.Title} size={40} />
        <div>
          <strong>{s.Title}</strong>
          <small>
            {cleanArtistName(s.Artist)}
            {s.Album && ` — ${s.Album}`} · {formattedDate}
          </small>
          {s.Excluded && <small>Excluida de estadísticas</small>}
        </div>
        <span>{formatTime(s.ListenedMs)}</span>
        {!s.Excluded && !isCurrent && (
          <button
            className="studio-subtle-btn"
            aria-label={`Excluir ${s.Title} de estadísticas`}
            onClick={() => onRequestConfirm(s.Id)}
          >
            Excluir
          </button>
        )}
      </div>
      {isConfirming && (
        <div className="moodm-confirm">
          <span>Esta escucha permanecerá en el archivo, pero no sumará en estadísticas.</span>
          <button disabled={busy} onClick={() => onExclude(s.Id)}>
            Confirmar exclusión
          </button>
          <button disabled={busy} onClick={onCancelConfirm}>
            Cancelar
          </button>
        </div>
      )}
    </div>
  );
});

export function History({ title = 'Actividad' }: { title?: string }) {
  const { sessions, snapshot, libraryStatus, excludeSession } = useMoodm();
  const [query, setQuery] = useState('');
  const [period, setPeriod] = useState<'Todo' | 'Hoy' | 'Semana' | 'Mes'>('Todo');
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [moodFilter, setMoodFilter] = useState<'all' | PulseMoodId>('all');
  const pulseStore = usePulseStore();
  const listScrollRef = useRef<HTMLDivElement>(null);

  const sortedSessions = useMemo(
    () => [...sessions].sort((a, b) => Date.parse(b.StartedAt) - Date.parse(a.StartedAt)),
    [sessions]
  );

  const rows = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    if (period === 'Semana') start.setDate(start.getDate() - 6);
    if (period === 'Mes') start.setDate(start.getDate() - 29);
    const q = query.trim().toLocaleLowerCase();
    return sortedSessions.filter(
      s =>
        (period === 'Todo' || new Date(s.StartedAt) >= start) &&
        (!q || `${s.Title} ${s.Artist} ${s.Album} ${s.Source}`.toLocaleLowerCase().includes(q))
    );
  }, [sortedSessions, period, query]);

  const displayedRows = useMemo(() => {
    if (moodFilter === 'all') return rows;
    return rows.filter(s => {
      const cls = classifyTrackEmotions({
        title: s.Title,
        artist: s.Artist,
        album: s.Album,
        genres: s.Genres,
        undertone: pulseStore.undertoneHints[normalizeTrackIdentity(s.Title, s.Artist)] || null,
      });
      return cls.dominantMood === moodFilter || cls.scores[moodFilter] >= 0.52;
    });
  }, [rows, moodFilter, pulseStore.undertoneHints]);

  const rowVirtualizer = useVirtualizer({
    count: displayedRows.length,
    getScrollElement: () => listScrollRef.current,
    estimateSize: () => 68,
    overscan: 8,
    initialRect: { width: 800, height: 600 },
    measureElement: (el) => el.getBoundingClientRect().height || 68,
    observeElementRect: (instance, cb) => {
      const el = instance.scrollElement;
      if (!el) return;
      const emit = () => {
        const rect = el.getBoundingClientRect();
        cb({ width: rect.width || 800, height: rect.height || 600 });
      };
      emit();
      if (typeof ResizeObserver === 'undefined') return;
      const ro = new ResizeObserver(emit);
      ro.observe(el);
      return () => ro.disconnect();
    },
  });

  const resetScrollTop = useCallback(() => {
    listScrollRef.current?.scrollTo?.({ top: 0 });
  }, []);

  const handleRequestConfirm = useCallback((id: string) => {
    setConfirmId(id);
    setError('');
  }, []);

  const handleCancelConfirm = useCallback(() => {
    setConfirmId(null);
  }, []);

  const exclude = useCallback(async (id: string) => {
    setBusy(true);
    try {
      await excludeSession(id);
      setConfirmId(null);
      setError('');
    } catch {
      setError('No se pudo actualizar la escucha. Vuelve a intentarlo.');
    } finally {
      setBusy(false);
    }
  }, [excludeSession]);

  const handleExcludeRow = useCallback((id: string) => {
    void exclude(id);
  }, [exclude]);

  const currentSessionId = snapshot?.Current?.Id;

  return (
    <>
      <h1>{title}</h1>
      <p className="moodm-intro">Registro cronológico consolidado de tus sesiones de escucha.</p>
      <div className="moodm-library-tools">
        <div className="moodm-tabs">
          {(['Todo', 'Hoy', 'Semana', 'Mes'] as const).map(p => (
            <button
              key={p}
              className={p === period ? 'selected' : ''}
              aria-pressed={p === period}
              onClick={() => {
                setPeriod(p);
                resetScrollTop();
              }}
            >
              {p}
            </button>
          ))}
        </div>
        <input
          aria-label="Buscar en tu actividad"
          placeholder="Filtrar por canción, artista o álbum…"
          value={query}
          onChange={e => {
            setQuery(e.target.value);
            resetScrollTop();
          }}
        />
        <select
          aria-label="Filtrar por atmósfera emocional"
          value={moodFilter}
          onChange={e => {
            setMoodFilter(moodIdFromSelect(e.target.value));
            resetScrollTop();
          }}
          style={{
            padding: '8px 12px',
            borderRadius: 10,
            background: 'rgba(255,255,255,0.06)',
            color: '#f3f6fa',
            border: '1px solid rgba(255,255,255,0.14)',
          }}
        >
          <option value="all" style={{ background: '#11141a' }}>Todas las atmósferas</option>
          {PULSE_MOODS.map(m => (
            <option key={m.id} value={m.id} style={{ background: '#11141a' }}>
              {m.label}
            </option>
          ))}
        </select>
      </div>
      <LibraryNotice status={libraryStatus} />
      <section className="moodm-card">
        {libraryStatus === 'ready' && (
          <>
            {displayedRows.length ? (
              <div
                ref={listScrollRef}
                className="moodm-list"
                style={{ maxHeight: '64vh', overflowY: 'auto', display: 'block', contain: 'layout style' }}
              >
                <div
                  style={{
                    height: rowVirtualizer.getTotalSize(),
                    width: '100%',
                    position: 'relative',
                  }}
                >
                  {rowVirtualizer.getVirtualItems().map(virtualRow => {
                    const s = displayedRows[virtualRow.index];
                    if (!s) return null;
                    return (
                      <div
                        key={s.Id || virtualRow.key}
                        data-index={virtualRow.index}
                        ref={rowVirtualizer.measureElement}
                        style={{
                          position: 'absolute',
                          top: 0,
                          left: 0,
                          width: '100%',
                          paddingBottom: 6,
                          transform: `translate3d(0, ${virtualRow.start}px, 0)`,
                        }}
                      >
                        <HistoryRow
                          s={s}
                          isCurrent={s.Id === currentSessionId}
                          isConfirming={confirmId === s.Id}
                          busy={busy}
                          onRequestConfirm={handleRequestConfirm}
                          onCancelConfirm={handleCancelConfirm}
                          onExclude={handleExcludeRow}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <p className="muted">
                {query || period !== 'Todo'
                  ? 'No hay escuchas para este filtro.'
                  : 'Todavía no hay escuchas registradas en este equipo.'}
              </p>
            )}
          </>
        )}
        {error && <p role="status">{error}</p>}
      </section>
      <ExportHistory />
    </>
  );
}

export function Statistics() {
  const { sessions: rawSessions, libraryStatus } = useMoodm();
  const sessions = useMemo(
    () => rawSessions.filter(s => !isPromotionalOrNonMusicSession(s)),
    [rawSessions]
  );
  const [period, setPeriod] = useState<7 | 30 | 90 | 0>(7);
  const [chartView, setChartView] = useState<'bars' | 'line'>('bars');

  const valid = useMemo(() => {
    const cutoffMs = period > 0 ? startOfPeriodMs(period) : 0;
    return sessions.filter(s => {
      if (!s || s.Excluded) return false;
      if (!cutoffMs) return true;
      const ts = Date.parse(s.StartedAt);
      return !Number.isNaN(ts) && ts >= cutoffMs;
    });
  }, [sessions, period]);

  const periodRawMs = useMemo(() => valid.reduce((a, s) => a + s.ListenedMs, 0), [valid]);
  const totalMs = useMonotonicListeningMs(rawSessions);
  const displayedTotalMs = period > 0 ? periodRawMs : totalMs;
  const uniqueTracks = useMemo(() => new Set(valid.map(s => s.TrackId || s.Title).filter(Boolean)).size, [valid]);
  const uniqueArtists = useMemo(
    () => new Set(valid.map(s => cleanArtistName(s.Artist)).filter(n => n && !isNonMusicArtistName(n))).size,
    [valid]
  );
  const uniqueAlbums = useMemo(
    () => new Set(valid.filter(s => s.Album).map(s => normalizeAlbumCanonicalKey(s.Artist, s.Album)).filter(Boolean)).size,
    [valid]
  );

  const days = useMemo(() => {
    const span = period === 7 ? 7 : period === 90 ? 90 : 30;
    const byDay = new Map<string, { ms: number; sessions: number }>();
    for (const s of valid) {
      const key = new Date(s.StartedAt).toDateString();
      const cur = byDay.get(key);
      if (cur) {
        cur.ms += s.ListenedMs;
        cur.sessions += 1;
      } else {
        byDay.set(key, { ms: s.ListenedMs, sessions: 1 });
      }
    }
    return Array.from({ length: span }, (_, i) => {
      const date = new Date();
      date.setHours(0, 0, 0, 0);
      date.setDate(date.getDate() - span + 1 + i);
      const bucket = byDay.get(date.toDateString());
      return {
        label: date.toLocaleDateString('es-MX', { day: 'numeric', month: 'short' }),
        shortDay: date.toLocaleDateString('es-MX', { weekday: 'short' }).replace('.', ''),
        ms: bucket?.ms || 0,
        sessions: bucket?.sessions || 0,
      };
    });
  }, [valid, period]);

  const maxDayMs = Math.max(1, ...days.map(d => d.ms));
  const activeDaysCount = days.filter(d => d.ms > 0).length;
  const effectiveSpanDays = useMemo(() => {
    if (period > 0) return period;
    if (!valid.length) return 30;
    let minTs = Infinity;
    let maxTs = -Infinity;
    for (const s of valid) {
      const ts = Date.parse(s.StartedAt);
      if (!Number.isNaN(ts)) {
        if (ts < minTs) minTs = ts;
        if (ts > maxTs) maxTs = ts;
      }
    }
    if (!Number.isFinite(minTs) || !Number.isFinite(maxTs)) return 30;
    return Math.max(1, Math.ceil((maxTs - minTs) / 86_400_000) + 1);
  }, [period, valid]);
  const avgDailyMs = Math.min(
    24 * 3_600_000,
    Math.round(displayedTotalMs / Math.max(1, effectiveSpanDays))
  );

  const hourlyDistribution = useMemo(() => {
    const hours = new Array<number>(24).fill(0);
    for (const s of valid) {
      const h = new Date(s.StartedAt).getHours();
      if (!isNaN(h)) hours[h] += s.ListenedMs;
    }
    const maxH = Math.max(1, ...hours);
    const blocks = [
      { label: 'Madrugada (00–06h)', ms: hours.slice(0, 6).reduce((a, b) => a + b, 0) },
      { label: 'Mañana (06–12h)', ms: hours.slice(6, 12).reduce((a, b) => a + b, 0) },
      { label: 'Tarde (12–18h)', ms: hours.slice(12, 18).reduce((a, b) => a + b, 0) },
      { label: 'Noche (18–24h)', ms: hours.slice(18, 24).reduce((a, b) => a + b, 0) },
    ];
    return { hours, maxH, blocks };
  }, [valid]);

  const weekdayDistribution = useMemo(() => {
    const names = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
    const totals = new Array<number>(7).fill(0);
    for (const s of valid) {
      const jsDay = new Date(s.StartedAt).getDay();
      const idx = jsDay === 0 ? 6 : jsDay - 1;
      totals[idx] += s.ListenedMs;
    }
    const maxW = Math.max(1, ...totals);
    return names.map((name, i) => ({
      name,
      ms: totals[i],
      pct: Math.round((totals[i] / maxW) * 100),
    }));
  }, [valid]);

  const artistDominance = useMemo(() => {
    const result = new Map<string, { name: string; ms: number; tracks: Set<string>; artwork?: string }>();
    for (const s of valid) {
      const name = cleanArtistName(s.Artist);
      if (!name) continue;
      const key = name.toLocaleLowerCase();
      const item = result.get(key) || { name, ms: 0, tracks: new Set<string>(), artwork: s.ArtworkPath };
      item.ms += s.ListenedMs;
      item.tracks.add(s.TrackId || s.Title);
      if (!item.artwork && s.ArtworkPath) item.artwork = s.ArtworkPath;
      result.set(key, item);
    }
    const sorted = [...result.values()].sort((a, b) => b.ms - a.ms).slice(0, 8);
    const topMs = Math.max(1, sorted[0]?.ms || 1);
    return sorted.map(g => ({
      name: g.name,
      ms: g.ms,
      uniqueTracks: g.tracks.size,
      artwork: g.artwork,
      barPct: Math.round((g.ms / topMs) * 100),
      sharePct: periodRawMs > 0 ? Math.max(1, Math.round((g.ms / periodRawMs) * 100)) : 0,
    }));
  }, [valid, periodRawMs]);

  const topAlbums = useMemo(() => {
    const map = new Map<string, { album: string; artist: string; ms: number; artwork?: string }>();
    for (const s of valid) {
      const album = (s.Album || '').trim();
      const artist = cleanArtistName(s.Artist);
      if (!album || isNonMusicArtistName(artist)) continue;
      const key = normalizeAlbumCanonicalKey(artist, album);
      if (!key) continue;
      const cur = map.get(key) || { album, artist, ms: 0, artwork: s.ArtworkPath };
      cur.album = choosePreferredAlbumTitle(cur.album, album);
      cur.ms += s.ListenedMs;
      if (!cur.artwork && s.ArtworkPath) cur.artwork = s.ArtworkPath;
      map.set(key, cur);
    }
    const list = [...map.values()].sort((a, b) => b.ms - a.ms).slice(0, 6);
    const maxA = Math.max(1, list[0]?.ms || 1);
    return list.map(a => ({ ...a, pct: Math.round((a.ms / maxA) * 100) }));
  }, [valid]);

  const completionRate = useMemo(() => {
    const qualified = valid.filter(isQualifiedListen);
    if (!qualified.length) return 0;
    const completed = qualified.filter(isCompletedListen).length;
    return Math.min(100, Math.round((completed / qualified.length) * 100));
  }, [valid]);

  return (
    <div className="moodm-stats-studio">
      <div className="stats-studio-header">
        <div>
          <p className="moodm-kicker">Tu música a través del tiempo</p>
          <h1>Estadísticas de Escucha</h1>
        </div>
        <div className="moodm-tabs" style={{ marginBottom: 0 }}>
          {(
            [
              [7, '7 días'],
              [30, '30 días'],
              [90, '90 días'],
              [0, 'Histórico'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              className={period === value ? 'selected' : ''}
              aria-pressed={period === value}
              onClick={() => setPeriod(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <LibraryNotice status={libraryStatus} />

      {libraryStatus === 'ready' && (
        <>
          <div className="stats-kpi-grid">
            <div className="stats-kpi-card">
              <small>{period > 0 ? `TIEMPO (${period} DÍAS)` : 'TIEMPO TOTAL'}</small>
              <strong>{duration(displayedTotalMs)}</strong>
              <span>
                {(displayedTotalMs / 3600000).toFixed(1)} horas netas
                {period > 0 ? ` · ${(totalMs / 3600000).toFixed(1)} h histórico` : ''}
              </span>
            </div>
            <div className="stats-kpi-card">
              <small>PISTAS ÚNICAS</small>
              <strong>{uniqueTracks.toLocaleString('es-MX')}</strong>
              <span>Rotación activa</span>
            </div>
            <div className="stats-kpi-card">
              <small>ARTISTAS</small>
              <strong>{uniqueArtists.toLocaleString('es-MX')}</strong>
              <span>En este periodo</span>
            </div>
            <div className="stats-kpi-card">
              <small>ÁLBUMES</small>
              <strong>{uniqueAlbums.toLocaleString('es-MX')}</strong>
              <span>Explorados</span>
            </div>
            <div className="stats-kpi-card">
              <small>FIDELIDAD DE SESIÓN</small>
              <strong>{completionRate}%</strong>
              <span>Promedio {duration(avgDailyMs)}/día</span>
            </div>
          </div>

          <div className="moodm-grid">
            <section className="moodm-card">
              <div className="moodm-card-heading">
                <span>
                  VOLUMEN DIARIO DE ESCUCHA{' '}
                  {period === 7 ? '· 7 DÍAS' : period === 90 ? '· ÚLTIMOS 90 DÍAS' : '· ÚLTIMOS 30 DÍAS'}
                </span>
                <small className="muted">{formatCountWithUnit(activeDaysCount, 'día con actividad', 'días con actividad')}</small>
                <div className="stats-chart-switch" aria-label="Tipo de gráfica">
                  <button aria-pressed={chartView === 'bars'} onClick={() => setChartView('bars')}>Barras</button>
                  <button aria-pressed={chartView === 'line'} onClick={() => setChartView('line')}>Tendencia</button>
                </div>
              </div>
              {chartView === 'line' && <div className="stats-trend">
                <svg viewBox="0 0 600 170" role="img" aria-label="Tendencia del tiempo escuchado por día">
                  {[20, 65, 110, 155].map(y => <line key={y} x1="12" x2="588" y1={y} y2={y} stroke="currentColor" opacity=".1" />)}
                  <polyline fill="none" stroke="var(--color-accent-hud)" strokeWidth="2.5" strokeLinejoin="round"
                    points={days.map((d, i) => `${12 + i * 576 / Math.max(1, days.length - 1)},${155 - d.ms / maxDayMs * 130}`).join(' ')} />
                  {days.map((d, i) => <circle key={i} cx={12 + i * 576 / Math.max(1, days.length - 1)} cy={155 - d.ms / maxDayMs * 130} r="3.5" fill="var(--color-accent-hud)"><title>{d.label}: {duration(d.ms)}</title></circle>)}
                </svg>
                <div className="studio-hourly-labels"><span>{days[0]?.label}</span><span>{days[days.length - 1]?.label}</span></div>
              </div>}
              <div className="stats-daily-matrix" aria-label="Tiempo escuchado por día" style={chartView === 'line' ? { display: 'none' } : undefined}>
                {days.map((d, idx) => {
                  const pct = Math.max(3, Math.round((d.ms / maxDayMs) * 100));
                  const isPeak = d.ms > 0 && d.ms === maxDayMs;
                  return (
                    <div
                      key={idx}
                      className={`daily-matrix-col ${isPeak ? 'peak' : ''}`}
                      title={`${d.label}: ${duration(d.ms)} (${d.sessions} sesiones)`}
                    >
                      <div className="daily-matrix-bar-wrap">
                        <span className="daily-matrix-bar" style={{ height: `${pct}%` }} />
                      </div>
                      <small>{days.length <= 7 ? d.shortDay : idx % 4 === 0 ? d.label.split(' ')[0] : ''}</small>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="moodm-card">
              <div className="moodm-card-heading">
                <span>Tu ritmo · 24 horas</span>
                <small className="muted">Distribución por hora del día</small>
              </div>
              <div className="stats-hourly-spectrum">
                {hourlyDistribution.hours.map((ms, h) => {
                  const pct = Math.max(4, Math.round((ms / hourlyDistribution.maxH) * 100));
                  return (
                    <div
                      key={h}
                      className="spectrum-hour-col"
                      title={`${String(h).padStart(2, '0')}:00 — ${duration(ms)}`}
                    >
                      <div className="spectrum-hour-track">
                        <span className="spectrum-hour-fill" style={{ height: `${pct}%` }} />
                      </div>
                      <small>{h % 3 === 0 ? `${String(h).padStart(2, '0')}h` : ''}</small>
                    </div>
                  );
                })}
              </div>
              <div className="stats-daypart-pills">
                {hourlyDistribution.blocks.map(b => {
                  const share = periodRawMs > 0 ? Math.round((b.ms / periodRawMs) * 100) : 0;
                  return (
                    <div key={b.label} className="daypart-pill">
                      <small>{b.label}</small>
                      <strong>{share}%</strong>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="moodm-card">
              <div className="moodm-card-heading">
                <span>DOMINANCIA DE ARTISTAS & CUOTA DE TIEMPO</span>
                <Link to="/library">Catálogo →</Link>
              </div>
              {artistDominance.length ? (
                <div className="stats-dominance-list">
                  {artistDominance.map((g, idx) => (
                    <div className="stats-dominance-row" key={g.name}>
                      <span className="dominance-rank">{String(idx + 1).padStart(2, '0')}</span>
                      <Art filename={g.artwork} title={g.name} size={36} />
                      <div className="dominance-body">
                        <div className="dominance-label-line">
                          <strong>{g.name}</strong>
                          <span>
                            {duration(g.ms)} · <em>{g.sharePct}%</em>
                          </span>
                        </div>
                        <div className="dominance-bar-bg">
                          <div className="dominance-bar-fill" style={{ width: `${g.barPct}%` }} />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="muted">Aún no hay escuchas registradas en este periodo.</p>
              )}
            </section>

            <section className="moodm-card">
              <div className="moodm-card-heading">
                <span>INTENSIDAD POR DÍA DE LA SEMANA & ÁLBUMES</span>
              </div>
              <div className="stats-weekday-bars">
                {weekdayDistribution.map(w => (
                  <div key={w.name} className="weekday-row">
                    <span className="weekday-name">{w.name}</span>
                    <div className="weekday-bar-track">
                      <div className="weekday-bar-fill" style={{ width: `${Math.max(2, w.pct)}%` }} />
                    </div>
                    <small className="weekday-val">{duration(w.ms)}</small>
                  </div>
                ))}
              </div>

              {topAlbums.length > 0 && (
                <>
                  <div className="moodm-card-heading" style={{ marginTop: 22, marginBottom: 12 }}>
                    <span>ÁLBUMES LÍDERES DEL PERIODO</span>
                  </div>
                  <div className="stats-mini-albums-grid">
                    {topAlbums.slice(0, 4).map(a => (
                      <div key={`${a.artist}-${a.album}`} className="stats-mini-album-item">
                        <Art filename={a.artwork} title={a.album} size={44} />
                        <div>
                          <strong title={a.album}>{a.album}</strong>
                          <small title={a.artist}>
                            {a.artist} · {duration(a.ms)}
                          </small>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </section>
          </div>
          <div style={{ marginTop: 18 }}>
            <PulseCompactCard periodDays={period} />
          </div>
        </>
      )}
    </div>
  );
}

const SETTINGS_SECTIONS = [
  'Personalización',
  'General',
  'Notificaciones',
  'Widget de Escritorio',
  'Música y Calidad',
  'Seguimiento',
  'Spotify',
  'Cuenta',
  'Privacidad de la cuenta',
  'Privacidad y seguridad',
  'Seguridad MESH',
  'Biblioteca y Datos',
  'Caché',
  'Acerca de',
] as const;
type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

const SETTINGS_NAV_GROUPS: Array<{ label: string; items: SettingsSection[] }> = [
  { label: 'Apariencia y lectura', items: ['Personalización', 'General', 'Notificaciones', 'Widget de Escritorio'] },
  { label: 'Audio y detección', items: ['Música y Calidad', 'Seguimiento', 'Spotify'] },
  { label: 'Cuenta y privacidad', items: ['Cuenta', 'Privacidad de la cuenta', 'Privacidad y seguridad', 'Seguridad MESH'] },
  { label: 'Sistema y datos', items: ['Biblioteca y Datos', 'Caché', 'Acerca de'] },
];

const SETTINGS_SECTION_DESCRIPTIONS: Record<SettingsSection, string> = {
  Personalización: 'Separa y ajusta la paleta de colores, el motor de fondo en vivo y el diseño de las letras.',
  General: 'Preferencias básicas de idioma, comportamiento y ventana en Windows.',
  Notificaciones: 'Activa y personaliza las notificaciones dentro de Moodm y en Windows.',
  'Widget de Escritorio': 'Configura el mini-reproductor flotante para tener tu música siempre a mano.',
  'Música y Calidad': 'Control de reproducción, transposición tonal y pruebas locales de audio.',
  Seguimiento: 'Controla el detector multimedia local y el registro de tus escuchas.',
  Spotify: 'Puente GSMTC de Windows y estado de conexión con tu reproductor.',
  Cuenta: 'Sesión activa, cambio rápido de cuentas, acceso con Google y verificación de correo.',
  'Privacidad de la cuenta': 'Define quién puede ver tu perfil, actividad reciente, estadísticas y favoritos.',
  'Privacidad y seguridad': 'Protección local, sesiones activas, clave de emergencia y contraseña.',
  'Seguridad MESH': 'Autenticación avanzada con llaves de paso y aprobación de dispositivos.',
  'Biblioteca y Datos': 'Exportación de historial, respaldo local y gestión de tu archivo musical.',
  Caché: 'Libera archivos temporales de portadas y letras sin perder tu historial ni sesiones.',
  'Acerca de': 'Versión instalada, diagnóstico y detalles técnicos de Moodm.',
};

export function Settings() {
  const { snapshot, error: engineError, libraryStatus, sessions, favorites } = useMoodm();
  const { t, locale, setLocale } = useTranslation();
  const accountUser = useAuthStore(s => s.user);
  const connectAccount = useAuthStore(s => s.connectAccount);
  const logoutAccount = useAuthStore(s => s.logout);
  const completeOAuthLogin = useAuthStore(s => s.completeOAuthLogin);
  const [settingsSwitcherMode, setSettingsSwitcherMode] = useState<'list' | 'login' | 'register' | null>(null);
  const [accountSwitchNotice, setAccountSwitchNotice] = useState<string | null>(null);
  const [verifyEmailInput, setVerifyEmailInput] = useState('');
  const [verifyCodeInput, setVerifyCodeInput] = useState('');
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyMsg, setVerifyMsg] = useState<string | null>(null);
  const [verifyIsError, setVerifyIsError] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);

  useEffect(() => {
    if (accountUser?.email && !verifyEmailInput) {
      setVerifyEmailInput(accountUser.email);
    }
  }, [accountUser?.email, verifyEmailInput]);

  useEffect(() => {
    return window.moodmElectron?.onOAuthCompleted?.((res) => {
      setGoogleBusy(false);
      if (res?.ok && res.user) {
        completeOAuthLogin?.(res.user);
        setAccountSwitchNotice(`Sesión iniciada con Google (@${res.user.username || res.user.email})`);
        window.setTimeout(() => setAccountSwitchNotice(null), 4000);
      } else if (res && !res.ok) {
        setVerifyIsError(true);
        setVerifyMsg(res.message || 'No se pudo completar el acceso con Google.');
      }
    });
  }, [completeOAuthLogin]);
  const [section, setSection] = useState<SettingsSection>('Personalización');
  const [query, setQuery] = useState('');
  const [cacheBytes, setCacheBytes] = useState<number | null>(null);
  const [cacheBusy, setCacheBusy] = useState(false);
  const [cacheNotice, setCacheNotice] = useState<string | null>(null);

  useEffect(() => {
    if (section !== 'Caché') return;
    let cancelled = false;
    void window.moodmElectron?.getAppCacheSize?.().then((res) => {
      if (!cancelled && res?.ok) setCacheBytes(res.bytes);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [section]);

  const handleClearAppCache = async () => {
    setCacheBusy(true);
    setCacheNotice(null);
    try {
      // Clear safe in-memory/localStorage lyric & translation caches (never session or MESH keys)
      clearArtworkMemoryCache();
      clearPublicArtworkCache();
      try {
        const keysToRemove: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && /^(moodm_lyrics_|moodm_trans_|moodm_cover_cache_|moodm_search_cache_)/i.test(k)) {
            keysToRemove.push(k);
          }
        }
        keysToRemove.forEach((k) => localStorage.removeItem(k));
        if (typeof caches !== 'undefined') {
          const names = await caches.keys();
          await Promise.all(names.map((n) => caches.delete(n)));
        }
      } catch {}

      const res = await window.moodmElectron?.clearAppCache?.();
      const mb = res?.clearedBytes ? (res.clearedBytes / (1024 * 1024)).toFixed(2) : '0.00';
      setCacheBytes(0);
      setCacheNotice(
        res?.ok
          ? `Caché borrado (${mb} MB liberados). Tu sesión de Moodm, llaves MESH y biblioteca siguen intactas.`
          : 'Caché local limpiado.',
      );
    } finally {
      setCacheBusy(false);
    }
  };
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const track = snapshot?.Observed || snapshot?.Current;
  const [lyricsFx, setLyricsFx] = useLyricsPersonalization();
  const translationPrefs = useTranslationPreferences();
  const pllEnabled = usePlaybackClockSettings(s => s.enabled);
  const setPllEnabled = usePlaybackClockSettings(s => s.setEnabled);
  const voiceSyncEnabled = usePlaybackClockSettings(s => s.voiceSyncEnabled);
  const setVoiceSyncEnabled = usePlaybackClockSettings(s => s.setVoiceSyncEnabled);
  const limitVocalWhenCalibrated = usePlaybackClockSettings(s => s.limitVocalWhenCalibrated);
  const setLimitVocalWhenCalibrated = usePlaybackClockSettings(s => s.setLimitVocalWhenCalibrated);

  const [autoCoverPalette, setAutoCoverPalette] = useState(() => {
    try {
      return localStorage.getItem('moodm_auto_cover_palette') !== 'false';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    const sync = () => {
      try { setAutoCoverPalette(localStorage.getItem('moodm_auto_cover_palette') !== 'false'); } catch {}
    };
    window.addEventListener('moodm:settings-changed', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('moodm:settings-changed', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const [interactiveBg, setInteractiveBg] = useState(() => {
    try {
      return localStorage.getItem('moodm_interactive_bg') !== 'false';
    } catch {
      return true;
    }
  });
  const [lyricAnim, setLyricAnim] = useState(() => {
    try {
      return localStorage.getItem('moodm_lyric_anim') || 'fluid';
    } catch {
      return 'fluid';
    }
  });
  const [translateLyrics, setTranslateLyrics] = useState(() => {
    try {
      return localStorage.getItem('moodm_translate_lyrics') === 'true';
    } catch {
      return false;
    }
  });
  const [lyricSize, setLyricSize] = useState(() => {
    try {
      return localStorage.getItem('moodm_lyric_size') || 'normal';
    } catch {
      return 'normal';
    }
  });

  const [pitchSemitones, setPitchSemitones] = useState(0);
  const [audioFileLoaded, setAudioFileLoaded] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const sections = SETTINGS_SECTIONS.filter(item =>
    item.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())
  );

  const toggleAutoCoverPalette = () => {
    const next = !autoCoverPalette;
    setAutoCoverPalette(next);
    try {
      localStorage.setItem('moodm_auto_cover_palette', String(next));
      window.dispatchEvent(new Event('moodm:settings-changed'));
    } catch {}
  };

  const tracking = async () => {
    if (!snapshot || busy) return;
    setBusy(true);
    try {
      if (!window.moodmElectron?.moodmAgent) throw new Error();
      const result = await window.moodmElectron.moodmAgent(
        snapshot.Tracking ? 'pause-tracking' : 'resume-tracking'
      );
      if (!result || typeof result !== 'object' || (result as any).Tracking !== !snapshot.Tracking) throw new Error();
      setError('');
    } catch {
      setError('No se pudo cambiar el seguimiento.');
    } finally {
      setBusy(false);
    }
  };

  const widget = async () => {
    try {
      if (!window.moodmElectron?.toggleOverlay) throw new Error();
      await window.moodmElectron.toggleOverlay();
      setError('');
    } catch {
      setError('No se pudo abrir el widget.');
    }
  };

  const select = (value: SettingsSection) => {
    setSection(value);
    setError('');
  };

  const toggleInteractiveBg = () => {
    const next = !interactiveBg;
    setInteractiveBg(next);
    try {
      localStorage.setItem('moodm_interactive_bg', String(next));
      window.dispatchEvent(new Event('moodm:settings-changed'));
      window.dispatchEvent(new Event('moodm:appearance-changed'));
    } catch {}
  };

  const toggleTranslateLyrics = () => {
    const next = !translateLyrics;
    setTranslateLyrics(next);
    try {
      localStorage.setItem('moodm_translate_lyrics', String(next));
      window.dispatchEvent(new Event('moodm:settings-changed'));
    } catch {}
  };

  const handleAudioFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setAudioFileLoaded(file.name);
      try {
        const url = URL.createObjectURL(file);
        const audio = new Audio(url);
        audio.play().catch(() => {});
      } catch {}
    }
  };

  return (
    <div className="mset-shell">
      <header className="mset-header">
        <div>
          <span className="mset-header-kicker">CENTRO DE CONTROL · MOODM</span>
          <h1>Configuración</h1>
          <p>Cada apartado separado con contraste alto para leer y ajustar sin distracciones del fondo.</p>
        </div>
        <div className="mset-search-wrap">
          <input
            aria-label="Buscar configuración"
            placeholder="Buscar sección…"
            value={query}
            onChange={e => setQuery(e.target.value)}
          />
        </div>
      </header>

      <div className="mset-workspace">
        <aside className="mset-sidebar">
          <nav aria-label="Secciones de configuración">
            {SETTINGS_NAV_GROUPS.map(group => {
              const filtered = group.items.filter(item =>
                item.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())
              );
              if (!filtered.length) return null;
              return (
                <div className="mset-nav-group" key={group.label}>
                  <span className="mset-nav-group-label">{group.label}</span>
                  {filtered.map(item => (
                    <button
                      key={item}
                      type="button"
                      className={`mset-nav-btn ${section === item ? 'selected' : ''}`}
                      aria-current={section === item ? 'page' : undefined}
                      onClick={() => select(item)}
                    >
                      {item}
                    </button>
                  ))}
                </div>
              );
            })}
            {!sections.length && <p className="muted" style={{ padding: '8px 10px' }}>No hay secciones con ese nombre.</p>}
          </nav>
        </aside>

        <div className="mset-main">
          <div className="mset-section-head">
            <h2>{section}</h2>
            <p>{SETTINGS_SECTION_DESCRIPTIONS[section]}</p>
          </div>

          {section === 'Personalización' && (
            <>
              <section className="mset-card">
                <div className="mset-card-head">
                  <h3>1. Paleta cromática y ambiente</h3>
                  <p>Elige la paleta base o permite que Moodm adapte el color a cada portada automáticamente.</p>
                </div>
                <AppearancePalette />
                <div className="mset-row">
                  <div className="mset-row-copy">
                    <strong>Paleta automática por portada</strong>
                    <small>Adapta controles, gráficas y acentos a la carátula actual con tonos equilibrados.</small>
                  </div>
                  <button
                    type="button"
                    className={`mset-toggle ${autoCoverPalette ? 'active' : ''}`}
                    onClick={toggleAutoCoverPalette}
                  >
                    {autoCoverPalette ? 'Activada (Automática)' : 'Desactivada'}
                  </button>
                </div>
                <div className="mset-row">
                  <div className="mset-row-copy">
                    <strong>Iluminación ambiental reactiva</strong>
                    <small>Efecto de halo suave que proyecta los tonos de la música sobre la ventana.</small>
                  </div>
                  <button
                    type="button"
                    className={`mset-toggle ${interactiveBg ? 'active' : ''}`}
                    onClick={toggleInteractiveBg}
                  >
                    {interactiveBg ? 'Activado' : 'Desactivado'}
                  </button>
                </div>
              </section>

              <section className="mset-card">
                <div className="mset-card-head">
                  <h3>2. Pantalla y motores de fondo en vivo</h3>
                  <p>Prueba en el lienzo interactivo cada motor visual antes de aplicarlo a la app.</p>
                </div>
                <BackgroundDisplaySettings />
                <PixelEditionSettings />
              </section>

              <section className="mset-card">
                <div className="mset-card-head">
                  <h3>3. Motor de letras y lectura</h3>
                  <p>Ajusta la animación de cada verso, traducción en vivo y escala tipográfica.</p>
                </div>
              </section>

              <div className="moodm-setting">
                <div>
                  Reloj maestro PLL y compensación de latencia
                  <small>Suaviza las letras con filtro alfa-beta y compensa el retraso de salida Bluetooth/audio.</small>
                </div>
                <button
                  type="button"
                  onClick={() => setPllEnabled(!pllEnabled)}
                >
                  {pllEnabled ? 'Activado' : 'Desactivado'}
                </button>
              </div>

              <div className="moodm-setting">
                <div>
                  Sincronización adaptativa a la par de la voz
                  <small>Detecta velocidad de reproducción, atrasos de señal y entradas vocales para alinear cada verso.</small>
                </div>
                <button
                  type="button"
                  onClick={() => setVoiceSyncEnabled(!voiceSyncEnabled)}
                >
                  {voiceSyncEnabled ? 'Activado' : 'Desactivado'}
                </button>
              </div>

              <div className="moodm-setting" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                <div style={{ marginBottom: '10px' }}>
                  Estilo cinético de letras sincronizadas
                  <small>Define la animación al compás de la voz y las sílabas.</small>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px' }}>
                  {[
                    {
                      id: 'fluid',
                      title: 'Fluida (Sílaba por sílaba)',
                      desc: 'Barrido suave palabra por palabra con interpolación acústica',
                    },
                    {
                      id: 'glow',
                      title: 'Resplandor de Estudio',
                      desc: 'Brillo y luminiscencia en la línea vocal en reproducción',
                    },
                    {
                      id: 'typewriter',
                      title: 'Máquina de escribir',
                      desc: 'Aparición instantánea y nítida de cada carácter',
                    },
                    {
                      id: 'fade',
                      title: 'Salto suave & Profundidad',
                      desc: 'Profundidad de campo y desenfoque cinemático',
                    },
                  ].map(style => (
                    <button
                      key={style.id}
                      type="button"
                      onClick={() => {
                        setLyricAnim(style.id);
                        try {
                          localStorage.setItem('moodm_lyric_anim', style.id);
                          window.dispatchEvent(new Event('moodm:settings-changed'));
                        } catch {}
                      }}
                      style={{
                        padding: '12px',
                        borderRadius: '10px',
                        border:
                          lyricAnim === style.id
                            ? '1px solid #ffffff'
                            : '1px solid rgba(255,255,255,0.08)',
                        background:
                          lyricAnim === style.id
                            ? 'rgba(255, 255, 255, 0.12)'
                            : 'rgba(255,255,255,0.02)',
                        textAlign: 'left',
                        cursor: 'pointer',
                      }}
                    >
                      <div
                        style={{
                          fontWeight: 600,
                          fontSize: '13px',
                          color: lyricAnim === style.id ? '#ffffff' : '#fff',
                          marginBottom: '4px',
                        }}
                      >
                        {style.title}
                      </div>
                      <div style={{ fontSize: '11.5px', color: '#94a3b8', lineHeight: 1.35 }}>{style.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="moodm-setting">
                <div>
                  Traducción neuronal de letras
                  <small>Subtítulos en español bajo cada verso de la canción en tiempo real.</small>
                </div>
                <button onClick={toggleTranslateLyrics}>{translateLyrics ? 'Activado' : 'Desactivado'}</button>
              </div>

              <div className="moodm-setting">
                <div>
                  Escala tipográfica en Letras
                  <small>Ajusta el tamaño del verso en el modo inmersivo de estudio.</small>
                </div>
                <select
                  aria-label="Escala tipográfica de letras"
                  value={lyricSize}
                  onChange={e => {
                    setLyricSize(e.target.value);
                    try {
                      localStorage.setItem('moodm_lyric_size', e.target.value);
                      window.dispatchEvent(new Event('moodm:settings-changed'));
                    } catch {}
                  }}
                  className="moodm-setting-select"
                >
                  <option value="small">Compacto (22 px)</option>
                  <option value="normal">Estudio (28 px)</option>
                  <option value="large">Escenario (34 px)</option>
                </select>
              </div>

              <div className="moodm-setting" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 12 }}>
                <div>
                  <strong style={{ fontSize: 14, color: '#fff' }}>Personalización visual en Letras</strong>
                  <small style={{ display: 'block', marginTop: 4 }}>
                    Aplica acabados fotográficos, profundidad óptica e idiomas directamente sobre el modo Letras.
                  </small>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
                  <button
                    type="button"
                    onClick={() => setLyricsFx({ directFlash: !lyricsFx.directFlash })}
                    style={{
                      padding: 12,
                      borderRadius: 12,
                      border: lyricsFx.directFlash ? '1px solid #ffffff' : '1px solid rgba(255,255,255,0.1)',
                      background: lyricsFx.directFlash ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.03)',
                      textAlign: 'left',
                    }}
                  >
                    <strong style={{ display: 'block', fontSize: 13, color: '#fff' }}>
                      Direct Flash Photography
                    </strong>
                    <small style={{ color: '#94a3b8' }}>
                      {lyricsFx.directFlash ? 'Activado — Alto contraste e impacto editorial' : 'Desactivado'}
                    </small>
                  </button>

                  <button
                    type="button"
                    onClick={() => setLyricsFx({ dithering: !lyricsFx.dithering })}
                    style={{
                      padding: 12,
                      borderRadius: 12,
                      border: lyricsFx.dithering ? '1px solid #ffffff' : '1px solid rgba(255,255,255,0.1)',
                      background: lyricsFx.dithering ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.03)',
                      textAlign: 'left',
                    }}
                  >
                    <strong style={{ display: 'block', fontSize: 13, color: '#fff' }}>Dithering</strong>
                    <small style={{ color: '#94a3b8' }}>
                      {lyricsFx.dithering ? 'Activado — Trama de semitonos ordenada' : 'Desactivado'}
                    </small>
                  </button>

                  <button
                    type="button"
                    onClick={() => setLyricsFx({ grainNoise: !lyricsFx.grainNoise })}
                    style={{
                      padding: 12,
                      borderRadius: 12,
                      border: lyricsFx.grainNoise ? '1px solid #ffffff' : '1px solid rgba(255,255,255,0.1)',
                      background: lyricsFx.grainNoise ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.03)',
                      textAlign: 'left',
                    }}
                  >
                    <strong style={{ display: 'block', fontSize: 13, color: '#fff' }}>Grain Noise</strong>
                    <small style={{ color: '#94a3b8' }}>
                      {lyricsFx.grainNoise ? 'Activado — Grano analógico de película' : 'Desactivado'}
                    </small>
                  </button>

                  <button
                    type="button"
                    onClick={() => setLyricsFx({ depthBlur: !lyricsFx.depthBlur })}
                    style={{
                      padding: 12,
                      borderRadius: 12,
                      border: lyricsFx.depthBlur ? '1px solid #ffffff' : '1px solid rgba(255,255,255,0.1)',
                      background: lyricsFx.depthBlur ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.03)',
                      textAlign: 'left',
                    }}
                  >
                    <strong style={{ display: 'block', fontSize: 13, color: '#fff' }}>
                      Desenfoque de profundidad
                    </strong>
                    <small style={{ color: '#94a3b8' }}>
                      {lyricsFx.depthBlur ? 'Activado — Difumina versos lejanos al activo' : 'Desactivado'}
                    </small>
                  </button>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, marginTop: 4 }}>
                  <div className="moodm-setting" style={{ padding: 0, border: 0 }}>
                    <div>
                      Idioma original (Pronunciación)
                      <small>Idioma base de lectura fonética.</small>
                    </div>
                    <select
                      aria-label="Idioma base para pronunciación"
                      value={translationPrefs.source}
                      onChange={e => setTranslationLanguage('source', e.target.value)}
                      className="moodm-setting-select"
                    >
                      {translationLanguages.map(([code, label]) => (
                        <option key={code} value={code}>{label}</option>
                      ))}
                    </select>
                  </div>

                  <div className="moodm-setting" style={{ padding: 0, border: 0 }}>
                    <div>
                      Idioma destino (Traducción)
                      <small>Idioma al que se traducen los versos.</small>
                    </div>
                    <select
                      aria-label="Idioma destino de traducción"
                      value={translationPrefs.target}
                      onChange={e => setTranslationLanguage('target', e.target.value)}
                      className="moodm-setting-select"
                    >
                      {translationLanguages.filter(([c]) => c !== 'auto').map(([code, label]) => (
                        <option key={code} value={code}>{label}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            </>
          )}

          {section === 'General' && (
            <>
              <p className="muted">{t('moodm.settings.general_intro')}</p>

              <div
                className="moodm-setting"
                style={{ flexDirection: 'column', alignItems: 'stretch', gap: 14 }}
              >
                <div>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                    <LuLanguages size={16} />
                    {t('moodm.settings.language_title')}
                  </span>
                  <small>{t('moodm.settings.language_desc')}</small>
                </div>
                <div
                  role="radiogroup"
                  aria-label={t('moodm.settings.language_title')}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(156px, 1fr))',
                    gap: 8,
                  }}
                >
                  {SUPPORTED_APP_LANGUAGES.map((lang) => {
                    const active = lang.code === locale;
                    return (
                      <button
                        key={lang.code}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setLocale(lang.code)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          padding: '10px 12px',
                          borderRadius: 12,
                          border: active
                            ? '1px solid rgba(255, 255, 255, 0.42)'
                            : '1px solid rgba(255, 255, 255, 0.1)',
                          background: active
                            ? 'rgba(255, 255, 255, 0.14)'
                            : 'rgba(255, 255, 255, 0.04)',
                          color: active ? '#ffffff' : 'rgba(255, 255, 255, 0.8)',
                          cursor: 'pointer',
                          textAlign: 'left',
                          transition: 'background 0.15s ease, border-color 0.15s ease',
                        }}
                      >
                        <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                          <span style={{ fontSize: 13.5, fontWeight: active ? 600 : 500 }}>
                            {lang.nativeName}
                          </span>
                          <span style={{ fontSize: 11, opacity: 0.65 }}>
                            {lang.shortCode} · {lang.englishName}
                          </span>
                        </span>
                        {active && <LuCheck size={15} />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="moodm-setting">
                <div>
                  {t('moodm.settings.tracking_title')}
                  <small>{t('moodm.settings.tracking_desc')}</small>
                </div>
                <button disabled={!snapshot || busy} onClick={() => void tracking()}>
                  {snapshot?.Tracking ? t('moodm.settings.tracking_pause') : t('moodm.settings.tracking_resume')}
                </button>
              </div>
              <div className="moodm-setting">
                <div>
                  {t('moodm.settings.widget_title')}
                  <small>{t('moodm.settings.widget_desc')}</small>
                </div>
                <button onClick={() => void widget()}>{t('moodm.settings.widget_toggle')}</button>
              </div>
              <div className="moodm-setting">
                <div>
                  {t('moodm.settings.shortcuts_title')}
                  <small>{t('moodm.settings.shortcuts_desc')}</small>
                </div>
                <span style={{ fontSize: 12, color: '#9cb2c0' }}>
                  <code>Ctrl+K</code> {t('moodm.player.prev')} · <code>Ctrl+L</code> {t('moodm.player.pause')} · <code>Ctrl+Ñ</code> {t('moodm.player.next')}
                </span>
              </div>
            </>
          )}

          {section === 'Widget de Escritorio' && (
            <div style={{ marginTop: 8 }}>
              <OverlayTab searchQuery={query} />
            </div>
          )}

          {section === 'Música y Calidad' && (
            <>
              <p className="muted">Motor de procesamiento de audio en tiempo real y reproductor local integrado.</p>
              <div className="moodm-setting">
                <div>
                  Motor SoundTouchJS & Moodm Core
                  <small>Preservación de fase armónica sin distorsión metálica.</small>
                </div>
                <span style={{ color: '#ffffff', fontWeight: 600 }}>
                  Activo · Procesamiento Web Audio
                </span>
              </div>
              <div className="moodm-setting">
                <div>
                  Ajuste de Tono (Pitch Shifter)
                  <small>
                    Desplazamiento granular ({pitchSemitones >= 0 ? `+${pitchSemitones}` : pitchSemitones} semitonos).
                  </small>
                </div>
                <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                  <button onClick={() => setPitchSemitones(p => p - 1)}>−1 st</button>
                  <button onClick={() => setPitchSemitones(0)}>0</button>
                  <button onClick={() => setPitchSemitones(p => p + 1)}>+1 st</button>
                </div>
              </div>
              <div className="moodm-setting">
                <div>
                  Reproducir archivo de audio local
                  <small>Carga un archivo (.mp3, .flac, .wav, .m4a) directamente en el motor de estudio.</small>
                </div>
                <div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="audio/*"
                    style={{ display: 'none' }}
                    onChange={handleAudioFileInput}
                  />
                  <button onClick={() => fileInputRef.current?.click()}>
                    {audioFileLoaded ? `Reproduciendo: ${audioFileLoaded.slice(0, 18)}…` : 'Cargar audio local'}
                  </button>
                </div>
              </div>
            </>
          )}

          {section === 'Seguimiento' && (
            <>
              <p className="muted">
                {snapshot
                  ? snapshot.Tracking
                    ? 'Monitoreo activo'
                    : 'Monitoreo en pausa'
                  : engineError || 'Conectando con el motor local…'}
              </p>
              <div className="moodm-setting">
                <div>
                  Detector multimedia
                  <small>Registra las escuchas completadas en este equipo.</small>
                </div>
                <button disabled={!snapshot || busy} onClick={() => void tracking()}>
                  {snapshot?.Tracking ? 'Pausar seguimiento' : 'Reanudar seguimiento'}
                </button>
              </div>
              <div className="moodm-setting">
                <div>
                  Pista detectada actualmente
                  <small>{track ? `${track.Title} — ${cleanArtistName(track.Artist)}` : 'Sin reproducción activa'}</small>
                </div>
                <Link to="/activity">Ver actividad →</Link>
              </div>
            </>
          )}

          {section === 'Spotify' && (
            <>
              <p className="muted">
                La detección de Spotify Desktop utiliza la interfaz nativa GSMTC de Windows con lectura instantánea de metadatos.
              </p>
              <div className="moodm-setting">
                <div>
                  Puente GSMTC de Spotify & Windows
                  <small>Sincronización en tiempo real de título, artista, posición y portada.</small>
                </div>
                <span style={{ color: '#ffffff', fontWeight: 600 }}>Conectado</span>
              </div>
            </>
          )}

          {section === 'Biblioteca y Datos' && (
            <>
              <p className="muted">Tu biblioteca e historial permanecen íntegros y almacenados localmente en tu equipo.</p>
              <div className="moodm-setting">
                <div>
                  Almacenamiento local de Moodm
                  <small>%LOCALAPPDATA%\Moodm\WindowsMvp</small>
                </div>
                <span style={{ color: '#ffffff', fontWeight: 600 }}>
                  {libraryStatus === 'ready' ? 'Conectada' : 'Sincronizando'}
                </span>
              </div>
              <p className="muted">
                {libraryStatus === 'ready'
                  ? `${sessions.length.toLocaleString('es-MX')} sesiones consolidadas · ${favorites.length} canciones favoritas`
                  : 'Consultando historial local…'}
              </p>
              <ExportHistory />
            </>
          )}

          {section === 'Caché' && (
            <>
              <p className="muted">
                Limpia archivos temporales, caché HTTP, shaders GPU, portadas en caché y letras temporales para mantener Moodm rápido. Tu cuenta, llaves MESH y biblioteca no se eliminan.
              </p>
              <div className="moodm-setting">
                <div>
                  Caché de la aplicación
                  <small>
                    {cacheBytes === null
                      ? 'Calculando tamaño actual…'
                      : cacheBytes > 1024 * 1024
                      ? `Espacio ocupado: ${(cacheBytes / (1024 * 1024)).toFixed(2)} MB`
                      : `Espacio ocupado: ${(cacheBytes / 1024).toFixed(1)} KB`}
                  </small>
                </div>
                <button disabled={cacheBusy} onClick={() => void handleClearAppCache()}>
                  {cacheBusy ? 'Borrando caché…' : 'Borrar caché ahora'}
                </button>
              </div>
              {cacheNotice && (
                <div className="moodm-setting" style={{ borderColor: 'rgba(52, 211, 153, 0.35)' }}>
                  <div>
                    <span style={{ color: '#6ee7b7', fontWeight: 600 }}>{cacheNotice}</span>
                    <small>Puedes recargar la ventana para aplicar los recursos limpios al instante.</small>
                  </div>
                  <button onClick={() => window.location.reload()}>Recargar app</button>
                </div>
              )}
            </>
          )}

          {section === 'Cuenta' && (
            <>
              <p className="muted">
                Gestiona tus sesiones en este equipo. Cada cuenta adicional comienza con estadísticas desde cero en un perfil aislado sin alterar tu base de datos principal.
              </p>

              {accountSwitchNotice && (
                <div className="moodm-setting" style={{ borderColor: 'rgba(255,255,255,0.22)' }}>
                  <strong style={{ color: '#fff' }}>{accountSwitchNotice}</strong>
                </div>
              )}

              <div className="moodm-setting">
                <div>
                  Sesión activa
                  <small>
                    {accountUser
                      ? `${accountUser.displayName || 'Moodm'} · @${accountUser.username || 'user'}${accountUser.email ? ` (${accountUser.email})` : ''}`
                      : 'Modo estudio local activo'}
                  </small>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <button type="button" onClick={() => setSettingsSwitcherMode('list')}>
                    Cambiar de cuenta
                  </button>
                  {!accountUser ? (
                    <button type="button" onClick={() => setSettingsSwitcherMode('login')}>
                      Iniciar sesión
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        void logoutAccount?.();
                      }}
                    >
                      Cerrar sesión
                    </button>
                  )}
                </div>
              </div>

              <div className="moodm-setting">
                <div>
                  Agregar o crear cuenta nueva
                  <small>
                    Inicia otra cuenta existente o registra una cuenta limpia que inicia con 0 minutos y 0 canciones.
                  </small>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <button type="button" onClick={() => setSettingsSwitcherMode('login')}>
                    Iniciar otra cuenta
                  </button>
                  <button type="button" onClick={() => setSettingsSwitcherMode('register')}>
                    Crear cuenta desde cero
                  </button>
                  <button
                    type="button"
                    disabled={googleBusy}
                    onClick={async () => {
                      setVerifyMsg(null);
                      setGoogleBusy(true);
                      try {
                        const res = await window.moodmElectron?.moodmAccount?.({
                          action: 'oauth-start',
                          provider: 'google',
                        });
                        if (!res?.ok) {
                          setGoogleBusy(false);
                          setVerifyIsError(true);
                          setVerifyMsg(res?.message || 'No se pudo iniciar la ventana de Google.');
                        }
                      } catch {
                        setGoogleBusy(false);
                        setVerifyIsError(true);
                        setVerifyMsg('No se pudo conectar con Google.');
                      }
                    }}
                  >
                    {googleBusy ? 'Esperando Google…' : 'Entrar con Google'}
                  </button>
                </div>
              </div>

              <div className="moodm-setting" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <div>
                    Verificación de correo electrónico (Resend)
                    <small>
                      {accountUser?.emailVerified
                        ? `Correo verificado (${accountUser.email}).`
                        : 'Confirma tu correo con un código de 6 caracteres enviado mediante Resend para proteger tu cuenta y recuperación.'}
                    </small>
                  </div>
                  <span
                    style={{
                      padding: '4px 10px',
                      borderRadius: 999,
                      fontSize: 11,
                      fontWeight: 600,
                      border: `1px solid ${accountUser?.emailVerified ? 'rgba(110, 231, 183, 0.4)' : 'rgba(251, 191, 36, 0.35)'}`,
                      background: accountUser?.emailVerified ? 'rgba(110, 231, 183, 0.14)' : 'rgba(251, 191, 36, 0.12)',
                      color: accountUser?.emailVerified ? '#6ee7b7' : '#fcd34d',
                    }}
                  >
                    {accountUser?.emailVerified ? 'Verificado' : 'Pendiente'}
                  </span>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                  <input
                    type="email"
                    placeholder="correo@ejemplo.com"
                    value={verifyEmailInput}
                    onChange={(e) => setVerifyEmailInput(e.target.value)}
                    style={{
                      flex: '1 1 200px',
                      padding: '8px 12px',
                      borderRadius: 10,
                      border: '1px solid rgba(255,255,255,0.14)',
                      background: 'rgba(255,255,255,0.04)',
                      color: '#fff',
                      fontSize: 13,
                    }}
                  />
                  <button
                    type="button"
                    disabled={verifyBusy || !verifyEmailInput.trim()}
                    onClick={async () => {
                      setVerifyBusy(true);
                      setVerifyMsg(null);
                      setVerifyIsError(false);
                      try {
                        const res = await window.moodmElectron?.moodmAccount?.({
                          action: 'send-verification-email',
                          email: verifyEmailInput.trim().toLowerCase(),
                        });
                        if (res?.ok) {
                          setVerifyMsg(res.message || 'Enviamos el código de verificación a tu correo.');
                        } else {
                          setVerifyIsError(true);
                          setVerifyMsg(res?.message || 'No se pudo enviar el correo de verificación.');
                        }
                      } catch {
                        setVerifyIsError(true);
                        setVerifyMsg('Error de conexión al enviar el código.');
                      } finally {
                        setVerifyBusy(false);
                      }
                    }}
                  >
                    {verifyBusy ? 'Enviando…' : 'Enviar código'}
                  </button>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                  <input
                    type="text"
                    placeholder="Código de 6 caracteres"
                    value={verifyCodeInput}
                    onChange={(e) => setVerifyCodeInput(e.target.value.toUpperCase())}
                    maxLength={8}
                    style={{
                      flex: '1 1 160px',
                      padding: '8px 12px',
                      borderRadius: 10,
                      border: '1px solid rgba(255,255,255,0.14)',
                      background: 'rgba(255,255,255,0.04)',
                      color: '#fff',
                      fontSize: 13,
                      letterSpacing: '0.16em',
                      textTransform: 'uppercase',
                    }}
                  />
                  <button
                    type="button"
                    disabled={verifyBusy || verifyCodeInput.trim().length < 6}
                    onClick={async () => {
                      setVerifyBusy(true);
                      setVerifyMsg(null);
                      setVerifyIsError(false);
                      try {
                        const res = await window.moodmElectron?.moodmAccount?.({
                          action: 'verify-email-code',
                          email: verifyEmailInput.trim().toLowerCase(),
                          code: verifyCodeInput.trim().toUpperCase(),
                        });
                        if (res?.ok && res.emailVerified) {
                          setVerifyCodeInput('');
                          setVerifyMsg(res.message || 'Correo verificado correctamente.');
                          if (accountUser) {
                            completeOAuthLogin?.({ ...accountUser, emailVerified: true });
                          }
                        } else {
                          setVerifyIsError(true);
                          setVerifyMsg(res?.message || 'El código no es válido o expiró.');
                        }
                      } catch {
                        setVerifyIsError(true);
                        setVerifyMsg('Error al verificar el código.');
                      } finally {
                        setVerifyBusy(false);
                      }
                    }}
                  >
                    Confirmar código
                  </button>
                </div>

                {verifyMsg && (
                  <small style={{ color: verifyIsError ? '#fca5a5' : '#6ee7b7', fontWeight: 500 }}>
                    {verifyMsg}
                  </small>
                )}
              </div>

              {settingsSwitcherMode !== null && (
                <AccountSwitcherModal
                  isOpen={true}
                  initialView={settingsSwitcherMode}
                  onClose={() => setSettingsSwitcherMode(null)}
                  onAccountSwitched={(uname) => {
                    setAccountSwitchNotice(`Sesión cambiada correctamente a @${uname}`);
                    window.setTimeout(() => setAccountSwitchNotice(null), 3500);
                  }}
                />
              )}
            </>
          )}

          {section === 'Notificaciones' && <NotificationsSettingsSection />}

          {section === 'Privacidad de la cuenta' && <AccountPrivacySection />}

          {section === 'Privacidad y seguridad' && <PrivacySecuritySection />}

          {section === 'Seguridad MESH' && (
            <div style={{ marginTop: 8 }}>
              <MeshSecurityTab searchQuery={query} />
            </div>
          )}

          {section === 'Acerca de' && (
            <div style={{ marginTop: 8 }}>
              <AboutTab searchQuery={query} />
            </div>
          )}

          {error && <p role="status">{error}</p>}
        </div>
      </div>
    </div>
  );
}

export function Profile() {
  const navigate = useNavigate();
  const user = useAuthStore(s => s.user);
  const logout = useAuthStore(s => s.logout);
  const connectAccount = useAuthStore(s => s.connectAccount);
  const updateAccountProfile = useAuthStore(s => s.updateProfile);
  const [accountError, setAccountError] = useState('');
  const [accountBusy, setAccountBusy] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [accountToast, setAccountToast] = useState<string | null>(null);
  const [customization, setCustomization] = useState<ProfileCustomization>(() => loadProfileCustomization(user));
  const [draft, setDraft] = useState<ProfileCustomization>(() => loadProfileCustomization(user));
  const [editingProfile, setEditingProfile] = useState(false);

  useEffect(() => {
    const next = loadProfileCustomization(user);
    setCustomization(next);
    setDraft(next);
    setEditingProfile(false);
    setAccountError('');
  }, [user?.id, user?.username, user?.displayName, user?.avatarUrl, user?.bio]);
  const { sessions: rawSessions, libraryStatus, favorites } = useMoodm();
  const sessions = useMemo(
    () => rawSessions.filter(s => !isPromotionalOrNonMusicSession(s)),
    [rawSessions]
  );
  const profileLocation = useLocation();
  const [tab, setTab] = useState<'Resumen' | 'Estadísticas' | 'Favoritos' | 'Medallas' | 'Actividad'>(new URLSearchParams(profileLocation.search).get('tab') === 'medallas' ? 'Medallas' : 'Resumen');

  const medals = useMemo(() => evaluateAchievements(rawSessions), [rawSessions]);
  const valid = useMemo(() => sessions.filter(s => !s.Excluded), [sessions]);
  const tracks = useMemo(() => new Set(valid.map(s => s.TrackId || s.Title).filter(Boolean)), [valid]);
  const artists = useMemo(
    () => new Set(valid.map(s => cleanArtistName(s.Artist)).filter(n => n && !isNonMusicArtistName(n))),
    [valid]
  );
  const albums = useMemo(
    () => new Set(valid.filter(s => s.Album).map(s => normalizeAlbumCanonicalKey(s.Artist, s.Album)).filter(Boolean)),
    [valid]
  );
  const periodRawMs = useMemo(() => valid.reduce((a, s) => a + s.ListenedMs, 0), [valid]);
  const totalMs = useMonotonicListeningMs(rawSessions);
  const shownProfile = editingProfile ? draft : customization;

  const ranking = useCallback(
    (field: 'Artist' | 'Album' | 'Title') => {
      const values = new Map<string, { name: string; sub: string; ms: number; artwork?: string }>();
      valid.forEach(s => {
        const rawName = field === 'Artist' ? cleanArtistName(s.Artist) : s[field];
        if (!rawName) return;
        const key = rawName.toLowerCase();
        const sub = field === 'Title' ? cleanArtistName(s.Artist) : field === 'Album' ? cleanArtistName(s.Artist) : '';
        const cur = values.get(key) || { name: rawName, sub, ms: 0, artwork: s.ArtworkPath };
        cur.ms += s.ListenedMs;
        if (!cur.artwork && s.ArtworkPath) cur.artwork = s.ArtworkPath;
        values.set(key, cur);
      });
      const sorted = [...values.values()].sort((a, b) => b.ms - a.ms).slice(0, 5);
      const maxVal = Math.max(1, sorted[0]?.ms || 1);
      return sorted.map(item => ({ ...item, pct: Math.round((item.ms / maxVal) * 100) }));
    },
    [valid]
  );

  const sonicSignature = useMemo(() => {
    const hours = new Array<number>(24).fill(0);
    valid.forEach(s => {
      const h = new Date(s.StartedAt).getHours();
      if (!isNaN(h)) hours[h] += s.ListenedMs;
    });
    const peakH = hours.indexOf(Math.max(...hours));
    const archetype =
      peakH >= 21 || peakH < 5
        ? 'Explorador Nocturno'
        : peakH >= 5 && peakH < 12
        ? 'Arquitecto Matutino'
        : 'Curador Vespertino';
    const topArt = ranking('Artist')[0]?.name || 'En descubrimiento';
    const unlockedCount = medals.filter(m => m.unlocked).length;
    return { archetype, topArt, unlockedCount };
  }, [valid, ranking, medals]);

  return (
    <div className="moodm-profile-view">
      {/* 1. SEPARATED PANORAMIC BANNER STAGE */}
      <div
        className="moodm-profile-banner-stage"
        style={{ '--profile-accent': shownProfile.accentColor } as React.CSSProperties}
      >
        <div
          className="moodm-profile-banner-canvas"
          style={{
            backgroundImage: shownProfile.bannerData
              ? `linear-gradient(180deg, rgba(6,10,14,0.1) 0%, rgba(6,10,14,0.75) 100%), url(${shownProfile.bannerData})`
              : undefined,
          }}
        >
          <div className="banner-shine-overlay" />
          <div className="banner-top-badges">
            <span className="banner-badge-live">
              <LuRadio size={12} /> {sonicSignature.archetype.toUpperCase()}
            </span>
            <button
              type="button"
              className="banner-quick-edit-btn"
              onClick={() => {
                setDraft(customization);
                setEditingProfile(true);
              }}
            >
              <LuPalette size={13} />
              <span>Personalizar Banner e Identidad</span>
            </button>
          </div>
          <div className="banner-bottom-accent-line" />
        </div>
      </div>

      {/* 2. DEDICATED SEPARATED INFO DECK */}
      <section
        className="moodm-profile-info-deck"
        style={{ '--profile-accent': shownProfile.accentColor } as React.CSSProperties}
      >
        <div className="profile-deck-main-row">
          <div className="profile-deck-avatar-wrap" style={{ position: 'relative' }}>
            <div className="profile-deck-avatar-halo" />
            <div className="moodm-profile-avatar">
              {shownProfile.avatarData ? (
                <img src={shownProfile.avatarData} alt="Tu avatar" />
              ) : (
                (shownProfile.displayName || 'M').slice(0, 1).toUpperCase()
              )}
            </div>
            {getAvatarFrameSrc(shownProfile.avatarFrame) && (
              <img
                src={getAvatarFrameSrc(shownProfile.avatarFrame)!}
                alt="Marco de perfil"
                style={{
                  position: 'absolute',
                  inset: 0,
                  width: '100%',
                  height: '100%',
                  objectFit: 'contain',
                  pointerEvents: 'none',
                  transform: 'scale(1.34)',
                  zIndex: 4,
                }}
              />
            )}
          </div>

          <div className="profile-deck-identity">
            <div className="profile-title-line">
              <h1 className="profile-hero-name">{shownProfile.displayName || 'Tu perfil'}</h1>
              <span className="moodm-profile-badge">{shownProfile.roleBadge}</span>
              <span className="studio-tag-subtle">
                <LuTrophy size={11} /> {sonicSignature.unlockedCount}/{medals.length} medallas
              </span>
            </div>

            <div className="profile-meta-row">
              <span className="profile-username">
                {shownProfile.username ? `@${shownProfile.username}` : '@estudio'}
              </span>
              {shownProfile.location && (
                <span className="profile-location">
                  <LuMapPin size={13} /> {shownProfile.location}
                </span>
              )}
              <span className="profile-account-tag">
                <LuUserCheck size={13} /> {user?.email || 'Archivo Local Sincronizado'}
              </span>
            </div>

            {shownProfile.bio && <p className="moodm-profile-bio">{shownProfile.bio}</p>}

            <div className="profile-tags-actions-row">
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                {shownProfile.favoriteGenre && (
                  <span className="moodm-profile-genre">
                    <LuMusic size={12} /> {shownProfile.favoriteGenre}
                  </span>
                )}
                <span className="moodm-profile-genre">
                  <LuSparkles size={12} /> Artista insignia: {sonicSignature.topArt}
                </span>
              </div>

              <div className="moodm-profile-account-actions">
                <button
                  type="button"
                  className="profile-btn-secondary"
                  onClick={() => navigate('/person')}
                  title="Explorar perfiles de otras personas en Moodm"
                >
                  <LuUsers size={14} /> Explorar perfiles
                </button>
                <button
                  type="button"
                  className="profile-btn-secondary"
                  disabled={accountBusy}
                  onClick={() => setSwitcherOpen(true)}
                  title="Elegir o cambiar de cuenta en este equipo"
                >
                  <LuUsers size={14} /> Cambiar cuenta
                </button>
                <button
                  type="button"
                  className="profile-btn-primary"
                  onClick={() => {
                    setDraft(customization);
                    setEditingProfile(true);
                  }}
                >
                  <LuPalette size={14} /> Editar perfil
                </button>
                <button
                  type="button"
                  className="profile-btn-secondary"
                  disabled={accountBusy}
                  onClick={() => {
                    if (!user) {
                      connectAccount();
                      return;
                    }
                    setAccountBusy(true);
                    void logout()
                      .catch(() => setAccountError('No se pudo cerrar la sesión. Inténtalo de nuevo.'))
                      .finally(() => setAccountBusy(false));
                  }}
                >
                  {user ? 'Cerrar sesión' : 'Conectar cuenta'}
                </button>
              </div>
            </div>

            {accountToast && (
              <p
                style={{
                  margin: '12px 0 0',
                  padding: '8px 14px',
                  borderRadius: '10px',
                  background: 'rgba(16, 185, 129, 0.18)',
                  border: '1px solid rgba(16, 185, 129, 0.4)',
                  color: '#6ee7b7',
                  fontSize: '12.5px',
                  fontWeight: 600,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
                role="status"
              >
                <LuCheck size={14} />
                <span>{accountToast}</span>
              </p>
            )}

            {accountError && (
              <p className="profile-error-banner" role="status">
                {accountError}
              </p>
            )}
          </div>
        </div>
      </section>

      <AccountSwitcherModal
        isOpen={switcherOpen}
        onClose={() => setSwitcherOpen(false)}
        onAccountSwitched={(uname) => {
          setAccountToast(`Sesión cambiada a @${uname}`);
          window.setTimeout(() => setAccountToast(null), 3500);
        }}
      />

      {editingProfile && (
        <ProfileCustomizationEditor
          value={draft}
          onChange={setDraft}
          onCancel={() => {
            setDraft(customization);
            setEditingProfile(false);
          }}
          onSave={() => {
            const clean = {
              ...draft,
              displayName: draft.displayName.trim() || 'Tu perfil',
              username: draft.username.trim(),
              bio: draft.bio.trim(),
              location: draft.location.trim(),
              favoriteGenre: draft.favoriteGenre.trim(),
            };
            try {
              persistProfileCustomization(clean, user?.id);
              setCustomization(clean);
              setDraft(clean);
              setEditingProfile(false);
              if (user) {
                void updateAccountProfile({
                  displayName: clean.displayName,
                  bio: clean.bio,
                  avatarUrl: clean.avatarData || null,
                });
                void window.moodmElectron?.moodmAccount?.({
                  action: 'profile-save',
                  profile: {
                    username: clean.username || user.username || user.email?.split('@')[0] || 'usuario',
                    displayName: clean.displayName,
                    bio: clean.bio,
                    country: clean.location || null,
                    visibility: 'public',
                    snapshot: {
                      listeningMinutes: Math.round(totalMs / 60000),
                      tracks: tracks.size,
                      artists: artists.size,
                      albums: albums.size,
                      topArtists: ranking('Artist').map((x) => x.name),
                      topAlbums: ranking('Album').map((x) => x.name),
                      topTracks: ranking('Title').map((x) => x.name),
                      topGenres: clean.favoriteGenre ? [clean.favoriteGenre] : [],
                      achievements: medals.filter((m) => m.unlocked).map((m) => m.name),
                    },
                  },
                });
              }
            } catch {
              setAccountError('No se pudo guardar la personalización del perfil.');
            }
          }}
        />
      )}

      {/* 3. SEPARATED STUDIO TELEMETRY TILES */}
      <div className="moodm-profile-stats-3d-grid">
        <div className="profile-stat-tile tile-1">
          <span className="stat-number">{tracks.size.toLocaleString('es-MX')}</span>
          <small className="stat-label">Pistas Únicas</small>
          <span className="stat-sub">En tu archivo musical</span>
        </div>
        <div className="profile-stat-tile tile-2">
          <span className="stat-number">{artists.size.toLocaleString('es-MX')}</span>
          <small className="stat-label">Artistas</small>
          <span className="stat-sub">Catálogo explorado</span>
        </div>
        <div className="profile-stat-tile tile-3">
          <span className="stat-number">{albums.size.toLocaleString('es-MX')}</span>
          <small className="stat-label">Álbumes</small>
          <span className="stat-sub">{favorites.length} favoritos guardados</span>
        </div>
        <div className="profile-stat-tile tile-4">
          <span className="stat-number">{duration(totalMs)}</span>
          <small className="stat-label">Tiempo Total</small>
          <span className="stat-sub">{(totalMs / 3600000).toFixed(1)} horas acumuladas</span>
        </div>
      </div>

      {/* 4. SEGMENTED STUDIO TABS */}
      <PulseProfilePortrait />
      <div className="moodm-tabs moodm-profile-tabs">
        {(['Resumen', 'Estadísticas', 'Favoritos', 'Medallas', 'Actividad'] as const).map(t => (
          <button
            key={t}
            className={tab === t ? 'selected' : ''}
            aria-pressed={tab === t}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </div>

      <LibraryNotice status={libraryStatus} />

      {libraryStatus === 'ready' &&
        (tab === 'Actividad' ? (
          <History />
        ) : tab === 'Estadísticas' ? (
          <Statistics />
        ) : tab === 'Favoritos' ? (
          <Library initialKind="Favoritos" />
        ) : tab === 'Resumen' ? (
          <div className="moodm-grid">
            {(
              [
                ['ARTISTAS DE CABECERA', 'Artist'],
                ['ÁLBUMES ESENCIALES', 'Album'],
                ['PISTAS INSIGNIA', 'Title'],
              ] as const
            ).map(([title, field]) => {
              const items = ranking(field);
              return (
                <section className="moodm-card" key={field}>
                  <div className="moodm-card-heading">
                    <span>{title}</span>
                  </div>
                  {items.length ? (
                    <div className="profile-ranking-list">
                      {items.map((item, idx) =>
                        field === 'Artist' ? (
                          <Link
                            to={`/artist/${encodeURIComponent(item.name)}`}
                            className="profile-ranking-item"
                            key={item.name}
                            style={{ textDecoration: 'none', color: 'inherit' }}
                          >
                            <span className="dominance-rank">{String(idx + 1).padStart(2, '0')}</span>
                            <Art filename={item.artwork} title={item.name} size={38} />
                            <div className="dominance-body">
                              <div className="dominance-label-line">
                                <strong title={item.name}>{item.name}</strong>
                                <span>{duration(item.ms)}</span>
                              </div>
                              <div className="dominance-bar-bg">
                                <div className="dominance-bar-fill" style={{ width: `${item.pct}%` }} />
                              </div>
                            </div>
                          </Link>
                        ) : (
                          <div className="profile-ranking-item" key={item.name}>
                            <span className="dominance-rank">{String(idx + 1).padStart(2, '0')}</span>
                            <Art filename={item.artwork} title={item.name} size={38} />
                            <div className="dominance-body">
                              <div className="dominance-label-line">
                                <strong title={item.name}>{item.name}</strong>
                                <span>{duration(item.ms)}</span>
                              </div>
                              <div className="dominance-bar-bg">
                                <div className="dominance-bar-fill" style={{ width: `${item.pct}%` }} />
                              </div>
                            </div>
                          </div>
                        ),
                      )}
                    </div>
                  ) : (
                    <p className="muted">Aparecerán cuando tengas escuchas registradas.</p>
                  )}
                </section>
              );
            })}

            <section className="moodm-card">
              <div className="moodm-card-heading">
                <span>MEDALLAS RECIENTES & PRIVACIDAD</span>
                <button
                  type="button"
                  className="studio-link-btn"
                  onClick={() => setTab('Medallas')}
                >
                  Ver las {medals.length} medallas →
                </button>
              </div>
              <div className="profile-mini-medals-row">
                {medals.slice(0, 4).map((m, i) => {
                  const pct = Math.min(100, Math.floor((m.progress / m.target) * 100));
                  return (
                    <div key={m.name} className={`profile-mini-medal ${m.unlocked ? 'unlocked' : ''}`}>
                      <MedalBadge3D index={i} title={m.name} unlocked={m.unlocked} progressPct={pct} compact />
                      <div>
                        <strong>{m.name}</strong>
                        <small>{m.subtitle}</small>
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="muted" style={{ marginTop: 14, fontSize: 12 }}>
                Toda tu telemetría musical se procesa localmente sobre tu base de datos personal sin alterar tus archivos.
              </p>
            </section>
          </div>
        ) : (
          <section className="moodm-card">
            <div className="moodm-card-heading">
              <span>COLECCIÓN DE MEDALLAS DE ESTUDIO</span>
              <small className="muted">
                {medals.filter(m => m.unlocked).length} de {medals.length} desbloqueadas
              </small>
            </div>
            <figure style={{display:'flex',alignItems:'center',gap:24,margin:'20px 0',padding:16,borderRadius:20,background:'rgba(120,25,45,.12)'}}><img src="media/mo/mo-companion-medal.png" alt="Medalla Mō en rubí texturizado" style={{width:120,height:150,objectFit:'contain'}}/><figcaption><strong>Mō · Compañero musical</strong><p>La mascota de Moodm, ahora en una pieza de colección. Abre la Guía de Mō para conocer cada sección.</p><small>Edición de presentación · No es un logro de escucha.</small></figcaption></figure>
<div className="moodm-medals">
              {medals.map((m, i) => {
                const pct = Math.min(100, Math.floor((m.progress / m.target) * 100));
                return (
                  <div className={`moodm-medal ${m.unlocked ? 'unlocked' : ''}`} key={m.name}>
                    <MedalBadge3D index={i} title={m.name} unlocked={m.unlocked} progressPct={pct} />
                    <strong>{m.name}</strong>
                    <small>{m.subtitle}</small>
                    <div className="medal-progress-bar">
                      <span style={{ width: `${pct}%` }} />
                    </div>
                    <span>{m.unlocked ? 'Desbloqueada' : `${pct}% completado`}</span>
                  </div>
                );
              })}
            </div>
            <div className="moodm-medal-collection-divider">
              <div>
                <span className="profile-section-kicker">EDICIONES DE ESTUDIO</span>
                <h3>Medallas de Moodm</h3>
                <p>Cuatro piezas de la segunda fase, integradas en tu perfil como colección visual.</p>
              </div>
              <span className="moodm-medal-count">{EXTRA_MEDALS.length} piezas</span>
            </div>
            <div className="moodm-medals moodm-medals-extras">
              {EXTRA_MEDALS.map((medal) => (
                <article className="moodm-medal moodm-medal-extra" key={medal.name}>
                  <div className="moodm-extra-medal-art">
                    <img src={medal.image} alt={medal.name} loading="lazy" />
                  </div>
                  <strong>{medal.name}</strong>
                  <small>{medal.subtitle}</small>
                  <span className="moodm-medal-status">Disponible en tu colección</span>
                </article>
              ))}
            </div>
          </section>
        ))}
    </div>
  );
}

export { Placeholder, Stories } from './StoriesPage';

interface LibraryItem {
  id: string;
  title: string;
  subtitle: string;
  artwork?: string;
  ms: number;
  count: number;
}

const LibraryRow = memo(function LibraryRow({
  item,
  kind,
  isFavorite,
  pendingDisabled,
  onFavorite,
  onSelectAlbum,
}: {
  item: LibraryItem;
  kind: 'Canciones' | 'Artistas' | 'Álbumes' | 'Géneros' | 'Favoritos';
  isFavorite: boolean;
  pendingDisabled: boolean;
  onFavorite: (id: string) => void;
  onSelectAlbum?: (item: LibraryItem) => void;
}) {
  return (
    <div
      className="moodm-session"
      style={kind === 'Álbumes' ? { cursor: 'pointer' } : undefined}
      onClick={kind === 'Álbumes' && onSelectAlbum ? () => onSelectAlbum(item) : undefined}
      role={kind === 'Álbumes' ? 'button' : undefined}
      tabIndex={kind === 'Álbumes' ? 0 : undefined}
      onKeyDown={
        kind === 'Álbumes' && onSelectAlbum
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelectAlbum(item);
              }
            }
          : undefined
      }
    >
      <Art filename={item.artwork} title={item.title} artist={item.subtitle} size={42} />
      <div>
        {kind === 'Artistas' ? (
          <Link to={`/artist/${encodeURIComponent(item.title)}`}>
            <strong>{item.title}</strong>
          </Link>
        ) : (
          <strong>{item.title}</strong>
        )}
        <small>
          {item.subtitle ||
            (kind === 'Géneros'
              ? formatCountWithUnit(item.count, 'escucha', 'escuchas')
              : formatCountWithUnit(item.count, 'sesión consolidada', 'sesiones consolidadas'))}
        </small>
      </div>
      <span>{duration(item.ms)}</span>
      {kind === 'Álbumes' && (
        <span className="studio-subtle-btn" style={{ fontSize: 11.5 }}>
          Ver pistas →
        </span>
      )}
      {(kind === 'Canciones' || kind === 'Favoritos') && (
        <button
          className={`moodm-fav-btn ${isFavorite ? 'active' : ''}`}
          aria-label={`${isFavorite ? 'Quitar de' : 'Añadir a'} favoritos: ${item.title}`}
          aria-pressed={isFavorite}
          disabled={pendingDisabled || !item.id}
          onClick={(e) => {
            e.stopPropagation();
            onFavorite(item.id);
          }}
        >
          {isFavorite ? '♥' : '♡'}
        </button>
      )}
    </div>
  );
});

export function Library({
  explore = false,
  initialKind = 'Canciones',
}: {
  explore?: boolean;
  initialKind?: 'Canciones' | 'Favoritos';
}) {
  const { sessions: rawSessions, libraryStatus, favorites, toggleFavorite } = useMoodm();
  const sessions = useMemo(
    () => rawSessions.filter(s => !isPromotionalOrNonMusicSession(s)),
    [rawSessions]
  );
  const location = useLocation();
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<'Canciones' | 'Artistas' | 'Álbumes' | 'Géneros' | 'Favoritos'>(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('kind') === 'albumes' || params.get('album')) return 'Álbumes';
    return initialKind;
  });
  const [selectedAlbumKey, setSelectedAlbumKey] = useState<string | null>(() => {
    const params = new URLSearchParams(location.search);
    const alb = params.get('album');
    const art = params.get('artist');
    return alb ? normalizeAlbumCanonicalKey(art || '', alb) : null;
  });
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [djNotice, setDjNotice] = useState<string | null>(null);
  const [djGenTick, setDjGenTick] = useState(0);
  const listScrollRef = useRef<HTMLDivElement>(null);
  const djPresetPrompts = useMemo(
    () => [
      'Ponme hip-hop tranquilo, similar a A$AP Rocky, para escuchar de madrugada',
      'Sesión experimental con bajos densos y texturas industriales como TESTING',
      'Algo nocturno con sintetizadores oscuros tipo The Weeknd y Frank Ocean',
      'Flujo relajado e introspectivo para estudiar de noche',
    ],
    [],
  );
  const [djPrompt, setDjPrompt] = useState(djPresetPrompts[0]);
  const [submittedDjPrompt, setSubmittedDjPrompt] = useState(djPresetPrompts[0]);
  const [djPresetIdx, setDjPresetIdx] = useState(0);

  const currentDjSession = useMemo(
    () => generateDjSessionFromPrompt(`${submittedDjPrompt}${djGenTick ? ` #${djGenTick}` : ''}`, sessions, favorites),
    [submittedDjPrompt, djGenTick, sessions, favorites],
  );

  const groupedItems = useMemo(() => {
    const groups = new Map<string, LibraryItem>();
    const favSet = kind === 'Favoritos' ? new Set(favorites) : null;
    for (const s of sessions) {
      if (s.Excluded) continue;
      if (kind === 'Géneros') {
        const seen = new Set<string>();
        for (const genre of s.Genres || []) {
          const title = genre.trim();
          const id = title.toLocaleLowerCase();
          if (!id || seen.has(id)) continue;
          seen.add(id);
          const old = groups.get(id);
          if (old) {
            old.ms += s.ListenedMs;
            old.count++;
          } else groups.set(id, { id, title, subtitle: '', ms: s.ListenedMs, count: 1 });
        }
        continue;
      }
      const song = kind === 'Canciones' || kind === 'Favoritos';
      if (favSet && !favSet.has(s.TrackId)) continue;
      const cleanArt = cleanArtistName(s.Artist);
      if ((kind === 'Artistas' || kind === 'Álbumes') && isNonMusicArtistName(cleanArt)) continue;
      const title = song ? s.Title : kind === 'Artistas' ? cleanArt : s.Album;
      if (!title) continue;
      const subtitle = song ? `${cleanArt}${s.Album ? ` — ${s.Album}` : ''}` : kind === 'Álbumes' ? cleanArt : '';
      const id = song
        ? s.TrackId || `${s.Title.toLowerCase()}__${cleanArt.toLowerCase()}`
        : kind === 'Álbumes'
          ? normalizeAlbumCanonicalKey(cleanArt, title)
          : title.toLocaleLowerCase();
      if (!id) continue;
      const old = groups.get(id);
      if (old) {
        if (kind === 'Álbumes') {
          old.title = choosePreferredAlbumTitle(old.title, title);
        }
        old.ms += s.ListenedMs;
        old.count++;
        if (!old.artwork && s.ArtworkPath) old.artwork = s.ArtworkPath;
      } else {
        groups.set(id, { id, title, subtitle, artwork: s.ArtworkPath, ms: s.ListenedMs, count: 1 });
      }
    }
    return [...groups.values()].sort((a, b) => b.ms - a.ms);
  }, [sessions, kind, favorites]);

  const selectedAlbumDetail = useMemo(() => {
    if (!selectedAlbumKey) return null;
    const tracksMap = new Map<
      string,
      { id: string; title: string; artist: string; album: string; artwork?: string; ms: number; count: number }
    >();
    let albumTitle = '';
    let albumArtist = '';
    let albumArt: string | undefined;
    let totalMs = 0;
    for (const s of sessions) {
      if (s.Excluded || !s.Album) continue;
      const cleanArt = cleanArtistName(s.Artist);
      const key = normalizeAlbumCanonicalKey(cleanArt, s.Album);
      if (key !== selectedAlbumKey) continue;
      albumTitle = choosePreferredAlbumTitle(albumTitle, s.Album);
      if (!albumArtist && cleanArt) albumArtist = cleanArt;
      if (!albumArt && s.ArtworkPath) albumArt = s.ArtworkPath;
      totalMs += s.ListenedMs;
      const tid = s.TrackId || `${s.Title.toLowerCase()}__${cleanArt.toLowerCase()}`;
      const prev = tracksMap.get(tid);
      if (prev) {
        prev.ms += s.ListenedMs;
        prev.count += 1;
        if (!prev.artwork && s.ArtworkPath) prev.artwork = s.ArtworkPath;
      } else {
        tracksMap.set(tid, {
          id: tid,
          title: s.Title,
          artist: cleanArt,
          album: s.Album,
          artwork: s.ArtworkPath,
          ms: s.ListenedMs,
          count: 1,
        });
      }
    }
    if (!albumTitle) return null;
    return {
      key: selectedAlbumKey,
      title: albumTitle,
      artist: albumArtist,
      artwork: albumArt,
      totalMs,
      tracks: [...tracksMap.values()].sort((a, b) => b.ms - a.ms),
    };
  }, [selectedAlbumKey, sessions]);

  const items = useMemo(() => {
    const q = query.toLocaleLowerCase().trim();
    if (!q) return groupedItems;
    return groupedItems.filter(x => `${x.title} ${x.subtitle}`.toLocaleLowerCase().includes(q));
  }, [groupedItems, query]);

  const favSet = useMemo(() => new Set(favorites), [favorites]);

  const rowVirtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => listScrollRef.current,
    estimateSize: () => 62,
    overscan: 8,
    initialRect: { width: 800, height: 600 },
    measureElement: (el) => el.getBoundingClientRect().height || 62,
    observeElementRect: (instance, cb) => {
      const el = instance.scrollElement;
      if (!el) return;
      const emit = () => {
        const rect = el.getBoundingClientRect();
        cb({ width: rect.width || 800, height: rect.height || 600 });
      };
      emit();
      if (typeof ResizeObserver === 'undefined') return;
      const ro = new ResizeObserver(emit);
      ro.observe(el);
      return () => ro.disconnect();
    },
  });

  const resetScrollTop = useCallback(() => {
    listScrollRef.current?.scrollTo?.({ top: 0 });
  }, []);

  const favorite = useCallback(async (id: string) => {
    setPending(prev => {
      if (prev) return prev;
      return id;
    });
    try {
      await toggleFavorite(id);
      setError('');
    } catch {
      setError('No se pudo actualizar favoritos.');
    } finally {
      setPending(null);
    }
  }, [toggleFavorite]);

  const handleFavorite = useCallback((id: string) => {
    if (pending) return;
    void favorite(id);
  }, [pending, favorite]);

  const tabs = explore
    ? (['Canciones', 'Artistas', 'Álbumes'] as const)
    : (['Canciones', 'Artistas', 'Álbumes', 'Géneros', 'Favoritos'] as const);

  return (
    <>
      <h1>{explore ? 'Explorar Catálogo & Moodm DJ' : 'Biblioteca Musical Inteligente'}</h1>
      <p className="moodm-intro">
        {explore
          ? 'Sesiones musicales personalizadas con Moodm DJ, descubrimiento acústico inteligente y búsqueda instantánea.'
          : 'Tu colección consolidada, organizada localmente por historial, energía, tono y tiempo de escucha.'}
      </p>

      {explore ? (
        <section
          className="moodm-card"
          aria-label="Moodm DJ y Descubrimiento Inteligente"
          style={{ marginBottom: 20, border: '1px solid rgba(255,255,255,0.12)' }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
            <span style={{ fontSize: 10.5, letterSpacing: '0.2em', color: '#ffffff', fontWeight: 600 }}>
              01 · MOODM DJ · SESIONES PERSONALIZADAS CON EXPLICACIÓN IA
            </span>
            <button
              type="button"
              className="studio-subtle-btn"
              onClick={() => {
                const next = (djPresetIdx + 1) % djPresetPrompts.length;
                setDjPresetIdx(next);
                setDjPrompt(djPresetPrompts[next]);
                setSubmittedDjPrompt(djPresetPrompts[next]);
              }}
            >
              Cambiar sesión sugerida →
            </button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              setSubmittedDjPrompt(djPrompt.trim() || djPresetPrompts[0]);
              setDjGenTick(v => v + 1);
              setDjNotice(`Sesión generada a las ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);
            }}
            style={{ display: 'flex', gap: 10, marginBottom: 16, flexWrap: 'wrap' }}
          >
            <input
              type="text"
              value={djPrompt}
              onChange={(e) => setDjPrompt(e.target.value)}
              aria-label="Instrucción para Moodm DJ"
              placeholder="Ej. Ponme hip-hop tranquilo, similar a A$AP Rocky, para escuchar de madrugada"
              style={{
                flex: 1,
                minWidth: 260,
                padding: '11px 14px',
                borderRadius: 12,
                background: 'rgba(255,255,255,0.04)',
                border: '1px solid rgba(255,255,255,0.14)',
                color: '#F5F3EE',
              }}
            />
            <button
              type="submit"
              className="studio-action-btn"
            >
              Generar sesión con Moodm DJ
            </button>
          </form>

          <small style={{ display: 'block', color: '#d1d5db', letterSpacing: '0.14em', fontSize: 10, marginBottom: 4 }}>
            {currentDjSession.title} · ORDEN Y RAZÓN DE SELECCIÓN
            {djNotice ? ` · ${djNotice.toUpperCase()}` : ''}
          </small>
          <p style={{ margin: '0 0 12px', fontSize: 12, color: '#9CA3AF' }}>
            {currentDjSession.reasoningSummary}
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 12, marginBottom: 18 }}>
            {currentDjSession.tracks.map((t, idx) => (
              <div
                key={`${t.title}-${t.artist}`}
                style={{
                  padding: '12px 14px',
                  borderRadius: 14,
                  background: 'rgba(255,255,255,0.03)',
                  border: '1px solid rgba(255,255,255,0.08)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                  <strong style={{ fontSize: 14, color: '#F7F4EE' }}>
                    0{idx + 1}. {t.title}
                  </strong>
                  <span style={{ fontSize: 10.5, color: '#ffffff' }}>{t.bpm} · {t.similarityScore}%</span>
                </div>
                <small style={{ display: 'block', color: '#B8BAC0', marginBottom: 6 }}>{t.artist} · Energía {t.energy}</small>
                <p style={{ margin: 0, fontSize: 12, color: '#9CA3AF', lineHeight: 1.45 }}>{t.why}</p>
              </div>
            ))}
          </div>

          <div
            style={{
              padding: '14px 16px',
              borderRadius: 14,
              background: 'rgba(255,255,255,0.04)',
              border: '1px solid rgba(255,255,255,0.12)',
            }}
          >
            <span style={{ fontSize: 10, letterSpacing: '0.18em', color: '#d1d5db', display: 'block', marginBottom: 4 }}>
              05 · DESCUBRIMIENTO MUSICAL · REFERENCIAS DE ESCENA (EJEMPLO EDITORIAL)
            </span>
            <strong style={{ fontSize: 13.5, color: '#F5F3EE', display: 'block', marginBottom: 4 }}>
              «Si te gusta la producción experimental de TESTING, estas escenas comparten rasgos sonoros afines:»
            </strong>
            <small style={{ color: '#B8BAC0', fontSize: 12 }}>
              JPEGMAFIA (drums industriales y samples) · Yves Tumor (psicodelia nocturna) · Blood Orange (sintetizadores R&B) · Sampha (textura vocal)
            </small>
          </div>
        </section>
      ) : (
        <section
          className="moodm-card"
          aria-label="06. Biblioteca inteligente y tecnologías locales"
          style={{ marginBottom: 20, border: '1px solid rgba(255,255,255,0.12)' }}
        >
          <span style={{ fontSize: 10.5, letterSpacing: '0.2em', color: '#ffffff', fontWeight: 600, display: 'block', marginBottom: 8 }}>
            06 · BIBLIOTECA INTELIGENTE · IDENTIFICACIÓN Y ORGANIZACIÓN ACÚSTICA LOCAL
          </span>
          <p style={{ margin: '0 0 14px', fontSize: 13, color: '#D1D5DB', lineHeight: 1.55 }}>
            Identifica canciones con nombres incorrectos, corrige metadatos, detecta duplicados, agrupa distintas versiones y organiza tus archivos mediante energía, tempo, presencia vocal y similitud sonora sin entrenar un modelo desde cero:
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 10 }}>
            {[
              { tech: 'Ollama (opcional)', util: 'Ejecutar modelos de lenguaje localmente en tu equipo' },
              { tech: 'Web Audio / YIN / FFT', util: 'Estimar BPM, tonalidad y energía en el análisis local' },
              { tech: 'Afinidad y tono', util: 'Relacionar pistas por historial, género, energía y horario' },
              { tech: 'Last.fm / AcoustID', util: 'Consultar portadas y metadatos cuando están habilitados' },
              { tech: 'Almacenamiento local', util: 'Conservar historial y preferencias en tu equipo' },
            ].map((row) => (
              <div
                key={row.tech}
                style={{
                  padding: '10px 12px',
                  borderRadius: 12,
                  background: 'rgba(255,255,255,0.03)',
                  border: '1px solid rgba(255,255,255,0.08)',
                }}
              >
                <strong style={{ display: 'block', fontSize: 13, color: '#ffffff', marginBottom: 3 }}>{row.tech}</strong>
                <small style={{ color: '#9CA3AF', fontSize: 11.5, lineHeight: 1.4, display: 'block' }}>{row.util}</small>
              </div>
            ))}
          </div>
        </section>
      )}
      <div className="moodm-library-tools">
        <input
          aria-label="Buscar en tu música"
          placeholder="Buscar canción, artista o álbum…"
          value={query}
          onChange={e => {
            setQuery(e.target.value);
            resetScrollTop();
          }}
        />
        <div className="moodm-tabs" style={{ marginBottom: 0 }}>
          {tabs.map(k => (
            <button
              key={k}
              className={k === kind ? 'selected' : ''}
              aria-pressed={k === kind}
              onClick={() => {
                setKind(k);
                resetScrollTop();
              }}
            >
              {k}
            </button>
          ))}
        </div>
      </div>
      <LibraryNotice status={libraryStatus} />
      {selectedAlbumDetail && (
        <section
          className="moodm-card"
          aria-label={`Detalle del álbum ${selectedAlbumDetail.title}`}
          style={{ marginBottom: 16, border: '1px solid rgba(255,255,255,0.16)' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14, flexWrap: 'wrap', marginBottom: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <Art
                filename={selectedAlbumDetail.artwork}
                title={selectedAlbumDetail.title}
                artist={selectedAlbumDetail.artist}
                album={selectedAlbumDetail.title}
                size={68}
              />
              <div>
                <small style={{ color: '#9ca3af', letterSpacing: '0.14em', fontSize: 10 }}>ÁLBUM CONSOLIDADO</small>
                <h2 style={{ margin: '2px 0', fontSize: 20 }}>{selectedAlbumDetail.title}</h2>
                <small style={{ color: '#cbd5e1' }}>
                  <Link to={`/artist/${encodeURIComponent(selectedAlbumDetail.artist)}`} style={{ color: 'inherit' }}>
                    {selectedAlbumDetail.artist}
                  </Link>{' '}
                  · {formatCountWithUnit(selectedAlbumDetail.tracks.length, 'pista', 'pistas')} ·{' '}
                  {duration(selectedAlbumDetail.totalMs)}
                </small>
              </div>
            </div>
            <button
              type="button"
              className="studio-subtle-btn"
              onClick={() => setSelectedAlbumKey(null)}
            >
              Cerrar álbum ×
            </button>
          </div>
          <div className="moodm-list" style={{ maxHeight: 320, overflowY: 'auto' }}>
            {selectedAlbumDetail.tracks.map((tr) => {
              const isFav = favSet.has(tr.id);
              return (
                <div className="moodm-session" key={tr.id}>
                  <Art filename={tr.artwork || selectedAlbumDetail.artwork} title={tr.title} artist={tr.artist} size={38} />
                  <div>
                    <strong>{tr.title}</strong>
                    <small>
                      {tr.artist} · {formatCountWithUnit(tr.count, 'escucha', 'escuchas')}
                    </small>
                  </div>
                  <span>{duration(tr.ms)}</span>
                  <button
                    className={`moodm-fav-btn ${isFav ? 'active' : ''}`}
                    aria-label={`${isFav ? 'Quitar de' : 'Añadir a'} favoritos: ${tr.title}`}
                    aria-pressed={isFav}
                    disabled={pending !== null}
                    onClick={() => handleFavorite(tr.id)}
                  >
                    {isFav ? '♥' : '♡'}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}
      <section className="moodm-card">
        {libraryStatus === 'ready' &&
          (items.length ? (
            <div
              ref={listScrollRef}
              className="moodm-list"
              style={{ maxHeight: '64vh', overflowY: 'auto', display: 'block', contain: 'layout style' }}
            >
              <div
                style={{
                  height: rowVirtualizer.getTotalSize(),
                  width: '100%',
                  position: 'relative',
                }}
              >
                {rowVirtualizer.getVirtualItems().map(virtualRow => {
                  const x = items[virtualRow.index];
                  if (!x) return null;
                  return (
                    <div
                      key={x.id || virtualRow.key}
                      data-index={virtualRow.index}
                      ref={rowVirtualizer.measureElement}
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        width: '100%',
                        paddingBottom: 6,
                        transform: `translate3d(0, ${virtualRow.start}px, 0)`,
                      }}
                    >
                      <LibraryRow
                        item={x}
                        kind={kind}
                        isFavorite={favSet.has(x.id)}
                        pendingDisabled={pending !== null}
                        onFavorite={handleFavorite}
                        onSelectAlbum={(alb) => setSelectedAlbumKey(alb.id)}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <p className="muted">
              {query
                ? 'No encontramos resultados en tu historial.'
                : kind === 'Favoritos'
                ? 'Marca el corazón de una canción para guardarla aquí.'
                : kind === 'Géneros'
                ? 'Los géneros aparecerán cuando los reproductores los compartan.'
                : 'Tu biblioteca se irá formando con tus escuchas.'}
            </p>
          ))}
        {error && <p role="status">{error}</p>}
      </section>
    </>
  );
}

