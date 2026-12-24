import { expect,it,vi } from 'vitest';
import { act,createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
vi.mock('@/features/auth/store/authStore',()=>({useAuthStore:(s:any)=>s({user:null,connectAccount:vi.fn()})}));
import { Social } from './Social';
it('reports a failed search without presenting it as an empty search',async()=>{
 (globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
 (window as any).moodmElectron={moodmAccount:vi.fn().mockResolvedValue({ok:false,status:0})};
 const node=document.createElement('div');document.body.append(node);const root=createRoot(node);
 await act(async()=>root.render(createElement(MemoryRouter,{},createElement(Social))));
 await act(async()=>node.querySelector('form')!.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));
 expect(node.querySelector('[role=alert]')?.textContent).toContain('No se pudo conectar');
 expect(node.textContent).not.toContain('No encontramos perfiles');
 await act(()=>root.unmount());node.remove();
});
