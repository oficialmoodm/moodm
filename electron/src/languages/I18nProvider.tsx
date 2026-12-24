import {
  createContext,
  useContext,
  useState,
  useCallback,
  useMemo,
  useEffect,
  type ReactNode,
} from "react";
import {
  type Locale,
  LOCALE_CHANGED_EVENT,
  LOCALE_STORAGE_KEY,
  getStoredLocale,
  isValidLocale,
  storeLocale,
} from "./locale";
import { createTranslatorSync, type TFunction } from "./translator";
import { observeDomTranslations } from "./domTranslator";

interface I18nContextValue {
  locale: Locale;
  t: TFunction;
  setLocale: (locale: Locale) => void;
  loading: boolean;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() => getStoredLocale());

  const setLocale = useCallback((newLocale: Locale) => {
    storeLocale(newLocale);
    setLocaleState(newLocale);
  }, []);

  useEffect(() => {
    if (typeof document !== "undefined" && document.documentElement) {
      document.documentElement.lang = locale;
    }
    return observeDomTranslations(locale);
  }, [locale]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onStorage = (e: StorageEvent) => {
      if (e.key === LOCALE_STORAGE_KEY && isValidLocale(e.newValue)) {
        setLocaleState(e.newValue);
      }
    };
    const onCustom = (e: Event) => {
      const next = (e as CustomEvent<Locale>).detail;
      if (isValidLocale(next)) {
        setLocaleState(next);
      }
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener(LOCALE_CHANGED_EVENT, onCustom);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(LOCALE_CHANGED_EVENT, onCustom);
    };
  }, []);

  const t: TFunction = useMemo(() => createTranslatorSync(locale), [locale]);

  const value = useMemo(
    () => ({ locale, t, setLocale, loading: false }),
    [locale, t, setLocale]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useTranslation(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    const locale: Locale = "es";
    return {
      locale,
      t: createTranslatorSync(locale),
      setLocale: storeLocale,
      loading: false,
    };
  }
  return ctx;
}
