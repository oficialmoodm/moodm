import { parseRawLyrics } from '../engine/lyricsParser';
export interface LyricWord {
  text: string;
  start: number; // Inicio en segundos
  end: number;   // Fin en segundos
}

export interface LyricLine {
  id: string;
  time: number;       // Inicio en segundos
  endTime: number;    // Fin estimado o explícito en segundos
  text: string;
  words?: LyricWord[];
  isInstrumental?: boolean;
}

const TIME_REGEX = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;
const LINE_TIME_RE = /^\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/;
const WORD_TIME_RE = /<(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?>/g;
const OFFSET_REGEX = /\[offset:([+-]?\d+)\]/i;

function toSeconds(min: string, sec: string, ms?: string): number {
  const frac = !ms
    ? 0
    : ms.length === 3
      ? parseInt(ms, 10) / 1000
      : ms.length === 2
        ? parseInt(ms, 10) / 100
        : parseInt(ms, 10) / 10;
  return parseInt(min, 10) * 60 + parseInt(sec, 10) + frac;
}

/**
 * Parser de Enhanced LRC:
 * - Soporta marcas de inicio de verso `[mm:ss.xx]` / `[mm:ss.xxx]`
 * - Soporta ritmo palabra por palabra `<mm:ss.xx>palabra`
 * - Soporta fin explícito de verso `<mm:ss.xx>` al final de la línea
 * - Inserta esperas instrumentales en líneas vacías `[mm:ss.xx]` y silencios largos (>= minWaitGapSec)
 * - Soporta `[offset:±ms]` y múltiples timestamps por línea (coros)
 */
export function parseEnhancedLrc(raw: string, minWaitGapSec = 3.5): LyricLine[] {
  const rawLines = raw.split(/\r?\n/);
  let globalOffsetSec = 0;
  const items: Array<{ time: number; body: string }> = [];

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const offsetMatch = trimmed.match(OFFSET_REGEX);
    if (offsetMatch) {
      globalOffsetSec = Number(offsetMatch[1]) / 1000;
      continue;
    }

    const timestamps: number[] = [];
    TIME_REGEX.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = TIME_REGEX.exec(trimmed)) !== null) {
      // LRC spec: positive [offset:+ms] shifts lyrics EARLIER (subtracts from line timestamps)
      timestamps.push(Math.max(0, toSeconds(m[1], m[2], m[3]) - globalOffsetSec));
    }

    if (timestamps.length === 0) {
      const single = trimmed.match(LINE_TIME_RE);
      if (!single) continue;
      timestamps.push(Math.max(0, toSeconds(single[1], single[2], single[3]) - globalOffsetSec));
    }

    const body = trimmed.replace(TIME_REGEX, '').trim();
    for (const time of timestamps) {
      items.push({ time, body });
    }
  }

  items.sort((a, b) => a.time - b.time);
  const result: LyricLine[] = [];

  // Espera inicial (intro)
  if (items.length > 0 && items[0].time >= minWaitGapSec && items[0].body.length > 0) {
    result.push({
      id: 'wait-intro',
      time: 0,
      endTime: items[0].time,
      text: '',
      isInstrumental: true,
    });
  }

  for (let i = 0; i < items.length; i++) {
    const cur = items[i];
    const nextTime = items[i + 1]?.time ?? cur.time + 5;

    // Línea vacía explícita = espera instrumental
    if (!cur.body) {
      if (nextTime - cur.time >= 1.2) {
        result.push({
          id: `wait-${i}`,
          time: cur.time,
          endTime: nextTime,
          text: '',
          isInstrumental: true,
        });
      }
      continue;
    }

    // Extraer marcas palabra por palabra <mm:ss.xx>
    WORD_TIME_RE.lastIndex = 0;
    const wordMatches = [...cur.body.matchAll(WORD_TIME_RE)];
    let words: LyricWord[] | undefined;
    let explicitEnd = nextTime;
    let hasExplicitEnd = false;

    if (wordMatches.length > 0) {
      words = [];
      for (let w = 0; w < wordMatches.length; w++) {
        const wm = wordMatches[w];
        const start = Math.max(0, toSeconds(wm[1], wm[2], wm[3]) - globalOffsetSec);
        const textStartIdx = (wm.index ?? 0) + wm[0].length;
        const textEndIdx = wordMatches[w + 1]?.index ?? cur.body.length;
        const chunk = cur.body.slice(textStartIdx, textEndIdx);

        // Si la última etiqueta no tiene texto después, es la marca de fin explícito del verso
        if (w === wordMatches.length - 1 && !chunk.trim()) {
          explicitEnd = start;
          hasExplicitEnd = true;
          break;
        }

        const nextWordMatch = wordMatches[w + 1];
        const end = nextWordMatch
          ? Math.max(start + 0.08, toSeconds(nextWordMatch[1], nextWordMatch[2], nextWordMatch[3]) - globalOffsetSec)
          : Math.max(start + 0.2, nextTime);

        words.push({ text: chunk, start, end });
      }
    }

    const cleanText = cur.body.replace(WORD_TIME_RE, '').trim();
    const lineEnd = hasExplicitEnd
      ? Math.max(cur.time + 0.25, Math.min(explicitEnd, nextTime))
      : items[i + 1] && nextTime - cur.time >= minWaitGapSec
        ? Math.max(cur.time + 0.6, Math.min(nextTime - 1.5, cur.time + 4.2))
        : Math.max(cur.time + 0.45, nextTime);

    result.push({
      id: `line-${i}`,
      time: cur.time,
      endTime: lineEnd,
      text: cleanText,
      words: words && words.length > 0 ? words : undefined,
    });

    // Si entre el fin del verso y el inicio del siguiente hay un silencio largo, inserta espera
    const gapAfter = nextTime - lineEnd;
    if (items[i + 1] && (hasExplicitEnd ? gapAfter >= minWaitGapSec : nextTime - cur.time >= minWaitGapSec)) {
      result.push({
        id: `wait-gap-${i}`,
        time: lineEnd,
        endTime: nextTime,
        text: '',
        isInstrumental: true,
      });
    }
  }

  return result;
}

/**
 * Alias retrocompatible para parsear archivos `.lrc` estándar y Enhanced LRC.
 */
export function parseLrc(rawLrc: string, instrumentalGapSec = 7): LyricLine[] {
  const hasWordTags = WORD_TIME_RE.test(rawLrc);
  WORD_TIME_RE.lastIndex = 0;
  return parseEnhancedLrc(rawLrc, hasWordTags ? 3.5 : instrumentalGapSec);
}

/**
 * Convierte las líneas sincronizadas internas de Moodm (timeMs + words opcionales)
 * al formato Apple Music LyricLine, preservando tiempos palabra por palabra y pausas instrumentales.
 */
export function syncedLinesToAppleLines(
  syncedLines: ReadonlyArray<{
    timeMs: number;
    endTimeMs?: number;
    text: string;
    words?: ReadonlyArray<{ text: string; startTimeMs?: number; endTimeMs?: number; timeMs?: number }>;
  }>,
  durationSec?: number,
  instrumentalGapSec = 6,
): LyricLine[] {
  if (!syncedLines.length) return [];

  const result: LyricLine[] = [];
  let seq = 0;

  const firstSec = Math.max(0, syncedLines[0].timeMs / 1000);
  if (firstSec >= instrumentalGapSec && syncedLines[0].text.trim().length > 0) {
    result.push({
      id: `sync-inst-${seq++}`,
      time: 0,
      endTime: firstSec,
      text: '',
      isInstrumental: true,
    });
  }

  for (let i = 0; i < syncedLines.length; i++) {
    const cur = syncedLines[i];
    const next = syncedLines[i + 1];
    const startSec = Math.max(0, cur.timeMs / 1000);
    const trimmed = (cur.text || '').trim();
    const rawNextSec = next
      ? Math.max(startSec + 0.4, next.timeMs / 1000)
      : cur.endTimeMs
        ? Math.max(startSec + 0.4, cur.endTimeMs / 1000)
        : durationSec && durationSec > startSec
          ? Math.min(durationSec, startSec + 5.5)
          : startSec + 4.5;

    if (!trimmed) {
      if (rawNextSec - startSec >= 2.0) {
        result.push({
          id: `sync-inst-${seq++}`,
          time: startSec,
          endTime: rawNextSec,
          text: '',
          isInstrumental: true,
        });
      }
      continue;
    }

    // Mapear palabras si el proveedor (Apple/TTML/Musixmatch/Enhanced LRC) las incluye
    let mappedWords: LyricWord[] | undefined;
    if (cur.words && cur.words.length > 0) {
      mappedWords = cur.words.map((w, wi) => {
        const wStartMs = w.startTimeMs ?? w.timeMs ?? cur.timeMs;
        const nextW = cur.words?.[wi + 1];
        const wEndMs = w.endTimeMs ?? nextW?.startTimeMs ?? nextW?.timeMs ?? (rawNextSec * 1000);
        const start = Math.max(0, wStartMs / 1000);
        const end = Math.max(start + 0.08, wEndMs / 1000);
        const needsSpace = wi < cur.words!.length - 1 && !/\s$/.test(w.text);
        return { text: needsSpace ? `${w.text} ` : w.text, start, end };
      });
    }

    const gap = rawNextSec - startSec;
    if (next && gap >= instrumentalGapSec) {
      const explicitEnd = cur.endTimeMs
        ? cur.endTimeMs / 1000
        : mappedWords?.length
          ? mappedWords[mappedWords.length - 1].end
          : startSec + 4.2;
      const vocalEnd = Math.max(startSec + 0.6, Math.min(rawNextSec - 1.5, explicitEnd));
      result.push({
        id: `sync-line-${seq++}`,
        time: startSec,
        endTime: vocalEnd,
        text: trimmed,
        words: mappedWords,
      });
      result.push({
        id: `sync-inst-${seq++}`,
        time: vocalEnd,
        endTime: rawNextSec,
        text: '',
        isInstrumental: true,
      });
    } else {
      const explicitEnd =
        cur.endTimeMs && cur.endTimeMs / 1000 > startSec + 0.35
          ? Math.min(rawNextSec, cur.endTimeMs / 1000)
          : rawNextSec;
      result.push({
        id: `sync-line-${seq++}`,
        time: startSec,
        endTime: Math.max(startSec + 0.45, explicitEnd),
        text: trimmed,
        words: mappedWords,
      });
    }
  }

  return result;
}

/** Carga y parsea un archivo .lrc / Enhanced LRC local seleccionado por el usuario. */
export async function loadLrcFromFile(file: File, instrumentalGapSec = 3.5): Promise<LyricLine[]> {
  const text = await file.text();
  if (text.trim().startsWith('<')) return parseTtml(text, instrumentalGapSec);
  return parseEnhancedLrc(text, instrumentalGapSec);
}

/** Consulta letras sincronizadas desde la API pública de lrclib.net. */
export async function fetchSyncedLyrics(
  artist: string,
  title: string,
  durationSec?: number,
): Promise<LyricLine[]> {
  const params = new URLSearchParams({
    artist_name: artist.trim(),
    track_name: title.trim(),
  });
  if (durationSec && Number.isFinite(durationSec) && durationSec > 0) {
    params.set('duration', String(Math.round(durationSec)));
  }

  const res = await fetch(`https://lrclib.net/api/get?${params.toString()}`);
  if (!res.ok) return [];
  const data = (await res.json()) as { syncedLyrics?: string | null };
  if (!data?.syncedLyrics) return [];
  return parseLrc(data.syncedLyrics);
}

/** TTML (Apple): usa @braccato/parsers y conserva el fin de cada palabra. */
function parseTtml(raw: string, instrumentalGapSec: number): LyricLine[] {
  const lines = parseRawLyrics(raw, 'ttml').syncedLines.map((line) => {
    const words: { text: string; timeMs: number; endTimeMs: number }[] = [];
    for (const w of line.words ?? []) {
      if (w.text.trim()) words.push({ text: w.text, timeMs: w.timeMs, endTimeMs: w.endMs });
      else if (words.length) words[words.length - 1].text += w.text;
    }
    return {
      timeMs: line.timeMs,
      endTimeMs: line.durationMs ? line.timeMs + line.durationMs : undefined,
      text: line.text,
      words: words.length ? words : undefined,
    };
  });
  return syncedLinesToAppleLines(lines, undefined, instrumentalGapSec);
}
