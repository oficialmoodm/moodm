import { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { useLyricsAnimator, type SyncedLine } from './hooks/useLyricsAnimator';

const lines: SyncedLine[] = [
  {timeMs: 1000, text: 'first', words: [{timeMs:1000,endMs:2000,text:'first'}]},
  {timeMs: 3000, text: 'second', words: [{timeMs:3000,endMs:4000,text:'second'}]},
];
const onActive = () => {};
function Example({position}: {position:number}) {
  const {registerWordSpan,setWordData} = useLyricsAnimator({syncedLines:lines,isActuallySynced:true,isPlaying:false,positionMs:position,durationMs:10000,onActiveLineChange:onActive});
  useEffect(() => { lines.forEach((line,i)=>setWordData(i,line.words!)); },[setWordData]);
  return <>{lines.map((line,i)=><span key={i} ref={el=>registerWordSpan(i,0,1,el)}>{line.text}</span>)}</>;
}
describe('word highlighting', () => {
  it('clears future lines after seeking backwards', async () => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    let next: FrameRequestCallback = () => {};
    vi.spyOn(window,'requestAnimationFrame').mockImplementation(cb=>{next=cb;return 1;});
    vi.spyOn(window,'cancelAnimationFrame').mockImplementation(()=>{});
    const element=document.createElement('div'); document.body.append(element); const root=createRoot(element);
    try {
      await act(async()=>root.render(<Example position={4500}/>));
      await act(async()=>next(0));
      expect(element.querySelectorAll('span')[1].style.backgroundImage).toContain('100.0%');
      await act(async()=>root.render(<Example position={1500}/>));
      await act(async()=>next(0));
      expect(element.querySelectorAll('span')[1].style.backgroundImage).toContain('0.0%');
    } finally { await act(async()=>root.unmount()); element.remove(); vi.restoreAllMocks(); }
  });
});
