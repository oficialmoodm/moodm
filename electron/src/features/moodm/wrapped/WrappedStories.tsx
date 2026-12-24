import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  motion,
  AnimatePresence,
  useMotionValue,
  useSpring,
  type Variants,
} from 'framer-motion';
import {
  LuCheck,
  LuDownload,
  LuLayers,
  LuMaximize2,
  LuMic,
  LuMicOff,
  LuMinimize2,
  LuPause,
  LuPlay,
  LuRotateCcw,
  LuSparkles,
  LuVolume2,
  LuVolumeX,
  LuWandSparkles,
  LuX,
  LuZap,
} from 'react-icons/lu';
import { MeshGradientCanvas } from './MeshGradientCanvas';
import {
  WrappedInteractiveFX,
  type WrappedFxStyle,
  type WrappedInteractiveFXHandle,
} from './WrappedInteractiveFX';
import { KineticCounter } from './KineticCounter';
import { useWrappedAudio } from './useWrappedAudio';
import { useWrappedVoiceover } from './useWrappedVoiceover';
import {
  SoundPrism3D,
  VinylTurntable3D,
  AlbumJewelCase3D,
  ArchetypeTrophy3D,
} from './Wrapped3DModels';
import { shareOrDownloadWrappedCard } from './exportWrappedCard';
import type { WrappedPayload } from './wrappedPayload';
import { playerEngine } from '@/features/player/engine/playerEngine';
import { usePlayerStore } from '@/features/player/store/playerStore';

export type WrappedTransitionMode = 'tunnel' | 'cube' | 'prism' | 'editorial';

export interface WrappedSlide {
  id: string;
  durationMs: number;
  meshColors: [string, string, string];
  audioUrl?: string;
  voiceScript?: string;
  content: React.ReactNode;
}

export interface WrappedStoriesProps {
  slides: WrappedSlide[];
  headerLabel?: string;
  externalPaused?: boolean;
  onClose?: () => void;
  onComplete?: () => void;
  onSlideChange?: (index: number, slide: WrappedSlide) => void;
  onTriggerBurstRef?: React.MutableRefObject<((nx?: number, ny?: number) => void) | null>;
}

const EDITORIAL_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];
const HOLD_THRESHOLD_MS = 180;

const FX_LABELS: Record<WrappedFxStyle, string> = {
  stellar: 'Estelar',
  prism: 'Prisma',
  analog: 'Analógico',
  minimal: 'Puro',
};
const FX_ORDER: WrappedFxStyle[] = ['stellar', 'prism', 'analog', 'minimal'];

const TRANSITION_LABELS: Record<WrappedTransitionMode, string> = {
  tunnel: 'Túnel 3D',
  cube: 'Cubo 3D',
  prism: 'Prisma',
  editorial: 'Editorial',
};
const TRANSITION_ORDER: WrappedTransitionMode[] = ['tunnel', 'cube', 'prism', 'editorial'];

const SHORT_MONTHS_LABELS = ['E', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
const FULL_MONTHS_LABELS = [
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

function getSlideVariants(mode: WrappedTransitionMode): Variants {
  if (mode === 'tunnel') {
    return {
      enter: (direction: number) => ({
        opacity: 0,
        scale: direction >= 0 ? 0.78 : 1.24,
        rotateX: direction >= 0 ? 14 : -14,
        y: direction >= 0 ? 28 : -28,
        filter: 'blur(8px)',
      }),
      center: {
        opacity: 1,
        scale: 1,
        rotateX: 0,
        y: 0,
        filter: 'blur(0px)',
        transition: { duration: 0.64, ease: EDITORIAL_EASE },
      },
      exit: (direction: number) => ({
        opacity: 0,
        scale: direction >= 0 ? 1.2 : 0.82,
        rotateX: direction >= 0 ? -12 : 12,
        y: direction >= 0 ? -24 : 24,
        filter: 'blur(6px)',
        transition: { duration: 0.38, ease: EDITORIAL_EASE },
      }),
    };
  }

  if (mode === 'cube') {
    return {
      enter: (direction: number) => ({
        opacity: 0,
        rotateY: direction >= 0 ? 78 : -78,
        x: direction >= 0 ? 90 : -90,
        scale: 0.9,
      }),
      center: {
        opacity: 1,
        rotateY: 0,
        x: 0,
        scale: 1,
        transition: { duration: 0.62, ease: EDITORIAL_EASE },
      },
      exit: (direction: number) => ({
        opacity: 0,
        rotateY: direction >= 0 ? -78 : 78,
        x: direction >= 0 ? -90 : 90,
        scale: 0.9,
        transition: { duration: 0.38, ease: EDITORIAL_EASE },
      }),
    };
  }

  if (mode === 'prism') {
    return {
      enter: (direction: number) => ({
        opacity: 0,
        scale: 0.92,
        skewX: direction >= 0 ? -7 : 7,
        x: direction >= 0 ? 54 : -54,
        filter: 'blur(9px) saturate(1.6)',
      }),
      center: {
        opacity: 1,
        scale: 1,
        skewX: 0,
        x: 0,
        filter: 'blur(0px) saturate(1)',
        transition: { duration: 0.58, ease: EDITORIAL_EASE },
      },
      exit: (direction: number) => ({
        opacity: 0,
        scale: 1.06,
        skewX: direction >= 0 ? 7 : -7,
        x: direction >= 0 ? -54 : 54,
        filter: 'blur(7px) saturate(1.4)',
        transition: { duration: 0.34, ease: EDITORIAL_EASE },
      }),
    };
  }

  return {
    enter: (direction: number) => ({
      opacity: 0,
      scale: direction >= 0 ? 1.05 : 0.95,
      y: direction >= 0 ? 20 : -20,
      filter: 'blur(6px)',
    }),
    center: {
      opacity: 1,
      scale: 1,
      y: 0,
      filter: 'blur(0px)',
      transition: { duration: 0.56, ease: EDITORIAL_EASE },
    },
    exit: (direction: number) => ({
      opacity: 0,
      scale: direction >= 0 ? 0.95 : 1.05,
      y: direction >= 0 ? -16 : 16,
      filter: 'blur(4px)',
      transition: { duration: 0.32, ease: EDITORIAL_EASE },
    }),
  };
}

export const RevealText: React.FC<{ children: React.ReactNode; delay?: number }> = ({
  children,
  delay = 0,
}) => (
  <div style={{ overflow: 'hidden' }}>
    <motion.div
      initial={{ y: '100%', opacity: 0 }}
      animate={{ y: '0%', opacity: 1 }}
      transition={{ duration: 0.68, delay, ease: EDITORIAL_EASE }}
    >
      {children}
    </motion.div>
  </div>
);

export const WrappedStories: React.FC<WrappedStoriesProps> = ({
  slides,
  headerLabel = 'REPLAY 2026',
  externalPaused = false,
  onClose,
  onComplete,
  onSlideChange,
  onTriggerBurstRef,
}) => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [isPaused, setIsPaused] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<0.75 | 1 | 1.5>(1);
  const [fxStyle, setFxStyle] = useState<WrappedFxStyle>('stellar');
  const [transitionMode, setTransitionMode] = useState<WrappedTransitionMode>('tunnel');
  const [wideCinema, setWideCinema] = useState(false);
  const [pointerNorm, setPointerNorm] = useState({ x: 0.5, y: 0.5 });

  const containerRef = useRef<HTMLDivElement>(null);
  const fxRef = useRef<WrappedInteractiveFXHandle | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const isHoldingRef = useRef(false);
  const pointerStartYRef = useRef<number | null>(null);

  // Smooth 3D tilt springs
  const tiltX = useSpring(0, { stiffness: 190, damping: 24 });
  const tiltY = useSpring(0, { stiffness: 190, damping: 24 });

  // Zero-rerender 60 FPS progress bar via MotionValue
  const progress = useMotionValue(0);
  const elapsedRef = useRef(0);
  const lastFrameRef = useRef<number | null>(null);

  useEffect(() => {
    if (onTriggerBurstRef) {
      onTriggerBurstRef.current = (nx, ny) => fxRef.current?.triggerBurst(nx, ny);
    }
    return () => {
      if (onTriggerBurstRef) onTriggerBurstRef.current = null;
    };
  }, [onTriggerBurstRef]);

  const effectivePaused = isPaused || externalPaused;
  const currentSlide = slides[currentIndex];
  const nextSlide = slides[currentIndex + 1];
  const isStaticSlide =
    !currentSlide?.durationMs || !Number.isFinite(currentSlide.durationMs);

  // Synchronized Spanish voiceover narrator (ducks music automatically while speaking)
  const [audioMutedMirror, setAudioMutedMirror] = useState(false);
  const { voiceEnabled, isSpeaking, toggleVoice } = useWrappedVoiceover({
    script: currentSlide?.voiceScript,
    slideKey: `${currentIndex}:${currentSlide?.id || ''}`,
    isPaused: effectivePaused,
    isMuted: audioMutedMirror,
  });

  const { isMuted, toggleMute, playTransitionSfx } = useWrappedAudio({
    trackUrl: currentSlide?.audioUrl,
    preloadNextUrl: nextSlide?.audioUrl,
    isPaused: effectivePaused,
    isDucked: isSpeaking,
    slideIndex: currentIndex,
  });

  useEffect(() => {
    setAudioMutedMirror(isMuted);
  }, [isMuted]);

  const activeVariants = useMemo(() => getSlideVariants(transitionMode), [transitionMode]);

  const goToSlide = useCallback(
    (nextIndex: number, dir: number) => {
      if (nextIndex < 0) return;
      if (nextIndex >= slides.length) {
        onComplete?.();
        return;
      }
      elapsedRef.current = 0;
      lastFrameRef.current = null;
      progress.set(0);
      setDirection(dir);
      setCurrentIndex(nextIndex);
      fxRef.current?.triggerBurst(0.5, 0.46);
      playTransitionSfx(transitionMode);
      onSlideChange?.(nextIndex, slides[nextIndex]);
    },
    [slides, onComplete, onSlideChange, progress, playTransitionSfx, transitionMode],
  );

  const goNext = useCallback(() => {
    goToSlide(currentIndex + 1, 1);
  }, [currentIndex, goToSlide]);

  const goPrev = useCallback(() => {
    if (elapsedRef.current > 1500 && !isStaticSlide) {
      elapsedRef.current = 0;
      lastFrameRef.current = null;
      progress.set(0);
      return;
    }
    if (currentIndex > 0) {
      goToSlide(currentIndex - 1, -1);
    }
  }, [currentIndex, isStaticSlide, goToSlide, progress]);

  // High-precision requestAnimationFrame progress loop scaled by playbackSpeed
  useEffect(() => {
    if (effectivePaused || isStaticSlide) {
      lastFrameRef.current = null;
      return;
    }

    let rafId: number;

    const tick = (now: number) => {
      if (lastFrameRef.current === null) {
        lastFrameRef.current = now;
      }
      const delta = (now - lastFrameRef.current) * playbackSpeed;
      lastFrameRef.current = now;

      elapsedRef.current += delta;
      const ratio = Math.min(elapsedRef.current / currentSlide.durationMs, 1);
      progress.set(ratio);

      if (ratio >= 1) {
        goNext();
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [currentIndex, effectivePaused, isStaticSlide, currentSlide?.durationMs, playbackSpeed, goNext, progress]);

  // Desktop keyboard controls
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') goNext();
      if (e.key === 'ArrowLeft') goPrev();
      if (e.key === ' ') {
        e.preventDefault();
        setIsPaused((prev) => !prev);
      }
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [goNext, goPrev, onClose]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    setPointerNorm({ x: nx, y: ny });
    tiltX.set((0.5 - ny) * 5.2);
    tiltY.set((nx - 0.5) * 6.4);
  };

  const resetPointerTilt = () => {
    tiltX.set(0);
    tiltY.set(0);
    setPointerNorm({ x: 0.5, y: 0.5 });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (rect) {
      const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
      fxRef.current?.triggerBurst(nx, ny);
    }

    if ((e.target as HTMLElement).closest('button, a, [data-interactive]')) {
      return;
    }

    pointerStartYRef.current = e.clientY;
    isHoldingRef.current = false;
    holdTimerRef.current = window.setTimeout(() => {
      isHoldingRef.current = true;
      setIsPaused(true);
    }, HOLD_THRESHOLD_MS);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }

    const startY = pointerStartYRef.current;
    pointerStartYRef.current = null;

    if (isHoldingRef.current) {
      isHoldingRef.current = false;
      setIsPaused(false);
      return;
    }

    if ((e.target as HTMLElement).closest('button, a, [data-interactive]')) {
      return;
    }

    if (startY !== null && e.clientY - startY > 90) {
      onClose?.();
      return;
    }

    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;

    const clickX = e.clientX - rect.left;
    if (clickX < rect.width * 0.3) {
      goPrev();
    } else {
      goNext();
    }
  };

  const handlePointerCancel = () => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    pointerStartYRef.current = null;
    resetPointerTilt();
    if (isHoldingRef.current) {
      isHoldingRef.current = false;
      setIsPaused(false);
    }
  };

  const cycleFxStyle = () => {
    const next = FX_ORDER[(FX_ORDER.indexOf(fxStyle) + 1) % FX_ORDER.length];
    setFxStyle(next);
    fxRef.current?.triggerBurst(0.5, 0.5);
  };

  const cycleTransitionMode = () => {
    const next =
      TRANSITION_ORDER[(TRANSITION_ORDER.indexOf(transitionMode) + 1) % TRANSITION_ORDER.length];
    setTransitionMode(next);
    playTransitionSfx(next);
    fxRef.current?.triggerBurst(0.5, 0.5);
  };

  const cycleSpeed = () => {
    setPlaybackSpeed((cur) => (cur === 1 ? 1.5 : cur === 1.5 ? 0.75 : 1));
  };

  if (!currentSlide) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={headerLabel}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(5, 6, 9, 0.90)',
        backdropFilter: 'blur(18px)',
        WebkitBackdropFilter: 'blur(18px)',
        userSelect: 'none',
        padding: '16px',
        perspective: 1400,
      }}
    >
      {/* Interactive 3D Parallax Frame (9:16 Stories OR Wide Cinema) */}
      <motion.div
        ref={containerRef}
        onPointerMove={handlePointerMove}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerCancel}
        onPointerCancel={handlePointerCancel}
        onContextMenu={(e) => e.preventDefault()}
        style={{
          position: 'relative',
          height: wideCinema ? 'min(86vh, 760px)' : 'min(90vh, 880px)',
          width: wideCinema ? 'min(92vw, 1080px)' : undefined,
          aspectRatio: wideCinema ? undefined : '9 / 16',
          maxWidth: '100%',
          borderRadius: 30,
          overflow: 'hidden',
          background: '#0F0E0E',
          color: '#F4F1EA',
          boxShadow: '0 36px 96px rgba(0, 0, 0, 0.82), 0 0 0 1px rgba(255, 255, 255, 0.14)',
          touchAction: 'none',
          rotateX: tiltX,
          rotateY: tiltY,
          transformStyle: 'preserve-3d',
        }}
      >
        {/* Layer 1: WebGL GLSL Simplex Liquid Mesh Gradient */}
        <MeshGradientCanvas colors={currentSlide.meshColors} isPaused={effectivePaused} />

        {/* Layer 2: Interactive 60 FPS Bokeh, Prism Beams & Shockwave Ripples */}
        <WrappedInteractiveFX
          ref={fxRef}
          colors={currentSlide.meshColors}
          fxStyle={fxStyle}
          isPaused={effectivePaused}
          pointerNorm={pointerNorm}
        />

        {/* Layer 3: Editorial Film Grain + Dynamic Specular Glare */}
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 5,
            pointerEvents: 'none',
            background: `radial-gradient(circle at ${(pointerNorm.x * 100).toFixed(1)}% ${(pointerNorm.y * 100).toFixed(1)}%, rgba(255,255,255,0.09) 0%, transparent 52%)`,
          }}
        />
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 5,
            pointerEvents: 'none',
            opacity: 0.04,
            backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`,
          }}
        />

        {/* Layer 4: Safe Area Top Header (Clickable Segments + Voice/Audio/Cinema Controls) */}
        <header
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            zIndex: 25,
            padding: '14px 18px 8px',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            boxSizing: 'border-box',
          }}
        >
          {/* Clickable Progress Segments */}
          <div style={{ display: 'flex', gap: 4, width: '100%' }}>
            {slides.map((slide, idx) => {
              const isPast = idx < currentIndex;
              const isCurrent = idx === currentIndex;

              return (
                <button
                  key={slide.id}
                  type="button"
                  data-interactive
                  aria-label={`Ir al capítulo ${idx + 1}`}
                  onClick={() => goToSlide(idx, idx >= currentIndex ? 1 : -1)}
                  style={{
                    padding: '4px 0',
                    flex: 1,
                    background: 'transparent',
                    border: 'none',
                    cursor: 'pointer',
                  }}
                >
                  <div
                    style={{
                      height: 3,
                      width: '100%',
                      borderRadius: 999,
                      background: 'rgba(255, 255, 255, 0.24)',
                      overflow: 'hidden',
                    }}
                  >
                    {isPast && (
                      <div style={{ height: '100%', width: '100%', background: '#ffffff' }} />
                    )}
                    {isCurrent && (
                      <motion.div
                        style={{
                          height: '100%',
                          width: '100%',
                          background: '#ffffff',
                          transformOrigin: 'left center',
                          scaleX: isStaticSlide ? 1 : progress,
                        }}
                      />
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Metadata + Voice Waveform + Cinema Toggle + Audio Mute + Close */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: 10.5,
              fontWeight: 600,
              letterSpacing: '0.16em',
              textTransform: 'uppercase',
              color: 'rgba(255, 255, 255, 0.82)',
            }}
          >
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <span>
                {headerLabel} · {String(currentIndex + 1).padStart(2, '0')}/{String(slides.length).padStart(2, '0')}
              </span>
              {isSpeaking && voiceEnabled && !isMuted && (
                <span
                  aria-label="Narrador hablando"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 2,
                    padding: '2px 7px',
                    borderRadius: 999,
                    background: 'rgba(255,255,255,0.14)',
                    fontSize: 9,
                    letterSpacing: '0.1em',
                  }}
                >
                  <motion.span
                    animate={{ scaleY: [0.4, 1.2, 0.5] }}
                    transition={{ repeat: Infinity, duration: 0.55 }}
                    style={{ width: 2, height: 8, background: '#fff', borderRadius: 2 }}
                  />
                  <motion.span
                    animate={{ scaleY: [1, 0.4, 1.2] }}
                    transition={{ repeat: Infinity, duration: 0.48 }}
                    style={{ width: 2, height: 8, background: '#fff', borderRadius: 2 }}
                  />
                  <motion.span
                    animate={{ scaleY: [0.5, 1.1, 0.4] }}
                    transition={{ repeat: Infinity, duration: 0.62 }}
                    style={{ width: 2, height: 8, background: '#fff', borderRadius: 2 }}
                  />
                </span>
              )}
            </div>

            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                data-interactive
                onClick={toggleVoice}
                aria-label={voiceEnabled ? 'Desactivar voz narradora' : 'Activar voz narradora'}
                title={voiceEnabled ? 'Voz narradora activa (clic para silenciar)' : 'Activar voz narradora'}
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 999,
                  border: '1px solid rgba(255,255,255,0.14)',
                  background: voiceEnabled ? 'rgba(255, 255, 255, 0.22)' : 'rgba(255, 255, 255, 0.06)',
                  color: '#ffffff',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                {voiceEnabled ? <LuMic size={12} /> : <LuMicOff size={12} />}
              </button>
              <button
                type="button"
                data-interactive
                onClick={() => setWideCinema((v) => !v)}
                aria-label={wideCinema ? 'Formato 9:16' : 'Modo cine amplio'}
                title={wideCinema ? 'Volver a formato vertical 9:16' : 'Expandir a modo cine amplio'}
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 999,
                  border: '1px solid rgba(255,255,255,0.12)',
                  background: 'rgba(255, 255, 255, 0.08)',
                  color: '#ffffff',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                {wideCinema ? <LuMinimize2 size={12} /> : <LuMaximize2 size={12} />}
              </button>
              <button
                type="button"
                data-interactive
                onClick={toggleMute}
                aria-label={isMuted ? 'Activar audio' : 'Silenciar audio'}
                title={isMuted ? 'Activar audio' : 'Silenciar audio'}
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 999,
                  border: '1px solid rgba(255,255,255,0.12)',
                  background: 'rgba(255, 255, 255, 0.08)',
                  color: '#ffffff',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                {isMuted ? <LuVolumeX size={13} /> : <LuVolume2 size={13} />}
              </button>
              {onClose && (
                <button
                  type="button"
                  data-interactive
                  onClick={onClose}
                  aria-label="Cerrar"
                  title="Cerrar (Esc)"
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 999,
                    border: '1px solid rgba(255,255,255,0.12)',
                    background: 'rgba(255, 255, 255, 0.08)',
                    color: '#ffffff',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                  }}
                >
                  <LuX size={14} />
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Layer 5: 3D Slide Narrative Stage */}
        <div
          style={{
            position: 'relative',
            zIndex: 15,
            height: '100%',
            width: '100%',
            maxWidth: wideCinema ? 660 : undefined,
            margin: '0 auto',
            padding: '72px 24px 86px',
            display: 'flex',
            flexDirection: 'column',
            boxSizing: 'border-box',
            perspective: 1100,
          }}
        >
          <AnimatePresence mode="wait" custom={direction}>
            <motion.div
              key={currentSlide.id}
              custom={direction}
              variants={activeVariants}
              initial="enter"
              animate="center"
              exit="exit"
              style={{
                height: '100%',
                width: '100%',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                transformStyle: 'preserve-3d',
              }}
            >
              {currentSlide.content}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Layer 6: Interactive Film Control Dock (Bottom Safe Area) */}
        <div
          data-interactive
          style={{
            position: 'absolute',
            bottom: 14,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 25,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            padding: '5px 8px',
            borderRadius: 999,
            background: 'rgba(10, 11, 15, 0.68)',
            border: '1px solid rgba(255, 255, 255, 0.15)',
            backdropFilter: 'blur(16px)',
            WebkitBackdropFilter: 'blur(16px)',
            maxWidth: '94%',
          }}
        >
          <button
            type="button"
            data-interactive
            onClick={() => setIsPaused((p) => !p)}
            title={effectivePaused ? 'Reanudar (Espacio)' : 'Pausar (Espacio)'}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              padding: '5px 10px',
              borderRadius: 999,
              border: 'none',
              background: effectivePaused ? '#F4F1EA' : 'rgba(255,255,255,0.1)',
              color: effectivePaused ? '#11100F' : '#ffffff',
              fontSize: 10.5,
              fontWeight: 600,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            {effectivePaused ? <LuPlay size={11} /> : <LuPause size={11} />}
            <span>{effectivePaused ? 'Seguir' : 'Pausa'}</span>
          </button>

          <button
            type="button"
            data-interactive
            onClick={cycleSpeed}
            title="Cambiar velocidad de la película"
            style={{
              padding: '5px 8px',
              borderRadius: 999,
              border: 'none',
              background: 'rgba(255,255,255,0.08)',
              color: '#ffffff',
              fontSize: 10.5,
              fontWeight: 600,
              fontVariantNumeric: 'tabular-nums',
              cursor: 'pointer',
            }}
          >
            {playbackSpeed}×
          </button>

          <button
            type="button"
            data-interactive
            onClick={cycleTransitionMode}
            title="Cambiar estilo de transición 3D"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              padding: '5px 9px',
              borderRadius: 999,
              border: 'none',
              background: 'rgba(255,255,255,0.08)',
              color: '#ffffff',
              fontSize: 10.5,
              fontWeight: 600,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            <LuLayers size={11} />
            <span>{TRANSITION_LABELS[transitionMode]}</span>
          </button>

          <button
            type="button"
            data-interactive
            onClick={cycleFxStyle}
            title="Cambiar filtro de efectos visuales"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              padding: '5px 9px',
              borderRadius: 999,
              border: 'none',
              background: 'rgba(255,255,255,0.08)',
              color: '#ffffff',
              fontSize: 10.5,
              fontWeight: 600,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            <LuWandSparkles size={11} />
            <span>{FX_LABELS[fxStyle]}</span>
          </button>

          <button
            type="button"
            data-interactive
            onClick={() => fxRef.current?.triggerBurst(0.5, 0.48)}
            title="Lanzar pulso luminoso interactivo"
            style={{
              width: 25,
              height: 25,
              borderRadius: 999,
              border: 'none',
              background: 'rgba(255,255,255,0.12)',
              color: '#ffffff',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <LuZap size={11} />
          </button>

          {currentIndex === slides.length - 1 && (
            <button
              type="button"
              data-interactive
              onClick={() => goToSlide(0, -1)}
              title="Repetir película desde el inicio"
              style={{
                width: 25,
                height: 25,
                borderRadius: 999,
                border: 'none',
                background: 'rgba(255,255,255,0.14)',
                color: '#ffffff',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              <LuRotateCcw size={11} />
            </button>
          )}
        </div>
      </motion.div>
    </div>
  );
};

/**
 * Extended 12-Chapter Interactive 3D + Voice + Multi-Music Wrapped Film
 * connected to Moodm's precalculated WrappedPayload.
 */
export const MoodmWrappedModal: React.FC<{
  open: boolean;
  payload: WrappedPayload;
  onClose: () => void;
  onSavePlaylist?: () => void;
}> = ({ open, payload, onClose, onSavePlaylist }) => {
  const [isExporting, setIsExporting] = useState(false);

  // Interactive slide states
  const [volumeUnit, setVolumeUnit] = useState<'min' | 'hours' | 'vinyls' | 'plays'>('min');
  const [selectedMonthIdx, setSelectedMonthIdx] = useState<number | null>(null);
  const [selectedArtistIdx, setSelectedArtistIdx] = useState<number>(0);
  const [guessedRank, setGuessedRank] = useState<number | null>(null);
  const [vinylBoost, setVinylBoost] = useState(false);
  const [spotlightRank, setSpotlightRank] = useState<number>(1);
  const [expandedTemporal, setExpandedTemporal] = useState<'streak' | 'hour' | null>(null);
  const [posterThemeIdx, setPosterThemeIdx] = useState(0);
  const [activeSlideId, setActiveSlideId] = useState<string>('intro');

  const triggerBurstRef = useRef<((nx?: number, ny?: number) => void) | null>(null);

  // Reset interactive states when modal opens
  useEffect(() => {
    if (!open) return;
    setVolumeUnit('min');
    setSelectedMonthIdx(null);
    setSelectedArtistIdx(0);
    setGuessedRank(null);
    setVinylBoost(false);
    setSpotlightRank(1);
    setExpandedTemporal(null);
    setPosterThemeIdx(0);
    setActiveSlideId('intro');

    if (usePlayerStore.getState().status === 'playing') {
      playerEngine.togglePlayPause();
    }
  }, [open]);

  const pal = payload.theme.palette.length >= 3
    ? payload.theme.palette
    : ['#6E232A', '#1C1917', '#2B1B30', '#244A68', '#7A5428'];

  const pickMesh = useCallback(
    (offset: number): [string, string, string] => [
      pal[offset % pal.length] || '#6E232A',
      pal[(offset + 1) % pal.length] || '#1C1917',
      pal[(offset + 2) % pal.length] || '#2B1B30',
    ],
    [pal],
  );

  const posterMeshThemes = useMemo<Array<{ label: string; colors: [string, string, string] }>>(
    () => [
      { label: 'Original', colors: payload.theme.meshColors },
      { label: 'Nocturno', colors: ['#12131A', pal[0] || '#4A2545', '#090A0F'] },
      { label: 'Ámbar', colors: ['#241610', '#8A4B22', '#120E0C'] },
      { label: 'Obsidiana', colors: ['#18191C', '#3A4454', '#0B0C0E'] },
    ],
    [payload.theme.meshColors, pal],
  );

  const selectedPosterTheme = posterMeshThemes[posterThemeIdx % posterMeshThemes.length];

  const handleExportCard = useCallback(async () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      await shareOrDownloadWrappedCard({
        year: payload.year,
        periodLabel: `REPLAY · ${payload.periodLabel}`,
        brandName: 'MOODM',
        username: payload.username,
        archetypeTitle: payload.archetype.title,
        totalMinutes: payload.metrics.totalMinutes,
        topPercentile: payload.metrics.topPercentile,
        peakMonth: payload.metrics.peakMonth,
        longestStreakDays: payload.metrics.longestStreakDays,
        coverImageUrl: payload.topItems[0]?.imageUrl || payload.topArtist?.imageUrl,
        meshColors: selectedPosterTheme.colors,
        topItems: payload.topItems.slice(0, 5).map((t) => ({
          rank: t.rank,
          title: t.title,
          subtitle: t.subtitle,
        })),
      });
    } finally {
      setIsExporting(false);
    }
  }, [isExporting, payload, selectedPosterTheme]);

  // Deterministic quiz options for "¿Adivinas tu #1?" when user has >= 3 top items
  const quizCandidates = useMemo(() => {
    if (payload.topItems.length < 3) return [];
    return [payload.topItems[1], payload.topItems[0], payload.topItems[2]];
  }, [payload.topItems]);

  const holdForQuiz = activeSlideId === 'quiz' && guessedRank === null && quizCandidates.length === 3;

  const slides = useMemo<WrappedSlide[]>(() => {
    const top1 = payload.topItems[0];
    const audioPool = payload.topItems
      .map((item) => item.previewAudioUrl)
      .filter((u): u is string => Boolean(u));
    const pickAudio = (idx: number) =>
      audioPool.length > 0 ? audioPool[idx % audioPool.length] : undefined;

    const spotlightItem =
      payload.topItems.find((t) => t.rank === spotlightRank) || payload.topItems[0];

    const monthMinutes = payload.monthMinutes?.length === 12
      ? payload.monthMinutes
      : Array<number>(12).fill(0);
    const maxMonthMin = Math.max(1, ...monthMinutes);
    const peakMonthIdx = monthMinutes.reduce(
      (best, val, idx) => (val > monthMinutes[best] ? idx : best),
      0,
    );
    const activeMonthIdx = selectedMonthIdx ?? peakMonthIdx;

    const artistsList = payload.topArtistsList?.length
      ? payload.topArtistsList
      : payload.topArtist
        ? [
            {
              rank: 1,
              name: payload.topArtist.name,
              minutes: payload.topArtist.minutes,
              plays: payload.topArtist.plays,
              firstListenLabel: payload.topArtist.firstListenLabel,
            },
          ]
        : [];
    const focusedArtist = artistsList[selectedArtistIdx] || artistsList[0];

    const albumData = payload.topAlbum || {
      title: top1?.title || 'Colección Personal',
      artist: top1?.subtitle || payload.topArtist?.name || 'Tu biblioteca',
      minutes: top1?.minutes || payload.metrics.totalMinutes,
      plays: top1?.count || payload.metrics.totalPlays,
      imageUrl: top1?.imageUrl || payload.topArtist?.imageUrl,
    };

    const volumeDisplay =
      volumeUnit === 'min'
        ? { val: payload.metrics.totalMinutes, suffix: 'minutos registrados' }
        : volumeUnit === 'hours'
          ? { val: Math.max(1, Math.round(payload.metrics.totalMinutes / 60)), suffix: 'horas continuas de música' }
          : volumeUnit === 'vinyls'
            ? { val: Math.max(1, Math.round(payload.metrics.totalMinutes / 44)), suffix: 'discos vinilo LP equivalentes' }
            : { val: payload.metrics.totalPlays, suffix: 'sesiones verificadas' };

    const built: WrappedSlide[] = [
      // 1. Prólogo 3D con SoundPrism3D
      {
        id: 'intro',
        durationMs: 6200,
        meshColors: pickMesh(0),
        audioUrl: pickAudio(0),
        voiceScript: `Bienvenido a tu Replay ${payload.periodLabel}. Preparamos doce capítulos interactivos en tercera dimensión para recorrer el sonido que marcó tu año.`,
        content: (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <SoundPrism3D
              colors={pickMesh(0)}
              onPulse={() => triggerBurstRef.current?.(0.32, 0.34)}
            />

            <RevealText>
              <span style={{ fontSize: 10.5, letterSpacing: '0.24em', textTransform: 'uppercase', color: 'rgba(244,241,234,0.68)' }}>
                {payload.periodLabel} · EDICIÓN CINEMATOGRÁFICA 3D
              </span>
            </RevealText>
            <RevealText delay={0.1}>
              <h1
                style={{
                  fontFamily: "var(--font-bodoni), 'Instrument Serif', 'Bodoni Moda', Georgia, serif",
                  fontSize: 'clamp(38px, 5vh, 52px)',
                  fontWeight: 500,
                  lineHeight: 1.0,
                  letterSpacing: '-0.025em',
                  margin: 0,
                }}
              >
                Tu sonido cobró vida en 3D.
              </h1>
            </RevealText>
            <RevealText delay={0.2}>
              <p style={{ fontSize: 13.5, lineHeight: 1.56, color: 'rgba(244,241,234,0.74)', margin: 0 }}>
                Arrastra los modelos 3D, cambia las transiciones abajo y deja que la voz narradora guíe tu historia musical.
              </p>
            </RevealText>
          </div>
        ),
      },

      // 2. Volumen Total con Conversor Interactivo
      {
        id: 'volume',
        durationMs: 7000,
        meshColors: pickMesh(1),
        audioUrl: pickAudio(0),
        voiceScript: `En total acumulaste ${payload.metrics.totalMinutes.toLocaleString()} minutos de música, entrando en el ${payload.metrics.topPercentile} por ciento superior de constancia.`,
        content: (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <RevealText>
              <span style={{ fontSize: 11, letterSpacing: '0.22em', textTransform: 'uppercase', color: 'rgba(244,241,234,0.62)' }}>
                Dimensión Sonora · Toca para convertir
              </span>
            </RevealText>

            <motion.div
              key={volumeUnit}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              style={{
                fontFamily: "'Geist Mono', 'JetBrains Mono', ui-monospace, monospace",
                fontSize: 'clamp(50px, 6.6vh, 72px)',
                fontWeight: 500,
                letterSpacing: '-0.04em',
                lineHeight: 0.96,
              }}
            >
              <KineticCounter value={volumeDisplay.val} />
            </motion.div>

            <span style={{ fontSize: 13, fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.78)' }}>
              {volumeDisplay.suffix}
            </span>

            <div data-interactive style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
              {([
                ['min', 'Minutos'],
                ['hours', 'Horas'],
                ['vinyls', 'Vinilos LP'],
                ['plays', 'Sesiones'],
              ] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  data-interactive
                  onClick={() => {
                    setVolumeUnit(id);
                    triggerBurstRef.current?.(0.45, 0.52);
                  }}
                  style={{
                    padding: '6px 12px',
                    borderRadius: 999,
                    border: '1px solid rgba(255,255,255,0.18)',
                    background: volumeUnit === id ? '#F4F1EA' : 'rgba(255,255,255,0.07)',
                    color: volumeUnit === id ? '#11100F' : '#F4F1EA',
                    fontSize: 11.5,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            <p style={{ fontSize: 13.5, lineHeight: 1.55, color: 'rgba(244,241,234,0.74)', margin: '4px 0 0' }}>
              Te posicionas en el <strong style={{ color: '#ffffff' }}>{payload.metrics.topPercentile}% superior</strong> de constancia, con {payload.metrics.uniqueArtists} artistas distintos explorados.
            </p>
          </div>
        ),
      },

      // 3. Pulso de los 12 Meses (Espectro interactivo)
      {
        id: 'months',
        durationMs: 7200,
        meshColors: pickMesh(2),
        audioUrl: pickAudio(1),
        voiceScript: `Tu energía musical alcanzó su punto más alto en ${payload.metrics.peakMonth}. Toca cualquier barra para explorar tu ritmo mes a mes.`,
        content: (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <RevealText>
              <span style={{ fontSize: 11, letterSpacing: '0.22em', textTransform: 'uppercase', color: 'rgba(244,241,234,0.64)' }}>
                PULSO DEL AÑO · TOCA UN MES
              </span>
            </RevealText>
            <RevealText delay={0.08}>
              <h2
                style={{
                  fontFamily: "var(--font-bodoni), 'Instrument Serif', Georgia, serif",
                  fontSize: 'clamp(30px, 4.2vh, 42px)',
                  fontWeight: 500,
                  lineHeight: 1.06,
                  margin: 0,
                }}
              >
                {FULL_MONTHS_LABELS[activeMonthIdx]} sonó a{' '}
                <span style={{ color: '#ffffff' }}>{monthMinutes[activeMonthIdx].toLocaleString()} min</span>
              </h2>
            </RevealText>

            <div
              data-interactive
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(12, minmax(0, 1fr))',
                gap: 6,
                alignItems: 'end',
                height: 158,
                padding: '16px 12px 10px',
                borderRadius: 20,
                background: 'rgba(255,255,255,0.06)',
                border: '1px solid rgba(255,255,255,0.14)',
              }}
            >
              {monthMinutes.map((mins, idx) => {
                const pct = Math.max(12, Math.round((mins / maxMonthMin) * 100));
                const isSelected = idx === activeMonthIdx;
                return (
                  <button
                    key={idx}
                    type="button"
                    data-interactive
                    onClick={() => {
                      setSelectedMonthIdx(idx);
                      triggerBurstRef.current?.((idx + 0.5) / 12, 0.52);
                    }}
                    title={`${FULL_MONTHS_LABELS[idx]}: ${mins} min`}
                    style={{
                      height: '100%',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'flex-end',
                      alignItems: 'center',
                      gap: 6,
                      background: 'transparent',
                      border: 'none',
                      padding: 0,
                      cursor: 'pointer',
                    }}
                  >
                    <motion.div
                      initial={{ height: 0 }}
                      animate={{ height: `${pct}%` }}
                      transition={{ duration: 0.55, delay: idx * 0.03, ease: EDITORIAL_EASE }}
                      style={{
                        width: '100%',
                        borderRadius: '6px 6px 2px 2px',
                        background: isSelected
                          ? '#F4F1EA'
                          : 'linear-gradient(180deg, rgba(255,255,255,0.62), rgba(255,255,255,0.18))',
                        boxShadow: isSelected ? '0 0 18px rgba(255,255,255,0.48)' : 'none',
                      }}
                    />
                    <span
                      style={{
                        fontSize: 9.5,
                        fontFamily: "'Geist Mono', monospace",
                        color: isSelected ? '#ffffff' : 'rgba(244,241,234,0.52)',
                        fontWeight: isSelected ? 700 : 500,
                      }}
                    >
                      {SHORT_MONTHS_LABELS[idx]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ),
      },

      // 4. Constelación de tus 5 Artistas
      {
        id: 'constellation',
        durationMs: 7400,
        meshColors: pickMesh(3),
        audioUrl: pickAudio(2),
        voiceScript: focusedArtist
          ? `Tu constelación artística reúne ${payload.metrics.uniqueArtists} voces distintas, encabezada por ${artistsList[0]?.name}.`
          : 'Tu constelación de artistas refleja un recorrido musical único.',
        content: (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <RevealText>
              <span style={{ fontSize: 11, letterSpacing: '0.22em', textTransform: 'uppercase', color: 'rgba(244,241,234,0.64)' }}>
                CONSTELACIÓN DE ARTISTAS · TOCA CADA ESTRELLA
              </span>
            </RevealText>
            <RevealText delay={0.08}>
              <h2
                style={{
                  fontFamily: "var(--font-bodoni), 'Instrument Serif', Georgia, serif",
                  fontSize: 'clamp(30px, 4vh, 40px)',
                  fontWeight: 500,
                  lineHeight: 1.06,
                  margin: 0,
                }}
              >
                {focusedArtist?.name || 'Tu universo sonoro'}
              </h2>
            </RevealText>

            <div data-interactive style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {artistsList.map((art, idx) => {
                const active = idx === selectedArtistIdx;
                return (
                  <motion.button
                    key={art.name}
                    type="button"
                    data-interactive
                    whileHover={{ scale: 1.04 }}
                    whileTap={{ scale: 0.96 }}
                    onClick={() => {
                      setSelectedArtistIdx(idx);
                      triggerBurstRef.current?.(0.5, 0.45);
                    }}
                    style={{
                      padding: '9px 14px',
                      borderRadius: 999,
                      border: `1px solid ${active ? '#ffffff' : 'rgba(255,255,255,0.18)'}`,
                      background: active ? '#F4F1EA' : 'rgba(255,255,255,0.08)',
                      color: active ? '#11100F' : '#F4F1EA',
                      fontSize: 12.5,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    #{art.rank} {art.name}
                  </motion.button>
                );
              })}
            </div>

            {focusedArtist && (
              <div
                style={{
                  padding: '15px 16px',
                  borderRadius: 18,
                  background: 'rgba(255,255,255,0.07)',
                  border: '1px solid rgba(255,255,255,0.14)',
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: 10,
                }}
              >
                <div>
                  <small style={{ display: 'block', fontSize: 10, letterSpacing: '0.16em', textTransform: 'uppercase', color: 'rgba(244,241,234,0.58)' }}>
                    Tiempo dedicado
                  </small>
                  <strong style={{ fontFamily: "'Geist Mono', monospace", fontSize: 22 }}>
                    {focusedArtist.minutes.toLocaleString()} min
                  </strong>
                </div>
                <div>
                  <small style={{ display: 'block', fontSize: 10, letterSpacing: '0.16em', textTransform: 'uppercase', color: 'rgba(244,241,234,0.58)' }}>
                    Sesiones
                  </small>
                  <strong style={{ fontFamily: "'Geist Mono', monospace", fontSize: 22 }}>
                    {focusedArtist.plays}×
                  </strong>
                </div>
                {focusedArtist.firstListenLabel && (
                  <div style={{ gridColumn: '1 / -1', fontSize: 11.5, color: 'rgba(244,241,234,0.74)' }}>
                    Primera escucha registrada: <strong style={{ color: '#fff' }}>{focusedArtist.firstListenLabel}</strong>
                  </div>
                )}
              </div>
            )}
          </div>
        ),
      },

      // 5. El Origen · Primera Escucha de tu Artista #1
      {
        id: 'first-listen',
        durationMs: 6800,
        meshColors: pickMesh(4),
        audioUrl: pickAudio(3),
        voiceScript: payload.topArtist?.firstListenLabel
          ? `Todo comenzó el ${payload.topArtist.firstListenLabel}, cuando escuchaste por primera vez a ${payload.topArtist.name}.`
          : `Tu historia con ${payload.topArtist?.name || 'tu artista favorito'} dejó huella en cada sesión.`,
        content: (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <RevealText>
              <span style={{ fontSize: 11, letterSpacing: '0.24em', textTransform: 'uppercase', color: 'rgba(244,241,234,0.64)' }}>
                EL ORIGEN · MEMORIA EXACTA
              </span>
            </RevealText>
            <RevealText delay={0.1}>
              <h2
                style={{
                  fontFamily: "var(--font-bodoni), 'Instrument Serif', Georgia, serif",
                  fontSize: 'clamp(34px, 4.6vh, 46px)',
                  fontWeight: 500,
                  lineHeight: 1.04,
                  margin: 0,
                }}
              >
                {payload.topArtist?.firstListenLabel || `Temporada ${payload.year}`}
              </h2>
            </RevealText>
            <div
              style={{
                padding: '18px 18px',
                borderRadius: 20,
                background: 'rgba(255,255,255,0.075)',
                border: '1px solid rgba(255,255,255,0.16)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <span style={{ fontSize: 12, color: 'rgba(244,241,234,0.72)' }}>
                Ese día encendiste tu recorrido con <strong style={{ color: '#fff' }}>{payload.topArtist?.name || 'tu artista #1'}</strong>
                {payload.topArtist?.firstTrackTitle ? ` mediante «${payload.topArtist.firstTrackTitle}»` : ''}.
              </span>
              <span style={{ fontSize: 11.5, fontFamily: "'Geist Mono', monospace", color: 'rgba(255,255,255,0.82)' }}>
                {payload.topArtist?.minutes.toLocaleString() || 0} min · {payload.topArtist?.plays || 0} escuchas acumuladas
              </span>
            </div>
          </div>
        ),
      },
    ];

    // 6. Desafío Interactivo: "¿Adivinas tu #1?"
    if (quizCandidates.length === 3) {
      built.push({
        id: 'quiz',
        durationMs: 6800,
        meshColors: pickMesh(2),
        audioUrl: pickAudio(2),
        voiceScript: 'Antes de revelar el trono, hagamos una pausa. ¿Adivinas cuál de estas tres canciones fue tu número uno absoluta?',
        content: (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
            <RevealText>
              <span style={{ fontSize: 11, letterSpacing: '0.22em', textTransform: 'uppercase', color: 'rgba(244,241,234,0.68)' }}>
                DESAFÍO INTERACTIVO
              </span>
            </RevealText>
            <RevealText delay={0.08}>
              <h2
                style={{
                  fontFamily: "var(--font-bodoni), 'Instrument Serif', Georgia, serif",
                  fontSize: 'clamp(28px, 4vh, 38px)',
                  fontWeight: 500,
                  lineHeight: 1.06,
                  margin: 0,
                }}
              >
                ¿Adivinas cuál fue tu canción #1?
              </h2>
            </RevealText>

            <div data-interactive style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 2 }}>
              {quizCandidates.map((cand) => {
                const isPicked = guessedRank === cand.rank;
                const isWinner = cand.rank === 1;
                const revealed = guessedRank !== null;

                let borderCol = 'rgba(255,255,255,0.14)';
                let bgCol = 'rgba(255,255,255,0.06)';
                if (revealed && isWinner) {
                  borderCol = 'rgba(158, 240, 186, 0.75)';
                  bgCol = 'rgba(158, 240, 186, 0.16)';
                } else if (revealed && isPicked && !isWinner) {
                  borderCol = 'rgba(245, 158, 158, 0.55)';
                  bgCol = 'rgba(245, 158, 158, 0.12)';
                }

                return (
                  <motion.button
                    key={`${cand.rank}-${cand.title}`}
                    type="button"
                    data-interactive
                    whileHover={{ scale: 1.015 }}
                    whileTap={{ scale: 0.985 }}
                    onClick={() => {
                      setGuessedRank(cand.rank);
                      triggerBurstRef.current?.(0.5, 0.5);
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      padding: '10px 12px',
                      borderRadius: 15,
                      border: `1px solid ${borderCol}`,
                      background: bgCol,
                      color: '#F4F1EA',
                      textAlign: 'left',
                      cursor: 'pointer',
                    }}
                  >
                    {cand.imageUrl && (
                      <img
                        src={cand.imageUrl}
                        alt=""
                        style={{ width: 40, height: 40, borderRadius: 10, objectFit: 'cover', flexShrink: 0 }}
                      />
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <strong style={{ display: 'block', fontSize: 13, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {cand.title}
                      </strong>
                      <small style={{ display: 'block', fontSize: 11, color: 'rgba(244,241,234,0.62)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {cand.subtitle}
                      </small>
                    </div>
                    {revealed && (
                      <span style={{ fontSize: 11, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                        #{cand.rank} ({cand.count}×)
                      </span>
                    )}
                  </motion.button>
                );
              })}
            </div>

            {guessedRank !== null ? (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                style={{
                  padding: '9px 13px',
                  borderRadius: 12,
                  background: 'rgba(255,255,255,0.09)',
                  fontSize: 12,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <LuCheck size={14} />
                <span>
                  {guessedRank === 1
                    ? `¡Exacto! Te sabes tu historial de memoria (${top1?.count} escuchas).`
                    : `¡Casi! Tu verdadero #1 fue «${top1?.title}» con ${top1?.count} escuchas.`}
                </span>
              </motion.div>
            ) : (
              <small style={{ fontSize: 11, color: 'rgba(244,241,234,0.58)' }}>
                Toca una opción para revelar el resultado y continuar…
              </small>
            )}
          </div>
        ),
      });
    }

    // 7. Coronación · Tornamesa 3D Interactiva (VinylTurntable3D)
    built.push({
      id: 'top-one',
      durationMs: 7800,
      meshColors: pickMesh(3),
      audioUrl: pickAudio(0),
      voiceScript: top1
        ? `Tu canción número uno absoluta es ${top1.title}, de ${top1.subtitle}, reproducida ${top1.count} veces.`
        : 'Aquí se coronará tu canción número uno en vinilo tridimensional.',
      content: (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 12 }}>
          <RevealText>
            <span style={{ fontSize: 11, letterSpacing: '0.24em', textTransform: 'uppercase', color: 'rgba(244,241,234,0.66)' }}>
              CORONACIÓN 3D · INCLINA O TOCA EL VINILO
            </span>
          </RevealText>

          <VinylTurntable3D
            coverUrl={top1?.imageUrl}
            title={top1?.title}
            accentColor={pal[0] || '#6E232A'}
            boost={vinylBoost}
            onToggleBoost={() => {
              setVinylBoost((v) => !v);
              triggerBurstRef.current?.(0.5, 0.42);
            }}
          />

          <RevealText delay={0.1}>
            <h2
              style={{
                fontFamily: "var(--font-bodoni), 'Instrument Serif', 'Bodoni Moda', Georgia, serif",
                fontSize: 'clamp(26px, 3.6vh, 36px)',
                fontWeight: 500,
                lineHeight: 1.06,
                margin: 0,
              }}
            >
              {top1?.title || 'En espera'}
            </h2>
          </RevealText>
          <RevealText delay={0.18}>
            <p style={{ fontSize: 13, color: 'rgba(244,241,234,0.78)', margin: 0 }}>
              {top1
                ? `${top1.subtitle} · ${top1.count} reproducciones (${top1.minutes} min)`
                : 'Reproduce música para coronar tu obra #1.'}
            </p>
          </RevealText>
        </div>
      ),
    });

    // 8. Jukebox Interactivo de tus 5 Esenciales (Toca cualquiera para cambiar la música en vivo)
    built.push({
      id: 'top-five',
      durationMs: 8400,
      meshColors: pickMesh(4),
      audioUrl: spotlightItem?.previewAudioUrl || pickAudio(1),
      voiceScript: 'Estas son tus cinco canciones esenciales. Toca cualquiera de la lista para escuchar su fragmento en vivo.',
      content: (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <RevealText>
            <span style={{ fontSize: 11, letterSpacing: '0.22em', textTransform: 'uppercase', color: 'rgba(244,241,234,0.64)' }}>
              JUKEBOX ESENCIAL · TOCA PARA CAMBIAR DE CANCIÓN
            </span>
          </RevealText>

          <div data-interactive style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
            {payload.topItems.slice(0, 5).map((item, idx) => {
              const isSelected = spotlightItem?.rank === item.rank;
              const maxMin = Math.max(1, payload.topItems[0]?.minutes || 1);
              const barPct = Math.max(10, Math.round((item.minutes / maxMin) * 100));

              return (
                <motion.button
                  key={`${item.rank}-${item.title}`}
                  type="button"
                  data-interactive
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.42, delay: 0.05 + idx * 0.05, ease: EDITORIAL_EASE }}
                  onClick={() => {
                    setSpotlightRank(item.rank);
                    triggerBurstRef.current?.(0.5, 0.3 + idx * 0.1);
                  }}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 5,
                    padding: '8px 11px',
                    borderRadius: 13,
                    background: isSelected ? 'rgba(255, 255, 255, 0.14)' : 'rgba(255, 255, 255, 0.055)',
                    border: `1px solid ${isSelected ? 'rgba(255, 255, 255, 0.36)' : 'rgba(255, 255, 255, 0.09)'}`,
                    color: '#F4F1EA',
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 9, width: '100%' }}>
                    <span
                      style={{
                        fontFamily: "'Geist Mono', monospace",
                        fontSize: 12,
                        color: isSelected ? '#ffffff' : 'rgba(244,241,234,0.52)',
                        fontVariantNumeric: 'tabular-nums',
                        width: 20,
                      }}
                    >
                      0{item.rank}
                    </span>
                    {item.imageUrl && (
                      <img
                        src={item.imageUrl}
                        alt=""
                        style={{ width: 32, height: 32, borderRadius: 8, objectFit: 'cover', flexShrink: 0 }}
                      />
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <strong style={{ display: 'block', fontSize: 12.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {item.title}
                      </strong>
                      <small style={{ display: 'block', fontSize: 10.5, color: 'rgba(244,241,234,0.6)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {item.subtitle}
                      </small>
                    </div>
                    <span style={{ fontSize: 10.5, color: 'rgba(244,241,234,0.82)', fontVariantNumeric: 'tabular-nums' }}>
                      {isSelected ? `${item.minutes} min` : `${item.count}×`}
                    </span>
                  </div>

                  {isSelected && (
                    <div style={{ height: 3, width: '100%', borderRadius: 999, background: 'rgba(255,255,255,0.14)', overflow: 'hidden' }}>
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${barPct}%` }}
                        style={{ height: '100%', background: '#ffffff' }}
                      />
                    </div>
                  )}
                </motion.button>
              );
            })}
          </div>
        </div>
      ),
    });

    // 9. Obra de Estudio · Caja 3D Rotable 360° (AlbumJewelCase3D)
    built.push({
      id: 'top-album',
      durationMs: 7600,
      meshColors: pickMesh(0),
      audioUrl: pickAudio(4),
      voiceScript: `Tu obra de estudio más escuchada fue ${albumData.title}, de ${albumData.artist}. Arrastra o toca la caja tridimensional para girar su portada y contraportada.`,
      content: (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 12 }}>
          <RevealText>
            <span style={{ fontSize: 11, letterSpacing: '0.24em', textTransform: 'uppercase', color: 'rgba(244,241,234,0.66)' }}>
              ÁLBUM INSIGNIA · GIRA LA CAJA 360°
            </span>
          </RevealText>

          <AlbumJewelCase3D
            coverUrl={albumData.imageUrl}
            albumTitle={albumData.title}
            artistName={albumData.artist}
            minutes={albumData.minutes}
            plays={albumData.plays}
            accentColor={pal[1] || '#244A68'}
          />

          <RevealText delay={0.1}>
            <h2
              style={{
                fontFamily: "var(--font-bodoni), 'Instrument Serif', Georgia, serif",
                fontSize: 'clamp(26px, 3.6vh, 36px)',
                fontWeight: 500,
                lineHeight: 1.06,
                margin: 0,
              }}
            >
              {albumData.title}
            </h2>
          </RevealText>
          <p style={{ fontSize: 13, color: 'rgba(244,241,234,0.74)', margin: 0 }}>
            {albumData.artist} · {albumData.minutes.toLocaleString()} min · {albumData.plays} sesiones
          </p>
        </div>
      ),
    });

    // 10. Brújula Temporal & Racha Récord
    built.push({
      id: 'temporal',
      durationMs: 6800,
      meshColors: pickMesh(1),
      audioUrl: pickAudio(5),
      voiceScript: `Mantuviste una racha máxima de ${payload.metrics.longestStreakDays} días seguidos, con tu hora cumbre a las ${String(payload.metrics.peakHour).padStart(2, '0')} horas.`,
      content: (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
          <RevealText>
            <span style={{ fontSize: 11, letterSpacing: '0.22em', textTransform: 'uppercase', color: 'rgba(244,241,234,0.62)' }}>
              Brújula Temporal · Toca las tarjetas
            </span>
          </RevealText>
          <RevealText delay={0.08}>
            <h2
              style={{
                fontFamily: "var(--font-bodoni), 'Instrument Serif', 'Bodoni Moda', Georgia, serif",
                fontSize: 'clamp(34px, 4.4vh, 44px)',
                fontWeight: 500,
                lineHeight: 1.04,
                margin: 0,
              }}
            >
              Cumbre en {payload.metrics.peakMonth}
            </h2>
          </RevealText>

          <div data-interactive style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <button
              type="button"
              data-interactive
              onClick={() => {
                setExpandedTemporal((cur) => (cur === 'streak' ? null : 'streak'));
                triggerBurstRef.current?.(0.3, 0.6);
              }}
              style={{
                padding: '15px 14px',
                borderRadius: 16,
                background: expandedTemporal === 'streak' ? 'rgba(255,255,255,0.13)' : 'rgba(255,255,255,0.06)',
                border: '1px solid rgba(255,255,255,0.14)',
                color: '#F4F1EA',
                textAlign: 'left',
                cursor: 'pointer',
              }}
            >
              <small style={{ display: 'block', fontSize: 9.5, letterSpacing: '0.16em', textTransform: 'uppercase', color: 'rgba(244,241,234,0.56)', marginBottom: 6 }}>
                Racha máxima
              </small>
              <strong style={{ fontFamily: "'Geist Mono', monospace", fontSize: 25, fontVariantNumeric: 'tabular-nums' }}>
                <KineticCounter value={payload.metrics.longestStreakDays} durationMs={1100} /> días
              </strong>
              <span style={{ display: 'block', marginTop: 4, fontSize: 11, color: 'rgba(244,241,234,0.64)' }}>
                {expandedTemporal === 'streak' ? 'Sin romper ni un solo día' : 'Toca para detalle'}
              </span>
            </button>

            <button
              type="button"
              data-interactive
              onClick={() => {
                setExpandedTemporal((cur) => (cur === 'hour' ? null : 'hour'));
                triggerBurstRef.current?.(0.7, 0.6);
              }}
              style={{
                padding: '15px 14px',
                borderRadius: 16,
                background: expandedTemporal === 'hour' ? 'rgba(255,255,255,0.13)' : 'rgba(255,255,255,0.06)',
                border: '1px solid rgba(255,255,255,0.14)',
                color: '#F4F1EA',
                textAlign: 'left',
                cursor: 'pointer',
              }}
            >
              <small style={{ display: 'block', fontSize: 9.5, letterSpacing: '0.16em', textTransform: 'uppercase', color: 'rgba(244,241,234,0.56)', marginBottom: 6 }}>
                Hora cumbre
              </small>
              <strong style={{ fontFamily: "'Geist Mono', monospace", fontSize: 25, fontVariantNumeric: 'tabular-nums' }}>
                {String(payload.metrics.peakHour).padStart(2, '0')}:00
              </strong>
              <span style={{ display: 'block', marginTop: 4, fontSize: 11, color: 'rgba(244,241,234,0.64)' }}>
                {expandedTemporal === 'hour'
                  ? `${payload.metrics.nightRatio}% escucha nocturna`
                  : 'Toca para hábito'}
              </span>
            </button>
          </div>
        </div>
      ),
    });

    // 11. Trofeo 3D + Carta Holográfica de Arquetipo
    built.push({
      id: 'archetype',
      durationMs: 7400,
      meshColors: pickMesh(2),
      audioUrl: pickAudio(3),
      voiceScript: `Tu arquetipo musical de este año es ${payload.archetype.title}. ${payload.archetype.description}`,
      content: (
        <div
          data-interactive
          onClick={() => triggerBurstRef.current?.(0.5, 0.5)}
          style={{
            padding: '20px 20px',
            borderRadius: 24,
            background:
              'linear-gradient(145deg, rgba(255,255,255,0.13) 0%, rgba(255,255,255,0.03) 50%, rgba(255,255,255,0.09) 100%)',
            border: '1px solid rgba(255,255,255,0.22)',
            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.22), 0 24px 54px rgba(0,0,0,0.42)',
            display: 'flex',
            flexDirection: 'column',
            gap: 11,
            cursor: 'pointer',
          }}
        >
          <ArchetypeTrophy3D
            colors={pickMesh(2)}
            year={payload.year}
            onBurst={() => triggerBurstRef.current?.(0.5, 0.35)}
          />

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 10, letterSpacing: '0.22em', textTransform: 'uppercase', color: 'rgba(244,241,234,0.68)' }}>
              TROFEO DE ARQUETIPO · {payload.year}
            </span>
            <LuSparkles size={14} />
          </div>

          <h2
            style={{
              fontFamily: "var(--font-bodoni), 'Instrument Serif', 'Bodoni Moda', Georgia, serif",
              fontSize: 'clamp(30px, 4.2vh, 42px)',
              fontWeight: 500,
              lineHeight: 1.04,
              margin: 0,
            }}
          >
            {payload.archetype.title}
          </h2>

          <p style={{ fontSize: 13.5, lineHeight: 1.56, color: 'rgba(244,241,234,0.82)', margin: 0 }}>
            {payload.archetype.description}
          </p>

          <div style={{ paddingTop: 8, borderTop: '1px solid rgba(255,255,255,0.12)', display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'rgba(244,241,234,0.62)' }}>
            <span>@{payload.username}</span>
            <span>{payload.metrics.uniqueTracks} obras únicas</span>
          </div>
        </div>
      ),
    });

    // 12. Estudio Final & Póster Compartible con Selector de Paleta
    built.push({
      id: 'summary',
      durationMs: Infinity,
      meshColors: selectedPosterTheme.colors,
      audioUrl: pickAudio(0),
      voiceScript: 'Tu película musical está lista. Personaliza la paleta de tu póster y compártela o guárdala como playlist en Moodm.',
      content: (
        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', height: '100%', gap: 10 }}>
          <div
            style={{
              padding: '16px 16px',
              borderRadius: 22,
              background: 'rgba(255, 255, 255, 0.065)',
              border: '1px solid rgba(255, 255, 255, 0.14)',
              display: 'flex',
              flexDirection: 'column',
              gap: 9,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 10, letterSpacing: '0.2em', textTransform: 'uppercase', color: 'rgba(244,241,234,0.6)' }}>
                PÓSTER · {payload.periodLabel}
              </span>
              <span style={{ fontSize: 10.5, color: 'rgba(255,255,255,0.72)' }}>{selectedPosterTheme.label}</span>
            </div>

            <h2
              style={{
                fontFamily: "var(--font-bodoni), 'Instrument Serif', 'Bodoni Moda', Georgia, serif",
                fontSize: 27,
                fontWeight: 500,
                margin: 0,
              }}
            >
              {payload.archetype.title}
            </h2>
            <p style={{ fontSize: 12, color: 'rgba(244,241,234,0.76)', margin: 0, fontVariantNumeric: 'tabular-nums' }}>
              {payload.metrics.totalMinutes.toLocaleString()} min · Pico: {payload.metrics.peakMonth} · Racha: {payload.metrics.longestStreakDays} d
            </p>

            <div style={{ borderTop: '1px solid rgba(255,255,255,0.10)', paddingTop: 7, display: 'flex', flexDirection: 'column', gap: 4 }}>
              {payload.topItems.slice(0, 4).map((item) => (
                <div key={item.rank} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '76%' }}>
                    0{item.rank} · {item.title}
                  </span>
                  <span style={{ color: 'rgba(244,241,234,0.58)' }}>{item.count}×</span>
                </div>
              ))}
            </div>

            <div data-interactive style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 5 }}>
              <small style={{ fontSize: 10.5, color: 'rgba(244,241,234,0.62)' }}>Tema del póster:</small>
              <div style={{ display: 'inline-flex', gap: 6 }}>
                {posterMeshThemes.map((th, idx) => (
                  <button
                    key={th.label}
                    type="button"
                    data-interactive
                    title={th.label}
                    onClick={() => {
                      setPosterThemeIdx(idx);
                      triggerBurstRef.current?.(0.5, 0.5);
                    }}
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: '50%',
                      border: posterThemeIdx === idx ? '2px solid #ffffff' : '1px solid rgba(255,255,255,0.28)',
                      background: `linear-gradient(135deg, ${th.colors[0]}, ${th.colors[1]})`,
                      cursor: 'pointer',
                    }}
                  />
                ))}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
            <button
              type="button"
              data-interactive
              disabled={isExporting}
              onClick={() => void handleExportCard()}
              style={{
                width: '100%',
                padding: '12px 18px',
                borderRadius: 999,
                border: 'none',
                background: '#F4F1EA',
                color: '#11100F',
                fontSize: 11.5,
                fontWeight: 700,
                letterSpacing: '0.14em',
                textTransform: 'uppercase',
                cursor: isExporting ? 'wait' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
              }}
            >
              <LuDownload size={14} />
              <span>{isExporting ? 'Exportando 1080×1920…' : 'Compartir tarjeta 9:16'}</span>
            </button>

            {onSavePlaylist && (
              <button
                type="button"
                data-interactive
                onClick={onSavePlaylist}
                style={{
                  width: '100%',
                  padding: '10px 18px',
                  borderRadius: 999,
                  border: '1px solid rgba(255,255,255,0.18)',
                  background: 'rgba(255,255,255,0.07)',
                  color: '#F4F1EA',
                  fontSize: 11,
                  fontWeight: 600,
                  letterSpacing: '0.12em',
                  textTransform: 'uppercase',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                }}
              >
                <LuSparkles size={13} />
                <span>Guardar Playlist del Replay</span>
              </button>
            )}
          </div>
        </div>
      ),
    });

    return built;
  }, [
    expandedTemporal,
    guessedRank,
    handleExportCard,
    isExporting,
    onSavePlaylist,
    pal,
    payload,
    pickMesh,
    posterMeshThemes,
    posterThemeIdx,
    quizCandidates,
    selectedArtistIdx,
    selectedMonthIdx,
    selectedPosterTheme,
    spotlightRank,
    vinylBoost,
    volumeUnit,
  ]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <WrappedStories
      slides={slides}
      headerLabel={`REPLAY · ${payload.periodLabel}`}
      externalPaused={holdForQuiz}
      onClose={onClose}
      onComplete={onClose}
      onSlideChange={(_idx, slide) => setActiveSlideId(slide.id)}
      onTriggerBurstRef={triggerBurstRef}
    />,
    document.body,
  );
};
