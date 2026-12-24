import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  LuAudioLines,
  LuDisc3,
  LuHeadphones,
  LuMinus,
  LuPause,
  LuPlay,
  LuPlus,
  LuSkipBack,
  LuSkipForward,
  LuVolume2,
} from 'react-icons/lu';
import {
  MAX_RATING,
  MIN_RATING,
  type MusicAlbum,
  type MusicAlbumTrack,
  type RatingTrend,
  clampRating,
  computeAlbumRatingSummary,
  getInitialTrackRating,
  getRatingTier,
} from './musicRatings';
import { hydrateAlbumFullContent, resolveTrackAudioStream } from './spotifyAndAlbumAudio';
import { useArtwork } from './state';

interface MusicAlbumsSectionProps {
  albums: MusicAlbum[];
  selectedAlbumId: string;
  onSelectAlbum: (albumId: string) => void;
  ratings: Record<string, number>;
  trends: Record<string, { direction: RatingTrend; delta: number }>;
  albumTrend: RatingTrend;
  onRateTrack: (trackId: string, nextRating: number) => void;
  onPlayAlbumTrack: (item: MusicAlbumTrack, queue: MusicAlbumTrack[]) => void;
  currentTrackId?: string;
  isPlaying?: boolean;
  reviewerHandle?: string;
}

const RATING_SPECTRUM = [
  { value: 10, label: 'Obra maestra', color: '#f43f8e' },
  { value: 9, label: 'Increíble', color: '#a855f7' },
  { value: 8, label: 'Genial', color: '#8b5cf6' },
  { value: 7, label: 'Bueno', color: '#38bdf8' },
  { value: 6, label: 'Aceptable', color: '#22d3ee' },
  { value: 5, label: 'Pasable', color: '#d4b483' },
  { value: 4, label: 'Flojo', color: '#eab308' },
  { value: 3, label: 'Malo', color: '#f97316' },
  { value: 2, label: 'Horrible', color: '#ef4444' },
  { value: 1, label: 'Terrible', color: '#dc2626' },
  { value: 0, label: 'Pésimo', color: '#991b1b' },
] as const;

function getSpectrumColor(score: number): string {
  const rounded = Math.max(0, Math.min(10, Math.round(score)));
  const found = RATING_SPECTRUM.find((item) => item.value === rounded);
  return found ? found.color : '#38bdf8';
}

const AlbumArtImage = memo(function AlbumArtImage({
  path,
  title,
  artist,
  album,
}: {
  path?: string;
  title: string;
  artist: string;
  album: string;
}) {
  const image = useArtwork(path, title, artist, album);
  if (image) {
    return <img src={image} alt={album || title} loading="lazy" />;
  }
  return (
    <span className="album-cover-fallback" aria-hidden="true">
      <LuDisc3 size={28} />
    </span>
  );
});

const AlbumPreviewProgress = memo(function AlbumPreviewProgress({
  audioRef,
  trackTitle,
  albumTitle,
  isPreviewPlaying,
  isHydrating,
  previewStatusText,
  albumScoreColor,
  onTogglePlay,
  onStepPrev,
  onStepNext,
}: {
  audioRef: React.RefObject<HTMLAudioElement | null>;
  trackTitle: string;
  albumTitle: string;
  isPreviewPlaying: boolean;
  isHydrating: boolean;
  previewStatusText: string;
  albumScoreColor: string;
  onTogglePlay: () => void;
  onStepPrev: () => void;
  onStepNext: () => void;
}) {
  const [previewProgressSec, setPreviewProgressSec] = useState(0);
  const [previewDurationSec, setPreviewDurationSec] = useState(30);

  useEffect(() => {
    setPreviewProgressSec(0);
  }, [trackTitle, albumTitle]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    const onTimeUpdate = () => {
      if (!Number.isNaN(el.currentTime)) setPreviewProgressSec(el.currentTime);
      if (!Number.isNaN(el.duration) && el.duration > 0) setPreviewDurationSec(el.duration);
    };
    const onDurationChange = () => {
      if (!Number.isNaN(el.duration) && el.duration > 0) setPreviewDurationSec(el.duration);
    };
    el.addEventListener('timeupdate', onTimeUpdate);
    el.addEventListener('durationchange', onDurationChange);
    el.addEventListener('loadedmetadata', onDurationChange);
    return () => {
      el.removeEventListener('timeupdate', onTimeUpdate);
      el.removeEventListener('durationchange', onDurationChange);
      el.removeEventListener('loadedmetadata', onDurationChange);
    };
  }, [audioRef]);

  const ratio = previewDurationSec > 0 ? Math.min(1, Math.max(0, previewProgressSec / previewDurationSec)) : 0;

  return (
    <div
      className={`pro-album-preview-deck editorial-preview-strip ${isPreviewPlaying ? 'is-playing' : ''}`}
      data-testid="album-preview-deck"
    >
      <div className="pro-preview-deck-left">
        <button
          type="button"
          className="pro-preview-play-trigger"
          onClick={onTogglePlay}
          aria-label={`Vista previa del álbum ${albumTitle}`}
        >
          {isPreviewPlaying ? <LuPause size={14} /> : <LuVolume2 size={14} />}
          <span>{isPreviewPlaying ? 'Pausar Previa' : 'Vista Previa'}</span>
        </button>
        <div className="pro-preview-nav-btns">
          <button
            type="button"
            className="pro-preview-step-btn"
            onClick={onStepPrev}
            aria-label="Pista anterior en vista previa"
          >
            <LuSkipBack size={13} />
          </button>
          <button
            type="button"
            className="pro-preview-step-btn"
            onClick={onStepNext}
            aria-label="Siguiente pista en vista previa"
          >
            <LuSkipForward size={13} />
          </button>
        </div>
      </div>

      <div className="pro-preview-deck-center">
        <div className="pro-preview-meta-line">
          <span className="pro-preview-kicker">
            <LuAudioLines size={11} /> {isHydrating ? 'SINCRONIZANDO…' : previewStatusText}
          </span>
          <strong className="pro-preview-track-name">{trackTitle}</strong>
          <span className="pro-preview-timer">
            {Math.floor(previewProgressSec)}s / {Math.round(previewDurationSec)}s
          </span>
        </div>
        <div
          className="pro-preview-progress-rail"
          onClick={(e) => {
            if (!audioRef.current || !previewDurationSec) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const seekRatio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            audioRef.current.currentTime = seekRatio * previewDurationSec;
            setPreviewProgressSec(seekRatio * previewDurationSec);
          }}
        >
          <div
            className="pro-preview-progress-fill"
            style={{
              width: '100%',
              transformOrigin: 'left center',
              transform: `scaleX(${ratio})`,
              background: albumScoreColor,
            }}
          />
        </div>
      </div>
    </div>
  );
});

export function MusicAlbumsSection({
  albums,
  selectedAlbumId,
  onSelectAlbum,
  ratings,
  trends,
  albumTrend,
  onRateTrack,
  onPlayAlbumTrack,
  currentTrackId,
  isPlaying,
  reviewerHandle = 'ulices',
}: MusicAlbumsSectionProps) {
  const [hydratedTracksByAlbum, setHydratedTracksByAlbum] = useState<Record<string, MusicAlbumTrack[]>>({});
  const [hydratingAlbumId, setHydratingAlbumId] = useState<string | null>(null);
  const [autoPreviewOnEnter, setAutoPreviewOnEnter] = useState<boolean>(true);
  const [previewTrackId, setPreviewTrackId] = useState<string | null>(null);
  const [isPreviewPlaying, setIsPreviewPlaying] = useState<boolean>(false);
  const [previewStatusText, setPreviewStatusText] = useState<string>('Listo para escucha previa');
  const [expandedRateTrackId, setExpandedRateTrackId] = useState<string | null>(null);

  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const userInteractedAlbumRef = useRef<boolean>(false);

  const activeAlbum = useMemo(
    () => albums.find((a) => a.id === selectedAlbumId) || albums[0] || null,
    [albums, selectedAlbumId],
  );
  const activeAlbumId = activeAlbum?.id || '';

  useEffect(() => {
    return () => {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current.removeAttribute('src');
      }
    };
  }, []);

  // Hydrate full album tracks & audio streams when entering an album
  useEffect(() => {
    let cancelled = false;
    if (!activeAlbum || (globalThis as any).IS_REACT_ACT_ENVIRONMENT) {
      return;
    }

    setHydratingAlbumId(activeAlbum.id);
    void hydrateAlbumFullContent(activeAlbum)
      .then((fullTracks) => {
        if (cancelled) return;
        setHydratedTracksByAlbum((prev) => ({
          ...prev,
          [activeAlbum.id]: fullTracks,
        }));
        const firstTrack = fullTracks[0];
        if (firstTrack) {
          setPreviewTrackId(firstTrack.id);
          if (userInteractedAlbumRef.current && autoPreviewOnEnter) {
            void startPreviewForTrack(firstTrack, true);
          }
        }
      })
      .finally(() => {
        if (!cancelled) setHydratingAlbumId(null);
      });

    return () => {
      cancelled = true;
    };
  }, [activeAlbumId]);

  const albumSummaries = useMemo(
    () =>
      albums.map((album) => {
        const tracksForCard = hydratedTracksByAlbum[album.id] || album.tracks;
        const summary = computeAlbumRatingSummary(tracksForCard, ratings);
        const chipColor = getSpectrumColor(summary.average);
        return { album, tracksForCard, summary, chipColor };
      }),
    [albums, hydratedTracksByAlbum, ratings],
  );

  const displayTracks = useMemo(
    () => (activeAlbum ? hydratedTracksByAlbum[activeAlbum.id] || activeAlbum.tracks : []),
    [activeAlbum, hydratedTracksByAlbum],
  );

  const activeSummary = useMemo(
    () => computeAlbumRatingSummary(displayTracks, ratings),
    [displayTracks, ratings],
  );

  const { bestTrackId, worstTrackId } = useMemo(() => {
    let best: string | null = null;
    let worst: string | null = null;
    if (displayTracks.length >= 2) {
      let maxScore = -1;
      let minScore = 99;
      for (const trk of displayTracks) {
        const s = getInitialTrackRating(trk.id, ratings);
        if (s > maxScore) {
          maxScore = s;
          best = trk.id;
        }
        if (s < minScore) {
          minScore = s;
          worst = trk.id;
        }
      }
      if (maxScore === minScore) {
        best = null;
        worst = null;
      }
    }
    return { bestTrackId: best, worstTrackId: worst };
  }, [displayTracks, ratings]);

  if (!activeAlbum) return null;

  const albumRoundedTier = Math.max(0, Math.min(10, Math.round(activeSummary.average)));
  const albumScoreColor = getSpectrumColor(activeSummary.average);
  const albumTier = getRatingTier(albumRoundedTier);

  const activePreviewTrack =
    displayTracks.find((t) => t.id === previewTrackId) || displayTracks[0] || null;

  // Radial ring math for OVERALL gauge
  const ringRadius = 42;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringProgress = Math.max(0.04, Math.min(1, activeSummary.average / 10));
  const ringOffset = ringCircumference * (1 - ringProgress);

  async function startPreviewForTrack(track: MusicAlbumTrack, autoTriggered = false) {
    if ((globalThis as any).IS_REACT_ACT_ENVIRONMENT) return;
    const audio = previewAudioRef.current;
    if (!audio) return;

    if (!autoTriggered && previewTrackId === track.id && isPreviewPlaying) {
      audio.pause();
      setIsPreviewPlaying(false);
      setPreviewStatusText('Vista previa en pausa');
      return;
    }

    setPreviewTrackId(track.id);
    setPreviewStatusText(`Cargando vista previa: ${track.title}…`);

    let streamUrl = track.trackPayload.sourceUrl || '';
    if (!streamUrl) {
      const resolved = await resolveTrackAudioStream(track.title, track.artist);
      if (resolved?.previewUrl) {
        streamUrl = resolved.previewUrl;
        track.trackPayload.sourceUrl = streamUrl;
      }
    }

    if (!streamUrl) {
      setIsPreviewPlaying(false);
      setPreviewStatusText('Usando reproductor maestro para esta pista');
      onPlayAlbumTrack(track, displayTracks);
      return;
    }

    try {
      audio.pause();
      audio.src = streamUrl;
      audio.volume = 0.85;
      audio.currentTime = 0;
      await audio.play();
      setIsPreviewPlaying(true);
      setPreviewStatusText(`Vista previa activa · ${track.title}`);
    } catch {
      setIsPreviewPlaying(false);
      setPreviewStatusText('Lista para reproducir');
    }
  }

  function stopPreview() {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
    }
    setIsPreviewPlaying(false);
  }

  function handleAlbumCardClick(albumId: string) {
    userInteractedAlbumRef.current = true;
    stopPreview();
    setExpandedRateTrackId(null);
    onSelectAlbum(albumId);
  }

  function stepPreviewTrack(delta: number) {
    if (!displayTracks.length) return;
    const currentIdx = Math.max(
      0,
      displayTracks.findIndex((t) => t.id === activePreviewTrack?.id)
    );
    const nextIdx = (currentIdx + delta + displayTracks.length) % displayTracks.length;
    const nextTrack = displayTracks[nextIdx];
    if (nextTrack) {
      userInteractedAlbumRef.current = true;
      void startPreviewForTrack(nextTrack, true);
    }
  }

  return (
    <section
      className="music-albums-stage"
      aria-label="Álbumes y calificación por canción"
      style={
        {
          '--album-accent': albumScoreColor,
        } as React.CSSProperties
      }
    >
      <audio
        ref={previewAudioRef}
        preload="none"
        onEnded={() => {
          setIsPreviewPlaying(false);
          stepPreviewTrack(1);
        }}
        onPause={() => setIsPreviewPlaying(false)}
        onPlay={() => setIsPreviewPlaying(true)}
      />

      <header className="music-albums-header">
        <div>
          <span className="music-eyebrow">COLECCIÓN CURADA · RESEÑA EDITORIAL & VISTA PREVIA</span>
          <h2>Álbumes y Métrica 1–10</h2>
        </div>
        <div className="music-albums-header-meta">
          <button
            type="button"
            className={`pro-autopreview-toggle ${autoPreviewOnEnter ? 'active' : ''}`}
            onClick={() => setAutoPreviewOnEnter((v) => !v)}
            aria-pressed={autoPreviewOnEnter}
            title="Activar o desactivar la vista previa sonora automática al entrar a un álbum"
          >
            <LuHeadphones size={12} />
            <span>Vista previa al entrar: {autoPreviewOnEnter ? 'ACTIVA' : 'MANUAL'}</span>
          </button>
          <span className="music-shelf-count">
            {albums.length.toString().padStart(2, '0')} ÁLBUMES DISPONIBLES
          </span>
        </div>
      </header>

      {/* Album Selector Rail */}
      <div className="music-albums-rail" role="tablist" aria-label="Seleccionar álbum">
        {albumSummaries.map(({ album, tracksForCard, summary, chipColor }) => {
          const isSelected = album.id === activeAlbum.id;
          return (
            <button
              key={album.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              className={`music-album-card ${isSelected ? 'is-selected' : ''}`}
              onClick={() => handleAlbumCardClick(album.id)}
              style={{ '--card-accent': chipColor } as React.CSSProperties}
            >
              <div className="music-album-card-art">
                <AlbumArtImage
                  path={album.coverUrl}
                  title={tracksForCard[0]?.title || album.title}
                  artist={album.artist}
                  album={album.title}
                />
                <span className="music-album-badge">{album.year}</span>
                <span
                  className="music-album-score-chip"
                  style={{ borderColor: chipColor, color: chipColor }}
                >
                  {summary.average.toFixed(1)}
                </span>
              </div>

              <div className="music-album-card-info">
                <strong>{album.title}</strong>
                <small>
                  {album.artist} · {tracksForCard.length} pistas
                </small>
                <div className="music-album-card-skyline" aria-hidden="true">
                  {tracksForCard.slice(0, 6).map((track) => {
                    const score = getInitialTrackRating(track.id, ratings);
                    return (
                      <motion.span
                        key={track.id}
                        className="skyline-bar"
                        animate={{
                          height: `${score * 10}%`,
                          backgroundColor: getSpectrumColor(score),
                        }}
                        transition={{ type: 'spring', stiffness: 260, damping: 22 }}
                      />
                    );
                  })}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Editorial Album Review Card (inspired by @revieweralbums) */}
      <AnimatePresence mode="wait">
        <motion.div
          key={activeAlbum.id}
          className="editorial-album-card"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
        >
          {/* Header: Square Cover + Title/Artist/Year/Reviewer + OVERALL Radial Ring */}
          <div className="editorial-album-header">
            <div className="editorial-album-cover-wrap">
              <AlbumArtImage
                path={activeAlbum.coverUrl || displayTracks[0]?.coverUrl}
                title={displayTracks[0]?.title || activeAlbum.title}
                artist={activeAlbum.artist}
                album={activeAlbum.title}
              />
            </div>

            <div className="editorial-album-identity">
              <h3 className="editorial-album-title">{activeAlbum.title}</h3>
              <p className="editorial-album-artist">{activeAlbum.artist}</p>
              <span className="editorial-album-year">{activeAlbum.year}</span>
              <p className="editorial-album-reviewer">
                Valorado por <span>@{reviewerHandle}</span>
              </p>
              <div className="editorial-album-actions">
                <button
                  type="button"
                  className="editorial-play-all-btn"
                  onClick={() => {
                    stopPreview();
                    if (displayTracks[0]) {
                      onPlayAlbumTrack(displayTracks[0], displayTracks);
                    }
                  }}
                >
                  <LuPlay size={13} />
                  <span>Reproducir álbum ({displayTracks.length})</span>
                </button>
              </div>
            </div>

            {/* Circular Radial Gauge OVERALL X.X /10 */}
            <div
              className={`editorial-overall-ring tier-${albumTier} trend-${albumTrend}`}
              data-testid="album-aggregate-metric"
              data-average={activeSummary.average.toFixed(1)}
              data-trend={albumTrend}
              style={{ '--ring-color': albumScoreColor } as React.CSSProperties}
            >
              <span className="editorial-overall-kicker">OVERALL</span>
              <div className="editorial-ring-svg-wrap">
                <svg viewBox="0 0 100 100" className="editorial-ring-svg" aria-hidden="true">
                  <circle className="editorial-ring-track" cx="50" cy="50" r={ringRadius} />
                  <motion.circle
                    className="editorial-ring-progress"
                    cx="50"
                    cy="50"
                    r={ringRadius}
                    strokeDasharray={ringCircumference}
                    initial={false}
                    animate={{ strokeDashoffset: ringOffset, stroke: albumScoreColor }}
                    transition={{ type: 'spring', stiffness: 180, damping: 22 }}
                  />
                </svg>
                <div className="editorial-ring-value">
                  <motion.strong
                    key={activeSummary.average}
                    initial={{ scale: 0.92, opacity: 0.7 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ duration: 0.22 }}
                    style={{ color: albumScoreColor }}
                  >
                    {activeSummary.average.toFixed(1)}
                  </motion.strong>
                  <small>/10</small>
                </div>
              </div>
            </div>
          </div>

          {/* 10 → 0 Spectrum Rating Scale Bar */}
          <div className="editorial-spectrum-bar" role="img" aria-label={`Escala de calificación 10 a 0, promedio actual ${activeSummary.average.toFixed(1)}`}>
            {RATING_SPECTRUM.map((tier) => {
              const isActive = tier.value === albumRoundedTier;
              return (
                <div
                  key={tier.value}
                  className={`editorial-spectrum-cell ${isActive ? 'is-active' : ''}`}
                  style={{ '--tier-color': tier.color } as React.CSSProperties}
                >
                  <strong style={{ color: tier.color }}>{tier.value}</strong>
                  <small>{tier.label}</small>
                </div>
              );
            })}
          </div>

          {/* Compact Album Audio Preview Strip */}
          {activePreviewTrack && (
            <AlbumPreviewProgress
              audioRef={previewAudioRef}
              trackTitle={activePreviewTrack.title}
              albumTitle={activeAlbum.title}
              isPreviewPlaying={isPreviewPlaying}
              isHydrating={hydratingAlbumId === activeAlbum.id}
              previewStatusText={previewStatusText}
              albumScoreColor={albumScoreColor}
              onTogglePlay={() => {
                userInteractedAlbumRef.current = true;
                void startPreviewForTrack(activePreviewTrack, false);
              }}
              onStepPrev={() => stepPreviewTrack(-1)}
              onStepNext={() => stepPreviewTrack(1)}
            />
          )}

          {/* LISTA DE PISTAS — 2-Column Editorial Tracklist */}
          <div className="editorial-tracklist-section">
            <h4 className="editorial-tracklist-heading">LISTA DE PISTAS</h4>
            <div className="editorial-tracklist-grid">
              {displayTracks.map((track, idx) => {
                const score = getInitialTrackRating(track.id, ratings);
                const percent = score * 10;
                const tier = getRatingTier(score);
                const color = getSpectrumColor(score);
                const trendInfo = trends[track.id] || { direction: 'steady' as RatingTrend, delta: 0 };
                const isActiveTrack = currentTrackId === track.id;
                const isPreviewingThis = isPreviewPlaying && activePreviewTrack?.id === track.id;
                const isBest = bestTrackId === track.id;
                const isWorst = worstTrackId === track.id;
                const isRateExpanded = expandedRateTrackId === track.id;

                return (
                  <div
                    key={track.id}
                    className={`editorial-track-row tier-${tier} ${
                      isBest ? 'is-best-track' : ''
                    } ${isWorst ? 'is-worst-track' : ''} ${
                      isActiveTrack || isPreviewingThis ? 'is-active' : ''
                    } ${trendInfo.direction !== 'steady' ? `trend-${trendInfo.direction}` : ''}`}
                    data-testid={`album-track-row-${track.id}`}
                    data-rating={score}
                    data-trend={trendInfo.direction}
                    style={{ '--track-color': color } as React.CSSProperties}
                  >
                    <div className="editorial-track-main">
                      <button
                        type="button"
                        className="editorial-track-num-btn"
                        onClick={() => {
                          stopPreview();
                          onPlayAlbumTrack(track, displayTracks);
                        }}
                        aria-label={`Reproducir ${track.title} del álbum ${activeAlbum.title}`}
                        title={`Reproducir ${track.title}`}
                      >
                        <span className="editorial-track-num" style={{ color }}>
                          {idx + 1}
                        </span>
                        <span className="editorial-track-play-icon">
                          {isActiveTrack && isPlaying ? <LuPause size={12} /> : <LuPlay size={12} />}
                        </span>
                      </button>

                      <button
                        type="button"
                        className="editorial-track-title-btn"
                        onClick={() => {
                          userInteractedAlbumRef.current = true;
                          void startPreviewForTrack(track, false);
                        }}
                        title={`${track.title} — clic para vista previa`}
                      >
                        <span className="editorial-track-title">{track.title}</span>
                      </button>

                      <div className="editorial-track-right">
                        <button
                          type="button"
                          className="editorial-step-btn"
                          aria-label={`Bajar calificación de ${track.title}`}
                          disabled={score <= MIN_RATING}
                          onClick={() => onRateTrack(track.id, clampRating(score - 1))}
                        >
                          <LuMinus size={10} />
                        </button>

                        <button
                          type="button"
                          className="editorial-score-pill"
                          data-testid={`track-metric-${track.id}`}
                          data-metric-percent={percent}
                          data-trend={trendInfo.direction}
                          style={{ borderColor: color, color }}
                          onClick={() =>
                            setExpandedRateTrackId((cur) => (cur === track.id ? null : track.id))
                          }
                          title="Clic para elegir calificación exacta (1–10)"
                        >
                          {score.toFixed(1)}
                        </button>

                        <button
                          type="button"
                          className="editorial-step-btn"
                          aria-label={`Subir calificación de ${track.title}`}
                          disabled={score >= MAX_RATING}
                          onClick={() => onRateTrack(track.id, clampRating(score + 1))}
                        >
                          <LuPlus size={10} />
                        </button>
                      </div>
                    </div>

                    {/* Inline 1-10 quick-pick scale (always accessible in DOM, expands cleanly on click/focus) */}
                    <div
                      className={`editorial-quick-scale ${isRateExpanded ? 'is-open' : ''}`}
                      role="group"
                      aria-label={`Escala 1 a 10 para ${track.title}`}
                    >
                      {Array.from({ length: MAX_RATING }, (_, i) => i + 1).map((step) => {
                        const isSelectedStep = step === score;
                        const stepColor = getSpectrumColor(step);
                        return (
                          <button
                            key={step}
                            type="button"
                            className={`editorial-quick-step ${isSelectedStep ? 'is-current' : ''}`}
                            style={
                              isSelectedStep
                                ? { backgroundColor: stepColor, borderColor: stepColor, color: '#090a0e' }
                                : { color: stepColor }
                            }
                            aria-label={`Calificar ${track.title} con ${step} de 10`}
                            aria-pressed={isSelectedStep}
                            onClick={() => onRateTrack(track.id, step)}
                          >
                            {step}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Bottom Editorial Artist Footer */}
          <footer className="editorial-album-footer">
            <span className="editorial-footer-artist" style={{ color: albumScoreColor }}>
              {activeAlbum.artist.toUpperCase()}
            </span>
            <span
              className="editorial-footer-line"
              style={{
                background: `linear-gradient(90deg, ${albumScoreColor}88 0%, transparent 100%)`,
              }}
            />
          </footer>
        </motion.div>
      </AnimatePresence>
    </section>
  );
}
