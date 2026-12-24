import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  LuChevronLeft,
  LuChevronRight,
  LuDownload,
  LuListMusic,
  LuPause,
  LuPlay,
  LuSparkles,
  LuVolume2,
  LuVolumeX,
  LuX,
} from 'react-icons/lu';
import { ReplayAuroraCanvas } from './ReplayAuroraCanvas';
import { ReplaySoundtrackEngine, type ReplayAudioCue, type ReplayAudioState } from './replaySoundtrack';
import { useArtwork } from '../state';

export interface ReelTrackItem {
  id: string;
  title: string;
  artist: string;
  album?: string;
  coverRef?: string;
  plays: number;
  ms: number;
}

export interface ReelArtistItem {
  name: string;
  coverRef?: string;
  ms: number;
  plays: number;
  uniqueTracks: number;
  topTrack?: string;
  firstListenLabel?: string;
}

export interface ReelAlbumItem {
  title: string;
  artist: string;
  coverRef?: string;
  ms: number;
  plays: number;
}

export interface AppleReplayReelProps {
  open: boolean;
  onClose: () => void;
  year: number;
  periodLabel: string;
  username: string;
  archetypeTitle: string;
  archetypeDesc?: string;
  colors: string[];
  totalMinutes: number;
  totalHours: string;
  totalPlays: number;
  nightRatio: number;
  peakHour: number;
  streakDays: number;
  artists: ReelArtistItem[];
  tracks: ReelTrackItem[];
  albums: ReelAlbumItem[];
  onDownloadPoster: () => void;
  onSavePlaylist?: () => void;
}

const SLIDE_DURATION_MS = 7800;

function ReelArt({ pathOrUrl, alt, className = '' }: { pathOrUrl?: string; alt: string; className?: string }) {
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
      <div className={`am-reel-art-fallback ${className}`} aria-label={alt}>
        <span>♪</span>
      </div>
    );
  }
  return <img src={src} alt={alt} className={className} />;
}

function RollingNumber({ value }: { value: number }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    let raf = 0;
    const start = performance.now();
    const duration = 1100;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setShown(Math.round(value * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{shown.toLocaleString()}</>;
}

export function AppleReplayReel({
  open,
  onClose,
  year,
  periodLabel,
  username,
  archetypeTitle,
  archetypeDesc,
  colors,
  totalMinutes,
  totalHours,
  totalPlays,
  nightRatio,
  peakHour,
  streakDays,
  artists,
  tracks,
  albums,
  onDownloadPoster,
  onSavePlaylist,
}: AppleReplayReelProps) {
  const reduce = useReducedMotion();
  const [slide, setSlide] = useState(0);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const [savedToast, setSavedToast] = useState(false);

  const audioRef = useRef<ReplaySoundtrackEngine | null>(null);
  const [audioState, setAudioState] = useState<ReplayAudioState>({
    isPlaying: false,
    muted: false,
    mode: 'idle',
    nowPlayingTitle: '',
    nowPlayingArtist: '',
    energy: 0.2,
  });

  const slidesCount = 7;

  // Pick a tailored music cue for each chapter so the reel feels scored like Apple Music Replay
  const chapterCues = useMemo<Array<ReplayAudioCue | null>>(() => {
    const t0 = tracks[0] ? { id: tracks[0].id, title: tracks[0].title, artist: tracks[0].artist } : null;
    const t1 = tracks[1] ? { id: tracks[1].id, title: tracks[1].title, artist: tracks[1].artist } : t0;
    const t2 = tracks[2] ? { id: tracks[2].id, title: tracks[2].title, artist: tracks[2].artist } : t0;
    const artistTop = artists[0]
      ? { id: `art-${artists[0].name}`, title: artists[0].topTrack || t0?.title || '', artist: artists[0].name }
      : t0;
    const albumCue = albums[0]
      ? { id: `alb-${albums[0].title}`, title: albums[0].title, artist: albums[0].artist }
      : t1;
    return [t0, artistTop, t0, t1, albumCue, t2, t0];
  }, [tracks, artists, albums]);

  // Lifecycle of soundtrack engine
  useEffect(() => {
    if (!open) {
      audioRef.current?.stop();
      setSlide(0);
      setProgress(0);
      setPaused(false);
      setSavedToast(false);
      return;
    }
    const engine = new ReplaySoundtrackEngine();
    audioRef.current = engine;
    const unsub = engine.subscribe(setAudioState);
    return () => {
      unsub();
      engine.stop();
      audioRef.current = null;
    };
  }, [open]);

  // Switch musical cue whenever active slide changes
  useEffect(() => {
    if (!open || !audioRef.current) return;
    if (paused) return;
    void audioRef.current.playCue(chapterCues[slide] ?? null);
  }, [open, slide, paused, chapterCues]);

  const goNext = useCallback(() => {
    setSlide((s) => (s + 1 < slidesCount ? s + 1 : 0));
    setProgress(0);
  }, []);

  const goPrev = useCallback(() => {
    setSlide((s) => (s > 0 ? s - 1 : slidesCount - 1));
    setProgress(0);
  }, []);

  // Auto-advance timer synchronized with progress bar
  useEffect(() => {
    if (!open || paused) return;
    let raf = 0;
    const start = performance.now() - progress * SLIDE_DURATION_MS;
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / SLIDE_DURATION_MS);
      setProgress(p);
      if (p >= 1) {
        if (slide < slidesCount - 1) {
          setSlide((s) => s + 1);
          setProgress(0);
        } else {
          setPaused(true);
        }
        return;
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [open, paused, slide]);

  // Keyboard controls (Esc, Left, Right, Space, M)
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') goNext();
      else if (e.key === 'ArrowLeft') goPrev();
      else if (e.key === ' ') {
        e.preventDefault();
        setPaused((p) => {
          const next = !p;
          if (next) audioRef.current?.stop();
          return next;
        });
      } else if (e.key.toLowerCase() === 'm') {
        audioRef.current?.setMuted(!audioState.muted);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, goNext, goPrev, audioState.muted]);

  if (!open || typeof document === 'undefined') return null;

  const shortYear = String(year).slice(-2);
  const topArtist = artists[0];
  const topTrack = tracks[0];
  const accent = colors[0] || '#fa2d48';
  const accent2 = colors[1] || '#a855f7';
  const accent3 = colors[2] || '#38bdf8';

  const sceneVariants = {
    initial: reduce ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 24 },
    animate: { opacity: 1, scale: 1, y: 0 },
    exit: reduce ? { opacity: 0 } : { opacity: 0, scale: 1.03, y: -18 },
  };

  const pulseScale = 1 + audioState.energy * 0.045;

  return createPortal(
    <div
      className="am-reel-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={`Moodm Replay ${periodLabel}`}
      style={
        {
          '--reel-c1': accent,
          '--reel-c2': accent2,
          '--reel-c3': accent3,
        } as React.CSSProperties
      }
    >
      {/* Reactive Liquid-Glass Aurora Background */}
      <ReplayAuroraCanvas colors={colors} energy={audioState.energy} intensity={1.15} />
      <div className="am-reel-grain" aria-hidden="true" />

      {/* Top Segmented Apple Music Progress Bar + Audio Telemetry */}
      <header className="am-reel-header">
        <div className="am-reel-progress-row">
          {Array.from({ length: slidesCount }, (_, idx) => {
            const pct = idx < slide ? 100 : idx === slide ? Math.round(progress * 100) : 0;
            return (
              <button
                key={idx}
                type="button"
                className="am-reel-seg-track"
                aria-label={`Capítulo ${idx + 1}`}
                onClick={() => {
                  setSlide(idx);
                  setProgress(0);
                }}
              >
                <span className="am-reel-seg-fill" style={{ width: `${pct}%` }} />
              </button>
            );
          })}
        </div>

        <div className="am-reel-controls-row">
          <div className="am-reel-now-scoring">
            <span className="am-eq-bars" aria-hidden="true">
              {[0.6, 1, 0.75, 0.9, 0.55].map((mul, i) => (
                <i
                  key={i}
                  style={{
                    transform: `scaleY(${paused || audioState.muted ? 0.22 : Math.max(0.24, Math.min(1, audioState.energy * mul * 1.35))})`,
                  }}
                />
              ))}
            </span>
            <div className="am-reel-score-meta">
              <strong>{audioState.nowPlayingTitle || `Replay '${shortYear}`}</strong>
              <small>
                {audioState.mode === 'preview'
                  ? `Sonando · ${audioState.nowPlayingArtist}`
                  : `Banda Sonora Replay · ${periodLabel}`}
              </small>
            </div>
          </div>

          <div className="am-reel-header-btns">
            <button
              type="button"
              className="am-reel-circle-btn"
              aria-label={paused ? 'Reanudar película' : 'Pausar película'}
              onClick={() => {
                setPaused((p) => {
                  const next = !p;
                  if (next) audioRef.current?.stop();
                  return next;
                });
              }}
            >
              {paused ? <LuPlay size={16} /> : <LuPause size={16} />}
            </button>
            <button
              type="button"
              className="am-reel-circle-btn"
              aria-label={audioState.muted ? 'Activar audio' : 'Silenciar audio'}
              onClick={() => audioRef.current?.setMuted(!audioState.muted)}
            >
              {audioState.muted ? <LuVolumeX size={16} /> : <LuVolume2 size={16} />}
            </button>
            <button
              type="button"
              className="am-reel-circle-btn"
              aria-label="Cerrar Replay"
              onClick={onClose}
            >
              <LuX size={18} />
            </button>
          </div>
        </div>
      </header>

      {/* Main Widescreen Cinema Stage */}
      <div className="am-reel-stage">
        <button
          type="button"
          className="am-reel-nav-arrow left"
          aria-label="Escena anterior"
          onClick={goPrev}
        >
          <LuChevronLeft size={26} />
        </button>

        <AnimatePresence mode="wait">
          {slide === 0 && (
            <motion.div
              key="scene-intro"
              className="am-reel-scene is-centered"
              variants={sceneVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            >
              <span className="am-reel-kicker">MOODM MUSIC · {periodLabel.toUpperCase()}</span>
              <h1 className="am-reel-mega-title">
                Replay <em>&apos;{shortYear}</em>
              </h1>
              <div className="am-reel-hero-counter" style={{ transform: `scale(${pulseScale})` }}>
                <strong>
                  <RollingNumber value={totalMinutes} />
                </strong>
                <span>minutos inmersos en música</span>
              </div>
              <div className="am-reel-archetype-pill">
                <LuSparkles size={15} />
                <span>{username} · {archetypeTitle}</span>
              </div>
              {archetypeDesc && <p className="am-reel-subtitle">{archetypeDesc}</p>}
            </motion.div>
          )}

          {slide === 1 && (
            <motion.div
              key="scene-artist"
              className="am-reel-scene is-split"
              variants={sceneVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            >
              <div className="am-reel-visual-col">
                <div className="am-reel-spotlight-halo" style={{ transform: `scale(${pulseScale})` }} />
                <div className="am-reel-portrait-card">
                  <ReelArt pathOrUrl={topArtist?.coverRef} alt={topArtist?.name || 'Artista #1'} />
                  <span className="am-reel-rank-chip">#1 ARTISTA</span>
                </div>
              </div>
              <div className="am-reel-copy-col">
                <span className="am-reel-kicker">TU OBSESIÓN DEL PERIODO</span>
                <h2 className="am-reel-scene-title">{topArtist?.name || 'Tu sonido propio'}</h2>
                <p className="am-reel-lead">
                  {topArtist
                    ? `${Math.round(topArtist.ms / 60000).toLocaleString()} minutos · ${topArtist.plays} reproducciones · ${topArtist.uniqueTracks} canciones distintas.`
                    : 'Aún estamos construyendo tu artista insignia.'}
                </p>
                {topArtist?.firstListenLabel && (
                  <div className="am-reel-glass-note">
                    Primera escucha registrada: <strong>{topArtist.firstListenLabel}</strong>
                  </div>
                )}
              </div>
            </motion.div>
          )}

          {slide === 2 && (
            <motion.div
              key="scene-anthem"
              className="am-reel-scene is-split"
              variants={sceneVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            >
              <div className="am-reel-copy-col">
                <span className="am-reel-kicker">TU HIMNO #1 · EN BUCLE</span>
                <h2 className="am-reel-scene-title">{topTrack?.title || 'Sin canción destacada'}</h2>
                <p className="am-reel-lead">{topTrack?.artist || periodLabel}</p>
                {topTrack && (
                  <div className="am-reel-metric-pills">
                    <div className="am-reel-glass-pill">
                      <strong>{topTrack.plays}×</strong>
                      <small>Reproducciones</small>
                    </div>
                    <div className="am-reel-glass-pill">
                      <strong>{Math.max(1, Math.round(topTrack.ms / 60000))} min</strong>
                      <small>Tiempo total</small>
                    </div>
                  </div>
                )}
              </div>
              <div className="am-reel-visual-col">
                <div className="am-reel-disc-wrap">
                  <div className="am-reel-spinning-ring" style={{ transform: `scale(${pulseScale})` }} />
                  <div className="am-reel-album-hero">
                    <ReelArt pathOrUrl={topTrack?.coverRef} alt={topTrack?.title || 'Top Track'} />
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {slide === 3 && (
            <motion.div
              key="scene-top5"
              className="am-reel-scene is-centered"
              variants={sceneVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            >
              <span className="am-reel-kicker">TOP 5 CANCIONES · {periodLabel.toUpperCase()}</span>
              <h2 className="am-reel-scene-title" style={{ marginBottom: 22 }}>
                La banda sonora de tu momento
              </h2>
              <div className="am-reel-top5-list">
                {tracks.slice(0, 5).map((t, idx) => (
                  <motion.div
                    key={t.id}
                    className="am-reel-top5-row"
                    initial={reduce ? false : { opacity: 0, x: -24 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: idx * 0.09, duration: 0.38 }}
                  >
                    <span className="am-reel-top5-num">{idx + 1}</span>
                    <div className="am-reel-top5-art">
                      <ReelArt pathOrUrl={t.coverRef} alt={t.title} />
                    </div>
                    <div className="am-reel-top5-info">
                      <strong>{t.title}</strong>
                      <small>{t.artist}</small>
                    </div>
                    <span className="am-reel-top5-plays">{t.plays}×</span>
                  </motion.div>
                ))}
              </div>
            </motion.div>
          )}

          {slide === 4 && (
            <motion.div
              key="scene-albums"
              className="am-reel-scene is-centered"
              variants={sceneVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            >
              <span className="am-reel-kicker">ÁLBUMES EN ALTA ROTACIÓN</span>
              <h2 className="am-reel-scene-title" style={{ marginBottom: 26 }}>
                Tus discos de cabecera
              </h2>
              <div className="am-reel-albums-fan">
                {albums.slice(0, 4).map((alb, idx) => (
                  <motion.div
                    key={`${alb.title}-${idx}`}
                    className="am-reel-album-tile"
                    initial={reduce ? false : { opacity: 0, y: 28, rotate: (idx - 1.5) * 4 }}
                    animate={{ opacity: 1, y: 0, rotate: (idx - 1.5) * 2 }}
                    transition={{ delay: idx * 0.1, duration: 0.42 }}
                  >
                    <div className="am-reel-album-art">
                      <ReelArt pathOrUrl={alb.coverRef} alt={alb.title} />
                      <span className="am-reel-rank-chip">#{idx + 1}</span>
                    </div>
                    <strong>{alb.title}</strong>
                    <small>{alb.artist} · {Math.max(1, Math.round(alb.ms / 60000))} min</small>
                  </motion.div>
                ))}
              </div>
            </motion.div>
          )}

          {slide === 5 && (
            <motion.div
              key="scene-milestones"
              className="am-reel-scene is-centered"
              variants={sceneVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            >
              <span className="am-reel-kicker">LOGROS &amp; CADENCIA</span>
              <h2 className="am-reel-scene-title" style={{ marginBottom: 28 }}>
                Tu pulso en cifras
              </h2>
              <div className="am-reel-rings-grid">
                {[
                  { label: 'Horas totales', val: `${totalHours} h`, pct: Math.min(100, Math.round((totalMinutes / 1000) * 100)), color: accent },
                  { label: 'Artistas', val: String(artists.length), pct: Math.min(100, Math.round((artists.length / 40) * 100)), color: accent2 },
                  { label: 'Escucha nocturna', val: `${nightRatio}%`, pct: nightRatio, color: accent3 },
                  { label: 'Racha récord', val: `${Math.max(1, streakDays)} d`, pct: Math.min(100, streakDays * 7), color: '#fbbf24' },
                ].map((ring, idx) => {
                  const circ = 2 * Math.PI * 44;
                  const dashOffset = circ * (1 - Math.max(8, ring.pct) / 100);
                  return (
                    <motion.div
                      key={ring.label}
                      className="am-reel-ring-card"
                      initial={reduce ? false : { opacity: 0, scale: 0.88 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ delay: idx * 0.09, duration: 0.38 }}
                    >
                      <svg viewBox="0 0 100 100" className="am-ring-svg">
                        <circle cx="50" cy="50" r="44" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="7" />
                        <motion.circle
                          cx="50"
                          cy="50"
                          r="44"
                          fill="none"
                          stroke={ring.color}
                          strokeWidth="7"
                          strokeLinecap="round"
                          strokeDasharray={circ}
                          initial={{ strokeDashoffset: circ }}
                          animate={{ strokeDashoffset: dashOffset }}
                          transition={{ duration: 1.0, ease: [0.16, 1, 0.3, 1], delay: idx * 0.08 }}
                          transform="rotate(-90 50 50)"
                        />
                      </svg>
                      <div className="am-ring-val">{ring.val}</div>
                      <small>{ring.label}</small>
                    </motion.div>
                  );
                })}
              </div>
              <p className="am-reel-subtitle" style={{ marginTop: 18 }}>
                Hora pico a las {String(peakHour).padStart(2, '0')}:00 h · {totalPlays.toLocaleString()} reproducciones totales
              </p>
            </motion.div>
          )}

          {slide === 6 && (
            <motion.div
              key="scene-summary"
              className="am-reel-scene is-centered"
              variants={sceneVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            >
              <div className="am-reel-final-card">
                <div className="am-reel-final-head">
                  <span>MOODM REPLAY &apos;{shortYear}</span>
                  <span>{username}</span>
                </div>
                <div className="am-reel-final-main">
                  <div className="am-reel-final-art">
                    <ReelArt pathOrUrl={topTrack?.coverRef || topArtist?.coverRef} alt="Replay Card" />
                  </div>
                  <div className="am-reel-final-stats">
                    <h3>{archetypeTitle}</h3>
                    <p>{totalMinutes.toLocaleString()} min · {artists.length} artistas · {tracks.length} canciones</p>
                    <ol>
                      {tracks.slice(0, 4).map((t, i) => (
                        <li key={t.id}>
                          <span>{i + 1}</span> {t.title} — <em>{t.artist}</em>
                        </li>
                      ))}
                    </ol>
                  </div>
                </div>
                <div className="am-reel-final-actions">
                  <button type="button" className="am-apple-primary-btn" onClick={onDownloadPoster}>
                    <LuDownload size={15} />
                    <span>Guardar Póster PNG</span>
                  </button>
                  {onSavePlaylist && (
                    <button
                      type="button"
                      className="am-apple-glass-btn"
                      onClick={() => {
                        onSavePlaylist();
                        setSavedToast(true);
                      }}
                    >
                      <LuListMusic size={15} />
                      <span>{savedToast ? 'Playlist guardada ✓' : 'Guardar Playlist Replay'}</span>
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <button
          type="button"
          className="am-reel-nav-arrow right"
          aria-label="Siguiente escena"
          onClick={goNext}
        >
          <LuChevronRight size={26} />
        </button>
      </div>
    </div>,
    document.body,
  );
}
