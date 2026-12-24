import { afterEach, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { useArtwork } from './state';
function Cover({path}:{path:string}) {const url=useArtwork(path);return createElement('div',null,url || 'sin portada');}
afterEach(()=>vi.restoreAllMocks());
it('does not show artwork from a previous song when its request resolves late',async()=>{
 (globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
 let resolveOld!:(value:string)=>void,resolveNew!:(value:string)=>void;
 (window as any).moodmElectron={moodmArtwork:vi.fn((path:string)=>new Promise(resolve=>{if(path==='old') resolveOld=resolve; else resolveNew=resolve;}))};
 const node=document.createElement('div');document.body.append(node);const root=createRoot(node);
 await act(async()=>root.render(createElement(Cover,{path:'old'})));
 await act(async()=>root.render(createElement(Cover,{path:'new'})));
 await act(async()=>resolveNew('portada nueva')); expect(node.textContent).toBe('portada nueva');
 await act(async()=>resolveOld('portada anterior')); expect(node.textContent).toBe('portada nueva');
 await act(()=>root.unmount());node.remove();
});
