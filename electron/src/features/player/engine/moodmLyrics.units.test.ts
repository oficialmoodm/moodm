import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { playerEngine } from "./playerEngine";
import { usePlayerStore } from "../store/playerStore";
import { useLyricsStore } from "@/features/lyrics/store/lyricsStore";
import {
  clearLyricsServiceCacheForTests,
  getCachedLyricsEntry,
} from "@/features/lyrics/lyricsService";

describe("playerEngine lyrics IPC duration units & no direct LRCLIB fetch", () => {
  beforeEach(() => {
    clearLyricsServiceCacheForTests();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete (window as any).moodmElectron;
    usePlayerStore.setState({
      currentTrack: null,
      queue: [],
      currentIndex: -1,
      status: "idle",
      repeat: "off",
      positionMs: 0,
      durationMs: 0,
    });
    useLyricsStore.getState().reset();
  });

  it("passes durationMs in milliseconds to moodmLyrics and never calls lrclib.net directly from renderer", async () => {
    const moodmLyrics = vi.fn().mockResolvedValue({
      syncedLyrics: "[00:01.00]Line one",
      plainLyrics: "Line one",
      instrumental: false,
    });
    (window as any).moodmElectron = { moodmLyrics };

    const fetchSpy = vi.fn().mockRejectedValue(new Error("renderer should not query upstream directly"));
    vi.stubGlobal("fetch", fetchSpy);

    usePlayerStore.setState({
      currentTrack: {
        id: "track-units-200",
        title: "Test Track (Official Video)",
        artists: "Artist One, Artist Two",
        durationMs: 200_000,
      } as any,
    });

    playerEngine.refreshCurrentTrackLyrics();
    await new Promise((r) => setTimeout(r, 30));

    expect(moodmLyrics).toHaveBeenCalledWith("Test Track", "Artist One, Artist Two", 200_000);
    const directUpstreamCalls = fetchSpy.mock.calls.filter((c) => String(c[0]).includes("/api/search"));
    expect(directUpstreamCalls).toHaveLength(0);
    expect(useLyricsStore.getState().syncedLines).toHaveLength(1);
  });

  it("handles legacy moodmLyrics null/reason-less responses gracefully without throwing", async () => {
    const moodmLyrics = vi.fn().mockResolvedValue(null);
    (window as any).moodmElectron = { moodmLyrics };
    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({}), { status: 404 }));
    vi.stubGlobal("fetch", fetchSpy);

    usePlayerStore.setState({
      currentTrack: {
        id: "track-legacy-null",
        title: "Unknown Song",
        artists: "Artist",
        durationMs: 0,
      } as any,
    });

    playerEngine.refreshCurrentTrackLyrics();
    await new Promise((r) => setTimeout(r, 30));

    expect(moodmLyrics).toHaveBeenCalledWith("Unknown Song", "Artist", 0);
    const directUpstreamCalls = fetchSpy.mock.calls.filter((c) => String(c[0]).includes("/api/search"));
    expect(directUpstreamCalls).toHaveLength(0);
    expect(useLyricsStore.getState().syncedLines).toHaveLength(0);
  });

  it("preloads next track lyrics at 70% progress without overwriting active song store (B12)", async () => {
    const moodmLyrics = vi.fn().mockImplementation(async (title: string) => ({
      syncedLyrics: `[00:01.00]Lyrics for ${title}`,
      plainLyrics: `Lyrics for ${title}`,
      instrumental: false,
      reason: "ok",
    }));
    (window as any).moodmElectron = { moodmLyrics };
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

    const trackA = {
      id: "track-a",
      title: "Current Song",
      artists: "Artist A",
      durationMs: 100_000,
    } as any;
    const trackB = {
      id: "track-b",
      title: "Next Queued Song",
      artists: "Artist B",
      durationMs: 180_000,
    } as any;

    usePlayerStore.setState({
      queue: [trackA, trackB],
      currentIndex: 0,
      currentTrack: trackA,
      status: "playing",
      durationMs: 100_000,
      positionMs: 10_000,
    });

    await vi.waitFor(() => {
      expect(useLyricsStore.getState().syncedLines[0]?.text).toBe("Lyrics for Current Song");
    });

    // Only current song should have been fetched below 70%
    moodmLyrics.mockClear();
    usePlayerStore.setState({ positionMs: 50_000 });
    await new Promise((r) => setTimeout(r, 30));
    expect(moodmLyrics).not.toHaveBeenCalled();

    // Crossing 70% triggers a single silent prefetch for Next Queued Song
    usePlayerStore.setState({ positionMs: 70_000 });
    await new Promise((r) => setTimeout(r, 30));
    expect(moodmLyrics).toHaveBeenCalledTimes(1);
    expect(moodmLyrics).toHaveBeenCalledWith("Next Queued Song", "Artist B", 180_000);

    // Subsequent ticks past 70% do not re-fetch, cache is warm, and active store stays on Track A
    usePlayerStore.setState({ positionMs: 85_000 });
    await new Promise((r) => setTimeout(r, 30));
    expect(moodmLyrics).toHaveBeenCalledTimes(1);
    expect(getCachedLyricsEntry("Next Queued Song", "Artist B")?.syncedLyrics).toContain("Next Queued Song");
    expect(useLyricsStore.getState().syncedLines[0]?.text).toBe("Lyrics for Current Song");

    // Advancing from Track A to Track B reuses the preloaded cache with 0 extra IPC calls and updates store
    usePlayerStore.setState({
      currentIndex: 1,
      currentTrack: trackB,
      durationMs: 180_000,
      positionMs: 0,
    });
    await vi.waitFor(() => {
      expect(useLyricsStore.getState().syncedLines[0]?.text).toBe("Lyrics for Next Queued Song");
    });
    expect(moodmLyrics).toHaveBeenCalledTimes(1);

    // Repeat-one on Track B must not prefetch next track when advancing past 70%
    moodmLyrics.mockClear();
    usePlayerStore.setState({
      queue: [trackA, trackB, { id: "track-c", title: "Third Song", artists: "Artist C", durationMs: 150_000 } as any],
      repeat: "one",
      positionMs: 150_000,
    });
    await new Promise((r) => setTimeout(r, 30));
    expect(moodmLyrics).not.toHaveBeenCalled();
  });
});
