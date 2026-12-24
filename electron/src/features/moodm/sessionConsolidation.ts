export interface ConsolidatableSession {
  Id: string;
  TrackId: string;
  Title: string;
  Artist: string;
  Album: string;
  Source: string;
  StartedAt: string;
  ListenedMs: number;
  PositionStartMs?: number;
  PositionEndMs: number;
  DurationMs: number;
  ArtworkPath?: string;
  Genres?: string[];
  EndedAt?: string | null;
  EndReason?: string | null;
  RepeatCandidate?: boolean;
  Completed?: boolean;
  Excluded?: boolean;
}

const EPHEMERAL_BUFFER_TITLES = /^(conectando|connecting|cargando|loading|buffering)[….…\s]*$/i;

export function cleanArtistAndAlbum(artistRaw: string, albumRaw: string): { artist: string; album: string } {
  let artist = (artistRaw || '').trim();
  let album = (albumRaw || '').trim();

  // Windows SMTC frequently packs "Artist — Album" inside the Artist field.
  if (artist.includes(' — ') || artist.includes(' – ')) {
    const parts = artist.split(/\s+[—–]\s+/);
    artist = parts[0].trim();
    if (!album && parts[1]) {
      album = parts.slice(1).join(' — ').trim();
    }
  }

  return { artist, album };
}

/**
 * Non-destructively sanitizes and consolidates fragmented listening sessions in memory
 * WITHOUT modifying or touching local storage on disk.
 * Fixes:
 * 1. "Artist — Album" combined strings from Windows SMTC.
 * 2. Transient buffering titles ("Conectando…") splitting an active track play.
 * 3. Micro-fragmented polling/ReadError duplicate rows for the same song play.
 */
export function consolidateListeningSessions<T extends ConsolidatableSession>(rawSessions: readonly T[]): T[] {
  if (!Array.isArray(rawSessions) || rawSessions.length === 0) return [];

  // Sort chronologically (oldest to newest) to merge consecutive micro-fragments of the same play.
  const sorted = [...rawSessions].sort((a, b) => Date.parse(a.StartedAt) - Date.parse(b.StartedAt));
  const consolidated: T[] = [];

  for (const raw of sorted) {
    if (!raw || !raw.Title) continue;
    const trimmedTitle = raw.Title.trim();
    if (!trimmedTitle) continue;

    // Transient SMTC buffering titles must not sit between two fragments of the same song and split them.
    if (EPHEMERAL_BUFFER_TITLES.test(trimmedTitle) && (raw.ListenedMs ?? 0) < 5000) {
      continue;
    }

    const { artist: cleanArtist, album: cleanAlbum } = cleanArtistAndAlbum(raw.Artist, raw.Album);

    const session: T = {
      ...raw,
      Title: trimmedTitle,
      Artist: cleanArtist,
      Album: cleanAlbum,
    };

    const prev = consolidated[consolidated.length - 1];
    if (prev) {
      const sameTrack =
        (prev.TrackId && session.TrackId && prev.TrackId === session.TrackId) ||
        (prev.Title.toLowerCase() === session.Title.toLowerCase() &&
          prev.Artist.toLowerCase() === session.Artist.toLowerCase());

      if (sameTrack && prev.Source === session.Source && !prev.Excluded && !session.Excluded && !session.RepeatCandidate) {
        const prevEnd = prev.EndedAt ? Date.parse(prev.EndedAt) : Date.parse(prev.StartedAt) + (prev.ListenedMs || 0);
        const currStart = Date.parse(session.StartedAt) || prevEnd;
        const signedGapMs = currStart - prevEnd;
        const gapMs = Math.abs(signedGapMs);
        const prevPosEnd = prev.PositionEndMs ?? 0;
        const currPosStart = session.PositionStartMs ?? 0;
        const posDelta = currPosStart - prevPosEnd;

        // Recover verified continuous playback time dropped during brief SMTC ReadError polling restarts.
        const recoveredGapMs =
          signedGapMs > 50 &&
          signedGapMs < 15_000 &&
          prevPosEnd > 0 &&
          currPosStart > prevPosEnd &&
          posDelta <= signedGapMs + 2500
            ? Math.min(signedGapMs, posDelta)
            : 0;

        const hasKnownDuration = (prev.DurationMs || 0) > 0 || (session.DurationMs || 0) > 0;
        const trackDur = Math.max(prev.DurationMs || 0, session.DurationMs || 0, 180_000);
        const mergedMs = (prev.ListenedMs || 0) + recoveredGapMs + (session.ListenedMs || 0);

        const withinStandardWindow = gapMs < 240_000 && mergedMs <= trackDur * 1.35;
        const unknownDurationReadErrorContinuation =
          !hasKnownDuration &&
          gapMs < 15_000 &&
          (session.EndReason === 'ReadError' || prev.EndReason === 'ReadError') &&
          currPosStart >= Math.max(0, prevPosEnd - 2000) &&
          mergedMs <= 1_200_000;

        if (withinStandardWindow || unknownDurationReadErrorContinuation) {
          prev.ListenedMs = mergedMs;
          prev.PositionEndMs = Math.max(prev.PositionEndMs || 0, session.PositionEndMs || 0);
          prev.DurationMs = Math.max(prev.DurationMs || 0, session.DurationMs || 0);
          prev.EndedAt = session.EndedAt || prev.EndedAt;
          if (session.EndReason) prev.EndReason = session.EndReason;
          if (session.Completed) prev.Completed = true;
          if (!prev.ArtworkPath && session.ArtworkPath) prev.ArtworkPath = session.ArtworkPath;
          if (!prev.Album && session.Album) prev.Album = session.Album;
          continue;
        } else if (recoveredGapMs > 0) {
          prev.ListenedMs = (prev.ListenedMs || 0) + recoveredGapMs;
        }
      }
    }

    consolidated.push(session);
  }

  // Short fragments are real listening time too. Discarding each one can erase
  // hours when the Windows media session reconnects frequently.
  return consolidated.reverse();
}
