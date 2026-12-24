import { it, expect, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';

const mocks = vi.hoisted(() => ({
  user: { id: 'first', email: 'el.ulices67@gmail.com' } as any,
  play: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/features/auth/store/authStore', () => ({
  useAuthStore: (selector: any) => selector({ user: mocks.user }),
}));
vi.mock('@/features/player/store/playerStore', () => ({
  usePlayerStore: (selector: any) =>
    selector({ currentTrack: { id: 'song', title: 'Song', artists: 'Artist', durationMs: 120000, playCount: 0 } }),
}));
vi.mock('@/features/player/engine/playerEngine', () => ({
  playerEngine: { playTrack: mocks.play },
}));

import { Collections } from './Collections';

it('persists a playlist, plays its queue, and isolates accounts while unlocking Collections for all users', async () => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  localStorage.setItem('moodm:collections:v1:first', JSON.stringify([{ id: 'p', name: 'My list', tracks: [] }]));
  const node = document.createElement('div');
  const root = createRoot(node);
  const render = () =>
    root.render(
      <MemoryRouter>
        <Collections />
      </MemoryRouter>,
    );
  try {
    await act(render);
    await act(() =>
      Array.from(node.querySelectorAll('button'))
        .find((b) => b.textContent?.includes('Añadir canción'))!
        .click(),
    );
    expect(JSON.parse(localStorage.getItem('moodm:collections:v1:first')!)[0].tracks[0].id).toBe('song');
    await act(() =>
      Array.from(node.querySelectorAll('button'))
        .find((b) => b.textContent === 'Reproducir ▶')!
        .click(),
    );
    expect(mocks.play).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'song' }),
      [expect.objectContaining({ id: 'song' })],
      'moodm:playlist:p',
    );
    mocks.user = { id: 'second', email: 'el.u.lices62@gmail.com' };
    await act(render);
    expect(node.textContent).not.toContain('My list');
    mocks.user = { id: 'common', email: 'guest@example.com', username: 'guest' };
    await act(render);
    expect(node.querySelector('video')).toBeNull();
    expect(node.querySelectorAll('button').length).toBeGreaterThan(0);
    mocks.user = { id: 'first', email: 'el.ulices67@gmail.com' };
    await act(render);
    expect(node.textContent).toContain('Song');
  } finally {
    await act(() => root.unmount());
    localStorage.clear();
  }
});
