import React, { useEffect, useRef } from 'react';

interface Props extends React.VideoHTMLAttributes<HTMLVideoElement> {
  src: string;
  poster?: string;
  threshold?: number;
}

export function AutoStickerVideo({
  src,
  poster,
  threshold = 0.25,
  className = '',
  style,
  ...props
}: Props) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    video.muted = true;
    video.loop = true;
    video.playsInline = true;

    const playSafely = () => {
      try {
        const res = video.play();
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      } catch {}
    };

    const pauseSafely = () => {
      try {
        video.pause();
      } catch {}
    };

    if (typeof IntersectionObserver === 'undefined') {
      playSafely();
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry?.isIntersecting) {
          playSafely();
        } else {
          pauseSafely();
        }
      },
      { threshold, rootMargin: '0px 0px -5% 0px' }
    );

    observer.observe(video);
    return () => {
      observer.disconnect();
    };
  }, [threshold]);

  return (
    <video
      ref={videoRef}
      src={src}
      poster={poster}
      muted
      loop
      playsInline
      autoPlay
      preload="metadata"
      className={className}
      style={{
        display: 'block',
        width: '100%',
        height: '100%',
        objectFit: 'cover',
        ...style,
      }}
      {...props}
    />
  );
}

export default AutoStickerVideo;
