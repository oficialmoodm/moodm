import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { app, shell } from "electron";

export const SPOTIFY_REDIRECT_URI = "http://127.0.0.1:43821/spotify/callback";
const SPOTIFY_CALLBACK_PORT = 43821;
const SPOTIFY_SCOPES = [
  "user-read-private",
  "user-read-email",
  "playlist-read-private",
  "playlist-read-collaborative",
  "user-library-read",
  "user-read-recently-played",
  "user-top-read",
].join(" ");

export interface SpotifyProfile {
  id: string;
  displayName: string;
  email?: string;
  country?: string;
  product?: string;
  followers: number;
  avatarUrl?: string;
  externalUrl?: string;
}

export interface SpotifyPlaylistSummary {
  id: string;
  name: string;
  description: string;
  coverUrl: string;
  trackCount: number;
  ownerName: string;
  isPublic: boolean;
  externalUrl: string;
}

export interface SpotifyTrackItem {
  id: string;
  title: string;
  artists: string;
  album: string;
  coverUrl: string;
  durationMs: number;
  previewUrl?: string;
  externalUrl?: string;
  playedAt?: string;
}

export interface SpotifyArtistItem {
  id: string;
  name: string;
  imageUrl: string;
  genres: string[];
  followers: number;
  externalUrl?: string;
}

interface StoredSpotifySession {
  clientId: string;
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  profile: SpotifyProfile | null;
}

export interface SpotifyStatusResponse {
  connected: boolean;
  clientId: string;
  redirectUri: string;
  profile: SpotifyProfile | null;
  expiresAt: number | null;
}

function sessionFilePath(): string {
  return path.join(app.getPath("userData"), "spotify-session.json");
}

function readSession(): StoredSpotifySession | null {
  try {
    const file = sessionFilePath();
    if (!fs.existsSync(file)) return null;
    const raw = fs.readFileSync(file, "utf8");
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.clientId !== "string" || typeof parsed.accessToken !== "string") {
      return null;
    }
    return parsed as StoredSpotifySession;
  } catch {
    return null;
  }
}

function writeSession(session: StoredSpotifySession | null): void {
  const file = sessionFilePath();
  if (!session) {
    try {
      if (fs.existsSync(file)) fs.unlinkSync(file);
    } catch {
      // ignore
    }
    return;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(session, null, 2), "utf8");
}

function base64Url(buf: Buffer): string {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function createPkcePair(): { verifier: string; challenge: string } {
  const verifier = base64Url(crypto.randomBytes(64));
  const challenge = base64Url(crypto.createHash("sha256").update(verifier).digest());
  return { verifier, challenge };
}

async function refreshAccessTokenIfNeeded(session: StoredSpotifySession): Promise<StoredSpotifySession> {
  if (Date.now() < session.expiresAt - 60_000) {
    return session;
  }
  if (!session.refreshToken) {
    return session;
  }
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: session.refreshToken,
    client_id: session.clientId,
  });
  const res = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) {
    throw new Error(`No se pudo renovar el token de Spotify (${res.status})`);
  }
  const data: any = await res.json();
  const updated: StoredSpotifySession = {
    ...session,
    accessToken: String(data.access_token || session.accessToken),
    refreshToken: String(data.refresh_token || session.refreshToken),
    expiresAt: Date.now() + Number(data.expires_in || 3600) * 1000,
  };
  writeSession(updated);
  return updated;
}

async function spotifyApiFetch<T = any>(endpoint: string): Promise<T> {
  const current = readSession();
  if (!current) {
    throw new Error("Spotify no está conectado.");
  }
  const session = await refreshAccessTokenIfNeeded(current);
  const url = endpoint.startsWith("http") ? endpoint : `https://api.spotify.com/v1${endpoint}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${session.accessToken}` },
    signal: AbortSignal.timeout(15_000),
  });
  if (res.status === 401) {
    throw new Error("La sesión de Spotify expiró. Vuelve a conectar tu cuenta.");
  }
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw new Error(`Spotify API (${res.status}): ${txt.slice(0, 140)}`);
  }
  return (await res.json()) as T;
}

function mapTrack(raw: any, playedAt?: string): SpotifyTrackItem | null {
  if (!raw || !raw.name) return null;
  const artists = Array.isArray(raw.artists)
    ? raw.artists.map((a: any) => a?.name).filter(Boolean).join(", ")
    : "Artista";
  const images = Array.isArray(raw.album?.images) ? raw.album.images : [];
  const coverUrl = images[0]?.url || images[1]?.url || "";
  return {
    id: String(raw.id || `sp:${raw.name}:${artists}`),
    title: String(raw.name),
    artists: artists || "Artista",
    album: String(raw.album?.name || ""),
    coverUrl,
    durationMs: Number(raw.duration_ms || 180_000),
    previewUrl: typeof raw.preview_url === "string" ? raw.preview_url : undefined,
    externalUrl: typeof raw.external_urls?.spotify === "string" ? raw.external_urls.spotify : undefined,
    playedAt,
  };
}

let activeOAuthServer: http.Server | null = null;

export function getSpotifyStatus(): SpotifyStatusResponse {
  const session = readSession();
  return {
    connected: Boolean(session?.accessToken),
    clientId: session?.clientId || "",
    redirectUri: SPOTIFY_REDIRECT_URI,
    profile: session?.profile || null,
    expiresAt: session?.expiresAt || null,
  };
}

export function disconnectSpotify(): { ok: true } {
  writeSession(null);
  return { ok: true };
}

export async function connectSpotify(clientIdInput: string): Promise<{ ok: boolean; profile?: SpotifyProfile | null; message?: string }> {
  const clientId = String(clientIdInput || "").trim();
  if (!clientId || clientId.length < 16) {
    return {
      ok: false,
      message: "Introduce un Client ID válido de Spotify Developers (32 caracteres).",
    };
  }

  if (activeOAuthServer) {
    try {
      activeOAuthServer.close();
    } catch {
      // ignore
    }
    activeOAuthServer = null;
  }

  const { verifier, challenge } = createPkcePair();
  const state = base64Url(crypto.randomBytes(16));

  return new Promise((resolve) => {
    let settled = false;
    const finish = (result: { ok: boolean; profile?: SpotifyProfile | null; message?: string }) => {
      if (settled) return;
      settled = true;
      try {
        server.close();
      } catch {
        // ignore
      }
      if (activeOAuthServer === server) activeOAuthServer = null;
      resolve(result);
    };

    const server = http.createServer(async (req, res) => {
      try {
        const reqUrl = new URL(req.url || "/", `http://127.0.0.1:${SPOTIFY_CALLBACK_PORT}`);
        if (reqUrl.pathname !== "/spotify/callback") {
          res.writeHead(404);
          res.end("Not found");
          return;
        }
        const error = reqUrl.searchParams.get("error");
        const code = reqUrl.searchParams.get("code");
        const returnedState = reqUrl.searchParams.get("state");

        if (error || !code || returnedState !== state) {
          res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
          res.end(
            "<!doctype html><html lang='es'><body style='margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0c0e;color:#f4f1ea;font-family:system-ui,sans-serif;text-align:center'><div><h2>Conexión cancelada</h2><p style='opacity:.7'>Puedes cerrar esta pestaña y volver a Moodm.</p></div></body></html>",
          );
          finish({ ok: false, message: error ? `Spotify rechazó la conexión: ${error}` : "Autorización cancelada." });
          return;
        }

        const tokenBody = new URLSearchParams({
          client_id: clientId,
          grant_type: "authorization_code",
          code,
          redirect_uri: SPOTIFY_REDIRECT_URI,
          code_verifier: verifier,
        });

        const tokenRes = await fetch("https://accounts.spotify.com/api/token", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: tokenBody.toString(),
          signal: AbortSignal.timeout(12_000),
        });

        if (!tokenRes.ok) {
          const errText = await tokenRes.text().catch(() => "");
          res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
          res.end(
            "<!doctype html><html lang='es'><body style='margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0c0e;color:#f4f1ea;font-family:system-ui,sans-serif;text-align:center'><div><h2>Error al conectar Spotify</h2><p style='opacity:.7'>Revisa que la Redirect URI en Spotify Developers sea exactamente http://127.0.0.1:43821/spotify/callback</p></div></body></html>",
          );
          finish({ ok: false, message: `Error al obtener token (${tokenRes.status}): ${errText.slice(0, 120)}` });
          return;
        }

        const tokenData: any = await tokenRes.json();
        const accessToken = String(tokenData.access_token || "");
        const refreshToken = String(tokenData.refresh_token || "");
        const expiresAt = Date.now() + Number(tokenData.expires_in || 3600) * 1000;

        let profile: SpotifyProfile | null = null;
        try {
          const meRes = await fetch("https://api.spotify.com/v1/me", {
            headers: { Authorization: `Bearer ${accessToken}` },
            signal: AbortSignal.timeout(10_000),
          });
          if (meRes.ok) {
            const me: any = await meRes.json();
            profile = {
              id: String(me.id || ""),
              displayName: String(me.display_name || me.id || "Usuario Spotify"),
              email: typeof me.email === "string" ? me.email : undefined,
              country: typeof me.country === "string" ? me.country : undefined,
              product: typeof me.product === "string" ? me.product : undefined,
              followers: Number(me.followers?.total || 0),
              avatarUrl: Array.isArray(me.images) && me.images[0]?.url ? String(me.images[0].url) : undefined,
              externalUrl: typeof me.external_urls?.spotify === "string" ? me.external_urls.spotify : undefined,
            };
          }
        } catch {
          // profile optional
        }

        writeSession({
          clientId,
          accessToken,
          refreshToken,
          expiresAt,
          profile,
        });

        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(
          "<!doctype html><html lang='es'><body style='margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0c0e;color:#1db954;font-family:system-ui,sans-serif;text-align:center'><div><h2>Spotify conectado con Moodm</h2><p style='color:#f4f1ea;opacity:.76'>Ya puedes cerrar esta pestaña y volver a la aplicación.</p><script>setTimeout(()=>window.close(),1200)</script></div></body></html>",
        );
        finish({ ok: true, profile });
      } catch (err) {
        finish({ ok: false, message: err instanceof Error ? err.message : "Error inesperado al conectar Spotify." });
      }
    });

    activeOAuthServer = server;

    server.on("error", (err) => {
      finish({ ok: false, message: `No se pudo abrir el puerto local ${SPOTIFY_CALLBACK_PORT}: ${err.message}` });
    });

    server.listen(SPOTIFY_CALLBACK_PORT, "127.0.0.1", () => {
      const authUrl = new URL("https://accounts.spotify.com/authorize");
      authUrl.searchParams.set("client_id", clientId);
      authUrl.searchParams.set("response_type", "code");
      authUrl.searchParams.set("redirect_uri", SPOTIFY_REDIRECT_URI);
      authUrl.searchParams.set("code_challenge_method", "S256");
      authUrl.searchParams.set("code_challenge", challenge);
      authUrl.searchParams.set("state", state);
      authUrl.searchParams.set("scope", SPOTIFY_SCOPES);
      void shell.openExternal(authUrl.toString());
    });

    setTimeout(() => {
      finish({ ok: false, message: "Tiempo de espera agotado para autorizar Spotify (3 min)." });
    }, 180_000);
  });
}

export async function getSpotifyPlaylists(): Promise<{ ok: boolean; playlists: SpotifyPlaylistSummary[]; message?: string }> {
  try {
    const data = await spotifyApiFetch<any>("/me/playlists?limit=50");
    const items: any[] = Array.isArray(data?.items) ? data.items : [];
    const playlists: SpotifyPlaylistSummary[] = items
      .filter((p) => p && p.id && p.name)
      .map((p) => ({
        id: String(p.id),
        name: String(p.name),
        description: String(p.description || "").replace(/<[^>]+>/g, ""),
        coverUrl: Array.isArray(p.images) && p.images[0]?.url ? String(p.images[0].url) : "",
        trackCount: Number(p.tracks?.total || 0),
        ownerName: String(p.owner?.display_name || p.owner?.id || "Spotify"),
        isPublic: Boolean(p.public),
        externalUrl: String(p.external_urls?.spotify || `https://open.spotify.com/playlist/${p.id}`),
      }));
    return { ok: true, playlists };
  } catch (err) {
    return { ok: false, playlists: [], message: err instanceof Error ? err.message : "No se pudieron cargar las playlists." };
  }
}

export async function getSpotifyPlaylistTracks(playlistId: string): Promise<{ ok: boolean; tracks: SpotifyTrackItem[]; message?: string }> {
  try {
    const cleanId = String(playlistId || "").trim();
    if (!cleanId) return { ok: false, tracks: [], message: "ID de playlist inválido." };
    const collected: SpotifyTrackItem[] = [];
    let nextUrl: string | null = `/playlists/${encodeURIComponent(cleanId)}/tracks?limit=100`;
    let pages = 0;
    while (nextUrl && pages < 3) {
      const pageData: any = await spotifyApiFetch(nextUrl);
      const items: any[] = Array.isArray(pageData?.items) ? pageData.items : [];
      for (const item of items) {
        const mapped = mapTrack(item?.track);
        if (mapped) collected.push(mapped);
      }
      nextUrl = typeof pageData?.next === "string" ? pageData.next : null;
      pages += 1;
    }
    return { ok: true, tracks: collected };
  } catch (err) {
    return { ok: false, tracks: [], message: err instanceof Error ? err.message : "No se pudieron obtener las canciones." };
  }
}

export async function getSpotifyLibraryBundle(): Promise<{
  ok: boolean;
  liked: SpotifyTrackItem[];
  recent: SpotifyTrackItem[];
  topTracks: SpotifyTrackItem[];
  topArtists: SpotifyArtistItem[];
  message?: string;
}> {
  try {
    const [likedRes, recentRes, topTracksRes, topArtistsRes] = await Promise.all([
      spotifyApiFetch<any>("/me/tracks?limit=50").catch(() => ({ items: [] })),
      spotifyApiFetch<any>("/me/player/recently-played?limit=50").catch(() => ({ items: [] })),
      spotifyApiFetch<any>("/me/top/tracks?limit=20&time_range=short_term").catch(() => ({ items: [] })),
      spotifyApiFetch<any>("/me/top/artists?limit=12&time_range=short_term").catch(() => ({ items: [] })),
    ]);

    const liked = (Array.isArray(likedRes?.items) ? likedRes.items : [])
      .map((i: any) => mapTrack(i?.track))
      .filter((t: SpotifyTrackItem | null): t is SpotifyTrackItem => Boolean(t));

    const recent = (Array.isArray(recentRes?.items) ? recentRes.items : [])
      .map((i: any) => mapTrack(i?.track, typeof i?.played_at === "string" ? i.played_at : undefined))
      .filter((t: SpotifyTrackItem | null): t is SpotifyTrackItem => Boolean(t));

    const topTracks = (Array.isArray(topTracksRes?.items) ? topTracksRes.items : [])
      .map((t: any) => mapTrack(t))
      .filter((t: SpotifyTrackItem | null): t is SpotifyTrackItem => Boolean(t));

    const topArtists: SpotifyArtistItem[] = (Array.isArray(topArtistsRes?.items) ? topArtistsRes.items : [])
      .filter((a: any) => a && a.name)
      .map((a: any) => ({
        id: String(a.id || a.name),
        name: String(a.name),
        imageUrl: Array.isArray(a.images) && a.images[0]?.url ? String(a.images[0].url) : "",
        genres: Array.isArray(a.genres) ? a.genres.slice(0, 3).map(String) : [],
        followers: Number(a.followers?.total || 0),
        externalUrl: typeof a.external_urls?.spotify === "string" ? a.external_urls.spotify : undefined,
      }));

    return { ok: true, liked, recent, topTracks, topArtists };
  } catch (err) {
    return {
      ok: false,
      liked: [],
      recent: [],
      topTracks: [],
      topArtists: [],
      message: err instanceof Error ? err.message : "No se pudo sincronizar tu biblioteca de Spotify.",
    };
  }
}

/**
 * Imports a public Spotify playlist by URL or ID without requiring OAuth credentials,
 * by reading Spotify's public embed metadata from the Electron main process.
 */
export async function importPublicSpotifyPlaylist(rawUrl: string): Promise<{
  ok: boolean;
  name?: string;
  description?: string;
  coverUrl?: string;
  tracks?: SpotifyTrackItem[];
  message?: string;
}> {
  try {
    const text = String(rawUrl || "").trim();

    // 1. YouTube / YouTube Music playlist URL
    const ytMatch = text.match(/(?:youtube\.com|music\.youtube\.com)\/playlist\?[^#]*list=([a-zA-Z0-9_-]+)/i);
    if (ytMatch) {
      const listId = ytMatch[1];
      const ytUrl = `https://www.youtube.com/playlist?list=${encodeURIComponent(listId)}`;
      const res = await fetch(ytUrl, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
        },
        signal: AbortSignal.timeout(12_000),
      });
      if (!res.ok) {
        return { ok: false, message: `No se pudo leer la playlist de YouTube (${res.status}).` };
      }
      const html = await res.text();
      const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/i);
      const name = (titleMatch ? titleMatch[1].replace(/\s*-\s*YouTube\s*$/i, "").trim() : "") || "Playlist de YouTube";
      const dataMatch = html.match(/var ytInitialData\s*=\s*(\{[\s\S]*?\});<\/script>/);
      const tracks: SpotifyTrackItem[] = [];
      if (dataMatch) {
        try {
          const ytData: any = JSON.parse(dataMatch[1]);
          const tabs = ytData?.contents?.twoColumnBrowseResultsRenderer?.tabs || [];
          const sections = tabs[0]?.tabRenderer?.content?.sectionListRenderer?.contents || [];
          const items =
            sections[0]?.itemSectionRenderer?.contents?.[0]?.playlistVideoListRenderer?.contents || [];
          for (const it of items) {
            const v = it?.playlistVideoRenderer;
            if (!v?.videoId) continue;
            const tTitle = v.title?.runs?.[0]?.text || v.title?.simpleText || "";
            const tArtist = v.shortBylineText?.runs?.[0]?.text || "YouTube";
            const thumbs = v.thumbnail?.thumbnails || [];
            const cover = thumbs[thumbs.length - 1]?.url || "";
            const durSec = Number(v.lengthSeconds || 180);
            if (tTitle) {
              tracks.push({
                id: `yt:${v.videoId}`,
                title: String(tTitle),
                artists: String(tArtist),
                album: name,
                coverUrl: String(cover),
                durationMs: durSec * 1000,
              });
            }
            if (tracks.length >= 100) break;
          }
        } catch {
          // ignore parse error
        }
      }
      if (!tracks.length) {
        return { ok: false, message: "No se encontraron canciones públicas en esa playlist de YouTube (asegúrate de que sea pública o no listada)." };
      }
      return {
        ok: true,
        name,
        description: "Importada desde YouTube / YouTube Music",
        coverUrl: tracks[0]?.coverUrl || "",
        tracks,
      };
    }

    // 1.5 Apple Music public playlist URL (https://music.apple.com/<cc>/playlist/<name>/<id>)
    const amMatch = text.match(/music\.apple\.com\/([a-z]{2})\/playlist\/[^/?#]+\/(pl\.[a-zA-Z0-9._-]+)/i);
    if (amMatch) {
      const amUrl = text.split("#")[0];
      const res = await fetch(amUrl, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
        },
        signal: AbortSignal.timeout(12_000),
      });
      if (!res.ok) {
        return { ok: false, message: `No se pudo leer la playlist de Apple Music (${res.status}).` };
      }
      const html = await res.text();
      const tracks: SpotifyTrackItem[] = [];
      let name = "Playlist de Apple Music";
      let coverUrl = "";

      const ogTitle = html.match(/<meta[^>]+property="og:title"[^>]+content="([^"]+)"/i);
      if (ogTitle?.[1]) name = ogTitle[1].replace(/\s+on Apple Music.*$/i, "").replace(/\s+en Apple Music.*$/i, "").trim();
      const ogImg = html.match(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i);
      if (ogImg?.[1]) coverUrl = ogImg[1];

      // Parse JSON-LD MusicPlaylist schema embedded by Apple Music SSR
      const ldMatches = html.matchAll(/<script[^>]+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi);
      for (const m of ldMatches) {
        try {
          const parsed: any = JSON.parse(m[1]);
          const list = Array.isArray(parsed?.track) ? parsed.track : [];
          if (parsed?.name && list.length) name = String(parsed.name);
          for (const item of list) {
            const tTitle = item?.name ? String(item.name) : "";
            const tArtist = item?.byArtist?.name
              ? String(item.byArtist.name)
              : Array.isArray(item?.byArtist)
                ? item.byArtist.map((a: any) => a?.name).filter(Boolean).join(", ")
                : "Apple Music";
            if (!tTitle) continue;
            // Parse ISO 8601 duration PT3M45S
            let durMs = 180_000;
            if (typeof item?.duration === "string") {
              const dm = item.duration.match(/PT(?:(\d+)M)?(?:(\d+)S)?/i);
              if (dm) durMs = (Number(dm[1] || 0) * 60 + Number(dm[2] || 0)) * 1000;
            }
            tracks.push({
              id: `am-pub:${amMatch[2]}:${tracks.length}`,
              title: tTitle,
              artists: tArtist || "Apple Music",
              album: name,
              coverUrl,
              durationMs: durMs || 180_000,
            });
          }
        } catch {
          // ignore malformed ld+json
        }
      }

      if (!tracks.length) {
        return {
          ok: false,
          message: "No se encontraron canciones públicas en ese enlace de Apple Music (asegúrate de que la playlist sea pública).",
        };
      }
      return {
        ok: true,
        name,
        description: "Importada desde Apple Music",
        coverUrl,
        tracks,
      };
    }

    // 2. Spotify playlist URL or URI
    const match =
      text.match(/open\.spotify\.com\/(?:intl-[a-z-]+\/)?playlist\/([a-zA-Z0-9]{15,30})/i) ||
      text.match(/^spotify:playlist:([a-zA-Z0-9]{15,30})$/i) ||
      text.match(/^([a-zA-Z0-9]{22})$/);
    if (!match) {
      return { ok: false, message: "Pega un enlace válido de playlist de Spotify o YouTube." };
    }
    const playlistId = match[1];
    const embedUrl = `https://open.spotify.com/embed/playlist/${playlistId}`;
    const res = await fetch(embedUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      },
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) {
      return { ok: false, message: `No se pudo leer la playlist pública de Spotify (${res.status}).` };
    }
    const html = await res.text();
    const nextDataMatch = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
    if (!nextDataMatch) {
      return { ok: false, message: "Spotify no devolvió los datos públicos de la playlist. Conecta tu cuenta con OAuth para playlists privadas." };
    }
    const nextData: any = JSON.parse(nextDataMatch[1]);
    const entity = nextData?.props?.pageProps?.state?.data?.entity;
    if (!entity) {
      return { ok: false, message: "No se encontró el contenido de la playlist." };
    }
    const name = String(entity.name || entity.title || "Playlist de Spotify");
    const description = String(entity.subtitle || entity.description || "");
    const coverSources: any[] = Array.isArray(entity.coverArt?.sources) ? entity.coverArt.sources : [];
    const coverUrl = coverSources[0]?.url ? String(coverSources[0].url) : "";
    const rawTracks: any[] = Array.isArray(entity.trackList) ? entity.trackList : [];
    const tracks: SpotifyTrackItem[] = rawTracks
      .filter((t) => t && t.title)
      .map((t, idx) => ({
        id: String(t.uri || `sp-pub:${playlistId}:${idx}`),
        title: String(t.title),
        artists: String(t.subtitle || "Artista"),
        album: name,
        coverUrl,
        durationMs: Number(t.duration || 180_000),
        previewUrl: typeof t.audioPreview?.url === "string" ? t.audioPreview.url : undefined,
      }));

    if (!tracks.length) {
      return { ok: false, message: "La playlist no tiene canciones públicas visibles." };
    }

    return { ok: true, name, description, coverUrl, tracks };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "No se pudo importar la playlist de Spotify.",
    };
  }
}
