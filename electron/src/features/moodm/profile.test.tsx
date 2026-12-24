import { afterEach, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
const mocks=vi.hoisted(()=>({connect:vi.fn(),logout:vi.fn(),user:null as null|object}));
vi.mock('./state',async(original)=>({...await original<typeof import('./state')>(),useMoodm:()=>({sessions:[],favorites:[],libraryStatus:'ready'}),useArtwork:()=>null}));
vi.mock('@/features/auth/store/authStore',()=>({useAuthStore:(select:any)=>select({user:mocks.user,logout:mocks.logout,connectAccount:mocks.connect})}));
import { Profile } from './pages';
import { loadProfileCustomization, PROFILE_STORAGE_KEY } from './ProfileCustomization';
afterEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});
it('opens account access from local mode without signing out',async()=>{
 (globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;const node=document.createElement('div');document.body.append(node);const root=createRoot(node);
 await act(async()=>root.render(createElement(MemoryRouter,{},createElement(Profile))));
 const button=Array.from(node.querySelectorAll('button')).find(b=>b.textContent==='Conectar cuenta')!;
 await act(async()=>button.click());expect(mocks.connect).toHaveBeenCalledOnce();expect(mocks.logout).not.toHaveBeenCalled();
 await act(()=>root.unmount());node.remove();
});

it('renders Cambiar cuenta directly to the left of Editar perfil and isolates new accounts from legacy customization', async () => {
  localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify({ bio: 'Owner bio', bannerData: 'data:image/png;base64,abc', location: 'CDMX' }));
  const newUserProfile = loadProfileCustomization({ id: 'fresh-account-999', username: 'nuevo', displayName: 'Nuevo' });
  expect(newUserProfile.bio).toBe('');
  expect(newUserProfile.bannerData).toBe('');
  expect(newUserProfile.location).toBe('');

  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  const node = document.createElement('div');
  document.body.append(node);
  const root = createRoot(node);
  await act(async () => root.render(createElement(MemoryRouter, {}, createElement(Profile))));
  const buttons = Array.from(node.querySelectorAll('button')).map(b => b.textContent?.trim() || '');
  const switchIdx = buttons.findIndex(t => t.includes('Cambiar cuenta'));
  const editIdx = buttons.findIndex(t => t.includes('Editar perfil'));
  expect(switchIdx).toBeGreaterThanOrEqual(0);
  expect(editIdx).toBeGreaterThan(switchIdx);
  await act(() => root.unmount());
  node.remove();
});
