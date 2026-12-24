// Letras desde LRCLIB (https://lrclib.net): base pública, sin clave.
import { LyricLine, parseLrc } from "./parseLrc";

export type LyricsResult =
  | { kind: "synced"; lines: LyricLine[] }
  | { kind: "plain"; text: string }
  | { kind: "instrumental" }
  | { kind: "none" };

interface Candidate {
  duration: number;
  instrumental: boolean;
  plainLyrics: string | null;
  syncedLyrics: string | null;
}

const cache = new Map<string, LyricsResult>();

export async function fetchLyrics(
  title: string,
  artist: string,
  durationMs: number,
  signal: AbortSignal
): Promise<LyricsResult> {
  const key = `${artist}|${title}|${Math.round(durationMs / 1000)}`.toLowerCase();
  const held = cache.get(key);
  if (held) return held;

  const query = new URLSearchParams({ track_name: title, artist_name: artist });
  const response = await fetch(`https://lrclib.net/api/search?${query}`, { signal });
  if (!response.ok) throw new Error(`LRCLIB respondió ${response.status}`);
  const all = (await response.json()) as Candidate[];

  // Otra versión (en vivo, remix) suele durar distinto y quedaría desfasada.
  const distance = (c: Candidate) => (durationMs > 0 ? Math.abs(c.duration * 1000 - durationMs) : 0);
  const close = all.filter((c) => distance(c) <= 4000).sort((a, b) => distance(a) - distance(b));

  const synced = close.find((c) => c.syncedLyrics);
  const plain = close.find((c) => c.plainLyrics) ?? all.find((c) => c.plainLyrics);

  let result: LyricsResult = { kind: "none" };
  if (synced?.syncedLyrics) result = { kind: "synced", lines: parseLrc(synced.syncedLyrics, durationMs) };
  else if (close[0]?.instrumental) result = { kind: "instrumental" };
  else if (plain?.plainLyrics) result = { kind: "plain", text: plain.plainLyrics };

  cache.set(key, result);
  return result;
}
