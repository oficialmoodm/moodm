import { afterEach, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MoodmProvider, useMoodm } from './state';
function View(){const {sessions,libraryStatus}=useMoodm();return createElement('p',null,`${libraryStatus}:${sessions.map(s=>s.Title).join(',')}`);}
afterEach(()=>{vi.useRealTimers();vi.restoreAllMocks();});
it('refreshes the library immediately after the active listening session finishes',async()=>{
 (globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;vi.useFakeTimers();
 const first={Id:'1',Title:'Primera',TrackId:'a'},second={Id:'2',Title:'Segunda',TrackId:'b'};
 const snapshots=[{Tracking:true,Playback:'Playing',Current:first},{Tracking:true,Playback:'Playing',Current:second}];let index=0;
 const agent=vi.fn(async(command:string)=>command==='status'?snapshots[Math.min(index++,1)]:{Sessions:index>1?[{...first,EndedAt:'2026-01-01'}]:[],Favorites:[]});
 (window as any).moodmElectron={moodmAgent:agent}; const node=document.createElement('div');document.body.append(node);const root=createRoot(node);
 await act(async()=>{root.render(createElement(MoodmProvider,null,createElement(View)));}); expect(node.textContent).toBe('ready:Primera');
 await act(async()=>{await vi.advanceTimersByTimeAsync(1000);});
 expect(node.textContent).toBe('ready:Segunda,Primera');expect(agent.mock.calls.filter(([cmd])=>cmd==='library')).toHaveLength(2);
 await act(()=>root.unmount());node.remove();
});

it('loads the shared database even when the media-session detector is unavailable',async()=>{
 (globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;vi.useFakeTimers();
 const session={Id:'1',Title:'Recuperada',TrackId:'a'};let reads=0;
 const agent=vi.fn(async(command:string)=>{
   if(command==='status') throw new Error('Detector sin conexión');
   reads++; return reads===1?{Sessions:[],Favorites:[]}:{Sessions:[{...session,EndedAt:'2026-01-01'}],Favorites:[]};
 });
 (window as any).moodmElectron={moodmAgent:agent};const node=document.createElement('div');document.body.append(node);const root=createRoot(node);
 await act(async()=>{root.render(createElement(MoodmProvider,null,createElement(View)));});
 expect(node.textContent).toBe('ready:');
 await act(async()=>{await vi.advanceTimersByTimeAsync(15000);});
 expect(node.textContent).toBe('ready:Recuperada');expect(agent.mock.calls.filter(([cmd])=>cmd==='library')).toHaveLength(2);
 await act(()=>root.unmount());node.remove();
});
