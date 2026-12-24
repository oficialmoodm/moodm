import type { OAuthEnvironment } from './auth.ts';
import { checkRateLimit, clientIp } from './security-helpers.ts';

export interface MetaEnv extends OAuthEnvironment {
  DB: D1Database;
  LASTFM_API_KEY?: string;
  ACOUSTID_API_KEY?: string;
}

const json = (data: unknown, status = 200) => Response.json(data, { status });

export async function handleMeta(request: Request, env: MetaEnv): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const ip = clientIp(request);

  if (path === '/v1/meta/track' && request.method === 'GET') {
    const limit = await checkRateLimit(env.DB, `meta:track:${ip}`, 60, 60_000);
    if (!limit.allowed) {
      return json({ message: 'Demasiadas consultas de metadatos. Espera un momento.' }, 429);
    }

    const title = (url.searchParams.get('title') || '').trim().slice(0, 160);
    const artist = (url.searchParams.get('artist') || '').trim().slice(0, 160);
    if (!title || !artist) return json({ track: null }, 400);

    const apiKey = env.LASTFM_API_KEY;
    if (!apiKey) {
      return json({ configured: false, track: null }, 503);
    }

    try {
      const params = new URLSearchParams({
        method: 'track.getInfo',
        api_key: apiKey,
        artist,
        track: title,
        autocorrect: '1',
        format: 'json',
      });
      const res = await fetch(`https://ws.audioscrobbler.com/2.0/?${params.toString()}`);
      if (!res.ok) return json({ track: null }, 502);
      const data: any = await res.json();
      const tr = data?.track;
      if (!tr) return json({ track: null });
      const images: any[] = Array.isArray(tr.album?.image) ? tr.album.image : [];
      const bestImg = images.slice().reverse().find((img) => typeof img?.['#text'] === 'string' && img['#text'].trim());
      const rawTags: any[] = Array.isArray(tr.toptags?.tag) ? tr.toptags.tag : [];
      return json({
        track: {
          title: tr.name,
          artist: tr.artist?.name || artist,
          album: tr.album?.title,
          coverUrl: bestImg?.['#text'] || undefined,
          tags: rawTags.map((t) => String(t?.name || '').trim()).filter(Boolean).slice(0, 12),
          listeners: Number(tr.listeners) || undefined,
        },
      });
    } catch {
      return json({ track: null }, 502);
    }
  }

  if (path === '/v1/meta/acoustid' && request.method === 'POST') {
    const limit = await checkRateLimit(env.DB, `meta:acoustid:${ip}`, 30, 60_000);
    if (!limit.allowed) {
      return json({ message: 'Demasiadas consultas de identificación.' }, 429);
    }

    const apiKey = env.ACOUSTID_API_KEY;
    if (!apiKey) {
      return json({ configured: false, match: null }, 503);
    }

    let body: { fingerprint?: string; durationSec?: number };
    try {
      body = await request.json();
    } catch {
      return json({ match: null }, 400);
    }

    const fingerprint = String(body.fingerprint || '').trim();
    const durationSec = Math.round(Number(body.durationSec || 0));
    if (!fingerprint || durationSec <= 0 || fingerprint.length > 32768) {
      return json({ match: null }, 400);
    }

    try {
      const params = new URLSearchParams({
        client: apiKey,
        meta: 'recordings+releasegroups',
        duration: String(durationSec),
        fingerprint,
      });
      const res = await fetch(`https://api.acoustid.org/v2/lookup?${params.toString()}`);
      if (!res.ok) return json({ match: null }, 502);
      const data: any = await res.json();
      const best = Array.isArray(data?.results) ? data.results[0] : null;
      const rec = Array.isArray(best?.recordings) ? best.recordings[0] : null;
      if (!rec) return json({ match: null });
      return json({
        match: {
          recordingId: rec.id,
          title: rec.title,
          artist: Array.isArray(rec.artists)
            ? rec.artists.map((a: any) => a?.name).filter(Boolean).join(', ')
            : undefined,
        },
      });
    } catch {
      return json({ match: null }, 502);
    }
  }

  return json({ message: 'Ruta de metadatos no encontrada.' }, 404);
}
