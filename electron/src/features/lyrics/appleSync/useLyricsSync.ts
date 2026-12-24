import { useEffect, useRef, useState, type RefObject } from 'react';
import type { LyricLine } from './lyricsLoader';
import { sharedLyricsClock } from '../engine/lyricsClock';

/** Palabras siguen el tiempo real del reloj (sin adelanto fijo apilado). */
export const DEFAULT_LEAD_TIME_SEC = 0;
/** Anticipación ligera SOLO para activar/animar el cambio de línea durante la reproducción. */
export const DEFAULT_LINE_SWITCH_LEAD_SEC = 0.18;

/**
 * Búsqueda binaria O(log n) para encontrar el índice de la línea activa
 * correspondiente a `currentTime` (segundos).
 */
export function findActiveIndex(lines: readonly LyricLine[], currentTime: number): number {
  if (!lines.length || currentTime < lines[0].time) return -1;

  let lo = 0;
  let hi = lines.length - 1;
  let ans = -1;

  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (lines[mid].time <= currentTime) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

export interface UseLyricsSyncOptions {
  /** Elemento <audio> nativo (opcional si se pasa getCurrentTimeSec). */
  audioRef?: RefObject<HTMLAudioElement | null>;
  /** Proveedor de tiempo actual en segundos (por defecto lee sharedLyricsClock). */
  getCurrentTimeSec?: () => number;
  /** Arreglo ordenado de líneas sincronizadas. */
  lines: readonly LyricLine[];
  /** Offset manual de letra en segundos (positivo adelanta la letra). */
  offsetSec?: number;
  /** Adelanto para el barrido de palabras en segundos (default 0s). */
  leadTimeSec?: number;
  /** Adelanto exclusivo para el cambio de línea al reproducir (default 0.18s = 180ms). */
  lineSwitchLeadSec?: number;
  /** Si está en reproducción activa; cuando está en pausa igual sincroniza al montar y ante seeks. */
  isPlaying?: boolean;
  /** Callback de alta frecuencia (60 FPS) para actualizar --progress y --w-prog sin re-renderizar React. */
  onLineProgress?: (
    activeIndex: number,
    progress: number,
    wordProgress?: readonly number[],
    wordCount?: number,
  ) => void;
}

/**
 * Motor de sincronización a 60 FPS vía requestAnimationFrame.
 * - Separa el adelanto de cambio de línea (`lineSwitchLeadSec`) del tiempo real de palabras (`leadTimeSec = 0`).
 * - Cero asignaciones de arrays por frame (buffer reutilizable para `wordProgress`).
 * - Se re-sincroniza inmediatamente ante seeks aunque esté en pausa (`sharedLyricsClock.subscribeSeek`).
 */
export function useLyricsSync({
  audioRef,
  getCurrentTimeSec,
  lines,
  offsetSec = 0,
  leadTimeSec = DEFAULT_LEAD_TIME_SEC,
  lineSwitchLeadSec = DEFAULT_LINE_SWITCH_LEAD_SEC,
  isPlaying = true,
  onLineProgress,
}: UseLyricsSyncOptions): number {
  const effectiveLineLead = isPlaying ? lineSwitchLeadSec : 0;

  const [activeIndex, setActiveIndex] = useState<number>(() => {
    const base = getCurrentTimeSec ? getCurrentTimeSec() : audioRef?.current?.currentTime ?? 0;
    const initialLineTime = Math.max(0, base + offsetSec + leadTimeSec + effectiveLineLead);
    return findActiveIndex(lines, initialLineTime);
  });

  const activeIndexRef = useRef(activeIndex);
  activeIndexRef.current = activeIndex;

  const getCurrentTimeRef = useRef(getCurrentTimeSec);
  getCurrentTimeRef.current = getCurrentTimeSec;

  const onLineProgressRef = useRef(onLineProgress);
  onLineProgressRef.current = onLineProgress;

  // Reusable per-frame buffer to avoid allocating a new array 60 times/sec
  const wordProgressBufRef = useRef<number[]>([]);

  useEffect(() => {
    if (!lines.length) {
      if (activeIndexRef.current !== -1) {
        activeIndexRef.current = -1;
        setActiveIndex(-1);
      }
      return;
    }

    let rafId = 0;
    let alive = true;

    const readBaseSec = () => {
      return getCurrentTimeRef.current
        ? getCurrentTimeRef.current()
        : audioRef?.current?.currentTime ?? 0;
    };

    const tick = () => {
      if (!alive) return;

      const base = readBaseSec();
      const tWord = Math.max(0, base + offsetSec + leadTimeSec);
      const tLine = Math.max(0, tWord + (isPlaying ? lineSwitchLeadSec : 0));
      const idx = findActiveIndex(lines, tLine);

      if (idx !== activeIndexRef.current) {
        activeIndexRef.current = idx;
        setActiveIndex(idx);
      }

      if (idx >= 0) {
        const line = lines[idx];
        const span = Math.max(line.endTime - line.time, 0.25);
        const lineProg = Math.min(Math.max((tWord - line.time) / span, 0), 1);
        if (line.words && line.words.length > 0) {
          const words = line.words;
          const count = words.length;
          const buf = wordProgressBufRef.current;
          if (buf.length < count) buf.length = count;
          for (let wi = 0; wi < count; wi++) {
            const w = words[wi];
            const wSpan = Math.max(w.end - w.start, 0.08);
            const raw = (tWord - w.start) / wSpan;
            buf[wi] = raw <= 0 ? 0 : raw >= 1 ? 1 : raw;
          }
          onLineProgressRef.current?.(idx, lineProg, buf, count);
        } else {
          onLineProgressRef.current?.(idx, lineProg, undefined, 0);
        }
      } else {
        onLineProgressRef.current?.(-1, 0, undefined, 0);
      }

      if (isPlaying && !document.hidden) {
        rafId = requestAnimationFrame(tick);
      }
    };

    tick();

    const onVisChange = () => {
      if (!document.hidden && isPlaying && alive) {
        cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(tick);
      }
    };

    document.addEventListener('visibilitychange', onVisChange);

    const audioEl = audioRef?.current;
    const onAudioSeek = () => tick();
    audioEl?.addEventListener('seeked', onAudioSeek);
    audioEl?.addEventListener('play', onAudioSeek);

    // Re-tick immediately on seeks even while paused!
    const unsubSharedSeek = sharedLyricsClock.subscribeSeek(() => {
      if (alive) tick();
    });

    return () => {
      alive = false;
      cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisChange);
      audioEl?.removeEventListener('seeked', onAudioSeek);
      audioEl?.removeEventListener('play', onAudioSeek);
      unsubSharedSeek();
    };
  }, [audioRef, lines, offsetSec, leadTimeSec, lineSwitchLeadSec, isPlaying]);

  return activeIndex;
}
