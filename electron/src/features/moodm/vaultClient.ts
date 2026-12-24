import type { Track } from "@/shared/types";
import { lyricsCache } from "@/features/lyrics";

export interface VaultTrackItem {
  trackId: string;
  title: string;
  artist: string;
  album: string;
  durationMs: number;
  savedAt: string;
  coverData?: string;
  hasLyrics: boolean;
  sizeBytes: number;
  filePath: string;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  let binary = "";
  const bytes = new Uint8Array(buffer);
  const len = bytes.byteLength;
  const chunkSize = 0x8000;
  for (let i = 0; i < len; i += chunkSize) {
    binary += String.fromCharCode.apply(
      null,
      bytes.subarray(i, Math.min(i + chunkSize, len)) as unknown as number[]
    );
  }
  return btoa(binary);
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const arrayBuffer = await blob.arrayBuffer();
  return arrayBufferToBase64(arrayBuffer);
}

const savingTrackIds = new Set<string>();

/**
 * Encrypts and persists user-owned audio sources (local file / Blob / ArrayBuffer / authorized stream)
 * into the encrypted Moodm Vault. Third-party external stream scraping is intentionally disallowed.
 */
export async function saveTrackToVault(
  track: Track,
  audioSource?: Blob | ArrayBuffer,
  mimeType?: string
): Promise<boolean> {
  if (!window.moodmElectron?.vaultSaveTrack || !track || !track.id) return false;
  if (savingTrackIds.has(track.id)) return false;
  savingTrackIds.add(track.id);

  try {
    let audioBase64 = "";
    let finalMime = mimeType || "audio/webm";

    if (audioSource instanceof Blob) {
      audioBase64 = await blobToBase64(audioSource);
      if (audioSource.type) finalMime = audioSource.type;
    } else if (audioSource instanceof ArrayBuffer) {
      audioBase64 = arrayBufferToBase64(audioSource);
    } else if (
      track.sourceUrl &&
      (track.sourceUrl.startsWith("blob:") ||
        track.sourceUrl.startsWith("moodm-media://") ||
        track.sourceUrl.startsWith("file://"))
    ) {
      try {
        const res = await fetch(track.sourceUrl);
        const blob = await res.blob();
        audioBase64 = await blobToBase64(blob);
        if (blob.type) finalMime = blob.type;
      } catch {}
    }

    if (!audioBase64) {
      return false;
    }

    // Try to get lyrics from cache
    let lyrics: { syncedLyrics?: string | null; plainLyrics?: string | null; instrumental?: boolean } | undefined;
    const cachedItem = lyricsCache.get(track.id);
    if (cachedItem?.candidate?.lyrics?.content) {
      lyrics = {
        syncedLyrics: cachedItem.candidate.lyrics.content,
        plainLyrics: cachedItem.candidate.lyrics.content,
        instrumental: false,
      };
    }

    const artistName =
      typeof track.artists === "string"
        ? track.artists
        : Array.isArray(track.artists)
          ? (track.artists as any).map((a: any) => a.name || a).join(", ")
          : "Desconocido";
    const albumName =
      typeof (track as any).album === "string"
        ? (track as any).album
        : (track as any).album?.title || "Sencillo";

    const res = await window.moodmElectron.vaultSaveTrack({
      trackId: track.id,
      title: track.title,
      artist: artistName,
      album: albumName,
      durationMs: track.durationMs || 0,
      coverData: track.coverUrl,
      lyrics,
      audioBase64,
      audioMime: finalMime,
    });

    return res.ok;
  } catch (err) {
    console.warn("[vaultClient] saveTrackToVault error:", err);
    return false;
  } finally {
    savingTrackIds.delete(track.id);
  }
}

/**
 * Observed external player sessions do not automatically scrape or store copyrighted audio streams.
 * Only explicit user-imported or owned audio files can be archived into the vault.
 */
export async function autoArchiveObservedSession(_session: {
  TrackId: string;
  Title: string;
  Artist: string;
  Album?: string;
  DurationMs?: number;
  ArtworkPath?: string;
}): Promise<void> {
  return;
}
