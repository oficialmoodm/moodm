import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  defaultAppearance,
  PIXEL_PALETTES,
  type AppearanceSettings,
  type MoodmTheme,
  type PixelPaletteTokens,
} from './theme-types';
import {
  APPEARANCE_STORAGE_KEY,
  applyAppearanceToDocument,
  loadAppearanceSettings,
  saveAppearanceSettings,
} from './theme-storage';
import { usePixelArtwork } from './pixel/usePixelArtwork';

export interface AppearanceContextValue {
  settings: AppearanceSettings;
  isPixelEdition: boolean;
  activePalette: PixelPaletteTokens;
  isDocumentVisible: boolean;
  setTheme: (theme: MoodmTheme) => void;
  updatePixelSettings: (
    patch: Partial<Omit<AppearanceSettings, 'theme'>>,
  ) => void;
  resetAppearance: () => void;
}

const AppearanceContext = createContext<AppearanceContextValue | null>(null);

export function MoodmAppearanceProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<AppearanceSettings>(() =>
    loadAppearanceSettings(),
  );
  usePixelArtwork(settings.theme === 'pixel' && settings.pixelateCovers);
  const [isDocumentVisible, setIsDocumentVisible] = useState<boolean>(() =>
    typeof document === 'undefined'
      ? true
      : document.visibilityState !== 'hidden',
  );

  useEffect(() => {
    applyAppearanceToDocument(settings);
    saveAppearanceSettings(settings);
  }, [settings]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onStorage = (event: StorageEvent) => {
      if (event.key === APPEARANCE_STORAGE_KEY) {
        setSettings(loadAppearanceSettings());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisibilityChange = () => {
      setIsDocumentVisible(document.visibilityState !== 'hidden');
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () =>
      document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  const setTheme = useCallback((theme: MoodmTheme) => {
    setSettings((prev) => ({ ...prev, theme }));
  }, []);

  const updatePixelSettings = useCallback(
    (patch: Partial<Omit<AppearanceSettings, 'theme'>>) => {
      setSettings((prev) => ({ ...prev, ...patch }));
    },
    [],
  );

  const resetAppearance = useCallback(() => {
    setSettings({ ...defaultAppearance });
  }, []);

  const value = useMemo<AppearanceContextValue>(
    () => ({
      settings,
      isPixelEdition: settings.theme === 'pixel',
      activePalette: PIXEL_PALETTES[settings.pixelPalette],
      isDocumentVisible,
      setTheme,
      updatePixelSettings,
      resetAppearance,
    }),
    [
      isDocumentVisible,
      resetAppearance,
      setTheme,
      settings,
      updatePixelSettings,
    ],
  );

  return (
    <AppearanceContext.Provider value={value}>
      {children}
    </AppearanceContext.Provider>
  );
}

export function useAppearance(): AppearanceContextValue {
  const ctx = useContext(AppearanceContext);
  if (!ctx) {
    return {
      settings: defaultAppearance,
      isPixelEdition: false,
      activePalette: PIXEL_PALETTES[defaultAppearance.pixelPalette],
      isDocumentVisible: true,
      setTheme: () => {},
      updatePixelSettings: () => {},
      resetAppearance: () => {},
    };
  }
  return ctx;
}
