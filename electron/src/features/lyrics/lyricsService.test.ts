import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearLyricsServiceCacheForTests,
  fetchLyricsUnified,
  findActiveLyricIndex,
  getCachedLyricsEntry,
  LYRICS_NOT_FOUND_TTL_MS,
  MAX_MEMORY_CACHE_ENTRIES,
  makeLyricsKey,
  setActiveLyricsTrackContext,
  subscribeLyricsService,
} from "./lyricsService";
import { useLyricsStore } from "./store/lyricsStore";

describe("lyricsService", () => {
  beforeEach(() => {
    clearLyricsServiceCacheForTests();
    useLyricsStore.getState().reset();
  });

  afterEach(() => {
    vi.useRealTimers();
    delete (window as any).moodmElectron;
  });

  it("produces identical keys across formatted titles, featured artists, accents, and Windows SMTC album suffixes", () => {
    const k1 = makeLyricsKey("Nights (Remastered)", "Frank Ocean — Blonde");
    const k2 = makeLyricsKey("Nights (feat. Guest)", "Frank Ocean, Someone");
    const k3 = makeLyricsKey("  Nights ", "Frank Ocean");
    const k4 = makeLyricsKey("Nights ft. Guest - Remastered 2016", "Frank Ocean & Someone");
    const k5 = makeLyricsKey("Café con Pan (En Vivo)", "José & María — Álbum");
    const k6 = makeLyricsKey("Cafe con Pan", "Jose");
    expect(k1).toBe(k2);
    expect(k2).toBe(k3);
    expect(k3).toBe(k4);
    expect(k5).toBe(k6);
    expect(k1).not.toBe("");
  });

  it("deduplicates in-flight requests and caches hits, not_found, and short-lived network errors", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-16T00:00:00Z"));

    const moodmLyrics = vi.fn().mockResolvedValue({
      syncedLyrics: "[00:01.00]Verse 1",
      plainLyrics: "Verse 1",
      instrumental: false,
      reason: "ok",
    });
    (window as any).moodmElectron = { moodmLyrics };

    const listener = vi.fn();
    const unsub = subscribeLyricsService(listener);

    const [a, b] = await Promise.all([
      fetchLyricsUnified({ title: "Nights", artist: "Frank Ocean — Blonde", durationMs: 300_000 }),
      fetchLyricsUnified({ title: "Nights (Live)", artist: "Frank Ocean, Guest", durationMs: 0 }),
    ]);

    expect(a.status).toBe("hit");
    expect(a).toEqual(b);
    expect(moodmLyrics).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledTimes(1);

    // not_found is cached and skipped with force: true
    moodmLyrics.mockResolvedValueOnce({
      syncedLyrics: null,
      plainLyrics: null,
      instrumental: false,
      reason: "not_found",
    });
    const nf1 = await fetchLyricsUnified({ title: "Missing", artist: "Artist" });
    const nf2 = await fetchLyricsUnified({ title: "Missing", artist: "Artist" });
    expect(nf1.status).toBe("not_found");
    expect(nf2.status).toBe("not_found");
    expect(moodmLyrics).toHaveBeenCalledTimes(2);

    moodmLyrics.mockResolvedValueOnce({
      syncedLyrics: "[00:02.00]Found on retry",
      plainLyrics: "Found on retry",
      instrumental: false,
      reason: "ok",
    });
    const retried = await fetchLyricsUnified({ title: "Missing", artist: "Artist", force: true });
    expect(retried.status).toBe("hit");
    expect(moodmLyrics).toHaveBeenCalledTimes(3);

    // network errors expire after 2 minutes
    moodmLyrics.mockRejectedValueOnce(new Error("timeout"));
    const net1 = await fetchLyricsUnified({ title: "Retry Net", artist: "Artist" });
    expect(net1.status).toBe("network");
    await fetchLyricsUnified({ title: "Retry Net", artist: "Artist" });
    expect(moodmLyrics).toHaveBeenCalledTimes(4);

    vi.advanceTimersByTime(130_000);
    moodmLyrics.mockResolvedValueOnce({
      syncedLyrics: "[00:03.00]Back online",
      plainLyrics: "Back online",
      instrumental: false,
      reason: "ok",
    });
    const net2 = await fetchLyricsUnified({ title: "Retry Net", artist: "Artist" });
    expect(net2.status).toBe("hit");
    expect(moodmLyrics).toHaveBeenCalledTimes(5);
    unsub();
  });

  it("discards stale store publication when active track changes mid-request", async () => {
    let resolveSlow!: (v: any) => void;
    const moodmLyrics = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveSlow = resolve;
        }),
    );
    (window as any).moodmElectron = { moodmLyrics };

    setActiveLyricsTrackContext("Old Track", "Artist A");
    const slowReq = fetchLyricsUnified({
      title: "Old Track",
      artist: "Artist A",
      trackId: "old-id",
      publishToStore: true,
    });

    // User switches track before Old Track responds
    setActiveLyricsTrackContext("New Track", "Artist B");

    resolveSlow({
      syncedLyrics: "[00:01.00]Old Lyrics",
      plainLyrics: "Old Lyrics",
      instrumental: false,
      reason: "ok",
    });

    const entry = await slowReq;
    expect(entry.status).toBe("hit");
    expect(useLyricsStore.getState().currentLyricsTrackId).toBeNull();
    expect(useLyricsStore.getState().syncedLines).toHaveLength(0);
  });

  it("handles AbortController cancellation without polluting active track", async () => {
    const moodmLyrics = vi.fn(
      () => new Promise((resolve) => setTimeout(() => resolve({ syncedLyrics: "[00:01]Hi", plainLyrics: "Hi", instrumental: false }), 50)),
    );
    (window as any).moodmElectron = { moodmLyrics };
    const controller = new AbortController();
    const p = fetchLyricsUnified({
      title: "Aborted Song",
      artist: "Artist",
      signal: controller.signal,
      publishToStore: true,
    });
    controller.abort();
    await expect(p).rejects.toThrow(/Aborted/);
  });

  it("findActiveLyricIndex matches linear scan semantics across edge positions", () => {
    const lines = [{ timeMs: 1000 }, { timeMs: 3500 }, { timeMs: 8000 }, { timeMs: 12000 }];
    expect(findActiveLyricIndex([], 1000)).toBe(-1);
    expect(findActiveLyricIndex(lines, 500)).toBe(-1);
    expect(findActiveLyricIndex(lines, 1000)).toBe(0);
    expect(findActiveLyricIndex(lines, 3499)).toBe(0);
    expect(findActiveLyricIndex(lines, 3500)).toBe(1);
    expect(findActiveLyricIndex(lines, 9999)).toBe(2);
    expect(findActiveLyricIndex(lines, 20000)).toBe(3);
  });

  it("isolates consumer AbortSignal cancellation so another consumer sharing the in-flight request still receives lyrics", async () => {
    let resolveShared!: (v: any) => void;
    const moodmLyrics = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveShared = resolve;
        }),
    );
    (window as any).moodmElectron = { moodmLyrics };

    setActiveLyricsTrackContext("Shared Ballad", "Artist A");
    const ctrlA = new AbortController();
    const ctrlB = new AbortController();

    const consumerA = fetchLyricsUnified({
      title: "Shared Ballad",
      artist: "Artist A",
      signal: ctrlA.signal,
      publishToStore: true,
    });
    const consumerB = fetchLyricsUnified({
      title: "Shared Ballad (Official Video)",
      artist: "Artist A & Guest",
      signal: ctrlB.signal,
      publishToStore: true,
    });

    ctrlA.abort();
    await expect(consumerA).rejects.toThrow(/Aborted/);

    resolveShared({
      syncedLyrics: "[00:01.00]Still delivered",
      plainLyrics: "Still delivered",
      instrumental: false,
      reason: "ok",
    });

    const resB = await consumerB;
    expect(moodmLyrics).toHaveBeenCalledTimes(1);
    expect(resB.status).toBe("hit");
    expect(resB.syncedLyrics).toBe("[00:01.00]Still delivered");
    expect(useLyricsStore.getState().syncedLines.length).toBe(1);
  });

  it("expires not_found entries after 6h TTL and bypasses cached hits on force: true", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-16T00:00:00Z"));

    const moodmLyrics = vi
      .fn()
      .mockResolvedValueOnce({
        syncedLyrics: null,
        plainLyrics: null,
        instrumental: false,
        reason: "not_found",
      })
      .mockResolvedValueOnce({
        syncedLyrics: "[00:01.00]Catalog updated",
        plainLyrics: "Catalog updated",
        instrumental: false,
        reason: "ok",
      })
      .mockResolvedValueOnce({
        syncedLyrics: "[00:01.00]Fresh forced version",
        plainLyrics: "Fresh forced version",
        instrumental: false,
        reason: "ok",
      });
    (window as any).moodmElectron = { moodmLyrics };

    const first = await fetchLyricsUnified({ title: "Rare B-Side", artist: "Artist" });
    expect(first.status).toBe("not_found");

    vi.advanceTimersByTime(LYRICS_NOT_FOUND_TTL_MS - 1_000);
    await fetchLyricsUnified({ title: "Rare B-Side", artist: "Artist" });
    expect(moodmLyrics).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(2_000);
    const second = await fetchLyricsUnified({ title: "Rare B-Side", artist: "Artist" });
    expect(second.status).toBe("hit");
    expect(second.syncedLyrics).toBe("[00:01.00]Catalog updated");
    expect(moodmLyrics).toHaveBeenCalledTimes(2);

    const forced = await fetchLyricsUnified({ title: "Rare B-Side", artist: "Artist", force: true });
    expect(forced.syncedLyrics).toBe("[00:01.00]Fresh forced version");
    expect(moodmLyrics).toHaveBeenCalledTimes(3);
    expect(moodmLyrics).toHaveBeenLastCalledWith("Rare B-Side", "Artist", 0, { force: true });
  });

  it("evicts oldest unused entries once memory cache exceeds MAX_MEMORY_CACHE_ENTRIES", async () => {
    const moodmLyrics = vi.fn().mockImplementation(async (title: string) => ({
      syncedLyrics: `[00:01.00]${title}`,
      plainLyrics: title,
      instrumental: false,
      reason: "ok",
    }));
    (window as any).moodmElectron = { moodmLyrics };

    await fetchLyricsUnified({ title: "Track 0", artist: "Artist" });
    for (let i = 1; i <= MAX_MEMORY_CACHE_ENTRIES; i++) {
      // Promote Track 0 midway so Track 1 becomes the oldest unused entry
      if (i === 5) {
        expect(getCachedLyricsEntry("Track 0", "Artist")).not.toBeNull();
      }
      await fetchLyricsUnified({ title: `Track ${i}`, artist: "Artist" });
    }

    expect(getCachedLyricsEntry("Track 0", "Artist")).not.toBeNull();
    expect(getCachedLyricsEntry("Track 1", "Artist")).toBeNull();
    expect(getCachedLyricsEntry(`Track ${MAX_MEMORY_CACHE_ENTRIES}`, "Artist")).not.toBeNull();
  });
});
