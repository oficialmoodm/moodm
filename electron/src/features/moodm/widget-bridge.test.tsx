import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
const mock = vi.hoisted(()=>({ state: null as any, next:vi.fn(), previous:vi.fn(), toggle:vi.fn(), pause:vi.fn() }));
vi.mock('./state', async original => {const actual=await original<typeof import('./state')>(); return {...actual,useMoodm:()=>mock.state,useArtwork:()=> 'data:image/png;base64,TEST'};});
vi.mock('@/features/player/engine/playerEngine',()=>({playerEngine:{skipNext:mock.next,skipPrevious:mock.previous,togglePlayPause:mock.toggle,pause:mock.pause}}));
import { MoodmOverlaySync } from './MoodmOverlaySync';
import { usePlayerStore } from '@/features/player/store/playerStore';
describe('Moodm widget bridge',()=>{
  let node:HTMLDivElement,root:Root, action:(event:any)=>void,send:ReturnType<typeof vi.fn>,novaSend:ReturnType<typeof vi.fn>,agent:ReturnType<typeof vi.fn>;
  beforeEach(()=>{ (globalThis as any).IS_REACT_ACT_ENVIRONMENT=true; node=document.createElement('div');document.body.append(node);root=createRoot(node);send=vi.fn();novaSend=vi.fn();agent=vi.fn().mockResolvedValue('ok');(window as any).moodmElectron={overlayUpdateState:send,novaUpdateState:novaSend,moodmAgent:agent,onOverlayAction:(fn:any)=>{action=fn;return ()=>{};}}; });
  afterEach(async()=>{await act(()=>root.unmount());usePlayerStore.setState({currentTrack:null,status:'idle',volume:1});node.remove();vi.restoreAllMocks();});
  it('marks an engine failure as buffering and preserves the observation expiry',async()=>{
    const utc = new Date().toISOString();
    mock.state={snapshot:{Observed:{Title:'Song',Artist:'Artist',Album:'',DurationMs:10000,PositionMs:1000,Utc:utc},Current:null,Playback:'Playing'},error:'Desconectado',favorites:[],toggleFavorite:vi.fn()};
    await act(async()=>root.render(createElement(MoodmOverlaySync)));
    expect(send).toHaveBeenCalledWith(expect.objectContaining({status:'buffering',playbackValidUntilMs:Date.parse(utc)+3000}));
  });
  it('sends real session data and forwards controls to the native agent',async()=>{
    const track={TrackId:'A'.repeat(64),Title:'Prueba',Artist:'Artista',Album:'Álbum',DurationMs:180000,PositionMs:42000,Utc:new Date().toISOString(),ArtworkPath:'cover.img'};
    mock.state={snapshot:{Observed:track,Current:null,Playback:'Playing'},favorites:[track.TrackId],toggleFavorite:vi.fn()};
    await act(async()=>root.render(createElement(MoodmOverlaySync)));
    expect(send).toHaveBeenCalledWith(expect.objectContaining({status:'playing',track:expect.objectContaining({title:'Prueba',artist:'Artista'}),isLiked:true}));
    await act(async()=>action({type:'next'})); expect(agent).toHaveBeenCalledWith('media:next');
    await act(async()=>action({type:'togglePlay'})); expect(agent).toHaveBeenCalledWith('media:toggle');
  });
  it('exposes volume only for Moodm-owned audio and never changes external app volume',async()=>{
    mock.state={snapshot:null,error:null,favorites:[],toggleFavorite:vi.fn()};
    usePlayerStore.setState({currentTrack:{id:'moodm-track',title:'Nights',artists:'Frank Ocean',durationMs:120000} as any,status:'playing',volume:.8});
    await act(async()=>root.render(createElement(MoodmOverlaySync)));
    expect(send).toHaveBeenCalledWith(expect.objectContaining({volume:.8,volumeControllable:true}));
    await act(async()=>action({type:'setVolume',payload:{volume:.3}}));
    expect(usePlayerStore.getState().volume).toBe(.3);
    await act(async()=>action({type:'next'}));
    expect(mock.next).toHaveBeenCalledOnce();
    expect(agent).not.toHaveBeenCalledWith('media:next');
    await act(async()=>usePlayerStore.setState({currentTrack:null,status:'idle',volume:.3}));
    await act(async()=>action({type:'setVolume',payload:{volume:.9}}));
    expect(usePlayerStore.getState().volume).toBe(.3);
  });
  it('notifies novaUpdateState on paused and idle transitions even when isNovaOpen returns false',async()=>{
    (window as any).moodmElectron.isOverlayOpen=vi.fn().mockResolvedValue(false);
    (window as any).moodmElectron.isNovaOpen=vi.fn().mockResolvedValue(false);
    const track={TrackId:'B'.repeat(64),Title:'Track One',Artist:'Artist One',Album:'Album',DurationMs:180000,PositionMs:15000,Utc:new Date().toISOString(),ArtworkPath:'cover.img'};
    mock.state={snapshot:{Observed:track,Current:null,Playback:'Playing'},favorites:[],toggleFavorite:vi.fn()};
    await act(async()=>{
      root.render(createElement(MoodmOverlaySync));
      await Promise.resolve();
    });
    expect(novaSend).toHaveBeenCalledWith(expect.objectContaining({status:'playing'}));

    novaSend.mockClear();
    mock.state={snapshot:{Observed:track,Current:null,Playback:'Paused'},favorites:[],toggleFavorite:vi.fn()};
    await act(async()=>root.render(createElement(MoodmOverlaySync)));
    expect(novaSend).toHaveBeenCalledWith(expect.objectContaining({status:'paused'}));

    novaSend.mockClear();
    mock.state={snapshot:{Observed:null,Current:null,Playback:'Idle'},favorites:[],toggleFavorite:vi.fn()};
    await act(async()=>root.render(createElement(MoodmOverlaySync)));
    expect(novaSend).toHaveBeenCalledWith(expect.objectContaining({status:'idle',track:null}));
  });
});
