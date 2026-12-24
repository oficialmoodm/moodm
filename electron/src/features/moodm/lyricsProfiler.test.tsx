import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement, useCallback } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { ImmersiveLyricLine } from './pages';

describe('ImmersiveLyricLine React.memo profiling (B11)', () => {
  let node: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    node = document.createElement('div');
    document.body.append(node);
    root = createRoot(node);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    node.remove();
    vi.restoreAllMocks();
  });

  it('skips re-rendering lyric lines during playback position ticks and skips distant lines on line changes', async () => {
    // Inline word ref callbacks inside ImmersiveLyricLine fire ONLY when the memoized line component actually re-renders.
    const wordSpanCallsByLine = new Map<number, number>();
    const registerWordSpan = vi.fn((lineIndex: number, _w: number, _t: number, el: HTMLElement | null) => {
      if (el) {
        wordSpanCallsByLine.set(lineIndex, (wordSpanCallsByLine.get(lineIndex) || 0) + 1);
      }
    });

    const lines = Array.from({ length: 15 }, (_, i) => ({
      timeMs: (i + 1) * 3000,
      text: `Verse ${i}`,
      words: [{ timeMs: (i + 1) * 3000, endMs: (i + 1) * 3000 + 800, text: `Word${i}` }],
    }));

    function Host({ positionMs, activeIdx }: { positionMs: number; activeIdx: number }) {
      const onSeek = useCallback((_ms?: number) => {}, []);
      return createElement(
        MemoryRouter,
        {},
        createElement(
          'div',
          { 'data-pos': positionMs },
          lines.map((line, i) => {
            const isLineActive = i === activeIdx;
            const lineState = isLineActive ? 'is-active' : i < activeIdx ? 'is-past' : 'is-upcoming';
            const distance = Math.abs(i - activeIdx);
            const targetOpacity = isLineActive ? 1 : distance === 1 ? 0.58 : distance === 2 ? 0.38 : 0.24;
            const blurPx = !isLineActive && distance > 1 ? Math.min(4.5, distance * 1.15) : 0;
            const slideOffsetY = isLineActive ? 0 : i < activeIdx ? -6 : 6;
            return createElement(ImmersiveLyricLine, {
              key: `line-${i}`,
              index: i,
              trackKey: 'track-prof',
              section: 'verse',
              lineState,
              isLineActive,
              targetOpacity,
              blurPx,
              slideOffsetY,
              lineTransition: 'slide',
              reduce: true,
              timeMs: line.timeMs,
              text: line.text,
              words: line.words,
              showPronunciationHere: false,
              pronunciationLang: 'en',
              showTranslation: false,
              translatedText: '',
              onSeek,
              registerWordSpan,
            });
          }),
        ),
      );
    }

    await act(async () => root.render(createElement(Host, { positionMs: 3100, activeIdx: 0 })));
    expect(wordSpanCallsByLine.get(0)).toBe(1);
    expect(wordSpanCallsByLine.get(1)).toBe(1);
    expect(wordSpanCallsByLine.get(14)).toBe(1);

    wordSpanCallsByLine.clear();

    // Simulate 4 parent re-renders for progress ticks inside the same active line
    for (const pos of [3200, 3400, 3600, 3800]) {
      await act(async () => root.render(createElement(Host, { positionMs: pos, activeIdx: 0 })));
    }
    expect(wordSpanCallsByLine.size).toBe(0);

    // Advance activeIdx 0 -> 1: nearby lines update, distant line 14 does not re-render
    await act(async () => root.render(createElement(Host, { positionMs: 6100, activeIdx: 1 })));
    expect(wordSpanCallsByLine.get(0)).toBe(1);
    expect(wordSpanCallsByLine.get(1)).toBe(1);
    expect(wordSpanCallsByLine.get(14)).toBeUndefined();
  });
});
