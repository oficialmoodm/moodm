import { expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MoodmProvider, useMoodm } from './state';
it('updates immediately, sends one mutation for repeated clicks and rolls back a failed save', async () => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  let reject!: (error: Error) => void;
  const pending = new Promise((_, fail) => { reject = fail; });
  const agent = vi.fn((cmd: string) => cmd.startsWith('favorite:') ? pending : Promise.resolve(cmd === 'library' ? { Sessions: [], Favorites: [] } : { Tracking: true, Playback: 'Paused', Current: null, Observed: null }));
  (window as any).moodmElectron = { moodmAgent: agent };
  function View() { const s = useMoodm(); return <button onClick={() => void s.toggleFavorite('track').catch(() => {})}>{s.favorites.includes('track') ? 'saved' : 'empty'}</button>; }
  const node = document.createElement('div'); const root = createRoot(node);
  try {
    await act(async () => root.render(createElement(MoodmProvider, null, createElement(View))));
    await act(async () => { node.querySelector('button')!.click(); node.querySelector('button')!.click(); });
    expect(node.textContent).toBe('saved');
    expect(agent.mock.calls.filter(([cmd]) => cmd === 'favorite:track')).toHaveLength(1);
    await act(async () => reject(new Error('offline')));
    expect(node.textContent).toBe('empty');
    expect(agent.mock.calls.filter(([cmd]) => cmd === 'library')).toHaveLength(1);
  } finally { await act(() => root.unmount()); delete (window as any).moodmElectron; }
});
