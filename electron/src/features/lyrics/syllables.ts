/**
 * Prosodic & Phonetic Syllable Intelligence Engine (Spanish & English).
 *
 * Replaces naive linear character-splitting across raw inter-line gaps with
 * human-cadence prosodic timing:
 *  - Phonetic syllable nuclei weight open/stressed vowels and coda consonants.
 *  - Punctuation (commas, semicolons, periods, dashes) inserts natural breath pauses
 *    instead of stretching preceding syllables across silence.
 *  - Line-only LRC lyrics bound their singing window to natural vocal cadence so a
 *    2-second lyric line before a 20-second guitar solo finishes on time instead of
 *    crawling in slow motion across the instrumental break.
 */

export interface SyllablePart {
  text: string;
  timeMs: number;
  endMs: number;
}

export interface ProsodicLineInput {
  timeMs: number;
  durationMs?: number;
  text: string;
  words?: { timeMs: number; endMs: number; text: string }[];
}

const VOWELS = "aeiouáéíóúüAEIOUÁÉÍÓÚÜyY";
const STRONG_OR_ACCENTED_VOWELS = "aáeéoóíúAÁEÉOÓÍÚ";

export function splitWordIntoSyllables(word: string): string[] {
  if (!word || word.length <= 3) return [word];

  const match = word.match(/^(\s*)([\p{L}\p{N}'’]+)(\s*[,.;:!?…"”'’—–-]*\s*)$/u);
  if (!match) return [word];

  const prefix = match[1];
  const core = match[2];
  const suffix = match[3];

  if (core.length <= 3) return [word];

  const syllables: string[] = [];
  let current = "";

  for (let i = 0; i < core.length; i++) {
    current += core[i];
    const isVowel = VOWELS.includes(core[i]);
    const nextChar = core[i + 1];
    const nextIsVowel = nextChar ? VOWELS.includes(nextChar) : false;
    const nextNextChar = core[i + 2];
    const nextNextIsVowel = nextNextChar ? VOWELS.includes(nextNextChar) : false;

    if (isVowel && nextChar && !nextIsVowel && nextNextIsVowel) {
      syllables.push(current);
      current = "";
    } else if (
      isVowel &&
      nextChar &&
      !nextIsVowel &&
      nextNextChar &&
      !nextNextIsVowel &&
      i + 3 < core.length
    ) {
      current += nextChar;
      i++;
      syllables.push(current);
      current = "";
    }
  }

  if (current) {
    if (syllables.length > 0) {
      syllables[syllables.length - 1] += current;
    } else {
      syllables.push(current);
    }
  }

  if (syllables.length <= 1) return [word];

  syllables[0] = prefix + syllables[0];
  syllables[syllables.length - 1] = syllables[syllables.length - 1] + suffix;

  return syllables;
}

function computeSyllableAcousticWeight(syl: string, index: number, total: number): number {
  const trimmed = syl.trim();
  if (!trimmed) return 0.2;

  let weight = Math.max(1, Math.min(5, trimmed.length)) * 0.75;

  for (let i = 0; i < trimmed.length; i++) {
    if (STRONG_OR_ACCENTED_VOWELS.includes(trimmed[i])) {
      weight += 0.35;
      break;
    }
  }

  // Final-syllable elongation in sung phrases
  if (index === total - 1) {
    weight *= 1.22;
  }

  return Math.max(0.5, weight);
}

function punctuationPauseAfterMs(token: string): number {
  const trimmed = token.trim();
  if (!trimmed) return 0;
  if (/[.!?…]$/.test(trimmed)) return 160;
  if (/[,;:—–-]$/.test(trimmed)) return 95;
  return 0;
}

/**
 * Distribute time across syllables within a known word duration window using
 * phonetic vowel/coda weighting and final-syllable elongation.
 */
export function buildSyllableParts(
  wordText: string,
  startTimeMs: number,
  endTimeMs: number,
): SyllablePart[] {
  const syllables = splitWordIntoSyllables(wordText);
  if (syllables.length <= 1) {
    return [{ text: wordText, timeMs: startTimeMs, endMs: Math.max(startTimeMs, endTimeMs) }];
  }

  const duration = Math.max(0, endTimeMs - startTimeMs);
  const weights = syllables.map((s, idx) =>
    computeSyllableAcousticWeight(s, idx, syllables.length),
  );
  const totalWeight = weights.reduce((acc, w) => acc + w, 0) || 1;

  let currentStart = startTimeMs;
  return syllables.map((syl, index) => {
    const isLast = index === syllables.length - 1;
    const sylDuration = isLast
      ? Math.max(0, endTimeMs - currentStart)
      : Math.round(duration * (weights[index] / totalWeight));
    const part: SyllablePart = {
      text: syl,
      timeMs: currentStart,
      endMs: currentStart + sylDuration,
    };
    currentStart += sylDuration;
    return part;
  });
}

/**
 * Builds prosodically timed syllable spans for an entire lyric line.
 *
 * - If word-level timestamps exist (`line.words`), refines each word into phonetic syllables.
 * - If only line start timestamps exist (standard LRC), estimates a realistic human singing
 *   window (bounded so long instrumental gaps don't stretch words into slow motion), attaches
 *   whitespace to words so spaces never stall the highlight, and inserts micro-pauses on commas.
 */
export function buildProsodicLineSyllables(
  line: ProsodicLineInput,
  nextLineTimeMs?: number,
): SyllablePart[] {
  if (line.words && line.words.length > 0) {
    const parts: SyllablePart[] = [];
    for (const w of line.words) {
      parts.push(...buildSyllableParts(w.text, w.timeMs, w.endMs));
    }
    return parts;
  }

  const rawText = line.text || "";
  if (!rawText.trim() || /^\s*♪+\s*$/.test(rawText)) {
    return [];
  }

  // Tokenize preserving trailing whitespace on each word so spaces don't become dead time-slots
  const wordTokens = rawText.match(/\S+\s*/g);
  if (!wordTokens || wordTokens.length === 0) {
    return [];
  }

  const rawGapMs =
    typeof nextLineTimeMs === "number" && nextLineTimeMs > line.timeMs
      ? nextLineTimeMs - line.timeMs
      : 3400;

  const explicitDurationMs =
    typeof line.durationMs === "number" && line.durationMs > 200 ? line.durationMs : 0;

  // Decompose words into syllables and measure total phonetic complexity + breath pauses
  const wordSyllables = wordTokens.map((token) => splitWordIntoSyllables(token));
  const totalSyllableCount = wordSyllables.reduce((sum, list) => sum + list.length, 0);
  const totalPauseMs = wordTokens.reduce(
    (sum, token, idx) =>
      sum + (idx < wordTokens.length - 1 ? punctuationPauseAfterMs(token) : 0),
    0,
  );

  // Natural sung cadence: ~235 ms per syllable + breath pauses, plus phrase tail sustain
  const naturalVocalDurationMs = Math.max(
    650,
    totalSyllableCount * 235 + totalPauseMs + 280,
  );

  const singingDurationMs = explicitDurationMs
    ? Math.min(rawGapMs, explicitDurationMs)
    : Math.min(
        Math.max(420, rawGapMs * 0.86),
        Math.max(900, Math.min(naturalVocalDurationMs * 1.35, 6200)),
      );

  const effectivePauseTotalMs = Math.min(singingDurationMs * 0.28, totalPauseMs);
  const pauseScale = totalPauseMs > 0 ? effectivePauseTotalMs / totalPauseMs : 0;
  const activeVocalBudgetMs = Math.max(250, singingDurationMs - effectivePauseTotalMs);

  const wordWeights = wordSyllables.map((syls, wIdx) => {
    const isLastWord = wIdx === wordSyllables.length - 1;
    const base = syls.reduce(
      (sum, s, sIdx) => sum + computeSyllableAcousticWeight(s, sIdx, syls.length),
      0,
    );
    return isLastWord ? base * 1.15 : base;
  });
  const totalWordWeight = wordWeights.reduce((sum, w) => sum + w, 0) || 1;

  const parts: SyllablePart[] = [];
  let cursorMs = line.timeMs;
  const lineEndTargetMs = line.timeMs + singingDurationMs;

  for (let wIdx = 0; wIdx < wordTokens.length; wIdx++) {
    const isLastWord = wIdx === wordTokens.length - 1;
    const wDurMs = isLastWord
      ? Math.max(80, Math.round(lineEndTargetMs - cursorMs))
      : Math.max(60, Math.round(activeVocalBudgetMs * (wordWeights[wIdx] / totalWordWeight)));

    const wordStartMs = cursorMs;
    const wordEndMs = Math.min(line.timeMs + rawGapMs, wordStartMs + wDurMs);
    parts.push(...buildSyllableParts(wordTokens[wIdx], wordStartMs, wordEndMs));

    const pauseMs =
      !isLastWord ? Math.round(punctuationPauseAfterMs(wordTokens[wIdx]) * pauseScale) : 0;
    cursorMs = Math.min(line.timeMs + rawGapMs, wordEndMs + pauseMs);
  }

  return parts;
}
