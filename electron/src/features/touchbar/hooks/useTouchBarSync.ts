import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { playerEngine } from "@/features/player/engine/playerEngine";
import { usePlayerStore } from "@/features/player/store/playerStore";
import { useLyricsStore } from "@/features/lyrics";
import {
  useIsTrackLiked,
  useLikeTrack,
  useUnlikeTrack,
} from "@/features/library/hooks";
import type {
  TouchBarAction,
  TouchBarActiveLine,
  TouchBarStatePayload,
  TouchBarWordData,
} from "../contracts";

export function useTouchBarSync() {
  const isMac = typeof window !== "undefined" && window.moodmElectron?.platform === "darwin";
  const navigate = useNavigate();
  const location = useLocation();
  const status = usePlayerStore((s) => s.status);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const durationMs = usePlayerStore((s) => s.durationMs);
  const volume = usePlayerStore((s) => s.volume);
  const shuffle = usePlayerStore((s) => s.shuffle);
  const repeat = usePlayerStore((s) => s.repeat);
  const fullscreen = usePlayerStore((s) => s.fullscreen);

  const syncedLines = useLyricsStore((s) => s.syncedLines);
  const offsetMs = useLyricsStore((s) => s.offsetMs);
  const activeLineIndex = useLyricsStore((s) => s.activeLineIndex);
  const isLiked = useIsTrackLiked(currentTrack?.id);
  const likeMutation = useLikeTrack();
  const unlikeMutation = useUnlikeTrack();
  const isTogglingLikeRef = useRef(false);
  const lastStateSentRef = useRef<string>("");
  const lastNonMacStatusRef = useRef<string | null>(null);
  const [syncRequestTick, setSyncRequestTick] = useState(0);

  // Non-macOS path: TouchBar does not exist on Windows/Linux.
  // Forward only minimal { status } transitions for main.ts updateSleepBlocker.
  useEffect(() => {
    if (isMac) return;
    if (!window.moodmElectron?.touchbarUpdateState) return;
    if (lastNonMacStatusRef.current === null && status === "idle") {
      lastNonMacStatusRef.current = status;
      return;
    }
    if (lastNonMacStatusRef.current === status) return;
    lastNonMacStatusRef.current = status;
    window.moodmElectron.touchbarUpdateState({ status } as TouchBarStatePayload);
  }, [isMac, status]);

  useEffect(() => {
    if (!isMac || !window.moodmElectron?.onTouchBarRequestSync) return;
    const cleanup = window.moodmElectron.onTouchBarRequestSync(() => {
      lastStateSentRef.current = "";
      setSyncRequestTick((t) => t + 1);
    });
    return cleanup;
  }, [isMac]);

  useEffect(() => {
    if (!isMac || !window.moodmElectron?.onTouchBarAction) return;

    const cleanup = window.moodmElectron.onTouchBarAction((action: TouchBarAction) => {
      switch (action.type) {
        case "togglePlay":
          void playerEngine.togglePlayPause();
          break;
        case "play":
          void playerEngine.resume();
          break;
        case "pause":
          playerEngine.pause();
          break;
        case "next":
          void playerEngine.skipNext(true);
          break;
        case "prev":
          void playerEngine.skipPrevious();
          break;
        case "seek":
          if (typeof action.payload?.positionMs === "number") {
            const targetMs = action.payload.positionMs;
            playerEngine.seek(targetMs);
            const lines = useLyricsStore.getState().syncedLines;
            if (lines && lines.length > 0) {
              let idx = -1;
              for (let i = 0; i < lines.length; i++) {
                const prevEnd =
                  i > 0 && lines[i - 1].words && lines[i - 1].words!.length > 0
                    ? lines[i - 1].words![lines[i - 1].words!.length - 1].endMs
                    : i > 0
                      ? lines[i - 1].timeMs
                      : 0;
                const targetEarlyMs = Math.max(prevEnd, lines[i].timeMs - 600);
                if (targetEarlyMs <= targetMs) {
                  idx = i;
                } else {
                  break;
                }
              }
              useLyricsStore.getState().setActiveLineIndex(idx >= 0 ? idx : null);
            }
          }
          break;
        case "volume":
          if (typeof action.payload?.volume === "number") {
            playerEngine.setVolume(action.payload.volume);
          }
          break;
        case "toggleShuffle":
          playerEngine.setShuffle(!playerEngine.getSnapshot().shuffle);
          break;
        case "toggleFullscreen": {
          const currentFs = usePlayerStore.getState().fullscreen || location.pathname === "/player";
          if (currentFs) {
            if (location.pathname === "/player") {
              navigate(-1);
            } else {
              usePlayerStore.getState().setFullscreen(false);
            }
          } else {
            usePlayerStore.getState().setFullscreen(true);
          }
          break;
        }
        case "adjustOffset":
          if (typeof action.payload?.deltaMs === "number") {
            useLyricsStore.getState().adjustOffset(action.payload.deltaMs);
          }
          break;
        case "like":
          if (currentTrack && !isTogglingLikeRef.current) {
            isTogglingLikeRef.current = true;
            const onSettled = () => {
              isTogglingLikeRef.current = false;
            };
            if (isLiked) {
              unlikeMutation.mutate(currentTrack.id, { onSettled });
            } else {
              likeMutation.mutate(currentTrack.id, { onSettled });
            }
          }
          break;
        case "navigate":
          if (action.payload?.route) {
            navigate(action.payload.route);
          }
          break;
      }
    });

    return cleanup;
  }, [isMac, currentTrack, isLiked, likeMutation, unlikeMutation, navigate, location.pathname]);

  // macOS-only lyric active-line rAF loop: runs ONLY while playing, visible, and syncedLines exist
  useEffect(() => {
    if (!isMac || status !== "playing" || syncedLines.length === 0) return;

    let rafId = 0;
    let lastCalculatedIdx = -1;

    const syncLoop = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        rafId = 0;
        return;
      }

      const audioEl =
        typeof document !== "undefined"
          ? (document.getElementById("moodm-audio") as HTMLAudioElement | null)
          : null;

      if (audioEl && !Number.isNaN(audioEl.currentTime)) {
        const currentMs = audioEl.currentTime * 1000;
        const lines = useLyricsStore.getState().syncedLines;
        if (lines && lines.length > 0) {
          let idx = -1;
          for (let i = 0; i < lines.length; i++) {
            const prevEnd =
              i > 0 && lines[i - 1].words && lines[i - 1].words!.length > 0
                ? lines[i - 1].words![lines[i - 1].words!.length - 1].endMs
                : i > 0
                  ? lines[i - 1].timeMs
                  : 0;
            const targetEarlyMs = Math.max(prevEnd, lines[i].timeMs - 600);
            if (targetEarlyMs <= currentMs) {
              idx = i;
            } else {
              break;
            }
          }

          if (idx !== lastCalculatedIdx) {
            lastCalculatedIdx = idx;
            useLyricsStore.getState().setActiveLineIndex(idx >= 0 ? idx : null);
          }
        }
      }

      rafId = requestAnimationFrame(syncLoop);
    };

    const handleVisibility = () => {
      if (typeof document === "undefined") return;
      if (document.visibilityState === "visible" && rafId === 0) {
        rafId = requestAnimationFrame(syncLoop);
      } else if (document.visibilityState === "hidden" && rafId !== 0) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    if (typeof document === "undefined" || document.visibilityState === "visible") {
      rafId = requestAnimationFrame(syncLoop);
    }
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", handleVisibility);
    }

    return () => {
      if (rafId !== 0) cancelAnimationFrame(rafId);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", handleVisibility);
      }
    };
  }, [isMac, status, syncedLines.length]);

  const mappedSyncedLines = useMemo<TouchBarActiveLine[]>(() => {
    if (!isMac || syncedLines.length === 0) return [];
    return syncedLines.map((l) => ({
      text: l.text,
      timeMs: l.timeMs,
      durationMs: l.durationMs,
      isInstrumental: Boolean(
        l.isInstrumental ||
        (l.text.trim() === "" && (!l.words || l.words.length === 0)) ||
        l.text.trim() === "♪"
      ),
      words: l.words?.map((w) => ({
        text: w.text,
        timeMs: w.timeMs,
        endMs: w.endMs,
      })),
    }));
  }, [isMac, syncedLines]);

  useEffect(() => {
    if (!isMac || !window.moodmElectron?.touchbarUpdateState) return;

    let activeLine: TouchBarActiveLine | null = null;
    let nextLyricText = "";
    let activeIndex = -1;

    const audioEl =
      typeof document !== "undefined"
        ? (document.getElementById("moodm-audio") as HTMLAudioElement | null)
        : null;
    const currentAudioMs =
      audioEl && !Number.isNaN(audioEl.currentTime) && !audioEl.seeking
        ? Math.round(audioEl.currentTime * 1000)
        : usePlayerStore.getState().positionMs;

    if (syncedLines.length > 0) {
      if (
        typeof activeLineIndex === "number" &&
        activeLineIndex >= 0 &&
        activeLineIndex < syncedLines.length
      ) {
        activeIndex = activeLineIndex;
      } else {
        for (let i = 0; i < syncedLines.length; i++) {
          const prevEnd =
            i > 0 && syncedLines[i - 1].words && syncedLines[i - 1].words!.length > 0
              ? syncedLines[i - 1].words![syncedLines[i - 1].words!.length - 1].endMs
              : i > 0
                ? syncedLines[i - 1].timeMs
                : 0;
          const targetEarlyMs = Math.max(prevEnd, syncedLines[i].timeMs - 600);
          if (targetEarlyMs <= currentAudioMs) {
            activeIndex = i;
          } else {
            break;
          }
        }
      }

      if (activeIndex >= 0) {
        const line = syncedLines[activeIndex];
        const nextLine = syncedLines[activeIndex + 1];
        const upcomingLine = syncedLines.slice(activeIndex + 1).find((l) => Boolean(l.text && l.text.trim()));
        nextLyricText = upcomingLine?.text || "";

        const lineDurationMs = nextLine
          ? Math.max(800, nextLine.timeMs - line.timeMs)
          : 4000;

        const words: TouchBarWordData[] = [];
        if (line.words && line.words.length > 0) {
          const rawWords = line.words;
          const lineText = line.text || "";
          let charCursor = 0;

          for (let i = 0; i < rawWords.length; i++) {
            const w = rawWords[i];
            if (!w || !w.text) continue;

            if (w.text.trim().length === 0) {
              if (words.length > 0) {
                words[words.length - 1].text += w.text;
              }
              continue;
            }

            const cleanText = w.text.trim();
            const foundIdx = lineText.indexOf(cleanText, charCursor);

            let isContinuationOfPrevWord = false;
            if (words.length > 0) {
              const prev = words[words.length - 1];
              const prevEndsSpace = /\s$/.test(prev.text);
              const currStartsSpace = /^\s/.test(w.text);

              if (foundIdx >= 0) {
                const textBetween = lineText.slice(charCursor, foundIdx);
                const hasSpaceBetween = /\s/.test(textBetween);
                if (!hasSpaceBetween && !prevEndsSpace && !currStartsSpace) {
                  isContinuationOfPrevWord = true;
                }
              } else if (!prevEndsSpace && !currStartsSpace) {
                isContinuationOfPrevWord = true;
              }
            }

            if (foundIdx >= 0) {
              charCursor = foundIdx + cleanText.length;
            }

            if (isContinuationOfPrevWord && words.length > 0) {
              const prev = words[words.length - 1];
              prev.text += w.text;
              prev.endMs = Math.max(prev.endMs, w.endMs);
            } else {
              words.push({
                text: w.text,
                timeMs: w.timeMs,
                endMs: w.endMs,
              });
            }
          }
        }

        const isInstrumental = Boolean(
          line.isInstrumental ||
          (line.text.trim() === "" && (!line.words || line.words.length === 0)) ||
          line.text.trim() === "♪"
        );

        activeLine = {
          text: line.text,
          timeMs: line.timeMs,
          durationMs: line.durationMs || lineDurationMs,
          words,
          isInstrumental,
        };
      } else {
        const firstLine = syncedLines[0];
        if (firstLine && firstLine.timeMs > 3000 && currentAudioMs < firstLine.timeMs - 600) {
          activeLine = {
            text: "",
            timeMs: 0,
            durationMs: firstLine.timeMs,
            words: [],
            isInstrumental: true,
          };
          nextLyricText = firstLine.text || "";
        } else {
          nextLyricText = firstLine?.text || "";
        }
      }
    }

    const hasSyncedLyrics =
      syncedLines.length > 0 &&
      syncedLines.some(
        (l) => (l.timeMs ?? 0) > 0 || Boolean((l.durationMs ?? 0) > 0 && l.isInstrumental),
      );

    const isFullscreen = location.pathname === "/player" || Boolean(fullscreen);

    const payload: TouchBarStatePayload = {
      status,
      track: currentTrack
        ? {
            id: currentTrack.id,
            title: currentTrack.title,
            artist: currentTrack.artists || "",
            album: currentTrack.album?.title || "",
            cover: currentTrack.coverUrl,
            durationMs: currentTrack.durationMs,
          }
        : null,
      positionMs: currentAudioMs,
      durationMs: durationMs || currentTrack?.durationMs || 0,
      volume,
      isLiked,
      shuffle,
      repeat,
      activeLine: hasSyncedLyrics ? activeLine : null,
      activeLyricText: hasSyncedLyrics ? (activeLine?.text || "") : "",
      nextLyricText: hasSyncedLyrics ? nextLyricText : "",
      offsetMs,
      currentRoute: location.pathname,
      isFullscreen,
      hasSyncedLyrics,
      syncedLines: hasSyncedLyrics ? mappedSyncedLines : [],
      activeIndex,
    };

    const serialized = JSON.stringify({
      s: payload.status,
      id: payload.track?.id,
      p: Math.floor(payload.positionMs / 1000),
      v: Math.round(payload.volume * 100),
      l: payload.isLiked,
      sh: payload.shuffle,
      ly: payload.activeLyricText,
      li: activeIndex,
      fs: payload.isFullscreen,
      sl: payload.hasSyncedLyrics,
      sc: payload.syncedLines?.length || 0,
      r: payload.currentRoute,
    });

    if (serialized !== lastStateSentRef.current) {
      lastStateSentRef.current = serialized;
      window.moodmElectron.touchbarUpdateState(payload);
    }
  }, [
    isMac,
    status,
    durationMs,
    volume,
    shuffle,
    repeat,
    fullscreen,
    currentTrack,
    isLiked,
    syncedLines,
    mappedSyncedLines,
    offsetMs,
    activeLineIndex,
    location.pathname,
    syncRequestTick,
  ]);
}

