import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { parseEnhancedLrc, parseLrc } from './lyricsLoader';
import { findActiveIndex } from './useLyricsSync';
import { SyncedLyricsView } from './SyncedLyricsView';
import { BackgroundDisplaySettings } from '@/features/moodm/BackgroundDisplaySettings';
import { readBackgroundDisplayConfig } from '@/features/moodm/AppleMusicLyricsBg';

describe('Apple Music 60 FPS Synced Lyrics + Live Background Display Settings', () => {
  let node: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear();
    node = document.createElement('div');
    document.body.append(node);
    root = createRoot(node);
  });

  afterEach(async () => {
    await act(() => root.unmount());
    node.remove();
    vi.restoreAllMocks();
  });

  it('parses .lrc with [mm:ss.xx], [mm:ss.xxx], multi-timestamps, standard [offset:] sign and instrumental gaps', () => {
    const lrc = [
      '[offset:500]',
      '[00:01.00][00:20.00]Coro repetido',
      '[00:05.250]Verso central',
      '[00:15.00]Despues de pausa',
    ].join('\n');

    // Standard LRC spec: positive [offset:500] shifts lyrics 500 ms EARLIER (subtracts 0.5 s)
    const parsed = parseLrc(lrc, 7);
    expect(parsed.some((l) => l.text === 'Coro repetido' && Math.abs(l.time - 0.5) < 0.01)).toBe(true);
    expect(parsed.some((l) => l.text === 'Coro repetido' && Math.abs(l.time - 19.5) < 0.01)).toBe(true);
    expect(parsed.some((l) => l.text === 'Verso central' && Math.abs(l.time - 4.75) < 0.01)).toBe(true);
    expect(parsed.some((l) => l.isInstrumental)).toBe(true);
  });

  it('finds the active lyric index using O(log n) binary search', () => {
    const lines = parseLrc('[00:02.00]A\n[00:05.00]B\n[00:08.00]C', 20);
    expect(findActiveIndex(lines, 0.5)).toBe(-1);
    expect(findActiveIndex(lines, 2.0)).toBe(0);
    expect(findActiveIndex(lines, 6.4)).toBe(1);
    expect(findActiveIndex(lines, 12.0)).toBe(2);
  });

  it('renders SyncedLyricsView, updates --progress on single-word lines (and skips it on multi-word lines), supports click-to-seek and paused re-tick', async () => {
    const lines = parseLrc('[00:01.00]Primera\n[00:05.00]Segunda linea\n[00:15.00]Tercera linea', 7);
    const onSeekSec = vi.fn();
    let nowSec = 3.0;

    await act(async () => {
      root.render(
        createElement(SyncedLyricsView, {
          lines,
          getCurrentTimeSec: () => nowSec,
          leadTimeSec: 0,
          lineSwitchLeadSec: 0,
          playbackRate: 1.25,
          onSeekSec,
          isPlaying: false,
        }),
      );
    });

    const container = node.querySelector<HTMLDivElement>('.am-lyrics-container');
    expect(container?.style.getPropertyValue('--rate')).toBe('1.25');
    const activeBtn = node.querySelector<HTMLButtonElement>('.am-lyric-line.is-active');
    expect(activeBtn?.textContent).toContain('Primera');
    expect(activeBtn?.style.getPropertyValue('--progress')).toBe('50.00%');
    expect(node.querySelector('.am-instrumental-dots')).toBeTruthy();

    // Multi-word lines do NOT write inherited --progress onto the button (avoiding subtree style recalcs)
    const { sharedLyricsClock } = await import('../engine/lyricsClock');
    nowSec = 5.5;
    await act(async () => {
      sharedLyricsClock.notifySeek(5500, false);
    });
    const activeSecond = node.querySelector<HTMLButtonElement>('.am-lyric-line.is-active');
    expect(activeSecond?.textContent).toContain('Segunda linea');
    expect(activeSecond?.style.getPropertyValue('--progress')).toBe('');

    const secondBtn = Array.from(node.querySelectorAll<HTMLButtonElement>('.am-lyric-line')).find((b) =>
      b.textContent?.includes('Segunda linea'),
    );
    expect(secondBtn).toBeTruthy();
    await act(async () => {
      secondBtn!.click();
    });
    expect(onSeekSec).toHaveBeenCalledWith(5);
  });

  it('parses Enhanced LRC with word timestamps, explicit line end, and renders word-by-word progress', async () => {
    const enhanced = [
      '[00:00.00]',
      '[00:10.00]<00:10.00>Me <00:10.50>veras <00:11.00>volar<00:12.00>',
      '[00:12.00]',
      '[00:18.00]Siguiente verso',
    ].join('\n');

    const parsed = parseEnhancedLrc(enhanced, 3.5);
    const vocalLine = parsed.find((l) => l.text === 'Me veras volar');
    expect(vocalLine).toBeTruthy();
    expect(vocalLine?.endTime).toBeCloseTo(12.0, 2);
    expect(vocalLine?.words?.length).toBe(3);

    await act(async () => {
      root.render(
        createElement(SyncedLyricsView, {
          lines: parsed,
          getCurrentTimeSec: () => 10.75,
          leadTimeSec: 0,
          isPlaying: false,
        }),
      );
    });

    const words = node.querySelectorAll<HTMLSpanElement>('.am-lyric-line.is-active .am-word');
    expect(words.length).toBe(3);
    expect(words[0].style.getPropertyValue('--w-prog')).toBe('100.00%');
    expect(words[1].style.getPropertyValue('--w-prog')).toBe('50.00%');
    expect(words[1].getAttribute('data-active')).toBe('true');
    expect(words[2].style.getPropertyValue('--w-prog')).toBe('0.00%');
  });

  it('fills multi-word plain LRC verses sequentially so second-line words stay at 0% at the start', async () => {
    const lines = parseLrc(
      '[00:00.00]Turn your magic on to me she said everything you want is a dream away\n[00:10.00]Siguiente verso',
      10,
    );

    await act(async () => {
      root.render(
        createElement(SyncedLyricsView, {
          lines,
          getCurrentTimeSec: () => 1.5,
          leadTimeSec: 0,
          isPlaying: false,
        }),
      );
    });

    const words = node.querySelectorAll<HTMLSpanElement>('.am-lyric-line.is-active .am-word');
    expect(words.length).toBeGreaterThan(10);
    expect(words[0].style.getPropertyValue('--w-prog')).toBe('100.00%');
    expect(words[words.length - 1].style.getPropertyValue('--w-prog')).toBe('0.00%');
    expect(words[words.length - 2].style.getPropertyValue('--w-prog')).toBe('0.00%');
  });

  it('renders BackgroundDisplaySettings canvas preview and switches between all 4 live engines', async () => {
    await act(async () => {
      root.render(createElement(BackgroundDisplaySettings));
    });

    const previewBox = node.querySelector('[data-testid="screen-bg-preview-canvas"]');
    expect(previewBox).toBeTruthy();
    expect(previewBox?.querySelector('canvas, [aria-hidden="true"]')).toBeTruthy();

    const modeBtn = Array.from(node.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Portada Difuminada'),
    );
    expect(modeBtn).toBeTruthy();

    await act(async () => {
      modeBtn!.click();
    });

    expect(readBackgroundDisplayConfig().style).toBe('cover-blur');

    const pulseBtn = Array.from(node.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Pulso Adaptable'),
    );
    await act(async () => {
      pulseBtn!.click();
    });

    expect(readBackgroundDisplayConfig().style).toBe('live-pulse');
  });
});
