import { useEffect, useMemo, useState } from 'react';
import { parseRawLyrics } from '@/features/lyrics/engine/lyricsParser';
import {
  fetchLyricsUnified,
  findActiveLyricIndex,
  getCachedLyricsEntry,
  LYRICS_LEAD_MS,
  makeLyricsKey,
  subscribeLyricsService,
  type UnifiedLyricsEntry,
} from '@/features/lyrics/lyricsService';
import { useMoodmLyricOffsets } from './lyricOffsets';

export function useCurrentLyricPreview(params: {
  title?: string;
  artist?: string;
  durationMs?: number;
  positionMs?: number;
  trackId?: string;
}): { line: string; hasLyrics: boolean } {
  const { title = '', artist = '', durationMs = 0, positionMs = 0, trackId } = params;
  const key = title ? makeLyricsKey(title, artist) : '';
  const offset = useMoodmLyricOffsets((s) => (trackId ? s.offsets[trackId] ?? 0 : 0));

  const [entry, setEntry] = useState<UnifiedLyricsEntry | null>(() =>
    key && title ? getCachedLyricsEntry(title, artist) : null
  );

  useEffect(() => {
    if (!key || !title) {
      setEntry(null);
      return;
    }

    const cached = getCachedLyricsEntry(title, artist);
    if (cached) {
      setEntry(cached);
    } else {
      setEntry(null);
    }

    const controller = new AbortController();
    const unsub = subscribeLyricsService((updatedKey, updatedEntry) => {
      if (updatedKey === key && !controller.signal.aborted) {
        setEntry(updatedEntry);
      }
    });

    if (!cached) {
      void fetchLyricsUnified({
        title,
        artist,
        durationMs: durationMs || 0,
        trackId,
        signal: controller.signal,
      })
        .then((res) => {
          if (!controller.signal.aborted) {
            setEntry(res);
          }
        })
        .catch(() => {});
    }

    return () => {
      controller.abort();
      unsub();
    };
  }, [key]);

  const syncedLines = useMemo(() => {
    if (!entry || entry.key !== key || !entry.syncedLyrics) return [];
    return parseRawLyrics(entry.syncedLyrics, 'lrc', durationMs).syncedLines || [];
  }, [entry, key, durationMs]);

  if (!title) return { line: '', hasLyrics: false };
  if (syncedLines.length > 0) {
    const targetMs = Math.max(0, positionMs + offset + LYRICS_LEAD_MS);
    const idx = findActiveLyricIndex(syncedLines, targetMs);
    const chosen = idx >= 0 ? syncedLines[idx] : syncedLines[0];
    const cleanText = (chosen?.text || '').replace(/^\s*\[[^\]]+\]\s*/, '').trim();
    return { line: cleanText || '♪', hasLyrics: true };
  }
  if (entry?.key === key && entry.plainLyrics) {
    return { line: 'Ver letra completa', hasLyrics: true };
  }
  return { line: '', hasLyrics: false };
}
