import { parseRawLyrics, type SyncedLine } from "./engine/lyricsParser";
import { useLyricsStore, type LyricsProviderOption } from "./store/lyricsStore";

/** Adelanto exclusivo para el cambio de línea (compensa la transición visual de 340 ms). */
export const LYRICS_LINE_SWITCH_LEAD_MS = 180;
/** Adelanto para el barrido palabra por palabra (0 ms: sigue la voz real compensada por latencia). */
export const LYRICS_WORD_LEAD_MS = 0;
/** Alias retrocompatible para consumidores de línea activa. */
export const LYRICS_LEAD_MS = LYRICS_LINE_SWITCH_LEAD_MS;
export const LYRICS_NOT_FOUND_TTL_MS = 6 * 60 * 60_000;
export const LYRICS_NETWORK_TTL_MS = 2 * 60_000;
export const MAX_MEMORY_CACHE_ENTRIES = 300;

export type LyricsServiceStatus = "hit" | "not_found" | "network" | "unavailable";

export interface UnifiedLyricsEntry {
  key: string;
  status: LyricsServiceStatus;
  syncedLyrics: string | null;
  plainLyrics: string | null;
  instrumental: boolean;
  reason?: "ok" | "not_found" | "network" | "invalid" | "unavailable";
  expiresAt: number;
}

export interface FetchLyricsUnifiedParams {
  title: string;
  artist: string;
  durationMs?: number;
  trackId?: string;
  force?: boolean;
  signal?: AbortSignal;
  publishToStore?: boolean;
}

export function cleanLyricsTitle(value: string): string {
  return (value || "")
    .replace(
      /\s*[([](?:feat\.?|ft\.?|featuring|prod\.?|with|con|remaster(?:ed)?|official\s*(?:music\s*)?(?:video|audio|lyric\s*video)?|video\s*oficial|audio\s*oficial|explicit|clean|live|en\s*vivo|visualizer|bonus\s*track)[^)\]]*[)\]]/gi,
      "",
    )
    .replace(/\s+-\s+(?:remaster(?:ed)?|bonus\s*track|single(?:\s*version)?|official\s*(?:video|audio)|live|en\s*vivo)\b.*$/i, "")
    .replace(/\s+(?:feat\.?|ft\.?|featuring)\s+.*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function cleanLyricsArtist(value: string): string {
  const withoutAlbum = (value || "").split(/\s+[—–]\s+/)[0].trim();
  return withoutAlbum
    .replace(/\s*[([](?:feat\.?|ft\.?|featuring|with)[^)\]]*[)\]]/gi, "")
    .trim();
}

export function extractPrimaryLyricsArtist(value: string): string {
  const cleaned = cleanLyricsArtist(value);
  return (
    cleaned
      .split(/\s*(?:,|&|\bfeat\.?|\bft\.?|\bfeaturing\b|\bx\b|\by\b|\band\b|\/|;)\s*/i)[0]
      .trim() || cleaned
  );
}

function normalizeSegment(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Shared normalized key (`cleanTitle` + `primaryArtist`) matching Main process caching.
 */
export function makeLyricsKey(title: string, artist: string): string {
  const cleanT = cleanLyricsTitle(title) || (title || "").trim();
  const primaryA = extractPrimaryLyricsArtist(artist);
  const normT = normalizeSegment(cleanT);
  const normA = normalizeSegment(primaryA);
  return normT ? `${normT}\u001f${normA}` : "";
}

/**
 * Shared O(log n) binary search for active lyric line at `positionMs`.
 */
export function findActiveLyricIndex(
  lines: readonly Pick<SyncedLine, "timeMs">[],
  positionMs: number,
): number {
  if (!lines || lines.length === 0) return -1;
  let low = 0;
  let high = lines.length - 1;
  let best = -1;
  while (low <= high) {
    const mid = (low + high) >>> 1;
    if (lines[mid].timeMs <= positionMs) {
      best = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return best;
}

const memoryCache = new Map<string, UnifiedLyricsEntry>();
const inFlight = new Map<string, Promise<UnifiedLyricsEntry>>();
const subscribers = new Set<(key: string, entry: UnifiedLyricsEntry) => void>();
let activeTrackKey: string | null = null;
let activeTrackSequence = 0;

function setMemoryCacheEntry(key: string, entry: UnifiedLyricsEntry): void {
  const now = Date.now();
  if (memoryCache.has(key)) {
    memoryCache.delete(key);
  } else if (memoryCache.size >= MAX_MEMORY_CACHE_ENTRIES) {
    for (const [existingKey, existingEntry] of memoryCache) {
      if (now >= existingEntry.expiresAt) {
        memoryCache.delete(existingKey);
      }
    }
    while (memoryCache.size >= MAX_MEMORY_CACHE_ENTRIES) {
      const oldestKey = memoryCache.keys().next().value;
      if (!oldestKey) break;
      memoryCache.delete(oldestKey);
    }
  }
  memoryCache.set(key, entry);
}

function notifySubscribers(key: string, entry: UnifiedLyricsEntry): void {
  for (const listener of subscribers) {
    try {
      listener(key, entry);
    } catch {}
  }
}

export function subscribeLyricsService(
  listener: (key: string, entry: UnifiedLyricsEntry) => void,
): () => void {
  subscribers.add(listener);
  return () => {
    subscribers.delete(listener);
  };
}

export function setActiveLyricsTrackContext(title?: string | null, artist?: string | null): number {
  const nextKey = title ? makeLyricsKey(title, artist || "") : null;
  if (nextKey !== activeTrackKey) {
    activeTrackKey = nextKey || null;
    activeTrackSequence += 1;
  }
  return activeTrackSequence;
}

export function getCachedLyricsEntry(title: string, artist: string): UnifiedLyricsEntry | null {
  const key = makeLyricsKey(title, artist);
  if (!key) return null;
  const cached = memoryCache.get(key);
  if (!cached) return null;
  if (Date.now() >= cached.expiresAt) {
    memoryCache.delete(key);
    return null;
  }
  // LRU promotion on cache hit
  memoryCache.delete(key);
  memoryCache.set(key, cached);
  return cached;
}

export function clearLyricsServiceCacheForTests(): void {
  memoryCache.clear();
  inFlight.clear();
  subscribers.clear();
  activeTrackKey = null;
  activeTrackSequence = 0;
}

function publishEntryToStore(
  entry: UnifiedLyricsEntry,
  trackId?: string,
  durationMs?: number,
  force?: boolean,
): void {
  const store = useLyricsStore.getState();
  const effectiveTrackId = trackId || entry.key;
  if (
    !force &&
    store.currentLyricsTrackId === effectiveTrackId &&
    store.availableProviders.length > 0 &&
    store.activeProvider &&
    store.activeProvider !== "lrclib"
  ) {
    return;
  }

  const content = (entry.syncedLyrics || entry.plainLyrics || "").trim();
  if (!content) {
    if (store.currentLyricsTrackId !== effectiveTrackId || force) {
      store.setLyricsState({
        lyricsLoading: false,
        lyricsError: entry.status === "network" ? "No se pudo consultar la letra." : null,
        rawLyrics: null,
        rawFormat: null,
        braccatoLyrics: [],
        syncedLines: [],
        plainLyrics: null,
        lyricsQuality: 0,
        currentLyricsTrackId: effectiveTrackId,
        activeProvider: null,
        availableProviders: [],
      });
    }
    return;
  }

  const format = entry.syncedLyrics ? "lrc" : "plain";
  const parsed = parseRawLyrics(content, format, durationMs);
  const providerOpt: LyricsProviderOption = {
    provider: "lrclib",
    syncLevel: parsed.syncedLines.length > 0 ? "line_level" : "plain",
    quality: parsed.syncedLines.length > 0 ? 75 : 30,
    candidate: {
      provider: "lrclib",
      syncLevel: parsed.syncedLines.length > 0 ? "line_level" : "plain",
      quality: { total: parsed.syncedLines.length > 0 ? 75 : 30, textMatch: 0.9, durationMatch: 0.9 },
      lyrics: { content, format },
    } as any,
  };

  store.setLyricsState({
    lyricsLoading: false,
    lyricsError: null,
    rawLyrics: content,
    rawFormat: format,
    braccatoLyrics: parsed.braccatoLyrics,
    syncedLines: parsed.syncedLines,
    plainLyrics: parsed.plainLyrics,
    lyricsQuality: providerOpt.quality,
    currentLyricsTrackId: effectiveTrackId,
    activeProvider: "lrclib",
    availableProviders:
      store.currentLyricsTrackId === effectiveTrackId && store.availableProviders.length > 0
        ? store.availableProviders
        : [providerOpt],
  });
}

function raceAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) {
    return Promise.reject(new DOMException("Aborted", "AbortError"));
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      reject(new DOMException("Aborted", "AbortError"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (val) => {
        signal.removeEventListener("abort", onAbort);
        resolve(val);
      },
      (err) => {
        signal.removeEventListener("abort", onAbort);
        reject(err);
      },
    );
  });
}

export async function fetchLyricsUnified({
  title,
  artist,
  durationMs = 0,
  trackId,
  force = false,
  signal,
  publishToStore = false,
}: FetchLyricsUnifiedParams): Promise<UnifiedLyricsEntry> {
  const key = makeLyricsKey(title, artist);
  if (!key) {
    return {
      key: "",
      status: "not_found",
      syncedLyrics: null,
      plainLyrics: null,
      instrumental: false,
      reason: "invalid",
      expiresAt: 0,
    };
  }

  const lookup = typeof window !== "undefined" ? window.moodmElectron?.moodmLyrics : undefined;
  if (!lookup) {
    return {
      key,
      status: "unavailable",
      syncedLyrics: null,
      plainLyrics: null,
      instrumental: false,
      reason: "unavailable",
      expiresAt: 0,
    };
  }

  const safeDurationMs =
    typeof durationMs === "number" && Number.isFinite(durationMs) && durationMs > 0
      ? Math.round(durationMs)
      : 0;

  if (!force) {
    const cached = getCachedLyricsEntry(title, artist);
    if (cached) {
      if (publishToStore && !signal?.aborted && (activeTrackKey === null || activeTrackKey === key)) {
        publishEntryToStore(cached, trackId, safeDurationMs, false);
      }
      return cached;
    }

    const pending = inFlight.get(key);
    if (pending) {
      const result = await raceAbort(pending, signal);
      if (publishToStore && !signal?.aborted && (activeTrackKey === null || activeTrackKey === key)) {
        publishEntryToStore(result, trackId, safeDurationMs, false);
      }
      return result;
    }
  } else {
    memoryCache.delete(key);
  }

  const requestSeq = activeTrackSequence;
  const cleanTitleArg = cleanLyricsTitle(title) || title.trim();
  const cleanArtistArg = cleanLyricsArtist(artist);

  let task!: Promise<UnifiedLyricsEntry>;
  task = (async (): Promise<UnifiedLyricsEntry> => {
    try {
      const raw = await (force
        ? lookup(cleanTitleArg, cleanArtistArg, safeDurationMs, { force: true })
        : lookup(cleanTitleArg, cleanArtistArg, safeDurationMs));

      const hasLyrics = Boolean(
        (raw?.syncedLyrics && raw.syncedLyrics.trim()) ||
          (raw?.plainLyrics && raw.plainLyrics.trim()) ||
          raw?.instrumental,
      );

      let entry: UnifiedLyricsEntry;
      if (hasLyrics) {
        entry = {
          key,
          status: "hit",
          syncedLyrics: raw?.syncedLyrics ?? null,
          plainLyrics: raw?.plainLyrics ?? null,
          instrumental: Boolean(raw?.instrumental),
          reason: "ok",
          expiresAt: Infinity,
        };
      } else if (raw?.reason === "network") {
        entry = {
          key,
          status: "network",
          syncedLyrics: null,
          plainLyrics: null,
          instrumental: false,
          reason: "network",
          expiresAt: Date.now() + LYRICS_NETWORK_TTL_MS,
        };
      } else {
        entry = {
          key,
          status: "not_found",
          syncedLyrics: null,
          plainLyrics: null,
          instrumental: false,
          reason: raw?.reason === "invalid" ? "invalid" : "not_found",
          expiresAt: Date.now() + LYRICS_NOT_FOUND_TTL_MS,
        };
      }

      setMemoryCacheEntry(key, entry);
      notifySubscribers(key, entry);
      return entry;
    } catch {
      const entry: UnifiedLyricsEntry = {
        key,
        status: "network",
        syncedLyrics: null,
        plainLyrics: null,
        instrumental: false,
        reason: "network",
        expiresAt: Date.now() + LYRICS_NETWORK_TTL_MS,
      };
      setMemoryCacheEntry(key, entry);
      notifySubscribers(key, entry);
      return entry;
    } finally {
      if (inFlight.get(key) === task) {
        inFlight.delete(key);
      }
    }
  })();

  inFlight.set(key, task);
  const result = await raceAbort(task, signal);

  const stillCurrent =
    !signal?.aborted &&
    (activeTrackKey === null || (activeTrackKey === key && requestSeq === activeTrackSequence));
  if (publishToStore && stillCurrent) {
    publishEntryToStore(result, trackId, safeDurationMs, force);
  }
  return result;
}
