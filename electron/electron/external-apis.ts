import { getAccountsOrigin } from "./endpoints.js";

/**
 * External track lookup helpers for Moodm desktop.
 * API keys stay strictly on the server (or optional local env vars during development);
 * client builds never embed third-party secrets or internal operator identifiers.
 */

export interface LastFmTrackMetadata {
  title?: string;
  artist?: string;
  album?: string;
  coverUrl?: string;
  tags: string[];
  listeners?: number;
}

export async function fetchLastFmTrackInfo(title: string, artist: string): Promise<LastFmTrackMetadata | null> {
  const cleanTitle = title.trim();
  const cleanArtist = artist.trim();
  if (!cleanTitle || !cleanArtist) return null;

  try {
    const localKey = process.env.LASTFM_API_KEY?.trim();
    if (localKey) {
      const params = new URLSearchParams({
        method: "track.getInfo",
        api_key: localKey,
        artist: cleanArtist,
        track: cleanTitle,
        autocorrect: "1",
        format: "json",
      });
      const res = await fetch(`https://ws.audioscrobbler.com/2.0/?${params.toString()}`, {
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) return null;
      const json: any = await res.json();
      const tr = json?.track;
      if (!tr) return null;
      const images: any[] = Array.isArray(tr.album?.image) ? tr.album.image : [];
      const bestImg = images.slice().reverse().find((img) => typeof img?.["#text"] === "string" && img["#text"].trim());
      const rawTags: any[] = Array.isArray(tr.toptags?.tag) ? tr.toptags.tag : [];
      return {
        title: tr.name,
        artist: tr.artist?.name || cleanArtist,
        album: tr.album?.title,
        coverUrl: bestImg?.["#text"] || undefined,
        tags: rawTags.map((t) => String(t?.name || "").trim()).filter(Boolean),
        listeners: Number(tr.listeners) || undefined,
      };
    }

    const origin = getAccountsOrigin();
    const proxyParams = new URLSearchParams({ title: cleanTitle, artist: cleanArtist });
    const proxyRes = await fetch(`${origin}/v1/meta/track?${proxyParams.toString()}`, {
      signal: AbortSignal.timeout(6000),
    });
    if (!proxyRes.ok) return null;
    const proxyJson: any = await proxyRes.json();
    return proxyJson?.track || null;
  } catch {
    return null;
  }
}

export async function lookupAcoustId(
  fingerprint: string,
  durationSec: number,
): Promise<{ title?: string; artist?: string; recordingId?: string } | null> {
  const cleanFp = fingerprint.trim();
  if (!cleanFp || durationSec <= 0) return null;

  try {
    const localKey = process.env.ACOUSTID_API_KEY?.trim();
    if (localKey) {
      const params = new URLSearchParams({
        client: localKey,
        meta: "recordings+releasegroups",
        duration: String(Math.round(durationSec)),
        fingerprint: cleanFp,
      });
      const res = await fetch(`https://api.acoustid.org/v2/lookup?${params.toString()}`, {
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) return null;
      const json: any = await res.json();
      const best = Array.isArray(json?.results) ? json.results[0] : null;
      const rec = Array.isArray(best?.recordings) ? best.recordings[0] : null;
      if (!rec) return null;
      return {
        recordingId: rec.id,
        title: rec.title,
        artist: Array.isArray(rec.artists)
          ? rec.artists.map((a: any) => a?.name).filter(Boolean).join(", ")
          : undefined,
      };
    }

    const origin = getAccountsOrigin();
    const proxyRes = await fetch(`${origin}/v1/meta/acoustid`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fingerprint: cleanFp, durationSec: Math.round(durationSec) }),
      signal: AbortSignal.timeout(8000),
    });
    if (!proxyRes.ok) return null;
    const proxyJson: any = await proxyRes.json();
    return proxyJson?.match || null;
  } catch {
    return null;
  }
}
