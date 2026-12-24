import { LyricsDocument, LyricLine, LyricWord, PlaybackState, LyricsSyncPosition } from "./types";

/**
 * Returns the live interpolated position in ms without polling the media provider 60fps.
 */
export function getLivePosition(playback: PlaybackState): number {
  if (playback.status !== "playing") {
    return playback.positionMs;
  }
  const elapsed = performance.now() - playback.baseClock;
  return Math.min(playback.positionMs + elapsed, playback.durationMs);
}

/**
 * Fast binary search O(log N) to find the active line index given positionMs.
 */
export function findActiveLine(lines: LyricLine[], positionMs: number): number {
  if (!lines || lines.length === 0) return -1;
  let low = 0;
  let high = lines.length - 1;
  let result = -1;

  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const line = lines[mid];
    if (line.startMs <= positionMs) {
      result = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  // Check if position has exceeded the line's endMs plus reasonable grace period
  if (result >= 0) {
    const current = lines[result];
    if (positionMs > current.endMs) {
      // If we are past the end of the line and before the next line, stay on this line until next line starts
      // or if it's the last line and past duration
      if (result === lines.length - 1 && positionMs > current.endMs + 3000) {
        return -1;
      }
    }
  }

  return result;
}

/**
 * Finds the currently active word in a line with word-sync.
 */
export function findActiveWord(words: LyricWord[], positionMs: number): number {
  if (!words || words.length === 0) return -1;
  return words.findIndex(word => positionMs >= word.startMs && positionMs < word.endMs);
}

/**
 * Calculates progressive completion of an individual word from 0.0 to 1.0.
 */
export function getWordProgress(word: LyricWord, positionMs: number): number {
  if (positionMs <= word.startMs) return 0;
  if (positionMs >= word.endMs) return 1;
  const duration = word.endMs - word.startMs;
  if (duration <= 0) return 1;
  return Math.max(0, Math.min(1, (positionMs - word.startMs) / duration));
}

/**
 * Computes opacity according to line distance from the active line:
 * 0 lines: 100%
 * ±1 line: 42%
 * ±2 lines: 26%
 * ±3 lines: 14%
 * 4+ lines: 8%
 */
export function getLineOpacity(lineIndex: number, activeLine: number): number {
  if (activeLine < 0) return 0.25;
  const distance = Math.abs(lineIndex - activeLine);
  switch (distance) {
    case 0: return 1.0;
    case 1: return 0.64;
    case 2: return 0.48;
    case 3: return 0.34;
    default: return 0.24;
  }
}

/**
 * Subtle gradual blur based on distance:
 * 0: 0px, ±1: 0px, ±2: 0.5px, ±3: 1px, 4+: 1.8px
 */
export function getLineBlur(lineIndex: number, activeLine: number): string {
  if (activeLine < 0) return "none";
  const distance = Math.abs(lineIndex - activeLine);
  if (distance <= 1) return "none";
  if (distance === 2) return "blur(0.5px)";
  if (distance === 3) return "blur(1px)";
  return "blur(1.8px)";
}

/**
 * Parses timestamp string "[mm:ss.xx]" or "[mm:ss.xxx]" into milliseconds.
 */
function parseTimestamp(ts: string): number {
  const match = ts.match(/\[?(\d{2}):(\d{2})(?:\.(\d{2,3}))?\]?/);
  if (!match) return 0;
  const minutes = parseInt(match[1], 10);
  const seconds = parseInt(match[2], 10);
  let ms = 0;
  if (match[3]) {
    ms = match[3].length === 2 ? parseInt(match[3], 10) * 10 : parseInt(match[3], 10);
  }
  return minutes * 60000 + seconds * 1000 + ms;
}

/**
 * Parses word timestamp tag "<mm:ss.xx>" into milliseconds.
 */
function parseWordTag(tag: string): number {
  const clean = tag.replace(/[<>]/g, "");
  return parseTimestamp(clean);
}

/**
 * Comprehensive LRC Parser supporting both standard line-sync and enhanced word-sync.
 */
export function parseLRC(lrcText: string, durationMs: number = 240000): LyricLine[] {
  if (!lrcText) return [];
  const lines = lrcText.split(/\r?\n/).filter(l => l.trim().length > 0);
  const rawLines: { startMs: number; rawText: string }[] = [];

  for (const line of lines) {
    // Match line timestamp like [00:21.45]
    const match = line.match(/^\[(\d{2}:\d{2}(?:\.\d{2,3})?)\](.*)$/);
    if (match) {
      const startMs = parseTimestamp(match[1]);
      const rawText = match[2].trim();
      rawLines.push({ startMs, rawText });
    }
  }

  // Sort by startMs
  rawLines.sort((a, b) => a.startMs - b.startMs);

  const parsedLines: LyricLine[] = [];

  for (let i = 0; i < rawLines.length; i++) {
    const cur = rawLines[i];
    const nextStart = i < rawLines.length - 1 ? rawLines[i + 1].startMs : durationMs;
    const endMs = Math.max(cur.startMs + 1000, nextStart);

    // Check if line contains word timestamps like: <00:21.45> I <00:21.71> thought <00:22.03>
    const wordMatches = Array.from(cur.rawText.matchAll(/<(\d{2}:\d{2}(?:\.\d{2,3})?)>\s*([^<]+)/g));

    if (wordMatches.length > 0) {
      const words: LyricWord[] = [];
      let fullText = "";

      for (let w = 0; w < wordMatches.length; w++) {
        const wStart = parseWordTag(wordMatches[w][1]);
        const wText = wordMatches[w][2].trim();
        const nextWordStart = w < wordMatches.length - 1 ? parseWordTag(wordMatches[w + 1][1]) : endMs;
        const wEnd = Math.max(wStart + 200, nextWordStart);

        words.push({ text: wText, startMs: wStart, endMs: wEnd });
        fullText += (w > 0 ? " " : "") + wText;
      }

      parsedLines.push({
        id: `line-${i}`,
        startMs: cur.startMs,
        endMs,
        text: fullText || cur.rawText,
        words
      });
    } else {
      // Standard line-sync: clean any residual metadata tags
      const cleanText = cur.rawText.replace(/<[^>]+>/g, "").trim();
      if (cleanText) {
        parsedLines.push({
          id: `line-${i}`,
          startMs: cur.startMs,
          endMs,
          text: cleanText
        });
      }
    }
  }

  return parsedLines;
}

/**
 * Fetch lyrics from LRCLIB prototype provider.
 */
export async function fetchLyricsFromLRCLIB(
  trackTitle: string,
  artistName: string,
  albumName?: string,
  durationSec?: number
): Promise<LyricsDocument | null> {
  try {
    const params = new URLSearchParams({
      track_name: trackTitle,
      artist_name: artistName,
    });
    if (albumName) params.set("album_name", albumName);
    if (durationSec && durationSec > 0) params.set("duration", Math.round(durationSec).toString());

    const res = await fetch(`https://lrclib.net/api/get?${params.toString()}`);
    if (!res.ok) return null;

    const data = await res.json() as {
      instrumental?: boolean;
      syncedLyrics?: string;
      plainLyrics?: string;
      duration?: number;
      trackName?: string;
      artistName?: string;
    };

    if (data.instrumental) {
      return {
        trackId: `${artistName}-${trackTitle}`,
        title: trackTitle,
        artist: artistName,
        durationMs: (data.duration ?? durationSec ?? 200) * 1000,
        source: "LRCLIB",
        syncType: "none",
        instrumental: true,
        lines: []
      };
    }

    if (data.syncedLyrics) {
      const durMs = (data.duration ?? durationSec ?? 240) * 1000;
      const lines = parseLRC(data.syncedLyrics, durMs);
      const hasWords = lines.some(l => l.words && l.words.length > 0);

      return {
        trackId: `${artistName}-${trackTitle}`,
        title: trackTitle,
        artist: artistName,
        album: albumName,
        durationMs: durMs,
        source: "LRCLIB",
        syncType: hasWords ? "word" : "line",
        lines
      };
    }

    if (data.plainLyrics) {
      return {
        trackId: `${artistName}-${trackTitle}`,
        title: trackTitle,
        artist: artistName,
        durationMs: (data.duration ?? durationSec ?? 240) * 1000,
        source: "LRCLIB",
        syncType: "none",
        plainText: data.plainLyrics,
        lines: data.plainLyrics.split("\n").map((text, idx) => ({
          id: `plain-${idx}`,
          startMs: 0,
          endMs: 0,
          text: text.trim()
        })).filter(l => l.text.length > 0)
      };
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Built-in Frank Ocean — Nights benchmark track with full WORD_SYNC data.
 */
export const SAMPLE_NIGHTS_LYRICS: LyricsDocument = {
  trackId: "frank-ocean-nights",
  title: "Nights",
  artist: "Frank Ocean",
  album: "Blonde",
  durationMs: 307000, // 05:07
  source: "Moodm Sync Engine",
  syncType: "word",
  lines: [
    {
      id: "l1",
      startMs: 14200,
      endMs: 18100,
      text: "Round the city, round the clock",
      words: [
        { text: "Round", startMs: 14200, endMs: 14600 },
        { text: "the", startMs: 14600, endMs: 14900 },
        { text: "city,", startMs: 14900, endMs: 15600 },
        { text: "round", startMs: 16100, endMs: 16700 },
        { text: "the", startMs: 16700, endMs: 17100 },
        { text: "clock", startMs: 17100, endMs: 18100 }
      ]
    },
    {
      id: "l2",
      startMs: 18300,
      endMs: 21200,
      text: "Everybody needs you",
      words: [
        { text: "Everybody", startMs: 18300, endMs: 19400 },
        { text: "needs", startMs: 19400, endMs: 20100 },
        { text: "you", startMs: 20100, endMs: 21200 }
      ]
    },
    {
      id: "l3",
      startMs: 21450,
      endMs: 24700,
      text: "I thought I saw you somewhere",
      words: [
        { text: "I", startMs: 21450, endMs: 21710 },
        { text: "thought", startMs: 21710, endMs: 22030 },
        { text: "I", startMs: 22030, endMs: 22210 },
        { text: "saw", startMs: 22210, endMs: 22520 },
        { text: "you", startMs: 22520, endMs: 23100 },
        { text: "somewhere", startMs: 23200, endMs: 24700 }
      ]
    },
    {
      id: "l4",
      startMs: 24900,
      endMs: 28400,
      text: "But I was only looking at myself",
      words: [
        { text: "But", startMs: 24900, endMs: 25200 },
        { text: "I", startMs: 25200, endMs: 25450 },
        { text: "was", startMs: 25450, endMs: 25800 },
        { text: "only", startMs: 25800, endMs: 26400 },
        { text: "looking", startMs: 26400, endMs: 27100 },
        { text: "at", startMs: 27100, endMs: 27400 },
        { text: "myself", startMs: 27400, endMs: 28400 }
      ]
    },
    {
      id: "l5",
      startMs: 28800,
      endMs: 33200,
      text: "And every little thing keeps pulling me back",
      words: [
        { text: "And", startMs: 28800, endMs: 29100 },
        { text: "every", startMs: 29100, endMs: 29600 },
        { text: "little", startMs: 29600, endMs: 30100 },
        { text: "thing", startMs: 30100, endMs: 30600 },
        { text: "keeps", startMs: 30600, endMs: 31200 },
        { text: "pulling", startMs: 31200, endMs: 31900 },
        { text: "me", startMs: 31900, endMs: 32300 },
        { text: "back", startMs: 32300, endMs: 33200 }
      ]
    },
    {
      id: "l6",
      startMs: 33600,
      endMs: 37800,
      text: "No sleep in my mind, just you on repeat",
      words: [
        { text: "No", startMs: 33600, endMs: 34100 },
        { text: "sleep", startMs: 34100, endMs: 34600 },
        { text: "in", startMs: 34600, endMs: 34900 },
        { text: "my", startMs: 34900, endMs: 35300 },
        { text: "mind,", startMs: 35300, endMs: 36000 },
        { text: "just", startMs: 36200, endMs: 36600 },
        { text: "you", startMs: 36600, endMs: 37100 },
        { text: "on", startMs: 37100, endMs: 37400 },
        { text: "repeat", startMs: 37400, endMs: 37800 }
      ]
    },
    {
      id: "l7",
      startMs: 38200,
      endMs: 43500,
      text: "Did you call me yet? Did you change your mind?",
      words: [
        { text: "Did", startMs: 38200, endMs: 38500 },
        { text: "you", startMs: 38500, endMs: 38800 },
        { text: "call", startMs: 38800, endMs: 39300 },
        { text: "me", startMs: 39300, endMs: 39700 },
        { text: "yet?", startMs: 39700, endMs: 40500 },
        { text: "Did", startMs: 40900, endMs: 41200 },
        { text: "you", startMs: 41200, endMs: 41500 },
        { text: "change", startMs: 41500, endMs: 42100 },
        { text: "your", startMs: 42100, endMs: 42500 },
        { text: "mind?", startMs: 42500, endMs: 43500 }
      ]
    },
    {
      id: "l8",
      startMs: 44100,
      endMs: 49200,
      text: "Every time the sunset hits the high rise",
      words: [
        { text: "Every", startMs: 44100, endMs: 44600 },
        { text: "time", startMs: 44600, endMs: 45100 },
        { text: "the", startMs: 45100, endMs: 45400 },
        { text: "sunset", startMs: 45400, endMs: 46200 },
        { text: "hits", startMs: 46200, endMs: 46700 },
        { text: "the", startMs: 46700, endMs: 47100 },
        { text: "high", startMs: 47100, endMs: 47900 },
        { text: "rise", startMs: 47900, endMs: 49200 }
      ]
    },
    {
      id: "l9",
      startMs: 49800,
      endMs: 55400,
      text: "Stay up for the night, won't let it slip away",
      words: [
        { text: "Stay", startMs: 49800, endMs: 50400 },
        { text: "up", startMs: 50400, endMs: 50800 },
        { text: "for", startMs: 50800, endMs: 51200 },
        { text: "the", startMs: 51200, endMs: 51600 },
        { text: "night,", startMs: 51600, endMs: 52400 },
        { text: "won't", startMs: 52700, endMs: 53200 },
        { text: "let", startMs: 53200, endMs: 53600 },
        { text: "it", startMs: 53600, endMs: 53900 },
        { text: "slip", startMs: 53900, endMs: 54500 },
        { text: "away", startMs: 54500, endMs: 55400 }
      ]
    }
  ]
};

export const SAMPLE_TRACKS: { title: string; artist: string; album: string; durationMs: number; palette: [string, string, string, string]; lyrics: LyricsDocument }[] = [
  {
    title: "Nights",
    artist: "Frank Ocean",
    album: "Blonde",
    durationMs: 307000,
    palette: ["#E5B842", "#2B8282", "#D45B4B", "#1C242B"],
    lyrics: SAMPLE_NIGHTS_LYRICS
  },
  {
    title: "Starboy",
    artist: "The Weeknd",
    album: "Starboy",
    durationMs: 230000,
    palette: ["#E63946", "#1D3557", "#457B9D", "#0B0C10"],
    lyrics: {
      trackId: "the-weeknd-starboy",
      title: "Starboy",
      artist: "The Weeknd",
      album: "Starboy",
      durationMs: 230000,
      source: "Moodm Sync Engine",
      syncType: "word",
      lines: [
        {
          id: "sb1",
          startMs: 12000,
          endMs: 15600,
          text: "I'm tryna put you in the worst mood, ah",
          words: [
            { text: "I'm", startMs: 12000, endMs: 12300 },
            { text: "tryna", startMs: 12300, endMs: 12800 },
            { text: "put", startMs: 12800, endMs: 13200 },
            { text: "you", startMs: 13200, endMs: 13500 },
            { text: "in", startMs: 13500, endMs: 13800 },
            { text: "the", startMs: 13800, endMs: 14100 },
            { text: "worst", startMs: 14100, endMs: 14700 },
            { text: "mood,", startMs: 14700, endMs: 15200 },
            { text: "ah", startMs: 15200, endMs: 15600 }
          ]
        },
        {
          id: "sb2",
          startMs: 16000,
          endMs: 19800,
          text: "P1 cleaner than your church shoes, ah",
          words: [
            { text: "P1", startMs: 16000, endMs: 16600 },
            { text: "cleaner", startMs: 16600, endMs: 17300 },
            { text: "than", startMs: 17300, endMs: 17600 },
            { text: "your", startMs: 17600, endMs: 18000 },
            { text: "church", startMs: 18000, endMs: 18700 },
            { text: "shoes,", startMs: 18700, endMs: 19300 },
            { text: "ah", startMs: 19300, endMs: 19800 }
          ]
        },
        {
          id: "sb3",
          startMs: 20100,
          endMs: 24200,
          text: "Milli point two just to hurt you, ah",
          words: [
            { text: "Milli", startMs: 20100, endMs: 20700 },
            { text: "point", startMs: 20700, endMs: 21200 },
            { text: "two", startMs: 21200, endMs: 21700 },
            { text: "just", startMs: 21700, endMs: 22100 },
            { text: "to", startMs: 22100, endMs: 22400 },
            { text: "hurt", startMs: 22400, endMs: 23100 },
            { text: "you,", startMs: 23100, endMs: 23700 },
            { text: "ah", startMs: 23700, endMs: 24200 }
          ]
        },
        {
          id: "sb4",
          startMs: 24600,
          endMs: 29500,
          text: "All red Lamb' just to tease you, ah",
          words: [
            { text: "All", startMs: 24600, endMs: 25100 },
            { text: "red", startMs: 25100, endMs: 25600 },
            { text: "Lamb'", startMs: 25600, endMs: 26400 },
            { text: "just", startMs: 26400, endMs: 26900 },
            { text: "to", startMs: 26900, endMs: 27300 },
            { text: "tease", startMs: 27300, endMs: 28100 },
            { text: "you,", startMs: 28100, endMs: 28800 },
            { text: "ah", startMs: 28800, endMs: 29500 }
          ]
        }
      ]
    }
  },
  {
    title: "Weightless",
    artist: "Marconi Union",
    album: "Weightless",
    durationMs: 480000,
    palette: ["#485563", "#29323C", "#5C768D", "#111417"],
    lyrics: {
      trackId: "marconi-union-weightless",
      title: "Weightless",
      artist: "Marconi Union",
      album: "Weightless",
      durationMs: 480000,
      source: "Moodm Sync Engine",
      syncType: "none",
      instrumental: true,
      lines: []
    }
  }
];
