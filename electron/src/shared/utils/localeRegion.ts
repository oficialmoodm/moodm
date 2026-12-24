const SUPPORTED_ITUNES_COUNTRIES = new Set([
  'AR', 'AU', 'BR', 'CA', 'CL', 'CO', 'CR', 'DE', 'EC', 'ES',
  'FR', 'GB', 'GT', 'IT', 'JP', 'KR', 'MX', 'NL', 'PA', 'PE',
  'PR', 'PT', 'SE', 'US', 'UY', 'VE',
]);

let cachedCountry: string | null = null;

/**
 * Resolves the user's 2-letter ISO store region dynamically from system/browser locale
 * instead of hardcoding MX for every listener worldwide.
 */
export function getItunesStoreCountry(): string {
  if (cachedCountry) return cachedCountry;
  try {
    const candidates = [
      typeof navigator !== 'undefined' ? navigator.language : '',
      ...(typeof navigator !== 'undefined' && Array.isArray(navigator.languages) ? navigator.languages : []),
      Intl.DateTimeFormat().resolvedOptions().locale,
    ];
    for (const loc of candidates) {
      if (!loc) continue;
      const match = loc.match(/[-_]([A-Za-z]{2})\b/);
      if (match) {
        const region = match[1].toUpperCase();
        if (SUPPORTED_ITUNES_COUNTRIES.has(region)) {
          cachedCountry = region;
          return region;
        }
      }
    }
  } catch {
    // Fallback below
  }
  cachedCountry = 'MX';
  return cachedCountry;
}
