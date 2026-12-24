import { useEffect, useState } from 'react';

export type LyricLineTransition = 'slide' | 'fade' | 'focus' | 'none';

export interface LyricsPersonalizationSettings {
  directFlash: boolean;
  dithering: boolean;
  grainNoise: boolean;
  depthBlur: boolean;
  lineTransition: LyricLineTransition;
  showPronunciation: boolean;
  pronunciationLang: string;
  showTranslation: boolean;
  translationLang: string;
}

const KEYS = {
  directFlash: 'moodm_lyrics_direct_flash',
  dithering: 'moodm_lyrics_dithering',
  grainNoise: 'moodm_lyrics_grain_noise',
  depthBlur: 'moodm_lyrics_depth_blur',
  lineTransition: 'moodm.line.transition',
  showPronunciation: 'moodm_show_pronunciation',
  pronunciationLang: 'moodm_pronunciation_lang',
  showTranslation: 'moodm_translate_lyrics',
  translationLang: 'moodm_translate_target_lang',
} as const;

export function getLyricsPersonalization(): LyricsPersonalizationSettings {
  try {
    const rawTransition = localStorage.getItem(KEYS.lineTransition) || 'slide';
    const lineTransition: LyricLineTransition =
      rawTransition === 'fade' || rawTransition === 'focus' || rawTransition === 'none'
        ? rawTransition
        : 'slide';
    return {
      directFlash: localStorage.getItem(KEYS.directFlash) === 'true',
      dithering: localStorage.getItem(KEYS.dithering) === 'true',
      grainNoise: localStorage.getItem(KEYS.grainNoise) === 'true',
      depthBlur: localStorage.getItem(KEYS.depthBlur) !== 'false',
      lineTransition,
      showPronunciation: localStorage.getItem(KEYS.showPronunciation) === 'true',
      pronunciationLang: localStorage.getItem(KEYS.pronunciationLang) || 'en',
      showTranslation: localStorage.getItem(KEYS.showTranslation) === 'true',
      translationLang: localStorage.getItem(KEYS.translationLang) || 'es',
    };
  } catch {
    return {
      directFlash: false,
      dithering: false,
      grainNoise: false,
      depthBlur: true,
      lineTransition: 'slide',
      showPronunciation: false,
      pronunciationLang: 'en',
      showTranslation: false,
      translationLang: 'es',
    };
  }
}

export function setLyricsPersonalization(patch: Partial<LyricsPersonalizationSettings>) {
  try {
    if (patch.directFlash !== undefined) localStorage.setItem(KEYS.directFlash, String(patch.directFlash));
    if (patch.dithering !== undefined) localStorage.setItem(KEYS.dithering, String(patch.dithering));
    if (patch.grainNoise !== undefined) localStorage.setItem(KEYS.grainNoise, String(patch.grainNoise));
    if (patch.depthBlur !== undefined) localStorage.setItem(KEYS.depthBlur, String(patch.depthBlur));
    if (patch.lineTransition !== undefined) localStorage.setItem(KEYS.lineTransition, patch.lineTransition);
    if (patch.showPronunciation !== undefined) localStorage.setItem(KEYS.showPronunciation, String(patch.showPronunciation));
    if (patch.pronunciationLang !== undefined) localStorage.setItem(KEYS.pronunciationLang, patch.pronunciationLang);
    if (patch.showTranslation !== undefined) localStorage.setItem(KEYS.showTranslation, String(patch.showTranslation));
    if (patch.translationLang !== undefined) localStorage.setItem(KEYS.translationLang, patch.translationLang);
    window.dispatchEvent(new Event('moodm:settings-changed'));
  } catch {}
}

export function useLyricsPersonalization(): [
  LyricsPersonalizationSettings,
  (patch: Partial<LyricsPersonalizationSettings>) => void,
] {
  const [settings, setSettings] = useState<LyricsPersonalizationSettings>(() => getLyricsPersonalization());

  useEffect(() => {
    const sync = () => setSettings(getLyricsPersonalization());
    window.addEventListener('moodm:settings-changed', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('moodm:settings-changed', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  return [settings, setLyricsPersonalization];
}
