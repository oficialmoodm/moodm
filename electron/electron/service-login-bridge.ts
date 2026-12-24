import { BrowserWindow, session, shell } from "electron";

const CHROME_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export interface ServiceLoginSpec {
  id: string;
  name: string;
  loginUrl: string;
  libraryUrl: string;
  cookieDomains: string[];
  authCookieNames: string[];
  authCookiePrefixes?: string[];
}

export interface SyncedServiceTrack {
  id: string;
  title: string;
  artists: string;
  coverUrl: string;
  durationMs: number;
}

export interface SyncedServicePlaylist {
  id: string;
  name: string;
  description: string;
  coverUrl: string;
  trackCount?: number;
  tracks: SyncedServiceTrack[];
}

const SERVICE_SPECS: Record<string, ServiceLoginSpec> = {
  spotify: {
    id: "spotify",
    name: "Spotify",
    loginUrl: "https://accounts.spotify.com/login?continue=https%3A%2F%2Fopen.spotify.com%2F",
    libraryUrl: "https://open.spotify.com/",
    cookieDomains: ["spotify.com"],
    authCookieNames: ["sp_dc", "sp_key"],
  },
  apple_music: {
    id: "apple_music",
    name: "Apple Music",
    loginUrl: "https://music.apple.com/us/login",
    libraryUrl: "https://music.apple.com/library/playlists",
    cookieDomains: ["apple.com"],
    authCookieNames: ["media-user-token", "itctx", "myacinfo", "ds01", "aasp"],
    authCookiePrefixes: ["mz_at0"],
  },
  youtube: {
    id: "youtube",
    name: "YouTube",
    loginUrl: "https://accounts.google.com/ServiceLogin?service=youtube&continue=https%3A%2F%2Fwww.youtube.com%2Ffeed%2Fplaylists",
    libraryUrl: "https://www.youtube.com/feed/playlists",
    cookieDomains: ["youtube.com", "google.com"],
    authCookieNames: ["SAPISID", "SID", "HSID", "__Secure-3PSID"],
  },
  youtube_music: {
    id: "youtube_music",
    name: "YouTube Music",
    loginUrl: "https://accounts.google.com/ServiceLogin?service=youtube&continue=https%3A%2F%2Fmusic.youtube.com%2Flibrary%2Fplaylists",
    libraryUrl: "https://music.youtube.com/library/playlists",
    cookieDomains: ["youtube.com", "google.com"],
    authCookieNames: ["SAPISID", "SID", "HSID", "__Secure-3PSID"],
  },
  tidal: {
    id: "tidal",
    name: "TIDAL",
    loginUrl: "https://login.tidal.com/",
    libraryUrl: "https://listen.tidal.com/my-collection/playlists",
    cookieDomains: ["tidal.com"],
    authCookieNames: ["sessionId", "tidal_session", "refresh_token"],
  },
  soundcloud: {
    id: "soundcloud",
    name: "SoundCloud",
    loginUrl: "https://soundcloud.com/signin",
    libraryUrl: "https://soundcloud.com/you/sets",
    cookieDomains: ["soundcloud.com"],
    authCookieNames: ["oauth_token"],
  },
  deezer: {
    id: "deezer",
    name: "Deezer",
    loginUrl: "https://www.deezer.com/login",
    libraryUrl: "https://www.deezer.com/profile/me/playlists",
    cookieDomains: ["deezer.com"],
    authCookieNames: ["arl", "sid"],
  },
  amazon_music: {
    id: "amazon_music",
    name: "Amazon Music",
    loginUrl: "https://music.amazon.com/",
    libraryUrl: "https://music.amazon.com/my/playlists",
    cookieDomains: ["amazon.com"],
    authCookieNames: ["at-main", "x-main", "sess-at-main"],
  },
};

function partitionFor(appId: string): string {
  return `persist:moodm-service-${appId}`;
}

async function hasAuthCookies(appId: string, spec: ServiceLoginSpec): Promise<boolean> {
  try {
    const ses = session.fromPartition(partitionFor(appId));
    const all = await ses.cookies.get({});
    return all.some((c) => {
      const dom = (c.domain || "").toLowerCase();
      const domainMatch = spec.cookieDomains.some((d) => dom.endsWith(d));
      if (!domainMatch || !c.value) return false;
      if (spec.authCookieNames.includes(c.name)) return true;
      if (spec.authCookiePrefixes?.some((p) => c.name.startsWith(p))) return true;
      return false;
    });
  } catch {
    return false;
  }
}

async function hasAppleMusicLocalStorageToken(win: BrowserWindow): Promise<boolean> {
  try {
    if (win.isDestroyed()) return false;
    const url = win.webContents.getURL();
    if (!url.includes("music.apple.com")) return false;
    const found = await win.webContents.executeJavaScript(`
      (() => {
        try {
          for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i) || '';
            if (k.includes('media-user-token') || k.includes('music-user-token')) {
              const v = localStorage.getItem(k);
              if (v && v.length > 20) return true;
            }
          }
        } catch {}
        return false;
      })()
    `);
    return Boolean(found);
  } catch {
    return false;
  }
}

async function fetchSpotifyEmbedTracks(playlistId: string, fallbackCover = ""): Promise<{ name?: string; coverUrl?: string; tracks: SyncedServiceTrack[] }> {
  try {
    const res = await fetch(`https://open.spotify.com/embed/playlist/${encodeURIComponent(playlistId)}`, {
      headers: { "User-Agent": CHROME_UA, "Accept-Language": "es-MX,es;q=0.9,en;q=0.8" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return { tracks: [] };
    const html = await res.text();
    const match = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
    if (!match?.[1]) return { tracks: [] };
    const nextData = JSON.parse(match[1]);
    const entity = nextData?.props?.pageProps?.state?.data?.entity;
    if (!entity) return { tracks: [] };
    const cover =
      entity?.visualIdentity?.image?.[0]?.url ||
      entity?.coverArt?.sources?.[0]?.url ||
      fallbackCover;
    const rawTracks: any[] = Array.isArray(entity.trackList) ? entity.trackList : [];
    const tracks: SyncedServiceTrack[] = rawTracks
      .filter((t) => t && t.title)
      .map((t, idx) => ({
        id: String(t.uri || `sp-embed:${playlistId}:${idx}`),
        title: String(t.title),
        artists: String(t.subtitle || "Artista"),
        coverUrl: cover,
        durationMs: Number(t.duration || 180_000),
      }));
    return { name: entity.name || entity.title || undefined, coverUrl: cover, tracks };
  } catch {
    return { tracks: [] };
  }
}

/**
 * Fetches REAL Spotify playlists + tracks using the user's authenticated
 * Electron partition (Bearer + client-token API + live DOM library fallback + embed track hydration).
 */
async function syncSpotifyViaWebSession(): Promise<{ ok: boolean; playlists: SyncedServicePlaylist[]; message?: string }> {
  const part = partitionFor("spotify");
  const ses = session.fromPartition(part);
  ses.setUserAgent(CHROME_UA);

  let capturedToken = "";
  let capturedClientToken = "";
  const filter = { urls: ["https://api.spotify.com/*", "https://api-partner.spotify.com/*"] };
  const listener = (details: Electron.OnBeforeSendHeadersListenerDetails, callback: (resp: Electron.BeforeSendResponse) => void) => {
    const auth = details.requestHeaders?.Authorization || details.requestHeaders?.authorization;
    const ct = details.requestHeaders?.["client-token"] || details.requestHeaders?.["Client-Token"];
    if (typeof auth === "string" && auth.startsWith("Bearer ") && auth.length > 30) {
      capturedToken = auth.slice(7).trim();
    }
    if (typeof ct === "string" && ct.length > 15) {
      capturedClientToken = ct.trim();
    }
    callback({ requestHeaders: details.requestHeaders });
  };
  ses.webRequest.onBeforeSendHeaders(filter, listener);

  const win = new BrowserWindow({
    width: 1200,
    height: 820,
    show: false,
    webPreferences: {
      partition: part,
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
    },
  });
  win.webContents.setUserAgent(CHROME_UA);

  try {
    await win.loadURL("https://open.spotify.com/");

    // Wait up to 9s for Spotify Web Player to hydrate auth token AND library sidebar DOM
    let domPlaylists: Array<{ id: string; name: string; coverUrl: string }> = [];
    for (let i = 0; i < 18; i++) {
      await new Promise((r) => setTimeout(r, 500));
      if (win.isDestroyed()) break;
      try {
        const probe = await win.webContents.executeJavaScript(`
          (() => {
            const seen = new Set();
            const found = [];
            const links = Array.from(document.querySelectorAll('a[href*="/playlist/"], [data-testid="rootlist-item"] a[href*="/playlist/"]'));
            for (const a of links) {
              const href = a.getAttribute('href') || '';
              const m = href.match(/\\/playlist\\/([A-Za-z0-9]+)/);
              if (!m || !m[1] || seen.has(m[1])) continue;
              const row = a.closest('li, [role="listitem"], [data-testid="rootlist-item"], [role="row"]') || a;
              const titleEl = row.querySelector('[data-testid="entityTitle"], [id*="listrow-title"], p, span');
              const name = ((titleEl && titleEl.textContent) || a.getAttribute('title') || a.textContent || '').trim();
              if (!name || name.length > 120) continue;
              const img = row.querySelector('img');
              seen.add(m[1]);
              found.push({ id: m[1], name, coverUrl: (img && img.src) || '' });
            }
            // Also check Spotify's listrow-title-spotify:playlist:ID elements
            const titleNodes = Array.from(document.querySelectorAll('[id^="listrow-title-spotify:playlist:"]'));
            for (const node of titleNodes) {
              const id = (node.id || '').replace('listrow-title-spotify:playlist:', '').trim();
              if (!id || seen.has(id)) continue;
              const name = (node.textContent || '').trim();
              if (!name) continue;
              const row = node.closest('li, [role="listitem"], [role="button"], div');
              const img = row ? row.querySelector('img') : null;
              seen.add(id);
              found.push({ id, name, coverUrl: (img && img.src) || '' });
            }
            return found.slice(0, 30);
          })()
        `);
        if (Array.isArray(probe) && probe.length > domPlaylists.length) {
          domPlaylists = probe;
        }
      } catch {
        // ignore while hydrating
      }

      if (capturedToken && domPlaylists.length > 0 && i >= 4) {
        break;
      }
      if (domPlaylists.length >= 3 && i >= 7) {
        break;
      }
    }

    if (!win.isDestroyed()) win.close();
    ses.webRequest.onBeforeSendHeaders(filter, null);

    const headers: Record<string, string> = { "User-Agent": CHROME_UA };
    if (capturedToken) headers.Authorization = `Bearer ${capturedToken}`;
    if (capturedClientToken) headers["client-token"] = capturedClientToken;

    const playlists: SyncedServicePlaylist[] = [];
    const seenIds = new Set<string>();

    // Layer 1: Official Web API /v1/me/playlists with captured Bearer token
    if (capturedToken) {
      try {
        const plRes = await fetch("https://api.spotify.com/v1/me/playlists?limit=40", {
          headers,
          signal: AbortSignal.timeout(12_000),
        });
        if (plRes.ok) {
          const plJson: any = await plRes.json();
          const rawItems: any[] = Array.isArray(plJson?.items) ? plJson.items : [];
          for (const p of rawItems.slice(0, 20)) {
            if (!p?.id || !p?.name || seenIds.has(String(p.id))) continue;
            seenIds.add(String(p.id));
            const cover = Array.isArray(p.images) && p.images[0]?.url ? String(p.images[0].url) : "";
            let tracks: SyncedServiceTrack[] = [];
            try {
              const tRes = await fetch(`https://api.spotify.com/v1/playlists/${encodeURIComponent(p.id)}/tracks?limit=100`, {
                headers,
                signal: AbortSignal.timeout(10_000),
              });
              if (tRes.ok) {
                const tJson: any = await tRes.json();
                const items: any[] = Array.isArray(tJson?.items) ? tJson.items : [];
                tracks = items
                  .map((it: any) => it?.track)
                  .filter((t: any) => t && t.name)
                  .map((t: any, idx: number) => ({
                    id: String(t.id || `sp:${p.id}:${idx}`),
                    title: String(t.name),
                    artists: Array.isArray(t.artists)
                      ? t.artists.map((a: any) => a?.name).filter(Boolean).join(", ") || "Artista"
                      : "Artista",
                    coverUrl: (Array.isArray(t.album?.images) && t.album.images[0]?.url) || cover,
                    durationMs: Number(t.duration_ms || 180_000),
                  }));
              }
            } catch {
              // fallback to embed below
            }
            if (!tracks.length) {
              const emb = await fetchSpotifyEmbedTracks(String(p.id), cover);
              if (emb.tracks.length) tracks = emb.tracks;
            }
            playlists.push({
              id: String(p.id),
              name: String(p.name),
              description: String(p.description || "Importada desde Spotify").replace(/<[^>]+>/g, ""),
              coverUrl: cover,
              trackCount: tracks.length || Number(p.tracks?.total || 0),
              tracks,
            });
          }
        }
      } catch {
        // continue to DOM fallback
      }
    }

    // Layer 2: Any playlists found in the authenticated Spotify Web Player sidebar DOM
    for (const dp of domPlaylists.slice(0, 18)) {
      if (!dp.id || seenIds.has(dp.id)) continue;
      seenIds.add(dp.id);
      let tracks: SyncedServiceTrack[] = [];
      let cover = dp.coverUrl || "";
      let name = dp.name;

      if (capturedToken) {
        try {
          const tRes = await fetch(`https://api.spotify.com/v1/playlists/${encodeURIComponent(dp.id)}/tracks?limit=100`, {
            headers,
            signal: AbortSignal.timeout(8_000),
          });
          if (tRes.ok) {
            const tJson: any = await tRes.json();
            const items: any[] = Array.isArray(tJson?.items) ? tJson.items : [];
            tracks = items
              .map((it: any) => it?.track)
              .filter((t: any) => t && t.name)
              .map((t: any, idx: number) => ({
                id: String(t.id || `sp:${dp.id}:${idx}`),
                title: String(t.name),
                artists: Array.isArray(t.artists)
                  ? t.artists.map((a: any) => a?.name).filter(Boolean).join(", ") || "Artista"
                  : "Artista",
                coverUrl: (Array.isArray(t.album?.images) && t.album.images[0]?.url) || cover,
                durationMs: Number(t.duration_ms || 180_000),
              }));
          }
        } catch {
          // fallback to embed
        }
      }

      if (!tracks.length) {
        const emb = await fetchSpotifyEmbedTracks(dp.id, cover);
        if (emb.tracks.length) tracks = emb.tracks;
        if (!cover && emb.coverUrl) cover = emb.coverUrl;
        if (emb.name && name.length < 2) name = emb.name;
      }

      playlists.push({
        id: dp.id,
        name,
        description: "Importada desde tu biblioteca de Spotify",
        coverUrl: cover,
        trackCount: tracks.length,
        tracks,
      });
    }

    // Layer 3: Liked Songs if Bearer token works
    if (capturedToken) {
      try {
        const likedRes = await fetch("https://api.spotify.com/v1/me/tracks?limit=50", {
          headers,
          signal: AbortSignal.timeout(10_000),
        });
        if (likedRes.ok) {
          const likedJson: any = await likedRes.json();
          const likedTracks: SyncedServiceTrack[] = (Array.isArray(likedJson?.items) ? likedJson.items : [])
            .map((it: any) => it?.track)
            .filter((t: any) => t && t.name)
            .map((t: any, idx: number) => ({
              id: String(t.id || `sp-liked:${idx}`),
              title: String(t.name),
              artists: Array.isArray(t.artists)
                ? t.artists.map((a: any) => a?.name).filter(Boolean).join(", ") || "Artista"
                : "Artista",
              coverUrl: (Array.isArray(t.album?.images) && t.album.images[0]?.url) || "",
              durationMs: Number(t.duration_ms || 180_000),
            }));
          if (likedTracks.length) {
            playlists.unshift({
              id: "spotify-liked-songs",
              name: "Tus me gusta",
              description: "Canciones guardadas en tu biblioteca de Spotify",
              coverUrl: likedTracks[0]?.coverUrl || "",
              trackCount: likedTracks.length,
              tracks: likedTracks,
            });
          }
        }
      } catch {
        // optional
      }
    }

    return {
      ok: playlists.length > 0,
      playlists,
      message: playlists.length
        ? `Se cargaron ${playlists.length} playlists de Spotify.`
        : "No se detectaron playlists en la sesión de Spotify. Inicia sesión de nuevo o pega el enlace de tu playlist.",
    };
  } catch (err) {
    if (!win.isDestroyed()) win.close();
    ses.webRequest.onBeforeSendHeaders(filter, null);
    return { ok: false, playlists: [], message: err instanceof Error ? err.message : "Error al leer Spotify." };
  }
}

/**
 * Fetches REAL Apple Music library playlists + tracks by capturing the live
 * amp-api.music.apple.com Authorization + Music-User-Token headers from the
 * authenticated Apple Music partition.
 */
async function syncAppleMusicViaWebSession(): Promise<{ ok: boolean; playlists: SyncedServicePlaylist[]; message?: string }> {
  const part = partitionFor("apple_music");
  const ses = session.fromPartition(part);
  ses.setUserAgent(CHROME_UA);

  let devToken = "";
  let userToken = "";
  const filter = { urls: ["https://amp-api.music.apple.com/*"] };
  const listener = (details: Electron.OnBeforeSendHeadersListenerDetails, callback: (resp: Electron.BeforeSendResponse) => void) => {
    const auth = details.requestHeaders?.Authorization || details.requestHeaders?.authorization;
    const mut = details.requestHeaders?.["Music-User-Token"] || details.requestHeaders?.["music-user-token"];
    if (typeof auth === "string" && auth.startsWith("Bearer ")) devToken = auth.slice(7).trim();
    if (typeof mut === "string" && mut.length > 20) userToken = mut.trim();
    callback({ requestHeaders: details.requestHeaders });
  };
  ses.webRequest.onBeforeSendHeaders(filter, listener);

  const win = new BrowserWindow({
    width: 1180,
    height: 820,
    show: false,
    webPreferences: {
      partition: part,
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
    },
  });
  win.webContents.setUserAgent(CHROME_UA);

  try {
    await win.loadURL("https://music.apple.com/library/playlists");
    for (let i = 0; i < 20 && (!devToken || !userToken); i++) {
      await new Promise((r) => setTimeout(r, 500));
    }
    if (!win.isDestroyed()) win.close();
    ses.webRequest.onBeforeSendHeaders(filter, null);

    if (!devToken || !userToken) {
      return {
        ok: false,
        playlists: [],
        message: "Apple Music requiere una sesión activa en music.apple.com. Vuelve a iniciar sesión o pega el enlace de tu playlist.",
      };
    }

    const headers = {
      Authorization: `Bearer ${devToken}`,
      "Music-User-Token": userToken,
      Origin: "https://music.apple.com",
      Referer: "https://music.apple.com/",
      "User-Agent": CHROME_UA,
    };

    const res = await fetch("https://amp-api.music.apple.com/v1/me/library/playlists?limit=30", {
      headers,
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) {
      return { ok: false, playlists: [], message: `Apple Music API devolvió ${res.status}.` };
    }
    const json: any = await res.json();
    const rawItems: any[] = Array.isArray(json?.data) ? json.data : [];
    const playlists: SyncedServicePlaylist[] = [];

    for (const p of rawItems.slice(0, 15)) {
      const attrs = p?.attributes || {};
      if (!p?.id || !attrs.name) continue;
      const artTpl = String(attrs.artwork?.url || "");
      const cover = artTpl ? artTpl.replace("{w}", "400").replace("{h}", "400") : "";
      let tracks: SyncedServiceTrack[] = [];
      try {
        const tRes = await fetch(
          `https://amp-api.music.apple.com/v1/me/library/playlists/${encodeURIComponent(p.id)}/tracks?limit=100`,
          { headers, signal: AbortSignal.timeout(10_000) },
        );
        if (tRes.ok) {
          const tJson: any = await tRes.json();
          const tItems: any[] = Array.isArray(tJson?.data) ? tJson.data : [];
          tracks = tItems
            .filter((t: any) => t?.attributes?.name)
            .map((t: any, idx: number) => {
              const ta = t.attributes;
              const tArt = String(ta.artwork?.url || "").replace("{w}", "300").replace("{h}", "300");
              return {
                id: String(t.id || `am:${p.id}:${idx}`),
                title: String(ta.name),
                artists: String(ta.artistName || "Artista"),
                coverUrl: tArt || cover,
                durationMs: Number(ta.durationInMillis || 180_000),
              };
            });
        }
      } catch {
        // ignore single playlist error
      }
      playlists.push({
        id: String(p.id),
        name: String(attrs.name),
        description: String(attrs.description?.standard || "Importada desde Apple Music"),
        coverUrl: cover,
        trackCount: tracks.length,
        tracks,
      });
    }

    return {
      ok: true,
      playlists,
      message: playlists.length
        ? `Se cargaron ${playlists.length} playlists de Apple Music.`
        : "No se encontraron playlists en tu biblioteca de Apple Music.",
    };
  } catch (err) {
    if (!win.isDestroyed()) win.close();
    ses.webRequest.onBeforeSendHeaders(filter, null);
    return { ok: false, playlists: [], message: err instanceof Error ? err.message : "Error al leer Apple Music." };
  }
}

export async function syncOfficialServicePlaylists(
  appId: string,
): Promise<{ ok: boolean; playlists: SyncedServicePlaylist[]; message?: string }> {
  const spec = SERVICE_SPECS[appId];
  if (!spec) {
    return { ok: false, playlists: [], message: "Servicio no soportado." };
  }

  if (appId === "spotify") {
    return syncSpotifyViaWebSession();
  }
  if (appId === "apple_music") {
    return syncAppleMusicViaWebSession();
  }

  const authed = await hasAuthCookies(appId, spec);
  if (!authed) {
    return {
      ok: false,
      playlists: [],
      message: `Inicia sesión en ${spec.name} primero o pega el enlace de tu playlist.`,
    };
  }

  const win = new BrowserWindow({
    width: 1180,
    height: 820,
    show: false,
    webPreferences: {
      partition: partitionFor(appId),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
    },
  });
  win.webContents.setUserAgent(CHROME_UA);

  try {
    await win.loadURL(spec.libraryUrl);
    await new Promise((r) => setTimeout(r, 4200));

    const extracted: SyncedServicePlaylist[] = await win.webContents.executeJavaScript(`
      (() => {
        const results = [];
        const seen = new Set();
        const add = (id, name, coverUrl) => {
          const clean = String(name || '').trim();
          if (!clean || clean.length < 2 || seen.has(clean.toLowerCase())) return;
          seen.add(clean.toLowerCase());
          results.push({
            id: String(id || ('svc:' + results.length)),
            name: clean,
            description: 'Exportada desde ${spec.name}',
            coverUrl: String(coverUrl || ''),
            tracks: []
          });
        };

        const links = Array.from(document.querySelectorAll('a[href*="playlist"], a[href*="/sets/"], a[href*="list="]'));
        for (const a of links) {
          const href = a.getAttribute('href') || '';
          const img = a.querySelector('img') || a.closest('div,article,li')?.querySelector('img');
          const titleEl = a.querySelector('h1,h2,h3,h4,span,p') || a;
          const text = (titleEl.textContent || a.getAttribute('title') || a.getAttribute('aria-label') || '').trim();
          if (text && !/^ver todo|show all|playlists?$/i.test(text)) {
            add(href, text.slice(0, 80), img ? (img.getAttribute('src') || '') : '');
          }
          if (results.length >= 20) break;
        }
        return results;
      })()
    `);

    if (!win.isDestroyed()) win.close();
    return {
      ok: true,
      playlists: Array.isArray(extracted) ? extracted : [],
      message:
        extracted.length > 0
          ? `Se encontraron ${extracted.length} playlists en ${spec.name}.`
          : `Sesión activa en ${spec.name}. Pega el enlace de cualquier playlist para importar todas sus canciones.`,
    };
  } catch (err) {
    if (!win.isDestroyed()) win.close();
    return {
      ok: false,
      playlists: [],
      message: err instanceof Error ? err.message : `No se pudieron leer las playlists de ${spec.name}.`,
    };
  }
}

export async function openOfficialServiceLogin(
  parent: BrowserWindow | null,
  appId: string,
): Promise<{ ok: boolean; authenticated: boolean; playlists?: SyncedServicePlaylist[]; message?: string }> {
  const spec = SERVICE_SPECS[appId];
  if (!spec) {
    return { ok: false, authenticated: false, message: "Servicio no soportado para inicio de sesión oficial." };
  }

  // Google blocks accounts.google.com inside embedded Electron BrowserWindows by policy.
  if (appId === "youtube" || appId === "youtube_music") {
    await shell.openExternal(spec.libraryUrl);
    return {
      ok: true,
      authenticated: true,
      playlists: [],
      message: `Abrimos ${spec.name} en tu navegador del sistema. Copia el enlace de cualquiera de tus playlists y pégalo aquí para elegir qué canciones subir.`,
    };
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (res: { ok: boolean; authenticated: boolean; playlists?: SyncedServicePlaylist[]; message?: string }) => {
      if (settled) return;
      settled = true;
      resolve(res);
    };

    const part = partitionFor(appId);
    const ses = session.fromPartition(part);
    ses.setUserAgent(CHROME_UA);

    const win = new BrowserWindow({
      width: 560,
      height: 740,
      parent: parent ?? undefined,
      modal: false,
      show: true,
      title: `Iniciar sesión en ${spec.name} — Moodm`,
      backgroundColor: "#0e1015",
      autoHideMenuBar: true,
      webPreferences: {
        partition: part,
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        webSecurity: true,
      },
    });
    win.webContents.setUserAgent(CHROME_UA);

    win.webContents.setWindowOpenHandler(({ url }) => {
      if (url.startsWith("https://")) {
        return {
          action: "allow",
          overrideBrowserWindowOptions: {
            width: 520,
            height: 680,
            parent: win,
            autoHideMenuBar: true,
            webPreferences: {
              partition: part,
              nodeIntegration: false,
              contextIsolation: true,
              sandbox: true,
              webSecurity: true,
            },
          },
        };
      }
      return { action: "deny" };
    });

    const checkAndComplete = async () => {
      if (settled) return;
      let authed = await hasAuthCookies(appId, spec);
      if (!authed && appId === "apple_music") {
        authed = await hasAppleMusicLocalStorageToken(win);
      }
      if (authed && !settled) {
        setTimeout(async () => {
          if (!win.isDestroyed()) win.close();
          const synced = await syncOfficialServicePlaylists(appId).catch(() => ({
            ok: false,
            playlists: [] as SyncedServicePlaylist[],
          }));
          finish({
            ok: true,
            authenticated: true,
            playlists: synced.playlists,
          });
        }, 1200);
      }
    };

    win.webContents.on("did-navigate", () => {
      void checkAndComplete();
    });
    win.webContents.on("did-navigate-in-page", () => {
      void checkAndComplete();
    });
    win.webContents.on("did-finish-load", () => {
      void checkAndComplete();
    });

    win.on("closed", () => {
      void hasAuthCookies(appId, spec).then(async (authed) => {
        if (authed) {
          const synced = await syncOfficialServicePlaylists(appId).catch(() => ({
            ok: false,
            playlists: [] as SyncedServicePlaylist[],
          }));
          finish({ ok: true, authenticated: true, playlists: synced.playlists });
        } else {
          finish({
            ok: false,
            authenticated: false,
            message: `No se completó el inicio de sesión en ${spec.name}.`,
          });
        }
      });
    });

    void win.loadURL(spec.loginUrl);
  });
}

export async function logoutOfficialService(appId: string): Promise<{ ok: boolean }> {
  try {
    const ses = session.fromPartition(partitionFor(appId));
    await ses.clearStorageData();
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

export async function getOfficialServicesStatus(): Promise<Record<string, boolean>> {
  const out: Record<string, boolean> = {};
  await Promise.all(
    Object.values(SERVICE_SPECS).map(async (spec) => {
      out[spec.id] = await hasAuthCookies(spec.id, spec);
    }),
  );
  return out;
}
