import { moodmDb } from "@/shared/storage/moodmDb";
import {
  audioCache,
  DEFAULT_AUDIO_CACHE_LIMIT_BYTES,
  MIN_AUDIO_CACHE_LIMIT_BYTES,
} from "@/shared/storage/audioCache";
import { queryCache } from "@/shared/cache/queryCache";
import { lyricsCache } from "@/features/lyrics";
import { clearCoverRegistry } from "@/features/covers";
import { clearArtworkMemoryCache } from "@/features/moodm/state";
import { clearPublicArtworkCache } from "@/features/moodm/publicArtwork";
import { useSearchHistoryStore } from "@/features/search/store/searchHistoryStore";
import { debouncedStorage } from "@/shared/utils/storage";

export { DEFAULT_AUDIO_CACHE_LIMIT_BYTES, MIN_AUDIO_CACHE_LIMIT_BYTES };

export function getAudioCacheLimitBytes(): number {
  return audioCache.getLimitBytes();
}

export async function setAudioCacheLimitBytes(bytes: number): Promise<void> {
  await audioCache.setLimitBytes(bytes);
}

const PRESERVED_STORAGE_KEYS = new Set([
  "moodm_access_token",
  "moodm_refresh_token",
  "moodm_auth_session",
  "moodm_locale",
  "theme",
]);

export type StorageCategoryId = "covers" | "audio" | "lyrics" | "metadata";

export interface StorageCategoryItem {
  id: StorageCategoryId;
  labelKey: string;
  bytes: number;
  count?: number;
  color: string;
}

export interface StorageAnalytics {
  categories: StorageCategoryItem[];
  totalBytes: number;
  audioCacheLimitBytes?: number;
  deviceQuotaBytes?: number;
  deviceUsageBytes?: number;
  deviceUsagePercent?: number;
  cachePath?: string;
}

/**
 * Clears cached network responses and cover image caches stored in CacheStorage and localStorage.
 */
export async function clearMediaAndCoverCache(): Promise<void> {
  clearCoverRegistry();
  clearArtworkMemoryCache();
  clearPublicArtworkCache();
  invalidateCachedStorageAnalytics();
  if (typeof window !== "undefined" && "caches" in window) {
    try {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((key) => window.caches.delete(key)));
    } catch {
      // Best-effort cache cleanup
    }
  }

  if (typeof window !== "undefined" && window.localStorage) {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (
        key &&
        (key.startsWith("moodm:playlist-covers") ||
          key.startsWith("moodm:cover:") ||
          key.startsWith("moodm:cache:"))
      ) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      localStorage.removeItem(key);
    }
  }
}

/**
 * Clears search query caches and cached catalog lookups.
 */
export async function clearSearchAndQueryCache(): Promise<void> {
  queryCache.clear();
  try {
    useSearchHistoryStore.getState().clearHistory();
    debouncedStorage.removeItem("moodm_search_history");
    debouncedStorage.flush();
  } catch {
    // Best-effort in non-store environments
  }

  if (typeof window !== "undefined" && window.localStorage) {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (
        key &&
        (key.startsWith("moodm:search:") ||
          key.startsWith("moodm:query:") ||
          key.startsWith("moodm_search_") ||
          key.startsWith("search-cache") ||
          key === "moodm_search_history")
      ) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      localStorage.removeItem(key);
    }
  }
}

/**
 * Clears temporary application cache while preserving auth and user settings.
 */
export async function clearApplicationCacheSafely(): Promise<void> {
  clearCoverRegistry();
  try {
    useSearchHistoryStore.getState().clearHistory();
    debouncedStorage.removeItem("moodm_search_history");
    debouncedStorage.flush();
  } catch {}

  await Promise.all([
    clearMediaAndCoverCache(),
    clearSearchAndQueryCache(),
  ]);

  if (typeof window !== "undefined" && window.localStorage) {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && !PRESERVED_STORAGE_KEYS.has(key)) {
        if (
          key.startsWith("moodm:") ||
          key.startsWith("lyrics-storage") ||
          key === "player-temp"
        ) {
          keysToRemove.push(key);
        }
      }
    }
    for (const key of keysToRemove) {
      localStorage.removeItem(key);
    }
  }
}

// calculates approximate byte size of cover cache in serviceworker
async function getCoverCacheBytes(): Promise<{ bytes: number; count: number }> {
  if (typeof window === "undefined" || !("caches" in window)) {
    return { bytes: 0, count: 0 };
  }
  try {
    const hasCovers = await window.caches.has("moodm-covers-v2");
    if (!hasCovers) return { bytes: 0, count: 0 };
    const cache = await window.caches.open("moodm-covers-v2");
    const requests = await cache.keys();
    const count = requests.length;
    if (count === 0) return { bytes: 0, count: 0 };

    // sample up to 20 entries to avoid main thread jank with large catalogs
    const sampleLimit = Math.min(count, 20);
    let sampleBytes = 0;
    for (let i = 0; i < sampleLimit; i++) {
      const resp = await cache.match(requests[i]);
      if (resp) {
        const cl = resp.headers.get("content-length");
        if (cl) {
          sampleBytes += parseInt(cl, 10) || 0;
        } else {
          const blob = await resp.clone().blob();
          sampleBytes += blob.size;
        }
      }
    }
    const avg = sampleLimit > 0 ? sampleBytes / sampleLimit : 0;
    const estimated = Math.round(avg * count);
    return { bytes: estimated, count };
  } catch {
    return { bytes: 0, count: 0 };
  }
}

// gathers live analytics across indexeddb, caches, localstorage and electron
export async function getStorageAnalytics(): Promise<StorageAnalytics> {
  let audioBytes = 0;
  let coversBytes = 0;
  let coversCount = 0;
  let lyricsBytes = 0;
  let metadataBytes = 0;
  let cachePath = "";

  // 1. electron disk measurements (if running inside electron app)
  let electronStats: {
    cacheSize: number;
    httpCacheSize: number;
    codeCacheSize: number;
    serviceWorkerSize: number;
    indexedDbSize: number;
    localStorageSize: number;
    blobStorageSize: number;
    cachePath: string;
  } | null = null;

  if (typeof window !== "undefined" && window.moodmElectron?.getCacheStats) {
    try {
      electronStats = await window.moodmElectron.getCacheStats();
      if (electronStats.cachePath) {
        cachePath = electronStats.cachePath;
      }
    } catch {}
  }

  // 2. indexeddb audio tracks & metadata added in moodmDb
  try {
    const audioTrackBytes = await moodmDb.getTotalTrackBytes();
    const audioBlobBytes = await moodmDb.getTotalAudioBytes();
    audioBytes = audioTrackBytes + audioBlobBytes;
  } catch {}

  // take the maximum between indexeddb object store iteration and physical disk size
  // if indexeddb store is empty, ignore residual leveldb engine overhead under 2MB
  if (electronStats && electronStats.indexedDbSize > 0) {
    const totalIdbDisk = electronStats.indexedDbSize + (electronStats.blobStorageSize || 0);
    if (audioBytes > 0) {
      audioBytes = Math.max(audioBytes, totalIdbDisk);
    } else if (totalIdbDisk > 2 * 1024 * 1024) {
      audioBytes = totalIdbDisk;
    } else {
      audioBytes = 0;
    }
  }

  // 3. serviceworker covers added in cover-sw.js
  try {
    const coverStats = await getCoverCacheBytes();
    coversBytes = coverStats.bytes;
    coversCount = coverStats.count;
  } catch {}

  // physical disk size for service worker cache storage (only when covers exist or exceed 1MB)
  if (electronStats && electronStats.serviceWorkerSize > 0) {
    if (coversBytes > 0) {
      coversBytes = Math.max(coversBytes, electronStats.serviceWorkerSize);
    } else if (electronStats.serviceWorkerSize > 1024 * 1024) {
      coversBytes = electronStats.serviceWorkerSize;
    } else {
      coversBytes = 0;
    }
  }

  // 4. lyrics cache added in lyricsCache.ts + moodmDb lyrics
  try {
    const lBytes = await moodmDb.getTotalLyricsBytes();
    const lStats = lyricsCache.getStats();
    lyricsBytes = lBytes + lStats.bytes;
  } catch {}

  // 5. in-memory catalog cache added in queryCache.ts + moodmDb artists
  try {
    const qStats = queryCache.getStats();
    const aBytes = await moodmDb.getTotalArtistBytes();
    metadataBytes += qStats.bytes + aBytes;
  } catch {}

  // 6. localstorage inspection for covers, search and metadata
  if (typeof window !== "undefined" && window.localStorage) {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      const v = localStorage.getItem(k) || "";
      const size = (k.length + v.length) * 2;
      if (k.startsWith("moodm:playlist-covers") || k.startsWith("moodm:cover:")) {
        coversBytes += size;
      } else if (
        k.startsWith("moodm:search:") ||
        k.startsWith("moodm:query:") ||
        k.startsWith("moodm_search_") ||
        k.startsWith("search-cache") ||
        k === "moodm_search_history"
      ) {
        metadataBytes += size;
      } else if (k.startsWith("moodm:artist:")) {
        metadataBytes += size;
      } else if (
        k.startsWith("moodm_lyrics_") ||
        k.startsWith("lyrics-storage")
      ) {
        if (
          !k.startsWith("moodm_lyrics_v2_item_") &&
          k !== "moodm_lyrics_v2_index" &&
          !k.startsWith("moodm_lyrics_item_") &&
          k !== "moodm_lyrics_lru_index"
        ) {
          lyricsBytes += size;
        }
      }
    }
  }

  // 7. device quota estimate
  let deviceQuotaBytes: number | undefined;
  let deviceUsageBytes: number | undefined;
  let deviceUsagePercent: number | undefined;

  if (typeof navigator !== "undefined" && navigator.storage?.estimate) {
    try {
      const estimate = await navigator.storage.estimate();
      deviceQuotaBytes = estimate.quota;
      deviceUsageBytes = estimate.usage;
      if (estimate.quota && estimate.quota > 0 && estimate.usage !== undefined) {
        deviceUsagePercent = Math.min(100, Math.max(0.01, (estimate.usage / estimate.quota) * 100));
      }
    } catch {}
  }

  const categories: StorageCategoryItem[] = [
    {
      id: "covers",
      labelKey: "settings.storage.categories.covers",
      bytes: coversBytes,
      count: coversCount,
      color: "#06B6D4", // cyan
    },
    {
      id: "audio",
      labelKey: "settings.storage.categories.audio",
      bytes: audioBytes,
      color: "#8B5CF6", // purple
    },
    {
      id: "lyrics",
      labelKey: "settings.storage.categories.lyrics",
      bytes: lyricsBytes,
      color: "#EC4899", // pink
    },
    {
      id: "metadata",
      labelKey: "settings.storage.categories.metadata",
      bytes: metadataBytes,
      color: "#F59E0B", // amber
    },
  ];

  const totalBytes = categories.reduce((sum, c) => sum + c.bytes, 0);

  return {
    categories,
    totalBytes,
    audioCacheLimitBytes: audioCache.getLimitBytes(),
    deviceQuotaBytes,
    deviceUsageBytes,
    deviceUsagePercent,
    cachePath,
  };
}

// clears chosen categories cleanly while maintaining user session
export async function clearStorageCategories(categoryIds: StorageCategoryId[]): Promise<void> {
  invalidateCachedStorageAnalytics();
  const set = new Set(categoryIds);
  const isAllCategories =
    set.has("audio") && set.has("covers") && set.has("lyrics") && set.has("metadata");

  if (set.has("audio")) {
    audioCache.revokeAll();
    await moodmDb.clearStore("audio");
    await moodmDb.clearStore("tracks");
    if (isAllCategories) {
      await moodmDb.close();
    }
    if (typeof window !== "undefined" && window.moodmElectron?.clearAudioCache) {
      await window.moodmElectron.clearAudioCache(isAllCategories);
    }
  }

  if (set.has("covers")) {
    await clearMediaAndCoverCache();
    if (typeof window !== "undefined" && window.moodmElectron?.clearCoversCache) {
      await window.moodmElectron.clearCoversCache();
    }
  }

  if (set.has("lyrics")) {
    lyricsCache.clear();
    await moodmDb.clearStore("lyrics");
    if (typeof window !== "undefined" && window.localStorage) {
      localStorage.removeItem("lyrics-storage");
      const toRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith("moodm_lyrics_")) toRemove.push(k);
      }
      toRemove.forEach((k) => localStorage.removeItem(k));
    }
  }

  if (set.has("metadata")) {
    queryCache.clear();
    await moodmDb.clearStore("artists");
    await clearSearchAndQueryCache();
    if (typeof window !== "undefined" && window.localStorage) {
      const toRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (
          k &&
          (k.startsWith("moodm:artist:") ||
            k.startsWith("moodm:search:") ||
            k.startsWith("moodm:query:") ||
            k.startsWith("moodm_search_") ||
            k.startsWith("search-cache") ||
            k === "moodm_search_history")
        ) {
          toRemove.push(k);
        }
      }
      toRemove.forEach((k) => localStorage.removeItem(k));
    }
  }

  if (typeof window !== "undefined" && window.moodmElectron?.clearHttpCache) {
    await window.moodmElectron.clearHttpCache();
  }
}

export async function openCacheFolder(): Promise<boolean> {
  if (typeof window !== "undefined" && window.moodmElectron?.openCacheFolder) {
    return window.moodmElectron.openCacheFolder();
  }
  return false;
}

// formats raw bytes into clean human readable format
export function formatStorageBytes(bytes: number): string {
  if (bytes <= 0 || !Number.isFinite(bytes)) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}

const CACHE_ANALYTICS_STORAGE_KEY = "moodm_cached_storage_analytics";

function readPersistedAnalytics(): StorageAnalytics | null {
  if (typeof window === "undefined" || !window.sessionStorage) return null;
  try {
    const raw = sessionStorage.getItem(CACHE_ANALYTICS_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as StorageAnalytics) : null;
  } catch {
    return null;
  }
}

function writePersistedAnalytics(data: StorageAnalytics): void {
  if (typeof window === "undefined" || !window.sessionStorage) return;
  try {
    sessionStorage.setItem(CACHE_ANALYTICS_STORAGE_KEY, JSON.stringify(data));
  } catch {}
}

let cachedStorageAnalytics: StorageAnalytics | null = readPersistedAnalytics();
let isStorageTabOpen = false;
let isBackgroundUpdating = false;

function invalidateCachedStorageAnalytics(): void {
  cachedStorageAnalytics = null;
  if (typeof window !== "undefined" && window.sessionStorage) {
    try {
      sessionStorage.removeItem(CACHE_ANALYTICS_STORAGE_KEY);
    } catch {}
  }
}

// returns cached analytics synchronously if available
export function getCachedStorageAnalytics(): StorageAnalytics | null {
  return cachedStorageAnalytics;
}

// notifies background scheduler whether storage tab is open
export function setStorageTabOpen(isOpen: boolean): void {
  isStorageTabOpen = isOpen;
}

// performs on-demand update of storage analytics
export async function refreshStorageAnalytics(): Promise<StorageAnalytics> {
  if (isBackgroundUpdating && cachedStorageAnalytics) {
    return cachedStorageAnalytics;
  }
  isBackgroundUpdating = true;
  try {
    const data = await getStorageAnalytics();
    cachedStorageAnalytics = data;
    writePersistedAnalytics(data);
    return data;
  } finally {
    isBackgroundUpdating = false;
  }
}

// Kept as a no-op for backwards compatibility; storage analytics are now computed lazily
// when Settings -> Storage requests them instead of scanning disk/IDB on boot and every 60s.
export function initBackgroundStorageAnalytics(): void {
  void isStorageTabOpen;
}
