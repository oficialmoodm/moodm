import { afterEach, expect,it,vi } from 'vitest';
import { act,createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { useLyricTranslations } from './translations';
afterEach(()=>localStorage.clear());
it('does not send lyrics before translation is enabled and discards a late result after changing language',async()=>{
 (globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
 let finish!:(v:any)=>void;const api=vi.fn().mockImplementationOnce(()=>new Promise(r=>{finish=r;})).mockResolvedValue({text:'Un jardin paisible'});(window as any).moodmElectron={moodmTranslate:api};
 const node=document.createElement('div');document.body.append(node);const root=createRoot(node);
 function View({enabled}:{enabled:boolean}){const result=useLyricTranslations(['A peaceful garden'],enabled);return createElement('p',null,result.get('A peaceful garden')||result.error);}
 await act(async()=>root.render(createElement(View,{enabled:false})));expect(api).not.toHaveBeenCalled();
 await act(async()=>root.render(createElement(View,{enabled:true})));expect(api).toHaveBeenCalledTimes(1);
 await act(async()=>{localStorage.setItem('moodm_translation_target','fr');window.dispatchEvent(new Event('moodm:settings-changed'));});
 expect(node.textContent).toBe('Un jardin paisible');
 await act(async()=>finish({text:'Un jardín tranquilo'}));expect(node.textContent).toBe('Un jardin paisible');
 await act(()=>root.unmount());node.remove();
});
