export interface LyricWord {
  startMs: number;
  endMs: number;
  text: string;
}

export interface LyricLine {
  startMs: number;
  endMs: number;
  text: string;
  words: LyricWord[];
}

const LINE_TAG = /^\s*\[(\d+):(\d{1,2}(?:[.:]\d{1,3})?)\]/;
const WORD_TAG = /<(\d+):(\d{1,2}(?:[.:]\d{1,3})?)>/g;
const OFFSET_TAG = /^\s*\[offset:\s*([+-]?\d+)\]/im;

function toMs(minutes: string, seconds: string): number {
  return Math.round((Number(minutes) * 60 + Number(seconds.replace(":", "."))) * 1000);
}

/** Lee LRC por línea y LRC "enhanced" (<mm:ss.xx> por palabra). */
export function parseLrc(raw: string, durationMs = 0): LyricLine[] {
  // En LRC un offset positivo adelanta la letra.
  const offset = Number(OFFSET_TAG.exec(raw)?.[1] ?? 0);
  const at = (ms: number) => Math.max(0, ms - offset);
  const lines: LyricLine[] = [];

  for (const row of raw.split(/\r?\n/)) {
    let rest = row;
    const starts: number[] = [];
    let tag = LINE_TAG.exec(rest);
    while (tag) {
      starts.push(at(toMs(tag[1], tag[2])));
      rest = rest.slice(tag[0].length);
      tag = LINE_TAG.exec(rest);
    }
    if (starts.length === 0) continue;

    // split con grupos: [previo, min, seg, texto, min, seg, texto, ...]
    const parts = rest.split(WORD_TAG);
    const words: LyricWord[] = [];
    for (let i = 1; i + 2 < parts.length; i += 3) {
      const startMs = at(toMs(parts[i], parts[i + 1]));
      const previous = words[words.length - 1];
      if (previous && previous.endMs === 0) previous.endMs = startMs;
      if (parts[i + 2].trim()) words.push({ startMs, endMs: 0, text: parts[i + 2] });
    }
    const text = rest.replace(WORD_TAG, "").replace(/\s+/g, " ").trim();

    for (const startMs of starts) {
      // Las marcas por palabra son absolutas: solo valen para una línea sin repetir.
      lines.push({ startMs, endMs: 0, text, words: starts.length === 1 ? words.map((w) => ({ ...w })) : [] });
    }
  }

  lines.sort((a, b) => a.startMs - b.startMs);

  lines.forEach((line, i) => {
    line.endMs = lines[i + 1]?.startMs ?? Math.max(line.startMs + 5000, durationMs);
    const last = line.words[line.words.length - 1];
    if (last && last.endMs === 0) last.endMs = Math.min(line.endMs, last.startMs + 1500);
  });

  return lines;
}
