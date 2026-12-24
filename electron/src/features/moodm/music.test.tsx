import { afterEach, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';

const mocks = vi.hoisted(() => ({
  search: vi.fn(),
  play: vi.fn(),
  toggle: vi.fn(),
  user: { id: 'owner', email: 'el.ulices67@gmail.com', username: 'ulices' } as any,
}));
vi.mock('@/features/auth/store/authStore', () => ({
  useAuthStore: (select: any) => select({ user: mocks.user }),
}));
vi.mock('@/features/player/engine/playerEngine', () => ({
  playerEngine: { playTrack: mocks.play, togglePlayPause: mocks.toggle },
}));
vi.mock('@/features/player/store/playerStore', () => ({
  usePlayerStore: (select: any) => select({ currentTrack: null, status: 'idle' }),
}));
vi.mock('@/shared/api/api', () => ({ api: { search: mocks.search } }));
vi.mock('./state', () => ({ useMoodm: () => ({ sessions: [] }), useArtwork: (path: string) => path || null }));

import { Music } from './Music';
import { TRACK_RATINGS_STORAGE_KEY } from './musicRatings';

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
  localStorage.clear();
});

it('normalizes real catalogue results and sends the selected recording to the player', async () => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  mocks.search.mockResolvedValue({
    items: [
      {
        type: 'track',
        id: 'video123',
        title: 'A sample',
        artists: [{ name: 'An artist' }],
        durationMs: 123000,
        cover: { url: 'https://example.org/cover.jpg' },
      },
    ],
  });
  const node = document.createElement('div');
  document.body.append(node);
  const root = createRoot(node);
  await act(() => root.render(createElement(Music)));
  const input = node.querySelector('input[aria-label="Buscar música para reproducir"]') as HTMLInputElement;
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  await act(() => {
    set.call(input, 'sample');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(500);
  });
  const card = node.querySelector('button[aria-label="Reproducir A sample"]') as HTMLButtonElement;
  expect(card).toBeTruthy();
  await act(async () => card.click());
  expect(mocks.play).toHaveBeenCalledWith(
    expect.objectContaining({
      id: 'video123',
      artists: 'An artist',
      durationMs: 123000,
      coverUrl: 'https://example.org/cover.jpg',
    }),
    expect.any(Array),
    'moodm:music'
  );
  await act(() => root.unmount());
  node.remove();
});

it('renders albums and dynamically raises or lowers the 1-10 track rating metric and album average', async () => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  const node = document.createElement('div');
  document.body.append(node);
  const root = createRoot(node);

  await act(() => root.render(createElement(Music)));

  // Albums section should be visible
  const albumHeading = node.querySelector('.music-albums-stage h2');
  expect(albumHeading?.textContent).toContain('Álbumes y Métrica 1–10');

  // Switch to Blonde if needed & verify initial song row ("Nights" has id 'aKkXEaoSFlw')
  const nightsRow = node.querySelector('[data-testid="album-track-row-aKkXEaoSFlw"]') as HTMLElement;
  const nightsMetric = node.querySelector('[data-testid="track-metric-aKkXEaoSFlw"]') as HTMLElement;
  expect(nightsRow).toBeTruthy();
  expect(nightsMetric).toBeTruthy();

  // Lower rating to 3/10 -> metric drops to 30% with downward trend
  const rate3Btn = node.querySelector(
    'button[aria-label="Calificar Nights con 3 de 10"]'
  ) as HTMLButtonElement;
  expect(rate3Btn).toBeTruthy();
  await act(async () => rate3Btn.click());

  expect(nightsRow.getAttribute('data-rating')).toBe('3');
  expect(nightsRow.getAttribute('data-trend')).toBe('down');
  expect(nightsMetric.getAttribute('data-metric-percent')).toBe('30');
  expect(node.querySelector('[data-testid="album-aggregate-metric"]')?.getAttribute('data-trend')).toBe('down');

  // Raise rating to 9/10 -> metric rises to 90% with upward trend
  const rate9Btn = node.querySelector(
    'button[aria-label="Calificar Nights con 9 de 10"]'
  ) as HTMLButtonElement;
  await act(async () => rate9Btn.click());

  expect(nightsRow.getAttribute('data-rating')).toBe('9');
  expect(nightsRow.getAttribute('data-trend')).toBe('up');
  expect(nightsMetric.getAttribute('data-metric-percent')).toBe('90');
  expect(node.querySelector('[data-testid="album-aggregate-metric"]')?.getAttribute('data-trend')).toBe('up');

  // Step up via '+' button -> 10/10
  const plusBtn = node.querySelector('button[aria-label="Subir calificación de Nights"]') as HTMLButtonElement;
  await act(async () => plusBtn.click());
  expect(nightsRow.getAttribute('data-rating')).toBe('10');
  expect(nightsMetric.getAttribute('data-metric-percent')).toBe('100');

  // Persisted to localStorage
  const saved = JSON.parse(localStorage.getItem(TRACK_RATINGS_STORAGE_KEY) || '{}');
  expect(saved.aKkXEaoSFlw).toBe(10);

  await act(() => root.unmount());
  node.remove();
});

import { parseSpotifyLink } from './spotifyAndAlbumAudio';

it('renders the album preview deck and imports a song via Spotify Moodm link', async () => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  (window as any).moodmElectron = {
    moodmAgent: vi.fn().mockResolvedValue({
      ok: true,
      kind: 'track',
      spotifyId: '7eqoqGkKwgOaWNNHx90uEZ',
      title: 'Nights (Spotify Moodm)',
      artist: 'Frank Ocean',
      album: 'Blonde',
      year: '2016',
      durationMs: 307000,
      coverUrl: 'https://example.org/blonde.jpg',
      previewUrl: 'https://p.scdn.co/mp3-preview/sample123',
    }),
  };

  expect(parseSpotifyLink('https://open.spotify.com/intl-es/track/7eqoqGkKwgOaWNNHx90uEZ?si=abc')?.id).toBe(
    '7eqoqGkKwgOaWNNHx90uEZ'
  );

  const node = document.createElement('div');
  document.body.append(node);
  const root = createRoot(node);

  await act(() => root.render(createElement(Music)));

  // Album Preview Deck should be visible inside the Albums inspector
  const previewDeck = node.querySelector('[data-testid="album-preview-deck"]');
  expect(previewDeck).toBeTruthy();

  // Paste Spotify track link into Moodm import input and submit
  const spInput = node.querySelector(
    'input[aria-label="Enlace de Spotify para importar canción o álbum"]'
  ) as HTMLInputElement;
  expect(spInput).toBeTruthy();
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  await act(() => {
    set.call(spInput, 'https://open.spotify.com/track/7eqoqGkKwgOaWNNHx90uEZ');
    spInput.dispatchEvent(new Event('input', { bubbles: true }));
  });

  const submitBtn = Array.from(node.querySelectorAll('button')).find(
    (b) => b.textContent === 'Importar de Spotify'
  ) as HTMLButtonElement;
  expect(submitBtn).toBeTruthy();
  await act(async () => {
    submitBtn.click();
  });

  expect(node.textContent).toContain('Canción importada desde Spotify');
  expect(mocks.play).toHaveBeenCalledWith(
    expect.objectContaining({
      title: 'Nights (Spotify Moodm)',
      artists: 'Frank Ocean',
      sourceUrl: 'https://p.scdn.co/mp3-preview/sample123',
    }),
    expect.any(Array),
    'moodm:music'
  );

  await act(() => root.unmount());
  node.remove();
});


it('restricts Canciones view strictly to the owner account', async () => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  const prevUser = mocks.user;
  mocks.user = { id: 'guest', email: 'other-user@example.com', username: 'guest' };
  const node = document.createElement('div');
  document.body.append(node);
  const root = createRoot(node);
  try {
    await act(() => root.render(createElement(Music)));
    expect(node.textContent).toContain('Sección exclusiva de estudio');
    expect(node.querySelector('.music-albums-stage')).toBeNull();
  } finally {
    mocks.user = prevUser;
    await act(() => root.unmount());
    node.remove();
  }
});
