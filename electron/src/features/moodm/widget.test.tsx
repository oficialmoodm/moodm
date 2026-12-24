import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import MoodmWidget from './MoodmWidget';

describe('Moodm widget',()=>{
  let node:HTMLDivElement, root:Root, update:(value:any)=>void, action:ReturnType<typeof vi.fn>;
  beforeEach(()=>{
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
    window.matchMedia=vi.fn().mockReturnValue({matches:true,addEventListener:vi.fn(),removeEventListener:vi.fn()});
    action=vi.fn();
    (window as any).moodmElectron={getOverlayInitialState:async()=>null,onOverlayState:(fn:any)=>{update=fn;return ()=>{};},onOverlayVisibility:()=>()=>{},sendOverlayAction:action};
    node=document.createElement('div'); document.body.appendChild(node); root=createRoot(node);
  });
  afterEach(async()=>{await act(()=>root.unmount());node.remove();vi.restoreAllMocks();});
  it('shows the actual current track and sends playback actions',async()=>{
    await act(async()=>root.render(createElement(MoodmWidget)));
    await act(async()=>update({status:'playing',track:{title:'Canción de prueba',artist:'Artista'},positionMs:42000,durationMs:180000}));
    expect(node.textContent).toContain('Canción de prueba'); expect(node.textContent).toContain('0:42 / 3:00');
    const pause=node.querySelector<HTMLButtonElement>('[aria-label="Pausar"]')!;
    await act(async()=>pause.click()); expect(action).toHaveBeenCalledWith({type:'togglePlay'});
  });
  it('ignores a delayed initial state after a newer song has arrived',async()=>{
    let resolveInitial!:(value:any)=>void;
    (window as any).moodmElectron.getOverlayInitialState=()=>new Promise(resolve=>{resolveInitial=resolve;});
    await act(async()=>root.render(createElement(MoodmWidget)));
    await act(async()=>update({status:'playing',track:{title:'Canción nueva',artist:'Artista',cover:'data:image/png;base64,bmV3'},positionMs:0,durationMs:1000}));
    await act(async()=>resolveInitial({status:'paused',track:{title:'Canción anterior',artist:'Artista',cover:'data:image/png;base64,b2xk'},positionMs:0,durationMs:1000}));
    expect(node.textContent).toContain('Canción nueva');
    expect(node.textContent).not.toContain('Canción anterior');
    expect(node.querySelector('img')?.getAttribute('src')).toBe('data:image/png;base64,bmV3');
  });
  it('interpolates playback briefly, then freezes on stale data or pause',async()=>{
    vi.useFakeTimers();
    try {
      await act(async()=>root.render(createElement(MoodmWidget)));
      await act(async()=>update({status:'playing',track:{title:'Song',artist:'Artist'},positionMs:10000,durationMs:60000}));
      await act(async()=>vi.advanceTimersByTime(1500));
      expect(node.textContent).toContain('0:11 / 1:00');
      await act(async()=>vi.advanceTimersByTime(5000));
      expect(node.textContent).toContain('0:13 / 1:00');
      await act(async()=>update({status:'paused',track:{title:'Song',artist:'Artist'},positionMs:12000,durationMs:60000}));
      await act(async()=>vi.advanceTimersByTime(2000));
      expect(node.textContent).toContain('0:12 / 1:00');
    } finally { vi.useRealTimers(); }
  });
  it('does not advance a repeated stale observation',async()=>{
    vi.useFakeTimers();
    try {
      await act(async()=>root.render(createElement(MoodmWidget)));
      const stale={status:'playing',track:{title:'Song',artist:'Artist'},positionMs:13000,durationMs:60000,playbackValidUntilMs:Date.now()-1000};
      await act(async()=>update(stale));
      await act(async()=>vi.advanceTimersByTime(1000));
      await act(async()=>update(stale));
      await act(async()=>vi.advanceTimersByTime(1500));
      expect(node.textContent).toContain('0:13 / 1:00');
    } finally {vi.useRealTimers();}
  });
  it('expands and collapses with the native widget size and playback controls',async()=>{
    const resize=vi.fn();(window as any).moodmElectron.setOverlayExpanded=resize;
    await act(async()=>root.render(createElement(MoodmWidget)));
    await act(async()=>update({status:'playing',track:{title:'Nights',artist:'Frank Ocean',album:'Blonde'},positionMs:40000,durationMs:180000}));
    await act(async()=>node.querySelector<HTMLButtonElement>('[aria-label="Ampliar widget"]')!.click());
    expect(resize).toHaveBeenCalledWith(true);expect(node.textContent).toContain('Blonde');
    await act(async()=>node.querySelector<HTMLButtonElement>('[aria-label="Anterior"]')!.click());expect(action).toHaveBeenCalledWith({type:'prev'});
    await act(async()=>node.querySelector<HTMLButtonElement>('.moodm-widget-collapse')!.click());expect(resize).toHaveBeenLastCalledWith(false);
  });
  it('changes only the controllable Moodm music volume',async()=>{
    await act(async()=>root.render(createElement(MoodmWidget)));
    await act(async()=>update({status:'playing',track:{title:'Nights',artist:'Frank Ocean'},positionMs:0,durationMs:180000,volume:.72,volumeControllable:true,isLiked:false}));
    const volume=node.querySelector<HTMLInputElement>('[aria-label="Volumen de la música"]')!;
    expect(volume.disabled).toBe(false);
    await act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')?.set?.call(volume,'.35');volume.dispatchEvent(new Event('input',{bubbles:true}));});
    expect(action).toHaveBeenCalledWith({type:'setVolume',payload:{volume:.35}});
    await act(async()=>update({status:'playing',track:{title:'Externa',artist:'Otra app'},positionMs:0,durationMs:1000,volume:1,volumeControllable:false,isLiked:false}));
    expect(node.querySelector<HTMLInputElement>('[aria-label="Volumen de la música"]')!.disabled).toBe(true);
  });
  it('renders moving blur background without cover img and syllable-by-syllable appearing lyrics',async()=>{
    window.matchMedia=vi.fn().mockReturnValue({matches:false,addEventListener:vi.fn(),removeEventListener:vi.fn()});
    await act(async()=>root.render(createElement(MoodmWidget)));
    await act(async()=>update({
      status:'playing',
      track:{title:'Adventure',artist:'Coldplay',cover:'data:image/png;base64,bmV3'},
      positionMs:1200,
      durationMs:180000,
      lyricsLines:[
        {timeMs:1000,text:'Turn your magic on'},
        {timeMs:4000,text:'To me she said'},
      ],
      activeLineIndex:0,
    }));
    const bg=node.querySelector('.moodm-widget-bg');
    expect(bg).toBeTruthy();
    expect(bg?.querySelector('img')).toBeNull();
    expect(bg?.querySelector('.moodm-widget-bg-orbs')).toBeTruthy();
    const syls=node.querySelectorAll<HTMLSpanElement>('.moodm-widget-syl');
    expect(syls.length).toBeGreaterThan(3);
    expect(Array.from(syls).map(s=>s.textContent).join('')).toBe('Turn your magic on');
  });
});
