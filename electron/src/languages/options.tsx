import { Emoji } from "react-apple-emojis";
import type { SelectOption } from "@/shared/ui/Select";
import type { Locale } from "./locale";
import { SUPPORTED_APP_LANGUAGES } from "./moodmDictionary";

// Shared locale options used across auth-wall, sidebar quick-switcher, and settings
export const LOCALE_OPTIONS: SelectOption<Locale>[] = SUPPORTED_APP_LANGUAGES.map((lang) => ({
  value: lang.code,
  label: lang.nativeName,
  icon: <Emoji name={lang.flagEmojiName} width={16} />,
}));
