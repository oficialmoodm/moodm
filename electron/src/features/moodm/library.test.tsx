import { afterEach, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
const mock=vi.hoisted(()=>({state:null as any}));
vi.mock('./state',async(original)=>({...await original<typeof import('./state')>(),useMoodm:()=>mock.state,useArtwork:()=>null}));
vi.mock('@/features/auth/store/authStore',()=>({useAuthStore:()=>null}));
import { Library } from './pages';
afterEach(()=>vi.restoreAllMocks());
it('filters favorites and sends the correct local track identifier',async()=>{
 (globalThis as any).IS_REACT_ACT_ENVIRONMENT=true; const toggleFavorite=vi.fn().mockResolvedValue(undefined); const a='A'.repeat(64),b='B'.repeat(64);
 const row=(id:string,title:string)=>({Id:id,TrackId:id,Title:title,Artist:'Artista',Album:'Álbum',ListenedMs:60000,Source:'App'});
 mock.state={sessions:[row(a,'Primera'),row(b,'Segunda')],favorites:[a],libraryStatus:'ready',toggleFavorite};
 const node=document.createElement('div');document.body.append(node);const root=createRoot(node);
 await act(async()=>root.render(createElement(MemoryRouter,{},createElement(Library))));
 const tab=Array.from(node.querySelectorAll('button')).find(button=>button.textContent==='Favoritos')!;
 await act(async()=>tab.click()); expect(node.textContent).toContain('Primera');expect(node.textContent).not.toContain('Segunda');
 const heart=node.querySelector<HTMLButtonElement>('[aria-label="Quitar de favoritos: Primera"]')!;
 await act(async()=>heart.click());expect(toggleFavorite).toHaveBeenCalledWith(a);
 await act(()=>root.unmount());node.remove();
});

it('groups reported genres without double-counting duplicates or excluded listens',async()=>{
 (globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
 const row=(id:string,genres:string[],excluded=false)=>({Id:id,TrackId:id,Title:'Canción',Artist:'Artista',Album:'Álbum',ListenedMs:60000,Source:'App',Genres:genres,Excluded:excluded});
 mock.state={sessions:[row('a',['Indie','indie']),row('b',['INDIE']),row('c',['Rock'],true)],favorites:[],libraryStatus:'ready',toggleFavorite:vi.fn()};
 const node=document.createElement('div');document.body.append(node);const root=createRoot(node);
 await act(async()=>root.render(createElement(MemoryRouter,{},createElement(Library))));
 const tab=Array.from(node.querySelectorAll('button')).find(button=>button.textContent==='Géneros')!;
 await act(async()=>tab.click());expect(node.textContent).toContain('Indie');expect(node.textContent).toContain('2 escuchas');expect(node.textContent).toContain('0 h 2 min');expect(node.textContent).not.toContain('Rock');
 await act(()=>root.unmount());node.remove();
});
