import { expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
vi.mock('./state', () => ({ useArtwork: () => null, useMoodm: () => ({libraryStatus:'ready', sessions:[
  {TrackId:'a',Title:'One',Artist:'Artist — Album',Album:'Album',ListenedMs:3600000,StartedAt:'2026-11-01T12:00:00Z'},
  {TrackId:'a',Title:'One',Artist:'Artist',Album:'Album',ListenedMs:3600000,StartedAt:'2026-11-02T12:00:00Z'},
  {TrackId:'b',Title:'Hidden',Artist:'Artist',ListenedMs:999999,StartedAt:'2026-11-02',Excluded:true},
  {TrackId:'c',Title:'Other',Artist:'Another',ListenedMs:999999,StartedAt:'2026-11-02'},
]}) }));
import { ArtistHistory } from './ArtistHistory';
it('groups repeated tracks and excludes other artists and excluded sessions', async () => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  const node=document.createElement('div');const root=createRoot(node);
  try { await act(async()=>root.render(<MemoryRouter initialEntries={['/artist/Artist']}><Routes><Route path="/artist/:name" element={<ArtistHistory/>}/></Routes></MemoryRouter>));
    expect(node.querySelectorAll('.artist-song-row')).toHaveLength(1);
    expect(node.textContent).toContain('2 h 0 min');expect(node.textContent).toContain('2 sesiones');expect(node.textContent).not.toContain('Hidden');
  } finally { await act(()=>root.unmount()); }
});
