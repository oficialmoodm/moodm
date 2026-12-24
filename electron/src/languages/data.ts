import es from "./locales/es.json";
import en from "./locales/en.json";
import pt from "./locales/pt.json";
import it from "./locales/it.json";
import fr from "./locales/fr.json";
import de from "./locales/de.json";
import ko from "./locales/ko.json";
import ja from "./locales/ja.json";
import ru from "./locales/ru.json";
import uk from "./locales/uk.json";
import type { Locale } from "./locale";
import { MOODM_UI_DICTIONARY, type SupportedAppLocale } from "./moodmDictionary";

function mergeMoodmDict(
  base: Record<string, unknown>,
  locale: SupportedAppLocale,
): Record<string, unknown> {
  return {
    ...base,
    ...MOODM_UI_DICTIONARY[locale],
  };
}

export const translations: Record<Locale, Record<string, unknown>> = {
  es: mergeMoodmDict(es, "es"),
  en: mergeMoodmDict(en, "en"),
  pt: mergeMoodmDict(pt, "pt"),
  it: mergeMoodmDict(it, "it"),
  fr: mergeMoodmDict(fr, "fr"),
  de: mergeMoodmDict(de, "de"),
  ko: mergeMoodmDict(ko, "ko"),
  ja: mergeMoodmDict(ja, "ja"),
  ru: { ...ru, ...MOODM_UI_DICTIONARY.en },
  uk: { ...uk, ...MOODM_UI_DICTIONARY.en },
};
