import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { useAuthStore } from '../auth/store/authStore';
import { Replay } from './Replay';
import { buildAnnualCombinedPalette, ensureMonthlyPalette } from './replayPalettes';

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
  await act(async () => root.unmount());
  node.remove();
  useAuthStore.setState({ user: null, status: 'local' });
});

it('renders full automatic Replay with playlists, year selector and unique monthly/annual palettes', async () => {
  useAuthStore.setState({ user: { id: 'u1', email: 'el.ulices67@gmail.com' } as any, status: 'authenticated' });
  await act(async () => {
    root.render(
      <MemoryRouter>
        <Replay
          plays={[{ timestamp: new Date(2026, 2, 12).toISOString(), secondsListened: 320, trackId: 't1' }]}
          tracks={[{ id: 't1', title: 'Nights', artist: 'Frank Ocean', album: 'Blonde', duration: 307 }]}
        />
      </MemoryRouter>,
    );
  });

  expect(node.textContent).toContain('REPLAY + PLAYLISTS');
  expect(node.querySelector('select[aria-label="Año del Replay"]')).toBeTruthy();

  // Different months across years must produce strictly distinct unique palettes
  const march2025 = await ensureMonthlyPalette('u1', 2025, 2, ['c1', 'c2']);
  const march2026 = await ensureMonthlyPalette('u1', 2026, 2, ['c1', 'c2']);
  const april2026 = await ensureMonthlyPalette('u1', 2026, 3, ['c1', 'c2']);
  expect(march2025.colors).toHaveLength(5);
  expect(march2025.signature).not.toBe(march2026.signature);
  expect(march2026.signature).not.toBe(april2026.signature);

  // Annual Replay combines all 12 monthly palettes of that year
  const annual = buildAnnualCombinedPalette('u1', 2026);
  expect(annual.months).toHaveLength(12);
  expect(annual.combined12).toHaveLength(12);
});

it('renders full interactive Replay UI (without soon-video gate) for non-owner accounts', async () => {
  useAuthStore.setState({ user: { id: 'common1', email: 'visitor@example.com', username: 'visitor' } as any, status: 'authenticated' });
  await act(async () => {
    root.render(
      <MemoryRouter>
        <Replay
          plays={[{ timestamp: new Date(2026, 2, 12).toISOString(), secondsListened: 320, trackId: 't1' }]}
          tracks={[{ id: 't1', title: 'Nights', artist: 'Frank Ocean', album: 'Blonde', duration: 307 }]}
        />
      </MemoryRouter>,
    );
  });

  expect(node.querySelector('video')).toBeNull();
  expect(node.textContent).toContain('REPLAY + PLAYLISTS');
});
