import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from 'react';
import type { LyricLine, LyricWord } from './lyricsLoader';
import {
  DEFAULT_LEAD_TIME_SEC,
  DEFAULT_LINE_SWITCH_LEAD_SEC,
  useLyricsSync,
} from './useLyricsSync';
import './SyncedLyricsView.css';

function punctuationPauseSec(token: string): number {
  const trimmed = token.trim();
  if (!trimmed) return 0;
  if (/[.!?…]$/.test(trimmed)) return 0.16;
  if (/[,;:—–-]$/.test(trimmed)) return 0.095;
  return 0;
}

/**
 * Estimates natural prosodic word windows for line-only LRC lyrics so short
 * verses before long pauses finish on vocal cadence (~65 ms/char) instead of
 * stretching across silence.
 */
function buildSequentialWords(line: LyricLine): LyricWord[] | undefined {
  if (line.words && line.words.length > 0) return line.words;
  if (line.isInstrumental || !line.text) return undefined;
  const tokens = line.text.match(/\s*\S+\s*/g) ?? [line.text];
  if (tokens.length <= 1) return undefined;

  const rawSpan = Math.max(line.endTime - line.time, 0.25);
  const charCount = line.text.trim().length;
  const pauses = tokens.map((t, i) => (i < tokens.length - 1 ? punctuationPauseSec(t) : 0));
  const totalPauseSec = pauses.reduce((sum, p) => sum + p, 0);

  // Cap singing window to natural human cadence: min(nextLine, start + chars * ~68ms + pauses)
  const naturalSpan = Math.max(0.7, charCount * 0.068 + totalPauseSec);
  const effectiveSpan = Math.min(rawSpan, Math.max(naturalSpan, Math.min(rawSpan, 1.1)));
  const singingBudget = Math.max(0.25, effectiveSpan - Math.min(totalPauseSec, effectiveSpan * 0.28));
  const pauseScale = totalPauseSec > 0 ? Math.min(1, (effectiveSpan - singingBudget) / totalPauseSec) : 0;

  const weights = tokens.map((token, idx) => {
    const trimmed = token.trim();
    let w = Math.max(1, trimmed.length);
    // Slight natural elongation on phrase-final word
    if (idx === tokens.length - 1) w *= 1.15;
    return w;
  });
  const totalWeight = weights.reduce((sum, w) => sum + w, 0) || 1;

  let cursor = line.time;
  return tokens.map((token, idx) => {
    const dur = (weights[idx] / totalWeight) * singingBudget;
    const start = cursor;
    const end = idx === tokens.length - 1 ? line.time + effectiveSpan : start + dur;
    cursor = end + pauses[idx] * pauseScale;
    return { text: token, start, end };
  });
}

interface LyricRowProps {
  line: LyricLine;
  index: number;
  isActive: boolean;
  isPast: boolean;
  clampedDistance: number; // 0, 1, 2, or 3 (3+ collapsed so offscreen rows never re-render!)
  depthBlur: boolean;
  sectionTag?: string;
  extras: ReactNode;
  onSeek: (line: LyricLine) => void;
  setLineRef: (index: number, el: HTMLButtonElement | null) => void;
  setWordRef: (lineIndex: number, wordIndex: number, el: HTMLSpanElement | null) => void;
}

const LyricRow = memo(function LyricRow({
  line,
  index,
  isActive,
  isPast,
  clampedDistance,
  depthBlur,
  sectionTag,
  extras,
  onSeek,
  setLineRef,
  setWordRef,
}: LyricRowProps) {
  const isNear = clampedDistance <= 2;
  const blurPx =
    depthBlur && !isActive
      ? clampedDistance === 1
        ? 1.45
        : clampedDistance === 2
          ? 2.35
          : 3.25
      : 0;

  const lineOpacity = isActive
    ? 1
    : clampedDistance === 1
      ? 0.3
      : clampedDistance === 2
        ? 0.21
        : 0.14;

  const hasWords = Boolean(line.words && line.words.length > 0);

  const styleVars = useMemo(() => {
    const vars: Record<string, string> = {
      '--line-opacity': String(lineOpacity),
    };
    if (blurPx > 0) {
      vars['--blur'] = `${blurPx.toFixed(2)}px`;
    }
    if (!hasWords) {
      vars['--progress'] = isPast ? '100.00%' : '0.00%';
    }
    return vars as CSSProperties;
  }, [lineOpacity, blurPx, hasWords, isPast]);

  const handleClick = useCallback(() => {
    onSeek(line);
  }, [onSeek, line]);

  const handleBtnRef = useCallback(
    (el: HTMLButtonElement | null) => {
      setLineRef(index, el);
    },
    [setLineRef, index],
  );

  return (
    <button
      ref={handleBtnRef}
      type="button"
      data-line={index}
      className={`am-lyric-line ${isActive ? 'is-active' : isPast ? 'is-past' : 'is-upcoming'}${isNear ? ' is-near' : ''}`}
      style={styleVars}
      onClick={handleClick}
      aria-current={isActive ? 'true' : undefined}
    >
      {sectionTag && <span className="am-lyrics-section-tag">{sectionTag}</span>}

      {line.isInstrumental ? (
        <span className="am-instrumental-dots" aria-label="Pausa instrumental">
          <span />
          <span />
          <span />
        </span>
      ) : hasWords && line.words ? (
        <span className="am-lyric-text has-words">
          {line.words.map((w, wi) => (
            <span
              key={`${line.id}-w-${wi}`}
              className="am-word"
              data-text={w.text}
              ref={(wEl) => setWordRef(index, wi, wEl)}
              style={{ '--w-prog': isPast ? '100.00%' : '0.00%' } as CSSProperties}
            >
              {w.text}
            </span>
          ))}
        </span>
      ) : (
        <span className="am-lyric-text" data-text={line.text}>{line.text}</span>
      )}

      {extras && <div className="am-lyric-extras">{extras}</div>}
    </button>
  );
});

export interface SyncedLyricsViewProps {
  lines: readonly LyricLine[];
  audioRef?: RefObject<HTMLAudioElement | null>;
  getCurrentTimeSec?: () => number;
  onSeekSec?: (sec: number) => void;
  isPlaying?: boolean;
  offsetSec?: number;
  /** Adelanto para el barrido palabra por palabra (default 0s = tiempo real). */
  leadTimeSec?: number;
  /** Adelanto exclusivo para el cambio de línea durante la reproducción (default 0.12s). */
  lineSwitchLeadSec?: number;
  /** Velocidad de reproducción (e.g. 0.75, 1, 1.25) -> controla --rate en CSS. */
  playbackRate?: number;
  depthBlur?: boolean;
  viewMode?: 'full' | '3lines';
  reduceMotion?: boolean;
  sectionLabels?: ReadonlyArray<string | undefined>;
  renderLineExtras?: (line: LyricLine, index: number, isActive: boolean, distance: number) => ReactNode;
  onActiveIndexChange?: (index: number) => void;
}

export function SyncedLyricsView({
  lines,
  audioRef,
  getCurrentTimeSec,
  onSeekSec,
  isPlaying = true,
  offsetSec = 0,
  leadTimeSec = DEFAULT_LEAD_TIME_SEC,
  lineSwitchLeadSec = DEFAULT_LINE_SWITCH_LEAD_SEC,
  playbackRate = 1,
  depthBlur = true,
  viewMode = 'full',
  reduceMotion = false,
  sectionLabels,
  renderLineExtras,
  onActiveIndexChange,
}: SyncedLyricsViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const lineRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const lineOffsetsRef = useRef<Array<{ top: number; height: number }>>([]);
  const wordRefs = useRef<Map<number, Array<HTMLSpanElement | null>>>(new Map());
  const prevProgressIdxRef = useRef<number>(-1);
  const lastLinePctRef = useRef<number>(-1);
  const lastWordPctRef = useRef<number[]>([]);
  const lastWordActiveRef = useRef<boolean[]>([]);
  const userScrollingRef = useRef(false);
  const scrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const translateYRef = useRef<number>(0);
  const [isBrowsing, setIsBrowsing] = useState(false);

  const normalizedLines = useMemo(
    () =>
      lines.map((line) => {
        if (line.words && line.words.length > 0) {
          // El barrido nunca debe invadir la pausa que sigue al verso
          const words = line.words.map((w) =>
            w.end > line.endTime ? { ...w, end: Math.max(w.start + 0.08, line.endTime) } : w,
          );
          return { ...line, words };
        }
        const words = buildSequentialWords(line);
        return words ? { ...line, words } : line;
      }),
    [lines],
  );

  // Measure and cache line offsets via ResizeObserver so smooth scrolling does zero forced reflows on line switches
  const recomputeLineOffsets = useCallback(() => {
    const arr = lineOffsetsRef.current;
    const refs = lineRefs.current;
    arr.length = refs.length;
    for (let i = 0; i < refs.length; i++) {
      const el = refs[i];
      if (el) {
        arr[i] = { top: el.offsetTop, height: el.clientHeight };
      }
    }
  }, []);

  useEffect(() => {
    recomputeLineOffsets();
    const listEl = listRef.current;
    if (!listEl || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      recomputeLineOffsets();
    });
    ro.observe(listEl);
    return () => ro.disconnect();
  }, [normalizedLines, viewMode, recomputeLineOffsets]);

  const setLineRef = useCallback((index: number, el: HTMLButtonElement | null) => {
    lineRefs.current[index] = el;
  }, []);

  const setWordRef = useCallback((lineIndex: number, wordIndex: number, wEl: HTMLSpanElement | null) => {
    let arr = wordRefs.current.get(lineIndex);
    if (!arr) {
      arr = [];
      wordRefs.current.set(lineIndex, arr);
    }
    arr[wordIndex] = wEl;
  }, []);

  const handleLineProgress = useCallback(
    (idx: number, progress: number, wordProgress?: readonly number[], wordCount = 0) => {
      const prevIdx = prevProgressIdxRef.current;
      if (prevIdx !== idx) {
        if (prevIdx >= 0) {
          const prevWords = wordRefs.current.get(prevIdx);
          if (prevWords && prevWords.length > 0) {
            const finalVal = idx > prevIdx ? '100.00%' : '0.00%';
            for (const wEl of prevWords) {
              if (!wEl) continue;
              wEl.style.setProperty('--w-prog', finalVal);
              wEl.removeAttribute('data-active');
            }
          } else {
            const prevEl = lineRefs.current[prevIdx];
            if (prevEl) {
              prevEl.style.setProperty('--progress', idx > prevIdx ? '100.00%' : '0.00%');
            }
          }
        }
        prevProgressIdxRef.current = idx;
        lastLinePctRef.current = -1;
        lastWordPctRef.current = [];
        lastWordActiveRef.current = [];
      }

      if (idx >= 0) {
        const hasWords = Boolean(wordProgress && wordCount > 0);
        if (hasWords && wordProgress) {
          // Skip writing inherited --progress on parent button when words handle per-word sweep!
          const wEls = wordRefs.current.get(idx);
          if (wEls) {
            const prevPcts = lastWordPctRef.current;
            const prevActives = lastWordActiveRef.current;
            for (let wi = 0; wi < wordCount; wi++) {
              const wEl = wEls[wi];
              if (!wEl) continue;
              const wp = wordProgress[wi];
              const pct = wp <= 0 ? 0 : wp >= 1 ? 100 : Math.round(wp * 100);
              if (prevPcts[wi] !== pct) {
                prevPcts[wi] = pct;
                wEl.style.setProperty('--w-prog', `${pct.toFixed(2)}%`);
              }
              const isActiveWord = wp > 0.02 && wp < 0.98;
              if (prevActives[wi] !== isActiveWord) {
                prevActives[wi] = isActiveWord;
                if (isActiveWord) {
                  wEl.setAttribute('data-active', 'true');
                } else {
                  wEl.removeAttribute('data-active');
                }
              }
            }
          }
        } else {
          const linePct = Math.round(progress * 200) * 0.5; // 0.5% steps avoid redundant style recalcs
          if (linePct !== lastLinePctRef.current) {
            lastLinePctRef.current = linePct;
            const el = lineRefs.current[idx];
            if (el) {
              el.style.setProperty('--progress', `${linePct.toFixed(2)}%`);
            }
          }
        }
      }
    },
    [],
  );

  const activeIndex = useLyricsSync({
    audioRef,
    getCurrentTimeSec,
    lines: normalizedLines,
    offsetSec,
    leadTimeSec,
    lineSwitchLeadSec,
    isPlaying,
    onLineProgress: handleLineProgress,
  });

  useEffect(() => {
    onActiveIndexChange?.(activeIndex);
  }, [activeIndex, onActiveIndexChange]);

  // GPU translate3d auto-follow using ResizeObserver-cached offsets (zero scrollTo jank)
  const activeIndexLatestRef = useRef(activeIndex);
  activeIndexLatestRef.current = activeIndex;

  const scrollToLine = useCallback(
    (idx: number) => {
      const container = containerRef.current;
      const listEl = listRef.current;
      if (!container || !listEl) return;

      let geom = lineOffsetsRef.current[idx];
      if (!geom) {
        const el = lineRefs.current[idx];
        if (!el) return;
        geom = { top: el.offsetTop, height: el.clientHeight };
        lineOffsetsRef.current[idx] = geom;
      }

      const targetTop = Math.max(0, geom.top - container.clientHeight * 0.45 + geom.height * 0.5);
      if (container.scrollTop !== 0) {
        container.scrollTop = 0;
      }
      translateYRef.current = targetTop;
      listEl.style.transform = `translate3d(0, ${-targetTop}px, 0)`;
    },
    [],
  );

  useEffect(() => {
    if (activeIndex < 0 || userScrollingRef.current || viewMode === '3lines') return;
    // La línea activa puede cambiar de altura (traducción/pronunciación)
    recomputeLineOffsets();
    scrollToLine(activeIndex);
  }, [activeIndex, scrollToLine, viewMode, recomputeLineOffsets]);

  const pauseAutoScroll = useCallback(() => {
    const container = containerRef.current;
    const listEl = listRef.current;
    if (!userScrollingRef.current && container && listEl && translateYRef.current > 0) {
      // Seamless handoff from GPU translate3d to native manual scrollTop with zero jump
      const currentY = translateYRef.current;
      listEl.style.transform = 'none';
      container.scrollTop = currentY;
      translateYRef.current = 0;
    }
    userScrollingRef.current = true;
    setIsBrowsing(true);
    if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
    scrollTimerRef.current = setTimeout(() => {
      userScrollingRef.current = false;
      setIsBrowsing(false);
      const current = activeIndexLatestRef.current;
      if (current >= 0 && viewMode !== '3lines') {
        scrollToLine(current);
      }
    }, 4000);
  }, [scrollToLine, viewMode]);

  useEffect(() => {
    return () => {
      if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
    };
  }, []);

  // Referencia estable: así las filas memorizadas no se redibujan en cada render
  const onSeekSecRef = useRef(onSeekSec);
  onSeekSecRef.current = onSeekSec;

  const handleSeek = useCallback(
    (line: LyricLine) => {
      if (onSeekSecRef.current) {
        onSeekSecRef.current(line.time);
      } else if (audioRef?.current) {
        audioRef.current.currentTime = line.time;
        if (audioRef.current.paused) {
          void audioRef.current.play().catch(() => {});
        }
      }
      userScrollingRef.current = false;
      setIsBrowsing(false);
    },
    [audioRef],
  );

  const effectiveActive = activeIndex >= 0 ? activeIndex : 0;
  const safeRate = Number.isFinite(playbackRate) && playbackRate > 0.2 ? playbackRate : 1;

  return (
    <div
      ref={containerRef}
      className={`am-lyrics-container ${isBrowsing ? 'is-user-browsing' : ''}`}
      data-testid="am-synced-lyrics-view"
      style={{ '--rate': String(safeRate) } as CSSProperties}
      onWheel={pauseAutoScroll}
      onTouchStart={pauseAutoScroll}
    >
      <div
        ref={listRef}
        className={`am-lyrics-list ${viewMode === '3lines' && !isBrowsing ? 'is-three-lines' : ''} ${reduceMotion ? 'is-reduced-motion' : ''}`}
      >
        {viewMode !== '3lines' && <div className="am-lyrics-spacer" aria-hidden="true" />}

        {normalizedLines.map((line, i) => {
          const isActive = i === activeIndex;
          const isPast = activeIndex >= 0 && i < activeIndex;
          const rawDistance = activeIndex >= 0 ? Math.abs(i - activeIndex) : i;
          const clampedDistance = rawDistance > 3 ? 3 : rawDistance;

          if (viewMode === '3lines' && !isBrowsing) {
            const inWindow = effectiveActive === 0 ? i <= 2 : Math.abs(i - effectiveActive) <= 1;
            if (!inWindow) return null;
          }

          const extras = renderLineExtras ? renderLineExtras(line, i, isActive, clampedDistance) : null;

          return (
            <LyricRow
              key={line.id}
              line={line}
              index={i}
              isActive={isActive}
              isPast={isPast}
              clampedDistance={clampedDistance}
              depthBlur={depthBlur}
              sectionTag={sectionLabels?.[i]}
              extras={extras}
              onSeek={handleSeek}
              setLineRef={setLineRef}
              setWordRef={setWordRef}
            />
          );
        })}

        {viewMode !== '3lines' && <div className="am-lyrics-spacer" aria-hidden="true" />}
      </div>
    </div>
  );
}
