import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { useTouchBarSync } from "@/features/touchbar/hooks/useTouchBarSync";
import { usePlayerStore, debouncedStorage } from "@/features/player/store/playerStore";
import { useLyricsStore } from "@/features/lyrics";
import { PitchShifterController } from "@/features/player/engine/pitchShifter";

const SRC_ROOT = path.resolve(__dirname, "../..");

function collectFiles(dir: string, exts: string[]): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectFiles(full, exts));
    } else if (
      entry.isFile() &&
      exts.some((ext) => entry.name.endsWith(ext)) &&
      !/\.test\.[tj]sx?$/.test(entry.name)
    ) {
      out.push(full);
    }
  }
  return out;
}

function stripCssComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

function extractBalancedBlocks(css: string, headerPattern: RegExp): string[] {
  const blocks: string[] = [];
  const flags = headerPattern.flags.includes("g")
    ? headerPattern.flags
    : headerPattern.flags + "g";
  const re = new RegExp(headerPattern.source, flags);
  let match: RegExpExecArray | null;
  while ((match = re.exec(css)) !== null) {
    const openIdx = css.indexOf("{", match.index);
    if (openIdx === -1) continue;
    let depth = 0;
    let endIdx = openIdx;
    for (let i = openIdx; i < css.length; i++) {
      if (css[i] === "{") depth++;
      else if (css[i] === "}") {
        depth--;
        if (depth === 0) {
          endIdx = i;
          break;
        }
      }
    }
    blocks.push(css.slice(match.index, endIdx + 1));
  }
  return blocks;
}

describe("M1-M4 Performance & Living Background Regressions", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe("CSS & Static Living Background Integrity (M4)", () => {
    it("has zero invalid comma rgba(var(--mood-... or rgba(var(--pl-... usages across src/", () => {
      const files = collectFiles(SRC_ROOT, [".css", ".ts", ".tsx", ".html"]);
      const invalidPattern = /rgba\(\s*var\(--(?:mood|pl)-[a-z0-9-]+/gi;
      const violations: Array<{ file: string; match: string }> = [];

      for (const file of files) {
        const content = fs.readFileSync(file, "utf8");
        const matches = content.match(invalidPattern);
        if (matches) {
          for (const m of matches) {
            violations.push({ file: path.relative(SRC_ROOT, file), match: m });
          }
        }
      }

      expect(violations).toEqual([]);
    });

    it("has zero 'transition: all' declarations across src/ .css files", () => {
      const cssFiles = collectFiles(SRC_ROOT, [".css"]);
      const violations: Array<{ file: string; snippet: string }> = [];

      for (const file of cssFiles) {
        const clean = stripCssComments(fs.readFileSync(file, "utf8"));
        const matches = clean.match(/transition\s*:[^;{}]*\ball\b[^;{}]*/gi);
        if (matches) {
          for (const m of matches) {
            violations.push({ file: path.relative(SRC_ROOT, file), snippet: m.trim() });
          }
        }
      }

      expect(violations).toEqual([]);
    });

    it("has zero Tailwind transition-all or inline transition: 'all ...' in nova, moodm, and themes TS/TSX files, and zero backdropFilter blur in ArtistHistory.tsx", () => {
      const targetDirs = ["features/nova", "features/moodm", "themes"].map((rel) =>
        path.join(SRC_ROOT, rel),
      );
      const tsFiles = targetDirs.flatMap((dir) => collectFiles(dir, [".ts", ".tsx"]));
      const transitionPattern = /\btransition-all\b|transition\s*:\s*['"]all\b/g;
      const transitionViolations: Array<{ file: string; match: string }> = [];

      for (const file of tsFiles) {
        const content = fs.readFileSync(file, "utf8");
        const matches = content.match(transitionPattern);
        if (matches) {
          for (const m of matches) {
            transitionViolations.push({ file: path.relative(SRC_ROOT, file), match: m });
          }
        }
      }

      expect(transitionViolations).toEqual([]);

      const artistHistoryContent = fs.readFileSync(
        path.join(SRC_ROOT, "features/moodm/ArtistHistory.tsx"),
        "utf8",
      );
      expect(artistHistoryContent).not.toMatch(/backdropFilter\s*:\s*['"]blur/i);
    });

    it("has zero filter: blur(...) in @keyframes studioReveal or .page-transition / @keyframes page-enter", () => {
      const studioCss = stripCssComments(
        fs.readFileSync(path.join(SRC_ROOT, "features/moodm/studio.css"), "utf8"),
      );
      const globalsCss = stripCssComments(
        fs.readFileSync(path.join(SRC_ROOT, "app/globals.css"), "utf8"),
      );

      const studioRevealBlocks = extractBalancedBlocks(studioCss, /@keyframes\s+studioReveal\b/);
      expect(studioRevealBlocks.length).toBeGreaterThan(0);
      for (const block of studioRevealBlocks) {
        expect(block).not.toMatch(/filter\s*:/i);
        expect(block).not.toMatch(/blur\s*\(/i);
      }

      const pageTransitionBlocks = extractBalancedBlocks(globalsCss, /\.page-transition\s*\{/);
      const pageEnterBlocks = extractBalancedBlocks(globalsCss, /@keyframes\s+page-enter\b/);
      expect(pageTransitionBlocks.length).toBeGreaterThan(0);
      expect(pageEnterBlocks.length).toBeGreaterThan(0);
      for (const block of [...pageTransitionBlocks, ...pageEnterBlocks]) {
        expect(block).not.toMatch(/filter\s*:/i);
        expect(block).not.toMatch(/blur\s*\(/i);
      }
    });

    it(".moodm-shell and .moodm-card in refinement.css use translucent rgba(...) rather than opaque #090a0c / #171d20", () => {
      const refinementCss = stripCssComments(
        fs.readFileSync(path.join(SRC_ROOT, "features/moodm/refinement.css"), "utf8"),
      );

      const shellBlocks = extractBalancedBlocks(refinementCss, /\.moodm-shell\s*\{/);
      const shellBgRules = shellBlocks
        .flatMap((b) => Array.from(b.matchAll(/background(?:-color)?\s*:\s*([^;}]+)/gi)).map((m) => m[1].trim()))
        .filter((val) => !/^(?:transparent)$/i.test(val));
      expect(shellBgRules.length).toBeGreaterThan(0);
      const lastShellBg = shellBgRules[shellBgRules.length - 1];
      expect(lastShellBg).toMatch(/rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*0?\.\d+\s*\)/i);
      expect(shellBgRules.join(" ")).not.toMatch(/#090a0c/i);

      const cardBlocks = extractBalancedBlocks(
        refinementCss,
        /(?:\.moodm-shell\s+)?\.moodm-card\s*\{/,
      );
      const cardBgRules = cardBlocks.flatMap((b) =>
        Array.from(b.matchAll(/background(?:-color)?\s*:\s*([^;}]+)/gi)).map((m) => m[1].trim()),
      );
      expect(cardBgRules.length).toBeGreaterThan(0);
      for (const rule of cardBgRules) {
        expect(rule).toMatch(/rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*0?\.\d+\s*\)/i);
        expect(rule).not.toMatch(/#171d20/i);
      }
    });

    it("OS @media (prefers-reduced-motion: reduce) does NOT freeze living background layers", () => {
      const cssFiles = collectFiles(SRC_ROOT, [".css"]);
      const protectedSelectors = [
        ".moodm-atmosphere-color",
        ".moodm-atmosphere-orb",
        ".immersive-bg-orb",
        ".immersive-lyrics-bg",
        ".immersive-lyrics-bg-art",
      ];

      const violations: Array<{ file: string; selector: string; block: string }> = [];

      for (const file of cssFiles) {
        const clean = stripCssComments(fs.readFileSync(file, "utf8"));
        const reducedBlocks = extractBalancedBlocks(
          clean,
          /@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)\s*\{/i,
        );
        for (const mediaBlock of reducedBlocks) {
          for (const sel of protectedSelectors) {
            const escaped = sel.replace(".", "\\.");
            if (new RegExp(`${escaped}(?![a-z0-9_-])`, "i").test(mediaBlock)) {
              violations.push({
                file: path.relative(SRC_ROOT, file),
                selector: sel,
                block: mediaBlock,
              });
            }
          }
          // Ensure no universal wildcard rule inside reduced-motion freezes all animations
          if (/\*\s*\{[^}]*animation\s*:\s*none/i.test(mediaBlock)) {
            violations.push({
              file: path.relative(SRC_ROOT, file),
              selector: "*",
              block: mediaBlock,
            });
          }
        }
      }

      expect(violations).toEqual([]);
    });
  });

  describe("Runtime & Store Performance Regressions (M2)", () => {
    beforeEach(() => {
      (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
      localStorage.clear();
    });

    it("useTouchBarSync does not start requestAnimationFrame on win32", async () => {
      const touchbarUpdateState = vi.fn();
      const onTouchBarRequestSync = vi.fn(() => () => {});
      const onTouchBarAction = vi.fn(() => () => {});
      const prevBridge = (window as any).moodmElectron;

      (window as any).moodmElectron = {
        platform: "win32",
        touchbarUpdateState,
        onTouchBarRequestSync,
        onTouchBarAction,
      };

      const rafSpy = vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 1);
      const cancelRafSpy = vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});

      usePlayerStore.setState({
        status: "playing",
        durationMs: 180000,
      });
      useLyricsStore.setState({
        syncedLines: [
          { timeMs: 1000, text: "Hello world", words: [{ text: "Hello", timeMs: 1000, endMs: 1500 }] },
        ],
        activeLineIndex: 0,
      });
      expect(useLyricsStore.getState().syncedLines.length).toBe(1);

      function Harness() {
        useTouchBarSync();
        return null;
      }

      const container = document.createElement("div");
      document.body.append(container);
      const root = createRoot(container);

      try {
        await act(async () => {
          root.render(createElement(MemoryRouter, { key: "win32" }, createElement(Harness)));
        });

        expect(rafSpy).not.toHaveBeenCalled();
        expect(onTouchBarRequestSync).not.toHaveBeenCalled();
        expect(onTouchBarAction).not.toHaveBeenCalled();
        expect(touchbarUpdateState).toHaveBeenCalledWith({ status: "playing" });

        // Contrast check: on darwin, rAF lyric loop IS started while playing with syncedLines
        rafSpy.mockClear();
        (window as any).moodmElectron = {
          platform: "darwin",
          touchbarUpdateState,
          onTouchBarRequestSync,
          onTouchBarAction,
        };
        await act(async () => {
          root.render(createElement(MemoryRouter, { key: "mac" }, createElement(Harness)));
        });
        expect(rafSpy).toHaveBeenCalled();
      } finally {
        await act(async () => {
          root.unmount();
        });
        container.remove();
        cancelRafSpy.mockRestore();
        (window as any).moodmElectron = prevBridge;
        usePlayerStore.getState().stopPlayer();
        useLyricsStore.setState({ syncedLines: [], activeLineIndex: null });
      }
    });

    it("playerStore does not trigger localStorage.setItem on rapid setPosition ticks (500ms apart)", () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-11-27T12:00:00Z"));

      const track = {
        id: "track-pos-test",
        title: "Tick Test",
        artists: "Artist",
        coverUrl: "",
        durationMs: 240000,
        playCount: 0,
      };

      const store = usePlayerStore.getState();
      store.setDefaultPlaybackContext("resume");
      store.setCurrentTrack(track, 0);
      store.setStatus("playing");
      // Flush initial track/status persistence before measuring position ticks
      vi.advanceTimersByTime(1200);
      debouncedStorage.flush();

      const setItemSpy = vi.spyOn(Storage.prototype, "setItem");
      setItemSpy.mockClear();

      // Simulate rapid playback ticks 500ms apart (delta < 2500ms, interval < 20s)
      usePlayerStore.getState().setPosition(500);
      vi.advanceTimersByTime(500);
      usePlayerStore.getState().setPosition(1000);
      vi.advanceTimersByTime(500);
      usePlayerStore.getState().setPosition(1500);
      vi.advanceTimersByTime(500);
      usePlayerStore.getState().setPosition(2000);
      // Advance past debouncedStorage's 1000ms flush timer to ensure nothing was queued
      vi.advanceTimersByTime(1500);

      expect(setItemSpy).not.toHaveBeenCalled();

      // Contrast check: pausing checkpoints current positionMs and persists via debouncedStorage
      usePlayerStore.getState().setStatus("paused");
      vi.advanceTimersByTime(1100);
      expect(setItemSpy).toHaveBeenCalledTimes(1);
      const [, savedJson] = setItemSpy.mock.calls[0];
      expect(JSON.parse(savedJson).state.positionMs).toBe(2000);

      usePlayerStore.getState().stopPlayer();
      debouncedStorage.flush();
    });

    it("pitchShifter idle bypass does not construct ConvolverNode or 12 AudioBufferSourceNodes when pitch === 0 and reverb === 0", () => {
      vi.useFakeTimers();
      const win = window as any;
      const prevCtx = win.__moodm_audio_context;
      const prevSource = win.__moodm_media_source_node;
      const prevGraph = win.__moodm_pitch_graph;
      const prevAnalyser = win.__moodm_vocal_analyser;

      delete win.__moodm_audio_context;
      delete win.__moodm_media_source_node;
      delete win.__moodm_pitch_graph;
      delete win.__moodm_vocal_analyser;

      const makeParam = (initial = 0) => ({
        value: initial,
        setTargetAtTime: vi.fn(),
        setValueAtTime: vi.fn(),
      });
      const makeNode = (extra: Record<string, unknown> = {}) => ({
        connect: vi.fn(),
        disconnect: vi.fn(),
        ...extra,
      });

      const createConvolver = vi.fn(() =>
        makeNode({ normalize: true, buffer: null }),
      );
      const createBufferSource = vi.fn(() =>
        makeNode({ buffer: null, loop: false, start: vi.fn(), stop: vi.fn() }),
      );
      const createDelay = vi.fn(() => makeNode({ delayTime: makeParam(0) }));
      const createGain = vi.fn(() => makeNode({ gain: makeParam(1) }));
      const createBiquadFilter = vi.fn(() =>
        makeNode({ type: "lowshelf", frequency: makeParam(0), Q: makeParam(0), gain: makeParam(0) }),
      );
      const createDynamicsCompressor = vi.fn(() =>
        makeNode({
          threshold: makeParam(-18),
          knee: makeParam(18),
          ratio: makeParam(3),
          attack: makeParam(0.012),
          release: makeParam(0.22),
        }),
      );
      const createMediaElementSource = vi.fn((mediaElement: HTMLAudioElement) =>
        makeNode({ mediaElement }),
      );
      const createBuffer = vi.fn((channels: number, length: number) => ({
        sampleRate: 48000,
        numberOfChannels: channels,
        length,
        getChannelData: () => new Float32Array(length),
      }));

      class MockAudioContext {
        sampleRate = 48000;
        currentTime = 0;
        state: AudioContextState = "running";
        destination = makeNode();
        resume = vi.fn().mockResolvedValue(undefined);
        createGain = createGain;
        createBiquadFilter = createBiquadFilter;
        createDynamicsCompressor = createDynamicsCompressor;
        createMediaElementSource = createMediaElementSource;
        createAnalyser = vi.fn(() => makeNode({ fftSize: 1024, smoothingTimeConstant: 0.55 }));
        createConvolver = createConvolver;
        createBufferSource = createBufferSource;
        createDelay = createDelay;
        createBuffer = createBuffer;
      }

      win.AudioContext = MockAudioContext;

      try {
        const controller = new PitchShifterController();
        const audio = document.createElement("audio");
        controller.attach(audio);

        // Neutral/idle states (pitch === 0 and reverb === 0 / disabled)
        controller.update({
          pitchSemitones: 0,
          isPitchLinked: true,
          isReverbEnabled: false,
          reverbLevel: 0,
        });
        controller.update({
          pitchSemitones: 0,
          isPitchLinked: false,
          isReverbEnabled: false,
          reverbLevel: 0,
        });
        controller.update({
          pitchSemitones: 0,
          isPitchLinked: false,
          isReverbEnabled: true,
          reverbLevel: 0,
        });

        expect(createConvolver).not.toHaveBeenCalled();
        expect(createBufferSource).not.toHaveBeenCalled();

        // Contrast check: enabling pitch shift & reverb lazily creates the 12 sources + ConvolverNode
        controller.update({
          pitchSemitones: -3,
          isPitchLinked: false,
          isReverbEnabled: true,
          reverbLevel: 0.4,
        });

        expect(createConvolver).toHaveBeenCalledTimes(1);
        expect(createBufferSource).toHaveBeenCalledTimes(12);

        // Returning to idle schedules disposal of the 12 sources and convolver
        controller.update({
          pitchSemitones: 0,
          isPitchLinked: true,
          isReverbEnabled: false,
          reverbLevel: 0,
        });
        vi.advanceTimersByTime(150);
        for (const call of createBufferSource.mock.results) {
          expect(call.value.stop).toHaveBeenCalled();
        }
      } finally {
        win.__moodm_audio_context = prevCtx;
        win.__moodm_media_source_node = prevSource;
        win.__moodm_pitch_graph = prevGraph;
        win.__moodm_vocal_analyser = prevAnalyser;
      }
    });
  });
});
