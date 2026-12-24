export type Locale =
  | "es"
  | "en"
  | "pt"
  | "it"
  | "fr"
  | "de"
  | "ko"
  | "ja"
  | "ru"
  | "uk";

const VALID_LOCALES = new Set<string>([
  "es",
  "en",
  "pt",
  "it",
  "fr",
  "de",
  "ko",
  "ja",
  "ru",
  "uk",
]);

export const LOCALE_STORAGE_KEY = "moodm_locale";
export const LOCALE_CHANGED_EVENT = "moodm:locale-changed";

export function isValidLocale(value: unknown): value is Locale {
  return typeof value === "string" && VALID_LOCALES.has(value);
}

export function getStoredLocale(): Locale {
  if (typeof window === "undefined" || !window.localStorage) return "es";
  const stored = window.localStorage.getItem(LOCALE_STORAGE_KEY);
  if (isValidLocale(stored)) return stored;
  // Handle legacy stored 'ua'
  if (stored === "ua") {
    storeLocale("uk");
    return "uk";
  }
  return getBrowserLocale();
}

export function storeLocale(locale: Locale): void {
  if (typeof window !== "undefined") {
    try {
      window.localStorage?.setItem(LOCALE_STORAGE_KEY, locale);
    } catch {
      // Ignore storage quota errors
    }
    try {
      if (typeof document !== "undefined" && document.documentElement) {
        document.documentElement.lang = locale;
      }
    } catch {}
    try {
      window.dispatchEvent?.(new CustomEvent(LOCALE_CHANGED_EVENT, { detail: locale }));
    } catch {}
  }
}

export function getBrowserLocale(): Locale {
  if (typeof window === "undefined") return "es";
  const langs = window.navigator?.languages ?? (window.navigator?.language ? [window.navigator.language] : []);
  for (const l of langs) {
    if (!l) continue;
    const code = l.slice(0, 2).toLowerCase();
    if (code === "ua") return "uk";
    if (isValidLocale(code)) return code;
  }
  return "es";
}
