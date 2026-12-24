import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
const mocked=vi.hoisted(()=>({ state: null as any }));
vi.mock('./state', async (original)=>({...await original<typeof import('./state')>(),useMoodm:()=>mocked.state,useArtwork:()=>null}));
vi.mock('@/features/auth/store/authStore',()=>({useAuthStore:()=>null}));
import { History, resolveMonotonicListeningMs } from './pages';
let node:HTMLDivElement,root:Root;
beforeEach(()=>{(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;node=document.createElement('div');document.body.append(node);root=createRoot(node);});
afterEach(async()=>{await act(()=>root.unmount());node.remove();});
it('keeps excluded listens visible and asks before excluding a completed session',async()=>{
 const excludeSession=vi.fn().mockResolvedValue(undefined);
 mocked.state={sessions:[{Id:'a'.repeat(32),Title:'Primera',Artist:'Alguien',Album:'Disco',Source:'Spotify',StartedAt:new Date().toISOString(),ListenedMs:2000},{Id:'b'.repeat(32),Title:'Anterior',Artist:'Otro',Album:'',Source:'',StartedAt:new Date().toISOString(),ListenedMs:3000,Excluded:true}],snapshot:{Current:null},libraryStatus:'ready',excludeSession};
 await act(async()=>root.render(createElement(MemoryRouter,{},createElement(History))));
 expect(node.textContent).toContain('Anterior'); expect(node.textContent).toContain('Excluida de estadísticas');
 const button=(label:string)=>Array.from(node.querySelectorAll('button')).find(b=>b.textContent===label)!;
 await act(async()=>button('Excluir').click()); expect(excludeSession).not.toHaveBeenCalled();
 await act(async()=>button('Confirmar exclusión').click()); expect(excludeSession).toHaveBeenCalledWith('a'.repeat(32));
});

it('exports history through the local agent and shows the resulting file',async()=>{
 const agent=vi.fn().mockResolvedValue('C:\\Moodm\\historial.csv'); (window as any).moodmElectron={moodmAgent:agent};
 mocked.state={sessions:[],snapshot:{Current:null},libraryStatus:'ready',excludeSession:vi.fn()};
 await act(async()=>root.render(createElement(MemoryRouter,{},createElement(History))));
 const button=Array.from(node.querySelectorAll('button')).find(b=>b.textContent==='Exportar historial CSV')!;
 await act(async()=>button.click());
 expect(agent).toHaveBeenCalledWith('export');expect(node.textContent).toContain('historial.csv');
});

it('locks monotonic listening counter at 70h baseline and only increases with new listens', () => {
  localStorage.clear();
  const preAnchorSessions = [
    { Id: '1', Title: 'A', Artist: 'B', Album: 'C', Source: 'Spotify', StartedAt: '2026-11-10T12:00:00.000Z', ListenedMs: 55 * 3_600_000 },
  ];
  const baseMs = resolveMonotonicListeningMs(preAnchorSessions as any);
  expect(baseMs).toBe(70 * 3_600_000);

  const withNewSession = [
    ...preAnchorSessions,
    { Id: '2', Title: 'D', Artist: 'E', Album: 'F', Source: 'Spotify', StartedAt: '2026-11-17T01:00:00.000Z', ListenedMs: 2 * 3_600_000 },
  ];
  const grownMs = resolveMonotonicListeningMs(withNewSession as any);
  expect(grownMs).toBe(72 * 3_600_000);

  const afterWindowRoll = resolveMonotonicListeningMs(preAnchorSessions as any);
  expect(afterWindowRoll).toBe(72 * 3_600_000);
});
