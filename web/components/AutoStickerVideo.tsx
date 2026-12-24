'use client';
import { useEffect, useRef, useState } from 'react';

export interface AutoStickerVideoProps {
  src?: string;
  poster?: string;
  title?: string;
  className?: string;
  badgeText?: string;
  compact?: boolean;
  portrait?: boolean;
}

export function AutoStickerVideo({
  src = '/media/features-v3/replay.mp4',
  poster = '/media/features-v3/replay.jpg',
  title = 'Moodm Replay',
  className = '',
  badgeText = 'Demostración · datos de ejemplo',
  compact = false,
  portrait = false,
}: AutoStickerVideoProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(false);
  const [pageVisible, setPageVisible] = useState(true);
  const [reduced, setReduced] = useState(false);
  const [manual, setManual] = useState<boolean | null>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updateMotion = () => setReduced(motion.matches);
    const updateVisibility = () => setPageVisible(!document.hidden);
    updateMotion();
    updateVisibility();
    motion.addEventListener('change', updateMotion);
    document.addEventListener('visibilitychange', updateVisibility);

    const onScreen = new IntersectionObserver(
      ([entry]) => {
        setVisible(entry.isIntersecting && entry.intersectionRatio >= 0.15);
      },
      { rootMargin: '120px 0px', threshold: [0, 0.15, 0.5] }
    );
    if (containerRef.current) {
      onScreen.observe(containerRef.current);
    }
    return () => {
      onScreen.disconnect();
      motion.removeEventListener('change', updateMotion);
      document.removeEventListener('visibilitychange', updateVisibility);
    };
  }, []);

  useEffect(() => {
    setFailed(false);
    setManual(null);
    setPlaying(false);
  }, [src]);

  const shouldRenderVideo = Boolean(src) && !failed && (visible || manual === true);
  const shouldAutoPlay = shouldRenderVideo && pageVisible && (manual ?? !reduced);

  useEffect(() => {
    const element = videoRef.current;
    if (!element || !shouldRenderVideo) {
      setPlaying(false);
      return;
    }
    if (shouldAutoPlay) {
      const playPromise = element.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          setPlaying(false);
        });
      }
    } else {
      element.pause();
    }
  }, [shouldRenderVideo, shouldAutoPlay, src]);

  const ratio = portrait ? '9 / 16' : '16 / 9';

  return (
    <figure
      ref={containerRef}
      className={className}
      style={{
        margin: 0,
        width: '100%',
        overflow: 'hidden',
        borderRadius: 16,
        background: '#0d0d0d',
      }}
    >
      <div
        style={{
          position: 'relative',
          width: '100%',
          aspectRatio: ratio,
          background: '#090a0d',
          overflow: 'hidden',
        }}
      >
        {poster && (
          <img
            src={poster}
            alt={title}
            loading="lazy"
            onError={(e) => {
              e.currentTarget.src = '/images/moodm-app-screen-highres.png';
            }}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              display: 'block',
            }}
          />
        )}
        {shouldRenderVideo && (
          <video
            ref={videoRef}
            src={src}
            poster={poster}
            aria-label={title}
            muted
            loop
            playsInline
            preload="metadata"
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onError={() => {
              setFailed(true);
              setPlaying(false);
            }}
            style={{
              position: 'relative',
              zIndex: 1,
              width: '100%',
              height: '100%',
              display: 'block',
              objectFit: 'cover',
            }}
          />
        )}
      </div>
      <figcaption
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          padding: compact ? '10px 12px' : '12px 18px',
          color: '#c8c6c0',
          fontSize: 12,
        }}
      >
        <span>{failed ? `${badgeText} · Vista estática` : badgeText}</span>
        {!failed && src ? (
          <button
            type="button"
            onClick={() => {
              setManual((prev) => !(prev ?? playing));
            }}
            aria-label={`${playing ? 'Pausar' : 'Reproducir'} ${title}`}
            style={{
              border: '1px solid rgba(255,255,255,0.28)',
              borderRadius: 999,
              padding: '7px 14px',
              background: 'rgba(255,255,255,0.04)',
              color: '#f0ece5',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            {playing ? 'Pausar' : 'Reproducir'}
          </button>
        ) : (
          <span
            style={{
              fontSize: 11,
              color: '#a8acb5',
              padding: '5px 10px',
              borderRadius: 999,
              border: '1px solid rgba(255,255,255,0.14)',
            }}
          >
            Captura HD
          </span>
        )}
      </figcaption>
    </figure>
  );
}
export default AutoStickerVideo;
