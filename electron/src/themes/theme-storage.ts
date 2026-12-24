import {
  defaultAppearance,
  PIXEL_PALETTES,
  PIXEL_PLAYER_STYLES,
  PIXEL_SCENES,
  type AppearanceSettings,
  type PixelPalette,
  type PixelPlayerStyle,
  type PixelSceneId,
} from './theme-types';

export const APPEARANCE_STORAGE_KEY = 'moodm_appearance_settings_v1';
export const APPEARANCE_CHANGED_EVENT = 'moodm:appearance-changed';

const VALID_PALETTES = new Set<PixelPalette>(
  Object.keys(PIXEL_PALETTES) as PixelPalette[],
);
const VALID_PLAYER_STYLES = new Set<PixelPlayerStyle>(
  PIXEL_PLAYER_STYLES.map((item) => item.id),
);
const VALID_SCENES = new Set<PixelSceneId>(
  PIXEL_SCENES.map((item) => item.id),
);

export function sanitizeAppearanceSettings(
  raw: unknown,
): AppearanceSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...defaultAppearance };
  }
  const obj = raw as Record<string, unknown>;
  return {
    theme: obj.theme === 'pixel' ? 'pixel' : 'default',
    pixelPalette: VALID_PALETTES.has(obj.pixelPalette as PixelPalette)
      ? (obj.pixelPalette as PixelPalette)
      : defaultAppearance.pixelPalette,
    pixelPlayerStyle: VALID_PLAYER_STYLES.has(
      obj.pixelPlayerStyle as PixelPlayerStyle,
    )
      ? (obj.pixelPlayerStyle as PixelPlayerStyle)
      : defaultAppearance.pixelPlayerStyle,
    pixelScene: VALID_SCENES.has(obj.pixelScene as PixelSceneId)
      ? (obj.pixelScene as PixelSceneId)
      : defaultAppearance.pixelScene,
    animatedBackground:
      typeof obj.animatedBackground === 'boolean'
        ? obj.animatedBackground
        : defaultAppearance.animatedBackground,
    pixelFont:
      typeof obj.pixelFont === 'boolean'
        ? obj.pixelFont
        : defaultAppearance.pixelFont,
    pixelateCovers:
      typeof obj.pixelateCovers === 'boolean'
        ? obj.pixelateCovers
        : defaultAppearance.pixelateCovers,
    progressiveLyrics:
      typeof obj.progressiveLyrics === 'boolean'
        ? obj.progressiveLyrics
        : defaultAppearance.progressiveLyrics,
    reduceMotion:
      typeof obj.reduceMotion === 'boolean'
        ? obj.reduceMotion
        : defaultAppearance.reduceMotion,
  };
}

export function loadAppearanceSettings(): AppearanceSettings {
  if (typeof window === 'undefined') {
    return { ...defaultAppearance };
  }
  try {
    const raw = window.localStorage.getItem(APPEARANCE_STORAGE_KEY);
    if (!raw) return { ...defaultAppearance };
    return sanitizeAppearanceSettings(JSON.parse(raw));
  } catch {
    return { ...defaultAppearance };
  }
}

export function saveAppearanceSettings(settings: AppearanceSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      APPEARANCE_STORAGE_KEY,
      JSON.stringify(settings),
    );
  } catch {
    // Ignore storage quota / privacy mode failures cleanly.
  }
}

export function applyAppearanceToDocument(
  settings: AppearanceSettings,
): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.moodmTheme = settings.theme;
  root.dataset.pixelPalette = settings.pixelPalette;
  root.dataset.pixelPlayerStyle = settings.pixelPlayerStyle;
  root.dataset.pixelScene = settings.pixelScene;
  root.dataset.pixelFont = String(settings.pixelFont);
  root.dataset.pixelCovers = String(settings.pixelateCovers);
  root.dataset.pixelProgressiveLyrics = String(settings.progressiveLyrics);
  root.dataset.pixelAnimatedBg = String(settings.animatedBackground);
  root.dataset.pixelReducedMotion = String(settings.reduceMotion);
  root.classList.toggle('pixel-theme', settings.theme === 'pixel');

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<AppearanceSettings>(APPEARANCE_CHANGED_EVENT, {
        detail: settings,
      }),
    );
  }
}
