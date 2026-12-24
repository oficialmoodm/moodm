import net from "node:net";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { app } from "electron";
import { DatabaseSync } from "node:sqlite";
import { bridgeRequest } from "./system-bridge.js";
import { handleLinuxMoodmAgent, resolveLinuxArtwork } from "./linux-media-agent.js";
import { consolidateListeningSessions, type ConsolidatableSession } from "../src/features/moodm/sessionConsolidation.js";

const primaryPipeName = `Moodm-WinUI-MVP-${os.userInfo().username}-v1`;
const primaryPipe = `\\\\.\\pipe\\${primaryPipeName}`;
const observerPipeName = `Moodm-WinUI-MVP-${os.userInfo().username}-user-v1`;
const observerPipe = `\\\\.\\pipe\\${observerPipeName}`;
let activePipe = primaryPipe;
let usingObserverFallback = false;
let lastPrimaryProbeAt = 0;
let primaryProbeInFlight = false;
let started = false;
let lastGoodStatus: { atMonoMs: number; baseDelayMs: number; snapshot: Record<string, unknown> } | null = null;

function isAccessDeniedError(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException)?.code;
  if (code === "EACCES" || code === "EPERM") return true;
  const msg = String((error as Error)?.message || "");
  return /EACCES|EPERM|access denied|acceso denegado/i.test(msg);
}

function getCanonicalDataDir(): string {
  return path.join(
    process.env.LOCALAPPDATA || path.join(app.getPath("appData"), "..", "Local"),
    "Moodm",
    "WindowsMvp",
  );
}

function getObserverDataDir(): string {
  return path.join(getCanonicalDataDir(), "observer-fallback");
}

function spawnAgentProcess(observerMode: boolean): void {
  if (started || process.platform !== "win32") return;
  const agent = app.isPackaged
    ? path.join(process.resourcesPath, "moodm-agent", "Moodm.Agent.exe")
    : path.resolve(app.getAppPath(), "../windows/release/agent/Moodm.Agent.exe");
  if (!fs.existsSync(agent)) return;
  started = true;
  const args = observerMode
    ? ["--data-dir", getObserverDataDir(), "--pipe", observerPipeName, "--observer-only"]
    : ["--data-dir", getCanonicalDataDir()];
  const child = spawn(agent, args, { detached: true, windowsHide: true, stdio: "ignore" });
  child.on("error", () => { started = false; });
  child.on("exit", () => { started = false; });
  child.unref();
}

function probePrimaryPipeRecovery(): void {
  if (!usingObserverFallback || primaryProbeInFlight) return;
  const now = Date.now();
  if (now - lastPrimaryProbeAt < 60_000) return;
  lastPrimaryProbeAt = now;
  primaryProbeInFlight = true;
  void queryPipe("status", primaryPipe)
    .then(() => {
      usingObserverFallback = false;
      activePipe = primaryPipe;
      started = false;
      void queryPipe("stop", observerPipe).catch(() => {});
    })
    .catch(() => {})
    .finally(() => {
      primaryProbeInFlight = false;
    });
}

export interface AccountDbScope {
  userId: string;
  email?: string | null;
  username?: string | null;
  isNewAccount?: boolean;
}

let activeAccountScope: AccountDbScope | null = null;
let accountActivatedAt = new Date().toISOString();
let libraryEpoch = 1;
let cachedLibrary: {
  dbPath: string;
  mtimeMs: number;
  size: number;
  walMtimeMs: number;
  walSize: number;
  favMtimeMs: number;
  favSize: number;
  epoch: number;
  revision: string;
  fetchedAt: number;
  result: { Sessions: ConsolidatableSession[]; Favorites: string[] };
} | null = null;
let incrementalLibraryCache: {
  dbPath: string;
  totalEnded: number;
  excludedCount: number;
  maxRowId: number;
  tailCutoffStartedAt: string;
  prefixNewestFirst: ConsolidatableSession[];
} | null = null;

const OWNER_IDENTITY_HASHES = new Set([
  "36e2d55efcf9998aa8b02bbfd5e01c0a57045c31dff3067da6bb0bdd3a5355b8",
  "54c0c88bd66079b5d16ad3e3c43eef433601a006f673c7cf43c773b9eae71df5",
  "37318143afef2665be59ea97640b985b423c8d80c130b359be6f0310d0b3c7c3",
  "f56b96866b4602290ae2da833fcadf6474dfb7e0b8510df25a17b39d5472bd31",
]);

function hashStudioIdentity(value: string): string {
  return crypto.createHash("sha256").update(`moodm:studio:${value}`).digest("hex");
}

export function isOwnerUserIdentity(email?: string | null, username?: string | null): boolean {
  const e = String(email || "").trim().toLowerCase();
  const u = String(username || "").trim().toLowerCase().replace(/^@+/, "");
  return (Boolean(e) && OWNER_IDENTITY_HASHES.has(hashStudioIdentity(e))) ||
    (Boolean(u) && OWNER_IDENTITY_HASHES.has(hashStudioIdentity(u)));
}

function isOwnerScopeActive(): boolean {
  if (!activeAccountScope) return true;
  return isOwnerUserIdentity(activeAccountScope.email, activeAccountScope.username);
}

function getScopedUserDir(): string {
  return path.join(app.getPath("userData"), "profiles");
}

function sanitizeScopeId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64) || "user";
}

export function setActiveAccountScope(scope: AccountDbScope | null): void {
  if (scope?.userId !== activeAccountScope?.userId) accountActivatedAt = new Date().toISOString();
  activeAccountScope = scope;
  libraryEpoch += 1;
  cachedLibrary = null;
  incrementalLibraryCache = null;
  if (scope && !isOwnerScopeActive()) {
    const dir = getScopedUserDir();
    fs.mkdirSync(dir, { recursive: true });
    const safeId = sanitizeScopeId(scope.userId);
    const userDbPath = path.join(dir, `moodm-${safeId}.db`);
    const favJsonPath = path.join(dir, `favorites-${safeId}.json`);
    if (scope.isNewAccount || !fs.existsSync(userDbPath)) {
      if (scope.isNewAccount) {
        try { fs.rmSync(userDbPath, { force: true }); } catch {}
        try { fs.rmSync(favJsonPath, { force: true }); } catch {}
      }
      const db = new DatabaseSync(userDbPath);
      try {
        db.exec(
          "CREATE TABLE IF NOT EXISTS listening_sessions (id TEXT PRIMARY KEY, started_at TEXT, ended_at TEXT, payload TEXT, excluded INTEGER DEFAULT 0);" +
          "CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);"
        );
      } finally {
        db.close();
      }
    }
  }
}

function syncActiveAccountSessions(): void {
  if (!activeAccountScope || isOwnerScopeActive()) return;
  const sourcePath = path.join(process.env.LOCALAPPDATA || "", "Moodm", "WindowsMvp", "moodm.db");
  const targetPath = path.join(getScopedUserDir(), `moodm-${sanitizeScopeId(activeAccountScope.userId)}.db`);
  if (!fs.existsSync(sourcePath) || !fs.existsSync(targetPath)) return;
  let source: DatabaseSync | null = null;
  let target: DatabaseSync | null = null;
  try {
    source = new DatabaseSync(sourcePath, { readOnly: true });
    try { source.exec("PRAGMA busy_timeout=5000;"); } catch {}
    target = new DatabaseSync(targetPath);
    try { target.exec("PRAGMA busy_timeout=5000;"); } catch {}
    const rows = source
      .prepare(
        "SELECT id, started_at, ended_at, payload, excluded FROM listening_sessions WHERE started_at >= ? AND ended_at >= ? ORDER BY ended_at ASC",
      )
      .all(accountActivatedAt, accountActivatedAt) as {
      id: string;
      started_at: string;
      ended_at: string;
      payload: string;
      excluded: number;
    }[];
    const insert = target.prepare("INSERT OR IGNORE INTO listening_sessions (id, started_at, ended_at, payload, excluded) VALUES (?, ?, ?, ?, ?)");
    target.exec("BEGIN");
    try {
      for (const row of rows) insert.run(row.id, row.started_at, row.ended_at, row.payload, row.excluded);
      target.exec("COMMIT");
    } catch (txErr) {
      try { target.exec("ROLLBACK"); } catch {}
      throw txErr;
    }
    if (rows.length) accountActivatedAt = rows[rows.length - 1].ended_at;
  } catch (error) {
    console.warn("[moodm-agent] account session sync:", error);
  } finally {
    try { source?.close(); } catch {}
    try { target?.close(); } catch {}
  }
}

function getFavoritesJsonPath(): string {
  if (!isOwnerScopeActive() && activeAccountScope) {
    return path.join(getScopedUserDir(), `favorites-${sanitizeScopeId(activeAccountScope.userId)}.json`);
  }
  return path.join(process.env.LOCALAPPDATA || "", "Moodm", "favorites.json");
}

function getDbPath(): string | null {
  if (!isOwnerScopeActive() && activeAccountScope) {
    const userDb = path.join(getScopedUserDir(), `moodm-${sanitizeScopeId(activeAccountScope.userId)}.db`);
    if (!fs.existsSync(userDb)) {
      setActiveAccountScope(activeAccountScope);
    }
    return userDb;
  }
  const candidates = [
    path.join(process.env.LOCALAPPDATA || "", "Moodm", "WindowsMvp", "moodm.db"),
    path.join(process.env.LOCALAPPDATA || "", "Moodm", "moodm.db"),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

function parseRawRows(rows: { payload: string; excluded: number }[]): ConsolidatableSession[] {
  const sessions: ConsolidatableSession[] = [];
  for (const r of rows) {
    try {
      const s = JSON.parse(r.payload) as ConsolidatableSession;
      if (s) {
        s.Excluded = Boolean(r.excluded);
        sessions.push(s);
      }
    } catch {}
  }
  return sessions;
}

function readFavorites(db: DatabaseSync): string[] {
  const jsonPath = getFavoritesJsonPath();
  try {
    if (fs.existsSync(jsonPath)) {
      const jsonFavs = JSON.parse(fs.readFileSync(jsonPath, "utf-8"));
      if (Array.isArray(jsonFavs)) {
        return Array.from(new Set(jsonFavs.map((x) => String(x || "").trim()).filter(Boolean)));
      }
    }
  } catch {}

  let favorites: string[] = [];
  try {
    const favRow = db.prepare("SELECT value FROM settings WHERE key='favorites'").get() as { value: string } | undefined;
    if (favRow?.value) {
      const parsed = JSON.parse(favRow.value);
      if (Array.isArray(parsed)) {
        favorites = Array.from(new Set(parsed.map((x) => String(x || "").trim()).filter(Boolean)));
      }
    }
  } catch {}

  return favorites;
}

function buildIncrementalPrefix(
  dbPath: string,
  consolidatedNewestFirst: ConsolidatableSession[],
  meta: { totalEnded: number; excludedCount: number; maxRowId: number },
): typeof incrementalLibraryCache {
  if (consolidatedNewestFirst.length < 10) return null;
  const maxInspect = Math.min(consolidatedNewestFirst.length - 2, 1000);
  for (let i = 2; i <= maxInspect; i++) {
    const tailOldest = consolidatedNewestFirst[i];
    const prefixNewest = consolidatedNewestFirst[i + 1];
    if (!tailOldest?.StartedAt || !prefixNewest?.StartedAt) continue;
    const tailStartMs = Date.parse(tailOldest.StartedAt);
    const prefixEndMs = prefixNewest.EndedAt
      ? Date.parse(prefixNewest.EndedAt)
      : Date.parse(prefixNewest.StartedAt) + (prefixNewest.ListenedMs || 0);
    // Split strictly on a >= 5 minute silence boundary so prefix & tail never merge across the cut.
    if (Number.isFinite(tailStartMs) && Number.isFinite(prefixEndMs) && tailStartMs - prefixEndMs >= 300_000) {
      return {
        dbPath,
        totalEnded: meta.totalEnded,
        excludedCount: meta.excludedCount,
        maxRowId: meta.maxRowId,
        tailCutoffStartedAt: tailOldest.StartedAt,
        prefixNewestFirst: consolidatedNewestFirst.slice(i + 1),
      };
    }
  }
  return null;
}

function statFileStamp(filePath: string): { mtimeMs: number; size: number } {
  try {
    if (filePath && fs.existsSync(filePath)) {
      const st = fs.statSync(filePath);
      return { mtimeMs: st.mtimeMs, size: st.size };
    }
  } catch {}
  return { mtimeMs: 0, size: 0 };
}

function computeLibraryRevision(parts: {
  epoch: number;
  dbPath: string;
  mtimeMs: number;
  size: number;
  walMtimeMs: number;
  walSize: number;
  favMtimeMs: number;
  favSize: number;
}): string {
  const raw = `${parts.epoch}|${parts.dbPath}|${parts.mtimeMs}|${parts.size}|${parts.walMtimeMs}|${parts.walSize}|${parts.favMtimeMs}|${parts.favSize}`;
  return crypto.createHash("sha256").update(raw).digest("hex").slice(0, 24);
}

export function getLibraryRevisionState(): {
  dbPath: string | null;
  revision: string;
  cacheHit: boolean;
} {
  syncActiveAccountSessions();
  const dbPath = getDbPath();
  if (!dbPath) return { dbPath: null, revision: "", cacheHit: false };
  const dbStat = statFileStamp(dbPath);
  const walStat = statFileStamp(dbPath + "-wal");
  const favStat = statFileStamp(getFavoritesJsonPath());
  const revision = computeLibraryRevision({
    epoch: libraryEpoch,
    dbPath,
    mtimeMs: dbStat.mtimeMs,
    size: dbStat.size,
    walMtimeMs: walStat.mtimeMs,
    walSize: walStat.size,
    favMtimeMs: favStat.mtimeMs,
    favSize: favStat.size,
  });
  const cacheHit = Boolean(
    cachedLibrary &&
      cachedLibrary.dbPath === dbPath &&
      cachedLibrary.revision === revision,
  );
  return { dbPath, revision, cacheHit };
}

export function readLocalLibrary(
  options?: { bypassTtl?: boolean },
): { Sessions: ConsolidatableSession[]; Favorites: string[]; revision?: string } | null {
  syncActiveAccountSessions();
  const dbPath = getDbPath();
  if (!dbPath) return null;

  const dbStat = statFileStamp(dbPath);
  const walStat = statFileStamp(dbPath + "-wal");
  const favStat = statFileStamp(getFavoritesJsonPath());
  const mtimeMs = dbStat.mtimeMs;
  const size = dbStat.size;
  const walMtimeMs = walStat.mtimeMs;
  const walSize = walStat.size;
  const favMtimeMs = favStat.mtimeMs;
  const favSize = favStat.size;
  const revision = computeLibraryRevision({
    epoch: libraryEpoch,
    dbPath,
    mtimeMs,
    size,
    walMtimeMs,
    walSize,
    favMtimeMs,
    favSize,
  });

  if (
    cachedLibrary &&
    cachedLibrary.dbPath === dbPath &&
    cachedLibrary.epoch === libraryEpoch &&
    ((!options?.bypassTtl && Date.now() - (cachedLibrary.fetchedAt || 0) < 4000) ||
      cachedLibrary.revision === revision)
  ) {
    return { ...cachedLibrary.result, revision: cachedLibrary.revision };
  }

  const runQueryOnPath = (targetPath: string) => {
    const conn = new DatabaseSync(targetPath, { readOnly: true });
    try {
      try { conn.exec("PRAGMA busy_timeout=5000;"); } catch {}
      const metaRow = conn.prepare(
        "SELECT COUNT(*) AS totalEnded, COALESCE(SUM(CASE WHEN excluded = 1 THEN 1 ELSE 0 END), 0) AS excludedCount, COALESCE(MAX(rowid), 0) AS maxRowId FROM listening_sessions WHERE ended_at IS NOT NULL"
      ).get() as { totalEnded: number; excludedCount: number; maxRowId: number } | undefined;
      const meta = {
        totalEnded: Number(metaRow?.totalEnded || 0),
        excludedCount: Number(metaRow?.excludedCount || 0),
        maxRowId: Number(metaRow?.maxRowId || 0),
      };
      const favorites = readFavorites(conn);

      if (
        cachedLibrary &&
        incrementalLibraryCache &&
        cachedLibrary.dbPath === dbPath &&
        incrementalLibraryCache.dbPath === dbPath
      ) {
        if (
          meta.totalEnded === incrementalLibraryCache.totalEnded &&
          meta.excludedCount === incrementalLibraryCache.excludedCount &&
          meta.maxRowId === incrementalLibraryCache.maxRowId
        ) {
          const result = { Sessions: cachedLibrary.result.Sessions, Favorites: favorites };
          cachedLibrary = { dbPath, mtimeMs, size, walMtimeMs, walSize, favMtimeMs, favSize, epoch: libraryEpoch, revision, fetchedAt: Date.now(), result };
          return { ...result, revision };
        }

        if (
          meta.totalEnded > incrementalLibraryCache.totalEnded &&
          meta.excludedCount === incrementalLibraryCache.excludedCount &&
          meta.maxRowId >= incrementalLibraryCache.maxRowId
        ) {
          const backdated = conn.prepare(
            "SELECT 1 FROM listening_sessions WHERE ended_at IS NOT NULL AND rowid > ? AND started_at < ? LIMIT 1"
          ).get(incrementalLibraryCache.maxRowId, incrementalLibraryCache.tailCutoffStartedAt);

          if (!backdated) {
            const tailRows = conn.prepare(
              "SELECT payload, excluded FROM listening_sessions WHERE ended_at IS NOT NULL AND started_at >= ? ORDER BY started_at ASC"
            ).all(incrementalLibraryCache.tailCutoffStartedAt) as { payload: string; excluded: number }[];
            const consolidatedTail = consolidateListeningSessions(parseRawRows(tailRows));
            const merged = [...consolidatedTail, ...incrementalLibraryCache.prefixNewestFirst];
            incrementalLibraryCache = tailRows.length > 2000
              ? buildIncrementalPrefix(dbPath, merged, meta)
              : {
                  ...incrementalLibraryCache,
                  totalEnded: meta.totalEnded,
                  excludedCount: meta.excludedCount,
                  maxRowId: meta.maxRowId,
                };
            const result = { Sessions: merged, Favorites: favorites };
            cachedLibrary = { dbPath, mtimeMs, size, walMtimeMs, walSize, favMtimeMs, favSize, epoch: libraryEpoch, revision, fetchedAt: Date.now(), result };
            return { ...result, revision };
          }
        }
      }

      const rows = conn.prepare(
        "SELECT payload, excluded FROM listening_sessions WHERE ended_at IS NOT NULL ORDER BY started_at ASC"
      ).all() as { payload: string; excluded: number }[];
      const sessions = consolidateListeningSessions(parseRawRows(rows));
      incrementalLibraryCache = buildIncrementalPrefix(dbPath, sessions, meta);

      const result = { Sessions: sessions, Favorites: favorites };
      cachedLibrary = { dbPath, mtimeMs, size, walMtimeMs, walSize, favMtimeMs, favSize, epoch: libraryEpoch, revision, fetchedAt: Date.now(), result };
      return { ...result, revision };
    } finally {
      try { conn.close(); } catch {}
    }
  };

  let isTemp = false;
  let tmpDb = "";
  try {
    try {
      return runQueryOnPath(dbPath);
    } catch {
      // Direct open/query failed due to Windows file lock, busy write, or stale WAL. Read from instant local snapshot.
      tmpDb = path.join(os.tmpdir(), `moodm_library_snapshot_${process.pid}_${Date.now()}.db`);
      fs.copyFileSync(dbPath, tmpDb);
      const walPath = dbPath + "-wal";
      if (fs.existsSync(walPath)) {
        try { fs.copyFileSync(walPath, tmpDb + "-wal"); } catch {}
      }
      isTemp = true;
      return runQueryOnPath(tmpDb);
    }
  } catch (err) {
    console.warn("[moodm-agent] direct sqlite query fallback error:", err);
    return null;
  } finally {
    if (isTemp && tmpDb) {
      try { fs.unlinkSync(tmpDb); } catch {}
      try { fs.unlinkSync(tmpDb + "-wal"); } catch {}
      try { fs.unlinkSync(tmpDb + "-shm"); } catch {}
    }
  }
}

function updateLocalFavorite(trackId: string): string[] {
  libraryEpoch += 1;
  cachedLibrary = null;
  incrementalLibraryCache = null;
  const cleanTrackId = String(trackId || "").trim();
  const jsonPath = getFavoritesJsonPath();
  const dbPath = getDbPath();
  let favorites: string[] | null = null;
  try {
    if (fs.existsSync(jsonPath)) {
      const raw = fs.readFileSync(jsonPath, "utf-8");
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) favorites = parsed.map((x) => String(x || "").trim()).filter(Boolean);
    }
  } catch {}

  if (favorites === null && dbPath) {
    try {
      const roDb = new DatabaseSync(dbPath, { readOnly: true });
      try {
        favorites = readFavorites(roDb);
      } finally {
        roDb.close();
      }
    } catch {
      favorites = [];
    }
  }

  const set = new Set(Array.isArray(favorites) ? favorites : []);
  if (cleanTrackId) {
    if (set.has(cleanTrackId)) set.delete(cleanTrackId);
    else set.add(cleanTrackId);
  }
  const updated = [...set];

  try {
    fs.mkdirSync(path.dirname(jsonPath), { recursive: true });
    fs.writeFileSync(jsonPath, JSON.stringify(updated, null, 2), "utf-8");
  } catch {}

  if (!dbPath) return updated;
  try {
    const db = new DatabaseSync(dbPath);
    try {
      db.exec("CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)");
      db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('favorites', ?)").run(JSON.stringify(updated));
    } finally {
      db.close();
    }
  } catch (err) {
    console.warn("[moodm-agent] updateLocalFavorite error:", err);
  }
  return updated;
}

function queryPipe(command: string, targetPipe: string = activePipe): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection(targetPipe);
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let settled = false;
    const done = (fn: () => void) => {
      if (settled) return;
      settled = true;
      fn();
    };
    socket.setTimeout(25000, () => done(() => { socket.destroy(); reject(new Error("Tiempo de espera agotado")); }));
    socket.on("connect", () => socket.write(command + "\n"));
    socket.on("data", (chunk: Buffer | string) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, "utf8");
      totalBytes += buf.length;
      if (totalBytes > 64_000_000) {
        return done(() => { socket.destroy(); reject(new Error("Respuesta demasiado grande")); });
      }
      const nlIdx = buf.indexOf(10); // '\n'
      if (nlIdx >= 0) {
        chunks.push(buf.subarray(0, nlIdx));
        done(() => {
          socket.end();
          resolve(Buffer.concat(chunks).toString("utf8"));
        });
      } else {
        chunks.push(buf);
      }
    });
    socket.on("error", (err) => done(() => reject(err)));
    socket.on("end", () => done(() => reject(new Error("Respuesta incompleta"))));
  });
}
// The native agent serves one named-pipe connection at a time. Serialize calls
// from the dashboard and controls so they do not contend for that connection.
let pending: Promise<unknown> = Promise.resolve();
function query(command: string): Promise<string> {
  const request = pending.then(() => queryPipe(command));
  pending = request.catch(() => undefined);
  return request;
}
async function resolveSpotifyLinkNode(rawInput: string): Promise<unknown> {
  const input = rawInput.trim();
  const uriMatch = input.match(/^spotify:(track|album|playlist):([a-zA-Z0-9]{15,30})/i);
  const urlMatch = input.match(/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(track|album|playlist)\/([a-zA-Z0-9]{15,30})/i);
  const kind = (uriMatch?.[1] || urlMatch?.[1] || "").toLowerCase();
  const spotifyId = uriMatch?.[2] || urlMatch?.[2] || "";
  if (!kind || !spotifyId) {
    throw new Error("Enlace de Spotify no válido");
  }

  const embedUrl = `https://open.spotify.com/embed/${kind}/${spotifyId}`;
  const oembedUrl = `https://open.spotify.com/oembed?url=${encodeURIComponent(`https://open.spotify.com/${kind}/${spotifyId}`)}`;

  let entity: any = null;
  let oembed: any = null;

  await Promise.all([
    fetch(embedUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      },
    })
      .then((r) => (r.ok ? r.text() : ""))
      .then((html) => {
        const marker = "__NEXT_DATA__";
        const idx = html.indexOf(marker);
        if (idx === -1) return;
        const start = html.indexOf(">", idx) + 1;
        const end = html.indexOf("</script>", start);
        if (start > 0 && end > start) {
          const parsed = JSON.parse(html.slice(start, end));
          entity = parsed?.props?.pageProps?.state?.data?.entity || null;
        }
      })
      .catch(() => {}),
    fetch(oembedUrl)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        oembed = data;
      })
      .catch(() => {}),
  ]);

  const coverFromEntity =
    entity?.visualIdentity?.image?.[0]?.url ||
    entity?.coverArt?.sources?.[0]?.url ||
    oembed?.thumbnail_url ||
    "";

  if (kind === "track") {
    const title = String(entity?.title || entity?.name || oembed?.title || "").trim();
    const artist = String(
      (Array.isArray(entity?.artists) ? entity.artists.map((a: any) => a?.name).filter(Boolean).join(", ") : "") ||
        entity?.subtitle ||
        ""
    ).trim();
    const durationMs = Number(entity?.duration) || 210000;
    const previewUrl = String(entity?.audioPreview?.url || "").trim();

    let albumName = "Spotify Import";
    let releaseYear = new Date().getFullYear().toString();
    let itunesPreview = "";
    let itunesCover = "";
    let resolvedDurationMs = durationMs;

    if (title) {
      try {
        const q = encodeURIComponent(`${title} ${artist}`.trim());
        const itRes = await fetch(`https://itunes.apple.com/search?term=${q}&media=music&entity=song&limit=5`);
        if (itRes.ok) {
          const itJson: any = await itRes.json();
          const best = Array.isArray(itJson?.results) ? itJson.results[0] : null;
          if (best) {
            if (best.collectionName) albumName = String(best.collectionName);
            if (best.releaseDate) releaseYear = String(best.releaseDate).slice(0, 4);
            if (best.previewUrl) itunesPreview = String(best.previewUrl);
            if (best.artworkUrl100) itunesCover = String(best.artworkUrl100).replace("100x100bb", "600x600bb");
            if (!entity?.duration && best.trackTimeMillis) resolvedDurationMs = Number(best.trackTimeMillis);
          }
        }
      } catch {}
    }

    return {
      ok: true,
      kind: "track",
      spotifyId,
      title: title || "Canción de Spotify",
      artist: artist || "Artista de Spotify",
      album: albumName,
      year: releaseYear,
      durationMs: resolvedDurationMs,
      coverUrl: coverFromEntity || itunesCover,
      previewUrl: previewUrl || itunesPreview,
      itunesPreviewUrl: itunesPreview,
    };
  }

  // Album or Playlist
  const albumTitle = String(entity?.name || entity?.title || oembed?.title || "Álbum de Spotify").trim();
  const albumArtist = String(entity?.subtitle || "Spotify").trim();
  const releaseYear = entity?.releaseDate?.isoString
    ? String(entity.releaseDate.isoString).slice(0, 4)
    : new Date().getFullYear().toString();
  const rawTracks: any[] = Array.isArray(entity?.trackList) ? entity.trackList : [];

  const tracks = rawTracks.map((t: any, idx: number) => {
    const uriParts = String(t?.uri || "").split(":");
    const tid = uriParts[2] || `${spotifyId}-${idx + 1}`;
    return {
      id: `spotify-${tid}`,
      spotifyId: tid,
      title: String(t?.title || `Pista ${idx + 1}`),
      artist: String(t?.subtitle || albumArtist),
      album: albumTitle,
      durationMs: Number(t?.duration) || 200000,
      coverUrl: coverFromEntity,
      previewUrl: String(t?.audioPreview?.url || ""),
    };
  });

  return {
    ok: true,
    kind,
    spotifyId,
    title: albumTitle,
    artist: albumArtist,
    year: releaseYear,
    coverUrl: coverFromEntity,
    tracks,
  };
}

export async function moodmAgent(command: string, options?: { revision?: string }): Promise<unknown> {
  if (command.startsWith("spotify:resolve:")) {
    return resolveSpotifyLinkNode(command.slice("spotify:resolve:".length));
  }
  if (process.platform === "linux") {
    if (command === "taskbar:inspect") return null;
    return handleLinuxMoodmAgent(command, options);
  }
  if (command === "taskbar:inspect") {
    return bridgeRequest({ cmd: "taskbar_inspect" }, 2500);
  }
  if (command.startsWith("volume:get")) {
    const rawTarget = command.startsWith("volume:get:") ? command.slice(11).trim() : "";
    let appId = rawTarget;
    let appName = "";
    if (rawTarget.includes("|")) {
      const [idPart, namePart] = rawTarget.split("|");
      appId = idPart?.trim() || "";
      appName = namePart?.trim() || "";
    }
    return bridgeRequest({ cmd: "volume_get", appId, appName }, 2000);
  }
  if (command.startsWith("volume:set:")) {
    const rest = command.slice(11).trim();
    const parts = rest.split(":");
    const rawLevel = Number(parts[0]);
    if (!Number.isFinite(rawLevel)) throw new Error("Nivel de volumen inválido");
    const level = rawLevel > 1 ? Math.min(1, Math.max(0, rawLevel / 100)) : Math.min(1, Math.max(0, rawLevel));
    const appPart = parts.slice(1).join(":").trim();
    let appId = appPart;
    let appName = "";
    if (appPart.includes("|")) {
      const [idPart, namePart] = appPart.split("|");
      appId = idPart?.trim() || "";
      appName = namePart?.trim() || "";
    }
    return bridgeRequest({ cmd: "volume_set", level, appId, appName }, 2000);
  }

  const isLibraryIfChanged = command.startsWith("library:if-changed:");
  const isLibraryCheckPrefix = command.startsWith("library:check:");
  const isLibraryCheck = command === "library:check" || isLibraryCheckPrefix;
  const isLibraryCommand = command === "library" || isLibraryCheck || isLibraryIfChanged;

  if (
    !isLibraryCommand &&
    !["status", "export", "pause-tracking", "resume-tracking", "media:toggle", "media:next", "media:previous"].includes(command) &&
    !/^seek:\d+$/.test(command) &&
    !/^favorite:.+$/.test(command) &&
    !/^exclude:[a-fA-F0-9]{32}$/.test(command)
  ) {
    throw new Error("Comando no permitido");
  }

  const requestedRevision = isLibraryIfChanged
    ? command.slice("library:if-changed:".length)
    : isLibraryCheckPrefix
      ? command.slice("library:check:".length)
      : isLibraryCheck
        ? (typeof options?.revision === "string" ? options.revision : "")
        : (command === "library" && typeof options?.revision === "string" && options.revision.length > 0 ? options.revision : null);

  // Fast-path direct SQLite library read (and zero-clone revision short-circuit) for 18,000+ sessions
  if (isLibraryCommand) {
    if (requestedRevision !== null && requestedRevision.length > 0) {
      const revState = getLibraryRevisionState();
      if (revState.dbPath && revState.cacheHit && revState.revision && requestedRevision === revState.revision) {
        return { ok: true, unchanged: true, revision: revState.revision };
      }
    }
    const local = readLocalLibrary(requestedRevision !== null ? { bypassTtl: true } : undefined);
    if (local && (local.Sessions.length > 0 || !isOwnerScopeActive())) {
      return {
        ok: true,
        ...(requestedRevision !== null ? { unchanged: false } : {}),
        Sessions: local.Sessions,
        Favorites: local.Favorites,
        revision: local.revision || "",
      };
    }
  }

  if (command.startsWith("exclude:")) {
    libraryEpoch += 1;
    cachedLibrary = null;
    incrementalLibraryCache = null;
  }
  if (command.startsWith("favorite:")) {
    const trackId = command.slice(9).trim();
    const updatedFavorites = updateLocalFavorite(trackId);
    try {
      await query(command);
    } catch {}
    return { ok: true, status: "ok", Tracking: true, Favorites: updatedFavorites };
  }
  const pipeCommand = isLibraryCommand ? "library" : command;
  try {
    const reqStartedMonoMs = performance.now();
    const response = await query(pipeCommand);
    if (["ok", "unavailable"].includes(response)) {
      if (isLibraryCommand) throw new Error("Agente no disponible para biblioteca");
      return response;
    }
    const parsed = JSON.parse(response);
    if (parsed && typeof parsed.error === "string") throw new Error(parsed.error);
    if (pipeCommand === "status" && parsed && typeof parsed === "object") {
      const ipcRttMs = Math.max(0, Math.round(performance.now() - reqStartedMonoMs));
      const agentUtcMs = parsed?.Observed?.Utc ? Date.parse(parsed.Observed.Utc) : Number.NaN;
      const agentAgeMs = Number.isFinite(agentUtcMs)
        ? Math.max(0, Math.min(2000, Date.now() - agentUtcMs))
        : 0;
      const transportDelayMs = Math.min(
        1500,
        Math.round(ipcRttMs * 0.5 + agentAgeMs),
      );
      (parsed as Record<string, unknown>).TransportDelayMs = transportDelayMs;
      if (activeAccountScope && !isOwnerScopeActive()) {
        const scopedObj = parsed as Record<string, any>;
        scopedObj.History = [];
        scopedObj.TotalListenedMs = 0;
        if (
          scopedObj.Current?.StartedAt &&
          Date.parse(scopedObj.Current.StartedAt) < Date.parse(accountActivatedAt)
        ) {
          scopedObj.Current = null;
        }
      }
      if (usingObserverFallback) {
        probePrimaryPipeRecovery();
        const parsedObj = parsed as Record<string, any>;
        if (!Array.isArray(parsedObj.History) || parsedObj.History.length === 0) {
          const local = readLocalLibrary();
          if (local && local.Sessions.length > 0) {
            parsedObj.History = local.Sessions.slice(0, 20);
            parsedObj.TotalListenedMs = local.Sessions.reduce(
              (acc, item) => acc + (Number(item?.ListenedMs) || 0),
              0,
            );
          }
        }
      }
      lastGoodStatus = {
        atMonoMs: performance.now(),
        baseDelayMs: transportDelayMs,
        snapshot: parsed as Record<string, unknown>,
      };
    }
    if (isLibraryCommand && parsed && typeof parsed === "object") {
      if (activeAccountScope && !isOwnerScopeActive()) {
        return {
          ok: true,
          ...(requestedRevision !== null ? { unchanged: false } : {}),
          Sessions: [],
          Favorites: [],
          revision: "",
        };
      }
      return {
        ok: true,
        ...(requestedRevision !== null ? { unchanged: false } : {}),
        ...parsed,
        revision: typeof parsed.revision === "string" ? parsed.revision : "",
      };
    }
    return parsed;
  }
  catch (error) {
    const code = (error as NodeJS.ErrnoException)?.code;
    const accessDenied = isAccessDeniedError(error);
    if (accessDenied && !usingObserverFallback) {
      console.warn(
        "[moodm-agent] Primary pipe access denied (likely elevated agent); switching to user-session observer pipe.",
      );
      usingObserverFallback = true;
      activePipe = observerPipe;
      lastPrimaryProbeAt = Date.now();
      started = false;
      spawnAgentProcess(true);
    } else if (["ENOENT", "ECONNREFUSED"].includes(code || "")) {
      started = false;
    }
    if (pipeCommand === "status") {
      if (!started && process.platform === "win32" && (["ENOENT", "ECONNREFUSED"].includes(code || "") || accessDenied)) {
        spawnAgentProcess(usingObserverFallback);
      }
      if (lastGoodStatus && performance.now() - lastGoodStatus.atMonoMs <= 8000) {
        const ageMs = Math.max(0, Math.round(performance.now() - lastGoodStatus.atMonoMs));
        return {
          ...lastGoodStatus.snapshot,
          TransportDelayMs: Math.min(1500, lastGoodStatus.baseDelayMs + ageMs),
        };
      }
      return {
        Tracking: false,
        Status: "Standby",
        Playback: "Stopped",
        Current: null,
        Observed: null,
        History: [],
        TotalListenedMs: 0,
      };
    }
    if (isLibraryCommand) {
      const local = readLocalLibrary();
      if (local) {
        return {
          ok: true,
          ...(requestedRevision !== null ? { unchanged: false } : {}),
          Sessions: local.Sessions,
          Favorites: local.Favorites,
          revision: local.revision || "",
        };
      }
      return {
        ok: true,
        ...(requestedRevision !== null ? { unchanged: false } : {}),
        Sessions: [],
        Favorites: [],
        revision: "",
      };
    }
    throw error;
  }
}
export { fetchMoodmLyrics as moodmLyrics } from "./moodm-lyrics.js";
export function moodmArtwork(filename: string): string | null {
  if (!filename) return null;
  if (process.platform === "linux") return resolveLinuxArtwork(filename);
  if (process.platform !== "win32") return null;
  try {
    const roots = [
      path.join(process.env.LOCALAPPDATA || "", "Moodm", "WindowsMvp", "artwork"),
      path.join(process.env.LOCALAPPDATA || "", "Moodm", "WindowsMvp", "observer-fallback", "artwork"),
    ];
    const cleaned = filename.replace(/^\/?api\/artwork\//i, "");
    const baseName = path.basename(cleaned);
    let resolvedFile: string | null = null;

    for (const root of roots) {
      if (!fs.existsSync(root)) continue;
      const realRoot = fs.realpathSync(root);
      const candidates = path.isAbsolute(cleaned)
        ? [cleaned, path.join(root, baseName)]
        : [path.join(root, baseName)];
      for (const candidate of candidates) {
        if (!fs.existsSync(candidate)) continue;
        const realFile = fs.realpathSync(candidate);
        const relative = path.relative(realRoot, realFile);
        if (relative && !relative.startsWith("..") && !path.isAbsolute(relative)) {
          resolvedFile = realFile;
          break;
        }
      }
      if (resolvedFile) break;
    }

    if (!resolvedFile) return null;
    if (fs.statSync(resolvedFile).size > 8_000_000) return null;
    // The original agent stores immutable artwork with an .img suffix.
    const bytes = fs.readFileSync(resolvedFile);
    const type = bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ? "image/jpeg"
      : bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? "image/png"
      : bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP" ? "image/webp" : null;
    return type ? `data:${type};base64,${bytes.toString("base64")}` : null;
  } catch { return null; }
}
