import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { clearLyricsServiceCacheForTests, makeLyricsKey } from '@/features/lyrics/lyricsService';
import { useLyricsStore } from '@/features/lyrics/store/lyricsStore';

const mocked = vi.hoisted(() => ({ current: null as any }));
vi.mock('./state', async (original) => { const actual = await original<typeof import('./state')>(); return {...actual, useMoodm: () => mocked.current, useArtwork: () => null}; });
vi.mock('@/features/auth/store/authStore', () => ({ useAuthStore: () => null }));
import { InlineLyrics } from './InlineLyrics';
import { Lyrics } from './pages';
import { useCurrentLyricPreview } from './useCurrentLyricPreview';

function PreviewProbe({ title, artist, positionMs }: { title: string; artist: string; positionMs: number }) {
  const preview = useCurrentLyricPreview({ title, artist, durationMs: 10000, positionMs });
  return createElement('div', { 'data-testid': 'lyric-preview' }, preview.line);
}

const track = (title:string) => ({ Title:title, Artist:'Artist', Album:'Album', DurationMs:10000, PositionMs:2000, Utc:new Date().toISOString(), Source:'Spotify' });
describe('lyrics follow the current track', () => {
  let node: HTMLDivElement, root:Root;
  beforeEach(() => {
    clearLyricsServiceCacheForTests();
    useLyricsStore.getState().reset();
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    Element.prototype.scrollIntoView = vi.fn();
    window.matchMedia = vi.fn().mockReturnValue({matches:true,addEventListener:vi.fn(),removeEventListener:vi.fn()});
    node=document.createElement('div');
    document.body.append(node);
    root=createRoot(node);
  });
  afterEach(async()=>{ await act(()=>root.unmount()); node.remove(); vi.restoreAllMocks(); });
  it('does not show late results for a previous song', async () => {
    let finishFirst!:(value:any)=>void; let finishSecond!:(value:any)=>void;
    const first = new Promise(resolve=>{finishFirst=resolve;}); const second = new Promise(resolve=>{finishSecond=resolve;});
    (window as any).moodmElectron = { moodmLyrics: vi.fn((name:string)=>name==='First'?first:second) };
    mocked.current={snapshot:{Observed:track('First'),Current:null,Playback:'Paused'},error:null};
    await act(async()=>root.render(createElement(MemoryRouter,{},createElement(Lyrics))));
    mocked.current={snapshot:{Observed:track('Second'),Current:null,Playback:'Paused'},error:null};
    await act(async()=>root.render(createElement(MemoryRouter,{},createElement(Lyrics))));
    await act(async()=>finishFirst({syncedLyrics:'[00:01.00]old lyrics',plainLyrics:null,instrumental:false}));
    expect(node.textContent).not.toContain('old lyrics');
    await act(async()=>finishSecond({syncedLyrics:'[00:01.00]new lyrics',plainLyrics:null,instrumental:false}));
    expect(node.textContent).toContain('new lyrics');
    expect(node.textContent).toContain('Second');
  });
  it('shows playback progress in the lyrics player', async () => {
    (window as any).moodmElectron={moodmLyrics:vi.fn().mockResolvedValue(null)};
    mocked.current={snapshot:{Observed:track('Song'),Current:null,Playback:'Paused'},error:null};
    await act(async()=>root.render(createElement(MemoryRouter,{},createElement(Lyrics))));
    const progress=node.querySelector('[role=progressbar]');
    expect(progress?.getAttribute('aria-valuenow')).toBe('20');
    expect(progress?.getAttribute('aria-valuetext')).toBe('0:02 de 0:10');
  });
  it('reports an unavailable lyrics service instead of loading indefinitely', async () => {
    (window as any).moodmElectron = {};
    mocked.current={snapshot:{Observed:track('Song'),Current:null,Playback:'Paused'},error:null};
    await act(async()=>root.render(createElement(MemoryRouter,{},createElement(Lyrics))));
    expect(node.textContent).toContain('El servicio de letras no está disponible');
    expect(node.textContent).not.toContain('Buscando letra');
  });
  it('reloads lyrics and uses the native window fullscreen control', async () => {
    let finish!:(value:any)=>void; const toggle=vi.fn().mockResolvedValue(undefined); let stateChange!:(value:any)=>void;
    (window as any).moodmElectron={moodmLyrics:vi.fn().mockResolvedValueOnce({syncedLyrics:null,plainLyrics:'Letra anterior',instrumental:false}).mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;})),isFullScreen:vi.fn().mockResolvedValue(false),onWindowStateChange:(fn:any)=>{stateChange=fn;return ()=>{};},toggleFullScreen:toggle};
    mocked.current={snapshot:{Observed:track('Song'),Current:null,Playback:'Paused'},error:null};
    await act(async()=>root.render(createElement(MemoryRouter,{},createElement(Lyrics))));
    expect(node.textContent).toContain('Letra anterior');
    const button=(text:string)=>Array.from(node.querySelectorAll('button')).find(b=>b.textContent===text)!;
    await act(async()=>button('Pantalla completa').click()); expect(toggle).toHaveBeenCalledOnce();
    await act(async()=>stateChange({isFullScreen:true})); expect(button('Salir de pantalla completa')).toBeTruthy();
    await act(async()=>button('Recargar').click()); expect(node.textContent).not.toContain('Letra anterior'); expect(node.textContent).toContain('Buscando letra');
    await act(async()=>finish({syncedLyrics:null,plainLyrics:'Letra nueva',instrumental:false}));expect(node.textContent).toContain('Letra nueva');
  });
  it('shares a single moodmLyrics IPC request across Lyrics, InlineLyrics, and useCurrentLyricPreview', async () => {
    const moodmLyrics = vi.fn().mockResolvedValue({
      syncedLyrics: '[00:01.00]Linea uno\n[00:03.00]Linea dos',
      plainLyrics: null,
      instrumental: false,
      reason: 'ok',
    });
    (window as any).moodmElectron = { moodmLyrics };
    mocked.current = { snapshot: { Observed: track('Shared Song (Official Video)'), Current: null, Playback: 'Paused' }, error: null };

    await act(async () =>
      root.render(
        createElement(
          MemoryRouter,
          {},
          createElement('div', {},
            createElement(Lyrics),
            createElement(InlineLyrics),
            createElement(PreviewProbe, { title: 'Shared Song', artist: 'Artist & Guest', positionMs: 3200 }),
          ),
        ),
      ),
    );

    expect(moodmLyrics).toHaveBeenCalledTimes(1);
    expect(node.textContent).toContain('Linea uno');
    expect(node.querySelector('[data-testid="lyric-preview"]')?.textContent).toBe('Linea dos');
  });
  it('synchronizes provider switches from useLyricsStore across Lyrics and InlineLyrics', async () => {
    const moodmLyrics = vi.fn().mockResolvedValue({
      syncedLyrics: '[00:01.00]Version LRCLIB',
      plainLyrics: null,
      instrumental: false,
      reason: 'ok',
    });
    (window as any).moodmElectron = { moodmLyrics };
    mocked.current = { snapshot: { Observed: track('Provider Song'), Current: null, Playback: 'Paused' }, error: null };

    await act(async () =>
      root.render(
        createElement(
          MemoryRouter,
          {},
          createElement('div', {},
            createElement(Lyrics),
            createElement(InlineLyrics),
          ),
        ),
      ),
    );

    expect(node.textContent).toContain('Version LRCLIB');

    const key = makeLyricsKey('Provider Song', 'Artist');
    await act(async () => {
      const prev = useLyricsStore.getState();
      prev.setLyricsState({
        currentLyricsTrackId: key,
        availableProviders: [
          ...prev.availableProviders,
          {
            provider: 'genius',
            syncLevel: 'plain',
            quality: 90,
            candidate: {
              provider: 'genius',
              syncLevel: 'plain',
              quality: { total: 90, textMatch: 0.95, durationMatch: 0.95 },
              lyrics: { content: 'Version Genius sincronizada en tienda', format: 'plain' },
            } as any,
          },
        ],
      });
      useLyricsStore.getState().selectProvider('genius');
    });

    expect(node.textContent).toContain('Version Genius sincronizada en tienda');
    expect(node.textContent).not.toContain('Version LRCLIB');
  });
});
