import { afterEach, expect, it, vi } from 'vitest';
afterEach(()=>{vi.unstubAllGlobals();vi.resetModules();});
it('translates a full phrase, decodes entities and shares concurrent requests',async()=>{
 const fetcher=vi.fn().mockResolvedValue(Response.json({responseStatus:200,responseData:{translatedText:'Un bosque &amp; un río'}}));vi.stubGlobal('fetch',fetcher);
 const {translateLyric}=await import('./lyric-translation');
 expect(await Promise.all([translateLyric('A forest and a river','en','es'),translateLyric('A forest and a river','en','es')])).toEqual(['Un bosque & un río','Un bosque & un río']);
 await translateLyric('A forest and a river','en','es');expect(fetcher).toHaveBeenCalledTimes(1);
 expect(fetcher.mock.calls[0][0].searchParams.get('langpair')).toBe('en|es');
});
it('rejects invalid and oversized input before sending it',async()=>{
 const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);const {translateLyric}=await import('./lyric-translation');
 await expect(translateLyric('あ'.repeat(170),'ja','es')).rejects.toThrow();
 await expect(translateLyric('text','auto','es')).rejects.toThrow();expect(fetcher).not.toHaveBeenCalled();
});
it('never caches service error text as a translation and allows a retry',async()=>{
 const fetcher=vi.fn().mockResolvedValueOnce(Response.json({responseStatus:500,responseData:{translatedText:'SERVER ERROR'}})).mockResolvedValueOnce(Response.json({responseStatus:200,responseData:{translatedText:'Un jardín tranquilo'}}));vi.stubGlobal('fetch',fetcher);const {translateLyric}=await import('./lyric-translation');
 await expect(translateLyric('A quiet garden','en','es')).rejects.toThrow();
 expect(await translateLyric('A quiet garden','en','es')).toBe('Un jardín tranquilo');
});
it('stops network requests temporarily after quota exhaustion',async()=>{
 const fetcher=vi.fn().mockResolvedValue(Response.json({responseStatus:403,quotaFinished:true,responseData:{translatedText:'QUOTA'}}));vi.stubGlobal('fetch',fetcher);const {translateLyric}=await import('./lyric-translation');
 await expect(translateLyric('A quiet garden','en','es')).rejects.toThrow('límite');
 await expect(translateLyric('Another garden','en','es')).rejects.toThrow('límite');expect(fetcher).toHaveBeenCalledTimes(1);
});
