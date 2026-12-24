import { useEffect, useMemo, useRef, useState } from "react";
import { playerEngine } from "@/features/player/engine/playerEngine";
import { usePlayerStore } from "@/features/player/store/playerStore";
import {
  useIsTrackLiked,
  useLikeTrack,
  useUnlikeTrack,
} from "@/features/library/hooks";
import { useCoverSrc } from "@/features/covers";
import { useLyricsStore } from "@/features/lyrics";
import { useCustomTracksStore } from "@/features/library/store/customTracksStore";
import { artworkPalette } from "@/features/moodm/atmosphere";
import type {
  OverlayAction,
  OverlayStatePayload,
} from "../contracts";
import { useOverlaySettingsStore } from "../store/overlaySettingsStore";

export function useOverlaySync() {
  const status = usePlayerStore((s) => s.status);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const durationMs = usePlayerStore((s) => s.durationMs);
  const volume = usePlayerStore((s) => s.volume);
  const overrides = useCustomTracksStore((s) => s.overrides);
  const trackOverride = currentTrack?.id ? overrides[currentTrack.id] : undefined;
  const rawCoverUrl = trackOverride?.coverUrl || currentTrack?.coverUrl;
  const effectiveCover = useCoverSrc(rawCoverUrl);
  const isLiked = useIsTrackLiked(currentTrack?.id);
  const likeMutation = useLikeTrack();
  const unlikeMutation = useUnlikeTrack();
  const isTogglingLikeRef = useRef(false);

  const syncedLines = useLyricsStore((s) => s.syncedLines);
  const activeLineIndex = useLyricsStore((s) => s.activeLineIndex);
  const [coverPalette, setCoverPalette] = useState<{ primary: string; secondary: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const finalCover = effectiveCover || rawCoverUrl || "";
    if (!finalCover) {
      setCoverPalette(null);
      return;
    }
    void artworkPalette(finalCover).then((p) => {
      if (!cancelled && p) {
        setCoverPalette({
          primary: p.primary.join(" "),
          secondary: p.secondary.join(" "),
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [effectiveCover, rawCoverUrl]);

  // Sync settings on mount
  useEffect(() => {
    const s = useOverlaySettingsStore.getState();
    window.moodmElectron?.updateOverlaySettings?.({
      enabled: s.enabled,
      position: s.position,
      shortcut: s.shortcut,
      autoShowOnMinimize: s.autoShowOnMinimize,
      alwaysOnTop: s.alwaysOnTop,
      widgetStyle: s.widgetStyle,
      widgetTheme: s.widgetTheme,
    });
  }, []);

  // Listen for actions from overlay
  useEffect(() => {
    if (!window.moodmElectron?.onOverlayAction) return;

    const cleanup = window.moodmElectron.onOverlayAction((action: OverlayAction) => {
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
          void playerEngine.skipNext();
          break;
        case "prev":
          void playerEngine.skipPrevious();
          break;
        case "seek":
          if (typeof action.payload?.positionMs === "number") {
            playerEngine.seek(action.payload.positionMs);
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
        case "volumeUp": {
          const current = usePlayerStore.getState().volume;
          const next = Math.min(1, Math.round((current + 0.05) * 100) / 100);
          playerEngine.setVolume(next);
          break;
        }
        case "volumeDown": {
          const current = usePlayerStore.getState().volume;
          const next = Math.max(0, Math.round((current - 0.05) * 100) / 100);
          playerEngine.setVolume(next);
          break;
        }
        case "setVolume": {
          if (typeof action.payload?.volume === "number") {
            const next = Math.min(1, Math.max(0, action.payload.volume));
            playerEngine.setVolume(next);
          }
          break;
        }
        case "focusMainWindow":
          break;
      }
    });

    return cleanup;
  }, [currentTrack, isLiked, likeMutation, unlikeMutation]);

  const mappedLyricsLines = useMemo(
    () => syncedLines.map((l) => ({ timeMs: l.timeMs, text: l.text })),
    [syncedLines],
  );

  const trackInfo = useMemo(() => {
    if (!currentTrack) return null;
    const artistName =
      trackOverride?.artists ||
      (currentTrack.artists && typeof currentTrack.artists === "string" ? currentTrack.artists : "") ||
      ((currentTrack as any)?.artist && typeof (currentTrack as any).artist === "string" ? (currentTrack as any).artist : "") ||
      (Array.isArray(currentTrack.artistList) && currentTrack.artistList.length > 0
        ? currentTrack.artistList
            .map((a: any) => (typeof a === "string" ? a : a?.name))
            .filter(Boolean)
            .join(", ")
        : "") ||
      "";
    const finalCover = effectiveCover || rawCoverUrl || "";
    return {
      id: currentTrack.id,
      title: trackOverride?.title || currentTrack.title,
      artist: artistName,
      album:
        typeof currentTrack.album === "string"
          ? currentTrack.album
          : currentTrack.album?.title,
      cover: finalCover,
      coverUrl: finalCover,
      durationMs: currentTrack.durationMs || durationMs,
    };
  }, [currentTrack, trackOverride, effectiveCover, rawCoverUrl, durationMs]);

  // Push structural updates to overlay without subscribing to high-frequency positionMs ticks
  useEffect(() => {
    if (!window.moodmElectron?.overlayUpdateState) return;

    const payload: OverlayStatePayload = {
      status,
      track: trackInfo,
      positionMs: usePlayerStore.getState().positionMs,
      durationMs,
      volume,
      isLiked,
      accentPrimary: coverPalette?.primary,
      accentSecondary: coverPalette?.secondary,
      lyricsLines: mappedLyricsLines,
      activeLineIndex,
    };

    window.moodmElectron.overlayUpdateState(payload);
  }, [
    status,
    durationMs,
    volume,
    trackInfo,
    coverPalette,
    isLiked,
    mappedLyricsLines,
    activeLineIndex,
  ]);
}

