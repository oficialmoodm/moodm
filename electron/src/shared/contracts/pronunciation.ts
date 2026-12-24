export type PronunciationForm = { ipa: string; readable: string };
export type PronunciationPart = { word: string; ipa: string | null; readable: string | null; alternatives: PronunciationForm[] };
