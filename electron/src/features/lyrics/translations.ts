import { useEffect, useState } from 'react';

export const translationLanguages = [
  ['auto', 'Detectar idioma'],
  ['en', 'Inglés'],
  ['es', 'Español'],
  ['fr', 'Francés'],
  ['de', 'Alemán'],
  ['it', 'Italiano'],
  ['pt', 'Portugués'],
  ['ja', 'Japonés'],
  ['ko', 'Coreano'],
  ['ru', 'Ruso'],
] as const;

const memoryCache = new Map<string, string>();
const pendingJobs = new Map<string, Promise<string>>();

const keyFor = (text: string, source: string, target: string) =>
  `${source}\u001f${target}\u001f${text.trim().toLowerCase()}`;

function preference(key: string, fallback: string): string {
  try {
    const value = localStorage.getItem(key);
    return translationLanguages.some(([code]) => code === value) ? value! : fallback;
  } catch {
    return fallback;
  }
}

export function useTranslationPreferences() {
  const read = () => ({
    source: preference('moodm_translation_source', 'auto'),
    target: preference('moodm_translation_target', preference('moodm_translate_target_lang', 'es')),
    enabled: localStorage.getItem('moodm_translate_lyrics') === 'true',
  });

  const [value, setValue] = useState(() => {
    try {
      return read();
    } catch {
      return { source: 'auto', target: 'es', enabled: false };
    }
  });

  useEffect(() => {
    const update = () => {
      try {
        setValue(read());
      } catch {}
    };
    window.addEventListener('moodm:settings-changed', update);
    return () => window.removeEventListener('moodm:settings-changed', update);
  }, []);

  return value;
}

export function setTranslationLanguage(which: 'source' | 'target', language: string) {
  if (!translationLanguages.some(([code]) => code === language)) return;
  try {
    localStorage.setItem(`moodm_translation_${which}`, language);
    window.dispatchEvent(new Event('moodm:settings-changed'));
  } catch {}
}

function resolveExplicitSource(text: string, source: string, target: string): string {
  if (source && source !== 'auto') return source;
  if (/[\u3040-\u30ff]/.test(text)) return 'ja';
  if (/[\uac00-\ud7af]/.test(text)) return 'ko';
  if (/[\u4e00-\u9fff]/.test(text)) return 'zh';
  if (/[\u0400-\u04ff]/.test(text)) return 'ru';
  if (/[\u0600-\u06ff]/.test(text)) return 'ar';
  if (/[ñ¿¡]/.test(text.toLowerCase()) && target !== 'es') return 'es';
  return target === 'en' ? 'es' : 'en';
}

export async function requestLyricTranslation(text: string, source: string, target: string): Promise<string> {
  const clean = text.trim();
  if (!clean || clean === '♪') return clean;
  const effectiveSource = resolveExplicitSource(clean, source, target);
  const key = keyFor(clean, source, target);
  const found = memoryCache.get(key);
  if (found) return found;

  const existing = pendingJobs.get(key);
  if (existing) return existing;

  const job = (async () => {
    if (!window.moodmElectron?.moodmTranslate) {
      return clean;
    }
    const response = await window.moodmElectron.moodmTranslate(clean, effectiveSource, target);
    if (!response?.text) return clean;
    memoryCache.set(key, response.text);
    return response.text;
  })().finally(() => {
    pendingJobs.delete(key);
  });

  pendingJobs.set(key, job);
  return job;
}

export function useLyricTranslations(texts: string[], enabled: boolean, activeIndex = 0) {
  const { source, target } = useTranslationPreferences();
  const [, setRevision] = useState(0);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Pre-translate a window around the active line (prioritize current line + next 14 lines)
  const windowSlice = texts
    .slice(Math.max(0, activeIndex - 2), Math.min(texts.length, activeIndex + 14))
    .map(t => t.trim())
    .filter(t => t.length > 0 && t !== '♪');
  const sliceHash = JSON.stringify(windowSlice);

  useEffect(() => {
    let cancelled = false;
    if (!enabled || windowSlice.length === 0) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');

    void (async () => {
      try {
        const promises = windowSlice.map(text => requestLyricTranslation(text, source, target));
        await Promise.allSettled(promises);
        if (!cancelled) {
          setRevision(r => r + 1);
        }
      } catch (err: any) {
        if (!cancelled) setError(err?.message || 'Error al traducir');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [sliceHash, source, target, enabled]);

  return {
    get: (text: string) => (enabled ? memoryCache.get(keyFor(text, source, target)) : undefined),
    error,
    loading,
    retry: () => setRevision(r => r + 1),
    source,
    target,
  };
}
