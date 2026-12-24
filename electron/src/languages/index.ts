export { I18nProvider, useTranslation } from "./I18nProvider";
export {
  getStoredLocale,
  storeLocale,
  getBrowserLocale,
  isValidLocale,
  LOCALE_STORAGE_KEY,
  LOCALE_CHANGED_EVENT,
  type Locale,
} from "./locale";
export {
  createTranslatorSync,
  flatten,
  formatTemplate,
  t,
  getTranslationsForAllLocales,
  type TFunction,
  type TranslationDict,
} from "./translator";
export { LOCALE_OPTIONS } from "./options";
export {
  SUPPORTED_APP_LANGUAGES,
  MOODM_UI_DICTIONARY,
  UI_PHRASE_TABLE,
  getBcp47ForLocale,
  type SupportedAppLocale,
  type LanguageMetadata,
} from "./moodmDictionary";
