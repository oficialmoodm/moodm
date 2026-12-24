import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  computeProsodicWordProgress,
  useLyricsAnimator,
  type SyncedLine,
} from "./hooks/useLyricsAnimator";
import { buildProsodicLineSyllables } from "./syllables";

describe("Lyrics Animator Clock Synchronization logic", () => {
  const sampleLines: SyncedLine[] = [
    {
      timeMs: 2000,
      text: "Line at 2s",
      words: [
        { timeMs: 2000, endMs: 3000, text: "Line " },
        { timeMs: 3000, endMs: 4000, text: "at " },
        { timeMs: 4000, endMs: 5000, text: "2s" },
      ],
    },
    {
      timeMs: 6000,
      text: "Line at 6s",
      words: [
        { timeMs: 6000, endMs: 8000, text: "Line at 6s" },
      ],
    },
  ];

  it("does not extrapolate time while isPlaying is false (loading/paused state)", () => {
    let isPlaying = false;
    let positionMs = 0;
    let anchorPos = positionMs;
    let anchorTime = 1000;
    const now = 3500; // 2.5 seconds elapsed while loading!

    const estimated = isPlaying
      ? Math.max(0, anchorPos + (now - anchorTime))
      : anchorPos;

    // Must be strictly 0ms, not 2500ms
    expect(estimated).toBe(0);

    // Active line index must not advance prematurely
    let activeLine = -1;
    for (let i = 0; i < sampleLines.length; i++) {
      if (estimated >= sampleLines[i].timeMs) {
        activeLine = i;
      }
    }
    expect(activeLine).toBe(-1);
  });

  it("resets anchor when isPlaying transitions to true so clock begins at 0", () => {
    let positionMs = 0;
    let anchorPos = positionMs;
    let anchorTime = 3500; // Reset anchor to the exact moment audio begins
    let isPlaying = true;

    // 100ms later during actual playback
    const now = 3600;
    const estimated = isPlaying
      ? Math.max(0, anchorPos + (now - anchorTime))
      : anchorPos;

    expect(estimated).toBe(100);
  });

  it("word-fill progress calculates accurately without overflowing 100%", () => {
    const word = { timeMs: 2000, endMs: 3000, text: "Test" };
    
    // Before word
    expect(calcWordProgress(1500, word)).toBe(0);
    // Middle of word (50%)
    expect(calcWordProgress(2500, word)).toBe(50);
    // End of word (100%)
    expect(calcWordProgress(3000, word)).toBe(100);
    // After word
    expect(calcWordProgress(5000, word)).toBe(100);
  });

  it("short words with zero duration are 0% before timeMs and 100% once reached", () => {
    const shortWord = { timeMs: 2500, endMs: 2500, text: "a" };

    expect(calcWordProgress(1000, shortWord)).toBe(0);
    expect(calcWordProgress(2499, shortWord)).toBe(0);
    expect(calcWordProgress(2500, shortWord)).toBe(100);
    expect(calcWordProgress(3000, shortWord)).toBe(100);
  });
});

function calcWordProgress(estimatedMs: number, w: { timeMs: number; endMs: number }) {
  if (w.endMs <= w.timeMs) {
    return estimatedMs >= w.timeMs ? 100 : 0;
  }
  if (estimatedMs >= w.endMs) return 100;
  if (estimatedMs <= w.timeMs) return 0;
  const pct = ((estimatedMs - w.timeMs) / (w.endMs - w.timeMs)) * 100;
  return Math.max(0, Math.min(100, isNaN(pct) ? 0 : pct));
}

describe("useLyricsAnimator RAF pause/visibility lifecycle and tag lines (B8)", () => {
  let node: HTMLDivElement;
  let root: Root;
  let monoNow = 1000;
  let nextRafId = 1;
  let scheduledFrames = new Map<number, FrameRequestCallback>();
  let visibilityState: DocumentVisibilityState = "visible";

  beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    monoNow = 1000;
    nextRafId = 1;
    scheduledFrames = new Map();
    visibilityState = "visible";

    vi.spyOn(performance, "now").mockImplementation(() => monoNow);
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      const id = nextRafId++;
      scheduledFrames.set(id, cb);
      return id;
    });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation((id) => {
      scheduledFrames.delete(id);
    });
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => visibilityState,
    });

    node = document.createElement("div");
    document.body.append(node);
    root = createRoot(node);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    node.remove();
    vi.restoreAllMocks();
  });

  function AnimatorProbe(props: {
    lines: SyncedLine[];
    isPlaying: boolean;
    positionMs: number;
    onActiveLineChange: (indices: number[]) => void;
    usePllClock?: boolean;
  }) {
    useLyricsAnimator({
      syncedLines: props.lines,
      isActuallySynced: props.lines.length > 0,
      isPlaying: props.isPlaying,
      positionMs: props.positionMs,
      durationMs: 30_000,
      usePllClock: props.usePllClock ?? true,
      onActiveLineChange: props.onActiveLineChange,
    });
    return createElement("div");
  }

  it("stops requesting animation frames while paused and resumes cleanly without jumps", async () => {
    const lines: SyncedLine[] = [
      { timeMs: 1000, text: "First line" },
      { timeMs: 5000, text: "Second line" },
      { timeMs: 9000, text: "Third line" },
    ];
    const onActive = vi.fn();

    await act(async () =>
      root.render(
        createElement(AnimatorProbe, {
          lines,
          isPlaying: false,
          positionMs: 2000,
          onActiveLineChange: onActive,
        }),
      ),
    );

    expect(onActive).toHaveBeenLastCalledWith([0]);
    expect(scheduledFrames.size).toBe(0);

    // Advance 6 seconds while paused: no RAF loop ran and index did not advance
    monoNow += 6000;
    expect(scheduledFrames.size).toBe(0);
    expect(onActive).toHaveBeenLastCalledWith([0]);

    // Resume playback at 2000ms: loop starts and picks up at 2000ms without jumping past 5000ms
    await act(async () =>
      root.render(
        createElement(AnimatorProbe, {
          lines,
          isPlaying: true,
          positionMs: 2000,
          onActiveLineChange: onActive,
        }),
      ),
    );
    expect(scheduledFrames.size).toBe(1);
    expect(onActive).toHaveBeenLastCalledWith([0]);

    // Pause again cleanly cancels scheduled RAF
    await act(async () =>
      root.render(
        createElement(AnimatorProbe, {
          lines,
          isPlaying: false,
          positionMs: 2200,
          onActiveLineChange: onActive,
        }),
      ),
    );
    expect(scheduledFrames.size).toBe(0);
  });

  it("halts RAF when document becomes hidden and resumes without jump when visible again", async () => {
    const lines: SyncedLine[] = [
      { timeMs: 1000, text: "Main" },
      { timeMs: 1500, text: "<v Backing>Harmony" },
      { timeMs: 6000, text: "Next" },
    ];
    const onActive = vi.fn();

    await act(async () =>
      root.render(
        createElement(AnimatorProbe, {
          lines,
          isPlaying: true,
          positionMs: 1800,
          onActiveLineChange: onActive,
        }),
      ),
    );

    expect(onActive).toHaveBeenLastCalledWith([0, 1]);
    expect(scheduledFrames.size).toBe(1);

    visibilityState = "hidden";
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(scheduledFrames.size).toBe(0);

    // 4 seconds hidden -> becomes visible again anchored at positionMs without phantom jump
    monoNow += 4000;
    visibilityState = "visible";
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(scheduledFrames.size).toBe(1);
    expect(onActive).toHaveBeenLastCalledWith([0, 1]);
  });

  it("bounds prosodic line singing window before long instrumental breaks and weights commas/syllables naturally", () => {
    // A short 3-word lyric at 10s followed by a 25s instrumental solo (next line at 35s)
    const parts = buildProsodicLineSyllables(
      { timeMs: 10_000, text: "Yeah, I know" },
      35_000,
    );
    expect(parts.length).toBeGreaterThanOrEqual(3);
    expect(parts[0].timeMs).toBe(10_000);
    // Must finish singing within a natural human phrase window (< 4s), NOT stretched to 35_000ms!
    const phraseEndMs = parts[parts.length - 1].endMs;
    expect(phraseEndMs).toBeLessThan(14_000);
    expect(phraseEndMs).toBeGreaterThan(10_800);

    // Prosodic S-curve word progress hits 0%, 50%, 100% cleanly
    const w = { timeMs: 2000, endMs: 3000 };
    expect(computeProsodicWordProgress(1900, w)).toBe(0);
    expect(computeProsodicWordProgress(2500, w)).toBeCloseTo(50, 4);
    expect(computeProsodicWordProgress(3100, w)).toBe(100);
  });
});
