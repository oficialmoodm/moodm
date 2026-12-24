import { afterEach,expect,it,vi } from 'vitest';
import {act,createElement} from 'react';
import {createRoot} from 'react-dom/client';
import {useLivePosition,type Snapshot} from './state';
function Time({snapshot}:{snapshot:Snapshot}){return createElement('span',null,useLivePosition(snapshot));}
afterEach(()=>{vi.useRealTimers();vi.restoreAllMocks();});
it('smoothly advances, bounds stale data and respects pauses and seeks',async()=>{
 (globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;vi.useFakeTimers();vi.setSystemTime(new Date('2026-10-17T10:00:00Z'));
 const sample={Playback:'Playing',Observed:{PositionMs:1000,DurationMs:10000,Utc:'2026-10-17T10:00:00Z'},Current:null} as unknown as Snapshot;
 const node=document.createElement('div');document.body.append(node);const root=createRoot(node);
 await act(async()=>root.render(createElement(Time,{snapshot:sample})));expect(node.textContent).toBe('1000');
 await act(async()=>vi.advanceTimersByTimeAsync(500));expect(node.textContent).toBe('1500');
 // Extrapolate at most three seconds beyond the observed position (matching state.test.ts and widget-bridge).
 await act(async()=>vi.advanceTimersByTimeAsync(4000));expect(node.textContent).toBe('4000');
 await act(async()=>vi.advanceTimersByTimeAsync(4000));expect(node.textContent).toBe('4000');
 const seek={...sample,Observed:{...sample.Observed!,PositionMs:9500,Utc:new Date().toISOString()}};
 await act(async()=>root.render(createElement(Time,{snapshot:seek})));
 await act(async()=>vi.advanceTimersByTimeAsync(1000));expect(node.textContent).toBe('10000');
 const paused={...sample,Playback:'Paused',Observed:{...sample.Observed!,PositionMs:7000}};
 await act(async()=>root.render(createElement(Time,{snapshot:paused})));await act(async()=>vi.advanceTimersByTimeAsync(500));expect(node.textContent).toBe('7000');
 await act(()=>root.unmount());node.remove();
});
