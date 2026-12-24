import { act, createRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { MoodmAppearanceProvider } from './ThemeProvider';
import {
  APPEARANCE_STORAGE_KEY,
  applyAppearanceToDocument,
  loadAppearanceSettings,
  sanitizeAppearanceSettings,
} from './theme-storage';
import { defaultAppearance } from './theme-types';
import { PixelEditionSettings } from '@/features/settings/appearance/PixelEditionSettings';
import { PixelBackground } from './pixel/PixelBackground';
import { PixelMosaicBackground } from './pixel/PixelMosaicBackground';
import { PixelPlayer } from './pixel/PixelPlayer';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function createStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    getItem: (key: string) => values.get(key) ?? null,
    key: (index: number) => [...values.keys()][index] ?? null,
    removeItem: (key: string) => values.delete(key),
    setItem: (key: string, value: string) => values.set(key, value),
  };
}

describe('Moodm Pixel Edition theme system', () => {
  const mounts: { host: HTMLElement; root: Root }[] = [];

  function mount(node: React.ReactNode) {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    act(() => {
      root.render(node);
    });
    mounts.push({ host, root });
    return { host, root };
  }

  beforeEach(() => {
    vi.stubGlobal('localStorage', createStorage());
    document.documentElement.removeAttribute('data-moodm-theme');
    document.documentElement.removeAttribute('data-pixel-palette');
    document.documentElement.removeAttribute('data-pixel-player-style');
    document.documentElement.removeAttribute('data-pixel-scene');
    document.documentElement.removeAttribute('data-pixel-reduced-motion');
    document.documentElement.classList.remove('pixel-theme');
  });

  afterEach(() => {
    while (mounts.length > 0) {
      const m = mounts.pop()!;
      act(() => {
        m.root.unmount();
      });
      m.host.remove();
    }
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('sanitizes malformed storage payloads safely to defaults', () => {
    const clean = sanitizeAppearanceSettings({
      theme: 'unknown',
      pixelPalette: 'neon-pink',
      pixelPlayerStyle: 'boombox',
      pixelScene: 'mars',
      pixelFont: 'yes',
    });

    expect(clean).toEqual(defaultAppearance);
  });

  it('hydrates and applies persisted Pixel Edition settings on startup', () => {
    window.localStorage.setItem(
      APPEARANCE_STORAGE_KEY,
      JSON.stringify({
        theme: 'pixel',
        pixelPalette: 'warm-crt',
        pixelPlayerStyle: 'vinyl',
        pixelScene: 'city-after-dark',
        reduceMotion: true,
      }),
    );

    const loaded = loadAppearanceSettings();
    applyAppearanceToDocument(loaded);

    expect(loaded.theme).toBe('pixel');
    expect(loaded.pixelPalette).toBe('warm-crt');
    expect(loaded.pixelPlayerStyle).toBe('vinyl');
    expect(document.documentElement.dataset.moodmTheme).toBe('pixel');
    expect(document.documentElement.dataset.pixelPalette).toBe('warm-crt');
    expect(document.documentElement.dataset.pixelReducedMotion).toBe('true');
    expect(document.documentElement.classList.contains('pixel-theme')).toBe(
      true,
    );
  });

  it('switches themes, palettes, scenes, reduced-motion, and resets cleanly in Settings UI', () => {
    const { host } = mount(
      <MoodmAppearanceProvider>
        <PixelBackground />
        <PixelEditionSettings />
      </MoodmAppearanceProvider>,
    );

    expect(document.documentElement.dataset.moodmTheme).toBe('default');
    expect(host.querySelector('.pixel-background-stage')).toBeNull();

    const activateBtn = Array.from(host.querySelectorAll('button')).find(
      (b) => b.textContent?.includes('Activar Pixel Edition'),
    );
    expect(activateBtn).toBeDefined();

    act(() => {
      activateBtn!.click();
    });

    expect(document.documentElement.dataset.moodmTheme).toBe('pixel');
    expect(document.documentElement.classList.contains('pixel-theme')).toBe(
      true,
    );
    expect(host.querySelector('.pixel-background-stage')).not.toBeNull();

    const mossBtn = Array.from(
      host.querySelectorAll<HTMLButtonElement>('[role="radio"]'),
    ).find((b) => b.textContent?.includes('Moss'));
    act(() => {
      mossBtn!.click();
    });
    expect(document.documentElement.dataset.pixelPalette).toBe('moss');

    const monoBtn = Array.from(
      host.querySelectorAll<HTMLButtonElement>('[role="radio"]'),
    ).find((b) => b.textContent?.includes('Mono'));
    act(() => {
      monoBtn!.click();
    });
    expect(document.documentElement.dataset.pixelPalette).toBe('mono');

    const forestBtn = Array.from(
      host.querySelectorAll<HTMLButtonElement>('[role="radio"]'),
    ).find((b) => b.textContent?.includes('Quiet Forest'));
    act(() => {
      forestBtn!.click();
    });
    expect(document.documentElement.dataset.pixelScene).toBe('quiet-forest');

    const reduceRow = Array.from(host.querySelectorAll('label')).find((l) =>
      l.textContent?.includes('Reducir movimiento'),
    );
    const reduceInput = reduceRow?.querySelector('input');
    expect(reduceInput).not.toBeNull();
    act(() => {
      reduceInput!.click();
    });
    expect(document.documentElement.dataset.pixelReducedMotion).toBe('true');

    const resetBtn = Array.from(host.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Restablecer apariencia predeterminada'),
    );
    expect(resetBtn).toBeDefined();
    act(() => {
      resetBtn!.click();
    });

    expect(document.documentElement.dataset.moodmTheme).toBe('default');
    expect(document.documentElement.classList.contains('pixel-theme')).toBe(
      false,
    );
    expect(host.querySelector('.pixel-background-stage')).toBeNull();
  });

  it('renders cassette, vinyl, and console modes in PixelPlayer without interrupting controls', () => {
    const baseProps = {
      title: 'Midnight Session',
      artist: 'Moodm Ensemble',
      album: 'Pixel Collection',
      art: '',
      playing: true,
      ms: 42000,
      total: 180000,
      progressPct: 23,
      own: true,
      isFav: false,
      trackId: 't-1',
      currentAsTrack: null,
      liveLyricLine: 'City lights at midnight',
      volumeCtrl: {
        volume: 0.75,
        muted: false,
        targetLabel: 'Moodm',
        setVolume: vi.fn(),
        toggleMute: vi.fn(),
      },
      playlists: [],
      quickPlaylistName: '',
      setQuickPlaylistName: vi.fn(),
      playlistMenuOpen: false,
      setPlaylistMenuOpen: vi.fn(),
      addedFeedback: null,
      popoverRef: createRef<HTMLDivElement>(),
      handleToggle: vi.fn(),
      handlePrev: vi.fn(),
      handleNext: vi.fn(),
      handleSeek: vi.fn(),
      handleAddToPlaylist: vi.fn(),
      handleQuickCreate: vi.fn(),
      onToggleFavorite: vi.fn(),
      pixelateCovers: false,
      reduceMotion: false,
      isDocumentVisible: true,
    };

    const { host, root } = mount(
      <MemoryRouter>
        <PixelPlayer {...baseProps} playerStyle="cassette" />
      </MemoryRouter>,
    );
    expect(host.querySelector('.pixel-cassette-sprite')).not.toBeNull();
    const pauseBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Pausar"]');
    expect(pauseBtn).not.toBeNull();
    act(() => {
      pauseBtn!.click();
    });
    expect(baseProps.handleToggle).toHaveBeenCalledTimes(1);

    act(() => {
      root.render(
        <MemoryRouter>
          <PixelPlayer {...baseProps} playerStyle="vinyl" />
        </MemoryRouter>,
      );
    });
    expect(host.querySelector('.pixel-vinyl-sprite')).not.toBeNull();

    act(() => {
      root.render(
        <MemoryRouter>
          <PixelPlayer {...baseProps} playerStyle="console" />
        </MemoryRouter>,
      );
    });
    expect(host.querySelector('.pixel-console-lcd')).not.toBeNull();
    expect(host.textContent).toContain('PLAY');
  });

  it('draws independent per-pixel mosaic tiles from background colors when Pixel Edition is enabled', () => {
    const fills = new Set<string>();
    let rectCalls = 0;
    const fakeCtx = {
      imageSmoothingEnabled: true,
      fillStyle: '#000',
      fillRect: (_x: number, _y: number, w: number, h: number) => {
        if (w <= 12 && h <= 12) {
          rectCalls += 1;
          fills.add(String(fakeCtx.fillStyle));
        }
      },
    } as unknown as CanvasRenderingContext2D;

    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => fakeCtx);

    window.localStorage.setItem(
      APPEARANCE_STORAGE_KEY,
      JSON.stringify({ theme: 'pixel', pixelPalette: 'midnight', reduceMotion: true }),
    );

    const { host } = mount(
      <MoodmAppearanceProvider>
        <PixelMosaicBackground
          primaryRgb="190 95 140"
          secondaryRgb="65 130 210"
          variant="shell"
        />
      </MoodmAppearanceProvider>,
    );

    const canvas = host.querySelector<HTMLCanvasElement>('canvas.pixel-mosaic-canvas');
    expect(canvas).not.toBeNull();
    expect(rectCalls).toBeGreaterThan(100);
    expect(fills.size).toBeGreaterThan(12);
  });
});
