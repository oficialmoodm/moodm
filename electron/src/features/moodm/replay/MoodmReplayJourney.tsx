import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  LuArrowRight,
  LuChartBar,
  LuChevronLeft,
  LuChevronRight,
  LuClock,
  LuDownload,
  LuFlame,
  LuListMusic,
  LuLock,
  LuMoon,
  LuMusic,
  LuPlay,
  LuSparkles,
  LuVolume2,
  LuVolumeX,
} from 'react-icons/lu';
import { ReplayParticleHorizon } from './ReplayParticleHorizon';
import { ReplayMultiStemAudio, type MultiStemAudioState } from './replayMultiStemAudio';
import { exportReplayCardPng, type ShareCardFormat } from './exportReplayFormats';
import { useArtwork } from '../state';

export interface JourneyDayOne {
  title: string;
  artist: string;
  coverRef?: string;
  dateTimeLabel: string;
  firstSessionMin: number;
}

export interface JourneyTrack {
  id: string;
  title: string;
  artist: string;
  album?: string;
  coverRef?: string;
  plays: number;
  ms: number;
}

export interface JourneyArtist {
  name: string;
  coverRef?: string;
  ms: number;
  plays: number;
  uniqueTracks: number;
  firstListenLabel?: string;
}

export interface JourneyGenre {
  name: string;
  pct: number;
}

export interface MoodmReplayJourneyProps {
  year: number;
  years?: number[];
  onYearChange?: (year: number) => void;
  periodLabel: string;
  username: string;
  colors: string[];
  totalMs: number;
  totalPlays: number;
  activeDays: number;
  uniqueTracksCount: number;
  uniqueArtistsCount: number;
  hourlyMs: number[]; // length 24
  peakHour: number;
  longestSessionMin: number;
  longestStreakDays: number;
  favoriteWeekday: string;
  latestNightLabel?: string;
  dayOne?: JourneyDayOne | null;
  topTracks: JourneyTrack[];
  topArtist?: JourneyArtist | null;
  genres: JourneyGenre[];
  archetypeTitle: string;
  archetypeDesc: string;
  onFinishToStats: () => void;
  onSavePlaylist?: () => void;
}

type ChapterId =
  | 'intro'
  | 'dayone'
  | 'basics'
  | 'top5'
  | 'genres'
  | 'question'
  | 'reveal'
  | 'rhythm'
  | 'archetype'
  | 'share';

interface ChapterDef {
  id: ChapterId;
  label: string;
  gated?: boolean;
}

const JourneyArt = memo(function JourneyArt({
  pathOrUrl,
  alt,
  className = '',
}: {
  pathOrUrl?: string;
  alt: string;
  className?: string;
}) {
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
      <div className={`mr-art-fallback ${className}`} aria-label={alt}>
        <span>♪</span>
      </div>
    );
  }
  return <img src={src} alt={alt} className={className} />;
});

function RollingCount({ target, suffix = '' }: { target: number; suffix?: string }) {
  const [val, setVal] = useState(0);
  useEffect(() => {
    let raf = 0;
    const start = performance.now();
    const dur = 950;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      setVal(Math.round(target * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return (
    <>
      {val.toLocaleString()}
      {suffix}
    </>
  );
}

export function MoodmReplayJourney({
  year,
  years,
  onYearChange,
  periodLabel,
  username,
  colors,
  totalMs,
  totalPlays,
  activeDays,
  uniqueTracksCount,
  uniqueArtistsCount,
  hourlyMs,
  peakHour,
  longestSessionMin,
  longestStreakDays,
  favoriteWeekday,
  latestNightLabel,
  dayOne,
  topTracks,
  topArtist,
  genres,
  archetypeTitle,
  archetypeDesc,
  onFinishToStats,
  onSavePlaylist,
}: MoodmReplayJourneyProps) {
  const reduce = useReducedMotion();
  const shortYear = String(year).slice(-2);
  const actualHours = Math.max(0, Math.round(totalMs / 3_600_000));
  const actualHoursExact = (totalMs / 3_600_000).toFixed(1);
  const totalMinutes = Math.round(totalMs / 60_000);
  const equivalentDays = (totalMs / 86_400_000).toFixed(1);
  const pctOfYear = Math.min(100, (totalMs / (365 * 86_400_000)) * 100).toFixed(1);

  // Conditional chapter builder: omits empty sections cleanly so there are never blank scenes
  const chapters = useMemo<ChapterDef[]>(() => {
    const list: ChapterDef[] = [{ id: 'intro', label: 'Inicio' }];
    if (dayOne) list.push({ id: 'dayone', label: 'Día Uno' });
    list.push({ id: 'basics', label: 'Lo Básico' });
    if (topTracks.length > 0) list.push({ id: 'top5', label: 'Top 5' });
    if (topArtist || genres.length > 0) list.push({ id: 'genres', label: 'Frecuencias' });
    list.push({ id: 'question', label: 'La Gran Pregunta' });
    list.push({ id: 'reveal', label: 'Tu Tiempo', gated: true });
    if (totalPlays > 0) list.push({ id: 'rhythm', label: 'Tu Ritmo', gated: true });
    list.push({ id: 'archetype', label: 'Tu Arquetipo', gated: true });
    list.push({ id: 'share', label: 'Tarjeta & Cierre', gated: true });
    return list;
  }, [dayOne, topTracks.length, topArtist, genres.length, totalPlays]);

  const [chapterIdx, setChapterIdx] = useState(0);
  const [guessSubmitted, setGuessSubmitted] = useState(false);
  const sliderMax = Math.max(120, Math.min(1200, Math.ceil((actualHours * 2.4 + 40) / 10) * 10));
  const [guessHours, setGuessHours] = useState<number>(() => Math.max(5, Math.round(sliderMax * 0.35)));
  const [archetypeRevealed, setArchetypeRevealed] = useState(false);
  const [shareFormat, setShareFormat] = useState<ShareCardFormat>('story');
  const [burstTick, setBurstTick] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [playlistSaved, setPlaylistSaved] = useState(false);

  const audioRef = useRef<ReplayMultiStemAudio | null>(null);
  const [audioState, setAudioState] = useState<MultiStemAudioState>({
    enabled: false,
    muted: false,
    activeStems: ['pad', 'keys'],
    previewActive: false,
    nowPlayingTitle: '',
    nowPlayingArtist: '',
    energy: 0.16,
  });

  const safeIdx = Math.min(chapterIdx, chapters.length - 1);
  const activeChapter = chapters[safeIdx] ?? chapters[0];
  const questionIdx = chapters.findIndex((c) => c.id === 'question');

  // Lifecycle for 5-stem adaptive Web Audio engine
  useEffect(() => {
    const engine = new ReplayMultiStemAudio();
    audioRef.current = engine;
    const unsub = engine.subscribe(setAudioState);
    return () => {
      unsub();
      engine.stop();
      audioRef.current = null;
    };
  }, []);

  // Adapt stems & trigger #1 track preview on Top 5 chapter
  useEffect(() => {
    const engine = audioRef.current;
    if (!engine) return;
    engine.setChapterMix(activeChapter.id);
    if (audioState.enabled) {
      engine.playSwell();
      if (activeChapter.id === 'top5' && topTracks[0]) {
        void engine.playTrackPreview(topTracks[0].title, topTracks[0].artist);
      } else {
        engine.stopPreview();
      }
    }
  }, [activeChapter.id, audioState.enabled, topTracks]);

  const canNavigateTo = useCallback(
    (targetIdx: number) => {
      if (targetIdx < 0 || targetIdx >= chapters.length) return false;
      if (!guessSubmitted && chapters[targetIdx]?.gated) return false;
      return true;
    },
    [chapters, guessSubmitted],
  );

  const goNext = useCallback(() => {
    if (activeChapter.id === 'question' && !guessSubmitted) return;
    if (safeIdx + 1 < chapters.length) {
      setChapterIdx(safeIdx + 1);
    } else {
      onFinishToStats();
    }
  }, [activeChapter.id, chapters.length, guessSubmitted, onFinishToStats, safeIdx]);

  const goPrev = useCallback(() => {
    if (safeIdx > 0) setChapterIdx(safeIdx - 1);
  }, [safeIdx]);

  const wheelLockRef = useRef(0);

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      if (Math.abs(e.deltaY) < 28) return;
      const now = performance.now();
      if (now - wheelLockRef.current < 560) return;
      wheelLockRef.current = now;
      if (e.deltaY > 0) {
        goNext();
      } else {
        goPrev();
      }
    },
    [goNext, goPrev],
  );

  // Keyboard navigation
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === ' ') {
        e.preventDefault();
        goNext();
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        goPrev();
      } else if (e.key.toLowerCase() === 'm') {
        audioRef.current?.setMuted(!audioState.muted);
      } else if (e.key === 'Escape') {
        audioRef.current?.stop();
        onFinishToStats();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [audioState.muted, goNext, goPrev, onFinishToStats]);

  const handleStartJourney = () => {
    if (audioRef.current && !audioState.enabled) {
      audioRef.current.start('dayone');
    }
    setChapterIdx(Math.min(1, chapters.length - 1));
  };

  const handleConfirmGuess = () => {
    setGuessSubmitted(true);
    setBurstTick((t) => t + 1);
    audioRef.current?.playRevealBurst();
    if (questionIdx >= 0 && questionIdx + 1 < chapters.length) {
      setChapterIdx(questionIdx + 1);
    }
  };

  const handleFlipArchetype = () => {
    if (archetypeRevealed) return;
    setArchetypeRevealed(true);
    setBurstTick((t) => t + 1);
    audioRef.current?.playRevealBurst();
  };

  const topTrackCover = topTracks[0]?.coverRef || topArtist?.coverRef;
  const resolvedTopCover = useArtwork(
    topTrackCover && !topTrackCover.startsWith('http') && !topTrackCover.startsWith('data:')
      ? topTrackCover
      : undefined,
  );
  const finalCoverUrl =
    topTrackCover && (topTrackCover.startsWith('http') || topTrackCover.startsWith('data:'))
      ? topTrackCover
      : resolvedTopCover || undefined;

  const handleExportFormat = async () => {
    setExporting(true);
    try {
      await exportReplayCardPng({
        format: shareFormat,
        year,
        periodLabel,
        username,
        archetypeTitle,
        totalMinutes,
        totalHours: actualHoursExact,
        artistsCount: uniqueArtistsCount,
        tracksCount: uniqueTracksCount,
        topArtistName: topArtist?.name || 'Moodm',
        topTracks: topTracks.slice(0, 5).map((t, i) => ({
          rank: i + 1,
          title: t.title,
          artist: t.artist,
        })),
        colors,
        coverUrl: finalCoverUrl,
      });
    } finally {
      setExporting(false);
    }
  };

  // Reaction copy for Guess vs Reality
  const guessDiff = Math.abs(guessHours - actualHours);
  const guessVerdict =
    guessDiff <= 2
      ? `¡Impresionante! Fallaste por solo ${guessDiff} h. Ese autoconocimiento musical da miedo.`
      : guessHours < actualHours
        ? `Te quedaste corto por ${guessDiff} h: viviste prácticamente con los audífonos puestos.`
        : `Calculaste ${guessDiff} h de más — menos horas, pero pura selección de alta calidad.`;

  const maxHourMs = Math.max(1, ...hourlyMs);
  const c1 = colors[0] || '#d6bfa2';
  const c2 = colors[1] || '#7fa1b8';
  const c3 = colors[2] || '#c084fc';
  const c4 = colors[3] || '#f59e0b';

  // Segmented donut math for Genres
  const donutGenres = genres.length > 0 ? genres.slice(0, 4) : [{ name: 'Tu archivo', pct: 100 }];
  const donutRadius = 64;
  const donutCirc = 2 * Math.PI * donutRadius;

  const topTrackSharePct =
    topTracks[0] && totalMs > 0 ? Math.max(1, Math.round((topTracks[0].ms / totalMs) * 100)) : 0;

  return (
    <div
      className="mr-journey-shell"
      onWheel={handleWheel}
      style={
        {
          '--mr-c1': c1,
          '--mr-c2': c2,
          '--mr-c3': c3,
          '--mr-c4': c4,
        } as React.CSSProperties
      }
    >
      {/* Sweeping Dot-Matrix Light-Ribbon Canvas on Pure Obsidian */}
      <ReplayParticleHorizon colors={colors} energy={audioState.energy} burstTick={burstTick} />

      {/* Razor-thin edge-to-edge segmented progress bar */}
      <div className="mr-progress-strip">
        {chapters.map((ch, idx) => {
          const locked = !guessSubmitted && Boolean(ch.gated);
          const done = idx < safeIdx;
          const active = idx === safeIdx;
          return (
            <button
              key={ch.id}
              type="button"
              disabled={locked}
              className={`mr-prog-seg ${active ? 'is-active' : done ? 'is-done' : ''} ${locked ? 'is-locked' : ''}`}
              title={locked ? 'Responde La Gran Pregunta para desbloquear' : ch.label}
              onClick={() => canNavigateTo(idx) && setChapterIdx(idx)}
            >
              <span />
            </button>
          );
        })}
      </div>

      {/* Whisper-quiet Editorial Top Bar */}
      <div className="mr-journey-hud">
        <div className="mr-hud-brand">
          <span className="mr-hud-wordmark">MOODM REPLAY + PLAYLISTS</span>
          {years && years.length > 0 && onYearChange && (
            <>
              <label htmlFor="replay-year-select" className="artist-v12-telemetry-sr">
                Año del Replay
              </label>
              <select
                id="replay-year-select"
                className="mr-hud-year-select"
                aria-label="Año del Replay"
                value={year}
                onChange={(e) => onYearChange(Number(e.target.value))}
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </>
          )}
        </div>

        {audioState.previewActive && audioState.nowPlayingTitle && (
          <div className="mr-now-playing-toast" role="status">
            <LuSparkles size={12} />
            <span>
              SONANDO AHORA · <strong>{audioState.nowPlayingTitle}</strong> — {audioState.nowPlayingArtist}
            </span>
          </div>
        )}

        <button
          type="button"
          className="mr-skip-stats-btn"
          onClick={() => {
            audioRef.current?.stop();
            onFinishToStats();
          }}
        >
          <span>Ir a estadísticas</span>
          <LuArrowRight size={13} />
        </button>
      </div>

      {/* Right-Side Chapter Rail (solves Hydra's missing jump navigation) */}
      <aside className="mr-chapter-rail" aria-label="Capítulos del Replay">
        {chapters.map((ch, idx) => {
          const locked = !guessSubmitted && Boolean(ch.gated);
          const active = idx === safeIdx;
          return (
            <button
              key={ch.id}
              type="button"
              disabled={locked}
              className={`mr-rail-dot ${active ? 'is-active' : ''} ${locked ? 'is-locked' : ''}`}
              title={locked ? `${ch.label} (bloqueado)` : ch.label}
              onClick={() => canNavigateTo(idx) && setChapterIdx(idx)}
            >
              <span className="mr-rail-tip">{ch.label}</span>
            </button>
          );
        })}
      </aside>

      {/* Main Animated Scene Stage */}
      <div className="mr-stage">
        <AnimatePresence mode="wait">
          {/* SCENE 1: INTRO */}
          {activeChapter.id === 'intro' && (
            <motion.div
              key="scene-intro"
              className="mr-scene is-center"
              initial={reduce ? false : { opacity: 0, y: 24, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reduce ? undefined : { opacity: 0, y: -18 }}
              transition={{ duration: 0.44, ease: [0.16, 1, 0.3, 1] }}
            >
              <span className="mr-mono-eyebrow">MOODM STUDIO · {periodLabel.toUpperCase()} · {username}</span>
              <h1 className="mr-serif-mega">
                Tu año en <em>sonido</em>
              </h1>
              <div className="mr-mosaic-year" aria-label={String(year)}>
                {year}
              </div>
              <p className="mr-lead-copy">
                Un recorrido interactivo por las canciones, madrugadas y frecuencias que definieron tu archivo en Moodm.
              </p>
              <div className="mr-hero-actions">
                <motion.button
                  type="button"
                  className="mr-cta-primary"
                  onClick={handleStartJourney}
                  whileHover={reduce ? undefined : { scale: 1.03 }}
                  whileTap={reduce ? undefined : { scale: 0.96 }}
                >
                  <LuPlay size={16} fill="currentColor" />
                  <span>Comenzar Video Replay</span>
                  <LuArrowRight size={16} />
                </motion.button>
              </div>
            </motion.div>
          )}

          {/* SCENE 2: DAY ONE */}
          {activeChapter.id === 'dayone' && dayOne && (
            <motion.div
              key="scene-dayone"
              className="mr-scene is-split"
              initial={reduce ? false : { opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? undefined : { opacity: 0, y: -18 }}
              transition={{ duration: 0.42 }}
            >
              <div>
                <span className="mr-mono-eyebrow">DÍA UNO · EL PRIMER COMPÁS</span>
                <h2 className="mr-serif-title">
                  Todo empezó <em>aquí</em>
                </h2>
                <p className="mr-lead-copy">
                  La primera pista que abrió tu {periodLabel.toLowerCase()} en Moodm:
                </p>
                <div className="mr-dayone-meta">
                  <strong>{dayOne.title}</strong>
                  <span>{dayOne.artist}</span>
                  <small>
                    {dayOne.dateTimeLabel} · {Math.max(1, dayOne.firstSessionMin)} min en esa primera sesión
                  </small>
                </div>
              </div>
              <div className="mr-featured-frame">
                <JourneyArt pathOrUrl={dayOne.coverRef} alt={dayOne.title} />
                <span className="mr-frame-stamp">PRIMERA ESCUCHA</span>
              </div>
            </motion.div>
          )}

          {/* SCENE 3: THE BASICS */}
          {activeChapter.id === 'basics' && (
            <motion.div
              key="scene-basics"
              className="mr-scene is-center"
              initial={reduce ? false : { opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? undefined : { opacity: 0, y: -18 }}
              transition={{ duration: 0.42 }}
            >
              <span className="mr-mono-eyebrow">LO BÁSICO · PULSO DEL ARCHIVO</span>
              <h2 className="mr-serif-title">
                Has estado <em>inmerso</em>
              </h2>
              <div className="mr-basics-grid">
                {[
                  {
                    num: uniqueTracksCount,
                    label: 'Canciones distintas',
                    badge: uniqueTracksCount >= 100 ? '¡Melómano!' : '¡Curador!',
                    color: c1,
                  },
                  {
                    num: uniqueArtistsCount,
                    label: 'Artistas explorados',
                    badge: uniqueArtistsCount >= 30 ? '¡Explorador!' : '¡Selecto!',
                    color: c2,
                  },
                  {
                    num: activeDays,
                    label: 'Días escuchando',
                    badge: activeDays >= 30 ? '¡Inseparable!' : '¡Constante!',
                    color: c3,
                  },
                ].map((item, idx) => (
                  <motion.div
                    key={item.label}
                    className="mr-basic-card"
                    initial={reduce ? false : { opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: idx * 0.1, duration: 0.36 }}
                  >
                    <span className="mr-dither-pill" style={{ borderColor: item.color, color: item.color }}>
                      {item.badge}
                    </span>
                    <strong className="mr-mosaic-num" style={{ color: item.color }}>
                      <RollingCount target={item.num} />
                    </strong>
                    <small>{item.label}</small>
                  </motion.div>
                ))}
              </div>
            </motion.div>
          )}

          {/* SCENE 4: TOP 5 COUNTDOWN + #1 HERO */}
          {activeChapter.id === 'top5' && (
            <motion.div
              key="scene-top5"
              className="mr-scene is-wide"
              initial={reduce ? false : { opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? undefined : { opacity: 0, y: -18 }}
              transition={{ duration: 0.42 }}
            >
              <span className="mr-mono-eyebrow">CUENTA REGRESIVA · TOP 5 CANCIONES</span>
              <h2 className="mr-serif-title" style={{ marginBottom: 18 }}>
                Las pistas que <em>dominaron</em>
              </h2>

              {topTracks[0] && (
                <motion.div
                  className="mr-winner-banner"
                  initial={reduce ? false : { opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.45 }}
                >
                  <span className="mr-winner-ribbon">¡IMPRESIONANTE! · #1</span>
                  <div className="mr-winner-art">
                    <JourneyArt pathOrUrl={topTracks[0].coverRef} alt={topTracks[0].title} />
                  </div>
                  <div className="mr-winner-copy">
                    <small>#1 DEL PERIODO · {topTrackSharePct}% DE TU TIEMPO</small>
                    <h3>{topTracks[0].title}</h3>
                    <p>
                      {topTracks[0].artist} · <strong>{topTracks[0].plays} reproducciones</strong> ·{' '}
                      {Math.max(1, Math.round(topTracks[0].ms / 60_000))} min
                    </p>
                  </div>
                </motion.div>
              )}

              <div className="mr-countdown-grid">
                {topTracks.slice(1, 5).map((t, i) => (
                  <motion.div
                    key={t.id}
                    className="mr-countdown-row"
                    initial={reduce ? false : { opacity: 0, x: -16 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.08 * (i + 1), duration: 0.34 }}
                  >
                    <span className="mr-countdown-rank">#{i + 2}</span>
                    <div className="mr-countdown-thumb">
                      <JourneyArt pathOrUrl={t.coverRef} alt={t.title} />
                    </div>
                    <div className="mr-countdown-info">
                      <strong>{t.title}</strong>
                      <small>{t.artist}</small>
                    </div>
                    <span className="mr-countdown-stat">{t.plays}×</span>
                  </motion.div>
                ))}
              </div>
            </motion.div>
          )}

          {/* SCENE 5: TOP ARTIST & GENRES DONUT */}
          {activeChapter.id === 'genres' && (
            <motion.div
              key="scene-genres"
              className="mr-scene is-split"
              initial={reduce ? false : { opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? undefined : { opacity: 0, y: -18 }}
              transition={{ duration: 0.42 }}
            >
              <div>
                <span className="mr-mono-eyebrow">PREFERENCIAS · TU ADN SONORO</span>
                <h2 className="mr-serif-title">
                  Tus frecuencias <em>claras</em>
                </h2>
                {topArtist && (
                  <div className="mr-top-artist-strip">
                    <div className="mr-top-artist-avatar">
                      <JourneyArt pathOrUrl={topArtist.coverRef} alt={topArtist.name} />
                    </div>
                    <div>
                      <small>#1 ARTISTA · {Math.max(1, Math.round(topArtist.ms / 60_000))} MIN</small>
                      <strong>{topArtist.name}</strong>
                      {topArtist.firstListenLabel && <small>1ª escucha: {topArtist.firstListenLabel}</small>}
                    </div>
                  </div>
                )}

                <div className="mr-genre-bars">
                  {donutGenres.map((g, i) => (
                    <div key={g.name} className="mr-genre-bar-row">
                      <div className="mr-genre-bar-head">
                        <span>{g.name}</span>
                        <strong>{g.pct}%</strong>
                      </div>
                      <div className="mr-genre-track">
                        <motion.div
                          className="mr-genre-fill"
                          style={{ background: colors[i % colors.length] || c1 }}
                          initial={{ width: 0 }}
                          animate={{ width: `${Math.max(6, g.pct)}%` }}
                          transition={{ duration: 0.7, delay: i * 0.08 }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="mr-donut-stage">
                <svg viewBox="0 0 180 180" className="mr-donut-svg">
                  {(() => {
                    let acc = 0;
                    return donutGenres.map((g, idx) => {
                      const segLen = (g.pct / 100) * donutCirc;
                      const dashOffset = -acc;
                      acc += segLen;
                      return (
                        <circle
                          key={g.name}
                          cx="90"
                          cy="90"
                          r={donutRadius}
                          fill="none"
                          stroke={colors[idx % colors.length] || c1}
                          strokeWidth="22"
                          strokeDasharray={`${Math.max(4, segLen - 3)} ${donutCirc}`}
                          strokeDashoffset={dashOffset}
                          transform="rotate(-90 90 90)"
                        />
                      );
                    });
                  })()}
                </svg>
                <div className="mr-donut-center">
                  <strong>{donutGenres[0]?.pct ?? 100}%</strong>
                  <small>{donutGenres[0]?.name}</small>
                </div>
              </div>
            </motion.div>
          )}

          {/* SCENE 6: INTERACTIVE GATE — "LA GRAN PREGUNTA" */}
          {activeChapter.id === 'question' && (
            <motion.div
              key="scene-question"
              className="mr-scene is-center"
              initial={reduce ? false : { opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? undefined : { opacity: 0, y: -18 }}
              transition={{ duration: 0.42 }}
            >
              <span className="mr-mono-eyebrow">LA GRAN PREGUNTA · PON A PRUEBA TU INTUICIÓN</span>
              <h2 className="mr-serif-title">
                ¿Cuántas horas crees que <em>escuchaste</em>?
              </h2>
              <p className="mr-lead-copy">
                Desliza para estimar tu tiempo total en {periodLabel.toLowerCase()} y desbloquear la segunda mitad de tu Replay.
              </p>

              <div className="mr-guess-box">
                <div className="mr-guess-readout">
                  <strong>{guessHours}</strong>
                  <span>horas</span>
                </div>
                <input
                  type="range"
                  className="mr-guess-slider"
                  aria-label="Tu estimación en horas"
                  min={0}
                  max={sliderMax}
                  step={1}
                  value={guessHours}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    setGuessHours(next);
                    audioRef.current?.playSliderTick(next / Math.max(1, sliderMax));
                  }}
                />
                <div className="mr-slider-bounds">
                  <span>0 h</span>
                  <span>{Math.round(sliderMax / 2)} h</span>
                  <span>{sliderMax} h</span>
                </div>

                <motion.button
                  type="button"
                  className="mr-cta-primary"
                  onClick={handleConfirmGuess}
                  whileHover={reduce ? undefined : { scale: 1.03 }}
                  whileTap={reduce ? undefined : { scale: 0.96 }}
                >
                  <span>Confirmar estimación</span>
                  <LuArrowRight size={16} />
                </motion.button>
              </div>
            </motion.div>
          )}

          {/* SCENE 7: HOURS REVEAL */}
          {activeChapter.id === 'reveal' && (
            <motion.div
              key="scene-reveal"
              className="mr-scene is-center"
              initial={reduce ? false : { opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={reduce ? undefined : { opacity: 0, y: -18 }}
              transition={{ duration: 0.45 }}
            >
              <span className="mr-mono-eyebrow">
                TU ESTIMACIÓN: {guessHours} H · REALIDAD
              </span>
              <div className="mr-reveal-number">
                <RollingCount target={actualHours} suffix=" horas" />
              </div>
              <p className="mr-verdict-quote">{guessVerdict}</p>
              <div className="mr-reveal-pills">
                <div>
                  <strong>{totalMinutes.toLocaleString()}</strong>
                  <small>minutos totales</small>
                </div>
                <div>
                  <strong>{equivalentDays} días</strong>
                  <small>de música continua</small>
                </div>
                <div>
                  <strong>{pctOfYear}%</strong>
                  <small>del año {year}</small>
                </div>
              </div>
            </motion.div>
          )}

          {/* SCENE 8: 24-HOUR RHYTHM */}
          {activeChapter.id === 'rhythm' && (
            <motion.div
              key="scene-rhythm"
              className="mr-scene is-wide"
              initial={reduce ? false : { opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? undefined : { opacity: 0, y: -18 }}
              transition={{ duration: 0.42 }}
            >
              <span className="mr-mono-eyebrow">TU RITMO · RELOJ DE 24 HORAS</span>
              <h2 className="mr-serif-title" style={{ marginBottom: 16 }}>
                Tu pico sonó a las <em>{String(peakHour).padStart(2, '0')}:00 h</em>
              </h2>

              <div className="mr-24h-chart" aria-label="Distribución de escucha en 24 horas">
                {hourlyMs.map((ms, hr) => {
                  const pct = Math.max(5, Math.round((ms / maxHourMs) * 100));
                  const isPeak = hr === peakHour;
                  return (
                    <div
                      key={hr}
                      className={`mr-24h-col ${isPeak ? 'is-peak' : ''}`}
                      title={`${String(hr).padStart(2, '0')}:00 h — ${Math.round(ms / 60_000)} min`}
                    >
                      <motion.span
                        className="mr-24h-bar"
                        initial={{ height: 0 }}
                        animate={{ height: `${pct}%` }}
                        transition={{ duration: 0.55, delay: hr * 0.015 }}
                      />
                      {hr % 4 === 0 && <small>{String(hr).padStart(2, '0')}</small>}
                    </div>
                  );
                })}
              </div>

              <div className="mr-rhythm-kpis">
                <div>
                  <LuClock size={15} />
                  <strong>{Math.max(1, longestSessionMin)} min</strong>
                  <small>Sesión más larga</small>
                </div>
                <div>
                  <LuFlame size={15} />
                  <strong>{Math.max(1, longestStreakDays)} días</strong>
                  <small>Racha récord</small>
                </div>
                <div>
                  <LuSparkles size={15} />
                  <strong>{favoriteWeekday}</strong>
                  <small>Día favorito</small>
                </div>
                {latestNightLabel && (
                  <div>
                    <LuMoon size={15} />
                    <strong>{latestNightLabel}</strong>
                    <small>Sesión nocturna</small>
                  </div>
                )}
              </div>
            </motion.div>
          )}

          {/* SCENE 9: MYSTERY ARCHETYPE CARD FLIP */}
          {activeChapter.id === 'archetype' && (
            <motion.div
              key="scene-archetype"
              className="mr-scene is-center"
              initial={reduce ? false : { opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? undefined : { opacity: 0, y: -18 }}
              transition={{ duration: 0.42 }}
            >
              <span className="mr-mono-eyebrow">IDENTIDAD MUSICAL · ASÍ SONASTE EN {year}</span>
              <h2 className="mr-serif-title" style={{ marginBottom: 22 }}>
                {archetypeRevealed ? (
                  <>
                    Eres <em>{archetypeTitle}</em>
                  </>
                ) : (
                  <>
                    Descubre tu <em>arquetipo</em>
                  </>
                )}
              </h2>

              <div
                className={`mr-flip-scene ${archetypeRevealed ? 'is-flipped' : ''}`}
                role="button"
                tabIndex={0}
                aria-label={archetypeRevealed ? `Arquetipo: ${archetypeTitle}` : 'Haz clic para revelar tu arquetipo musical'}
                onClick={handleFlipArchetype}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleFlipArchetype();
                  }
                }}
              >
                <div className="mr-flip-card">
                  {/* Front: Mystery #? Card */}
                  <div className="mr-flip-face is-front">
                    <span className="mr-mystery-mark">#?</span>
                    <strong>Haz clic en la carta para revelar tu título</strong>
                    <small>MOODM REPLAY &apos;{shortYear}</small>
                  </div>

                  {/* Back: Revealed Editorial Card */}
                  <div className="mr-flip-face is-back">
                    <span className="mr-mono-eyebrow" style={{ marginBottom: 6 }}>ARQUETIPO OFICIAL</span>
                    <h3>{archetypeTitle}</h3>
                    <p>{archetypeDesc}</p>
                    <div className="mr-archetype-foot">
                      <span>{uniqueTracksCount} temas</span>
                      <span>·</span>
                      <span>{actualHoursExact} h</span>
                      <span>·</span>
                      <span>{totalPlays} sesiones</span>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {/* SCENE 10: MULTI-FORMAT SHARE CARDS + ENTER FULL STATS */}
          {activeChapter.id === 'share' && (
            <motion.div
              key="scene-share"
              className="mr-scene is-wide"
              initial={reduce ? false : { opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? undefined : { opacity: 0, y: -18 }}
              transition={{ duration: 0.42 }}
            >
              <span className="mr-mono-eyebrow">LLÉVALA CONTIGO · NUEVA TEMPORADA {year + 1}</span>
              <h2 className="mr-serif-title" style={{ marginBottom: 16 }}>
                Tu tarjeta oficial de <em>Replay</em>
              </h2>

              <div className="mr-format-tabs" role="tablist" aria-label="Formato de tarjeta compartible">
                {(
                  [
                    ['story', 'HISTORIA · 9:16'],
                    ['post', 'PUBLICACIÓN · 1:1'],
                    ['wide', 'DISCORD / DESKTOP · 16:9'],
                  ] as const
                ).map(([fmt, lbl]) => (
                  <button
                    key={fmt}
                    type="button"
                    role="tab"
                    aria-selected={shareFormat === fmt}
                    className={`mr-format-pill ${shareFormat === fmt ? 'is-active' : ''}`}
                    onClick={() => setShareFormat(fmt)}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              <div className="mr-share-layout">
                <div className={`mr-share-preview is-${shareFormat}`}>
                  <div className="mr-share-preview-head">
                    <span>MOODM &apos;{shortYear}</span>
                    <span>{username}</span>
                  </div>
                  <div className="mr-share-preview-art">
                    <JourneyArt pathOrUrl={topTrackCover} alt={archetypeTitle} />
                  </div>
                  <strong>{archetypeTitle}</strong>
                  <small>
                    {totalMinutes.toLocaleString()} min · {uniqueArtistsCount} artistas · #1 {topArtist?.name || 'Moodm'}
                  </small>
                </div>

                <div className="mr-share-actions-col">
                  <p className="mr-lead-copy" style={{ textAlign: 'left', margin: '0 0 18px' }}>
                    Descarga tu póster en alta resolución o entra ahora al panel completo de estadísticas, meses y generador de playlists.
                  </p>
                  <div className="mr-share-btn-stack">
                    <button
                      type="button"
                      className="mr-cta-primary"
                      onClick={() => {
                        audioRef.current?.stop();
                        onFinishToStats();
                      }}
                    >
                      <LuChartBar size={16} />
                      <span>Explorar todas las estadísticas</span>
                      <LuArrowRight size={16} />
                    </button>

                    <button
                      type="button"
                      className="mr-cta-ghost"
                      disabled={exporting}
                      onClick={() => void handleExportFormat()}
                    >
                      <LuDownload size={15} />
                      <span>{exporting ? 'Generando PNG…' : `Descargar PNG (${shareFormat.toUpperCase()})`}</span>
                    </button>

                    {onSavePlaylist && (
                      <button
                        type="button"
                        className="mr-cta-ghost"
                        onClick={() => {
                          onSavePlaylist();
                          setPlaylistSaved(true);
                        }}
                      >
                        <LuListMusic size={15} />
                        <span>{playlistSaved ? 'Playlist Replay guardada ✓' : 'Guardar Playlist de Replay'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Minimalist Floating Footer + Hydra-style Bottom-Right MÚSICA Control */}
      <footer className="mr-journey-footer">
        <div className="mr-footer-nav">
          <button
            type="button"
            className="mr-nav-btn"
            disabled={safeIdx === 0}
            onClick={goPrev}
          >
            <LuChevronLeft size={15} />
            <span>Anterior</span>
          </button>

          <span className="mr-chapter-counter">
            {String(safeIdx + 1).padStart(2, '0')} / {String(chapters.length).padStart(2, '0')}
            <em>{activeChapter.label}</em>
          </span>

          {activeChapter.id === 'question' && !guessSubmitted ? (
            <span className="mr-gate-hint">
              <LuLock size={12} />
              <span>Confirma tu estimación</span>
            </span>
          ) : activeChapter.id === 'share' ? (
            <button
              type="button"
              className="mr-nav-btn is-accent"
              onClick={() => {
                audioRef.current?.stop();
                onFinishToStats();
              }}
            >
              <span>Estadísticas</span>
              <LuArrowRight size={15} />
            </button>
          ) : (
            <button type="button" className="mr-nav-btn is-accent" onClick={goNext}>
              <span>Siguiente</span>
              <LuChevronRight size={15} />
            </button>
          )}
        </div>

        <div className="mr-music-corner">
          {audioState.enabled && (
            <button
              type="button"
              className="mr-music-mute-btn"
              aria-label={audioState.muted ? 'Activar sonido' : 'Silenciar'}
              onClick={() => audioRef.current?.setMuted(!audioState.muted)}
            >
              {audioState.muted ? <LuVolumeX size={14} /> : <LuVolume2 size={14} />}
            </button>
          )}
          <button
            type="button"
            className={`mr-music-box-btn ${audioState.enabled ? 'is-on' : ''}`}
            onClick={() => audioRef.current?.toggleEnabled(activeChapter.id)}
          >
            {audioState.enabled ? (
              <span className="am-eq-bars" aria-hidden="true">
                {[0.6, 1, 0.72, 0.9].map((mul, i) => (
                  <i
                    key={i}
                    style={{
                      transform: `scaleY(${audioState.muted ? 0.2 : Math.max(0.24, Math.min(1, audioState.energy * mul * 1.4))})`,
                    }}
                  />
                ))}
              </span>
            ) : (
              <LuMusic size={13} />
            )}
            <span>MÚSICA</span>
          </button>
        </div>
      </footer>
    </div>
  );
}
