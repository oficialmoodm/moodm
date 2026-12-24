import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { DatabaseSync } from "node:sqlite";

const execFileAsync = promisify(execFile);

interface LinuxObservedTrack {
  TrackId: string;
  Title: string;
  Artist: string;
  Album: string;
  Source: string;
  DurationMs: number;
  PositionMs: number;
  ArtworkPath?: string;
  Utc: string;
  PlaybackRate: number;
  PlayerBusName: string;
}

interface LinuxSessionRecord {
  Id: string;
  TrackId: string;
  Title: string;
  Artist: string;
  Album: string;
  Source: string;
  StartedAt: string;
  EndedAt: string | null;
  ListenedMs: number;
  PositionEndMs: number;
  DurationMs: number;
  ArtworkPath?: string;
  Excluded?: boolean;
}

let trackingEnabled = true;
let dbInstance: DatabaseSync | null = null;
let activeSession: {
  id: string;
  trackId: string;
  title: string;
  artist: string;
  album: string;
  source: string;
  artworkPath: string;
  durationMs: number;
  startedAtIso: string;
  lastTickMs: number;
  listenedMs: number;
  positionEndMs: number;
  savedToDb: boolean;
} | null = null;

let lastObserved: LinuxObservedTrack | null = null;
let lastPlayback: "Playing" | "Paused" | "Stopped" = "Stopped";
let activePlayerName = "";
let libraryRevision = "linux-1";

function getLinuxDataDir(): string {
  const xdgData = process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local", "share");
  return path.join(xdgData, "Moodm");
}

function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  const dir = getLinuxDataDir();
  fs.mkdirSync(dir, { recursive: true });
  const dbPath = path.join(dir, "moodm.db");
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS listening_sessions (
      id TEXT PRIMARY KEY,
      track_id TEXT NOT NULL,
      title TEXT NOT NULL,
      artist TEXT NOT NULL,
      album TEXT DEFAULT '',
      source TEXT DEFAULT 'Linux',
      started_at TEXT NOT NULL,
      ended_at TEXT,
      listened_ms INTEGER NOT NULL DEFAULT 0,
      position_end_ms INTEGER NOT NULL DEFAULT 0,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      artwork_path TEXT DEFAULT '',
      qualified INTEGER NOT NULL DEFAULT 1,
      excluded INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_linux_sessions_started ON listening_sessions(started_at DESC);
    CREATE TABLE IF NOT EXISTS favorites (
      track_id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL
    );
  `);
  dbInstance = db;
  return db;
}

function bumpRevision(): void {
  libraryRevision = `linux-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function normalizeLinuxSource(playerName: string, title = ""): string {
  const p = playerName.toLowerCase();
  if (p.includes("spotify")) return "Spotify";
  if (p.includes("cider") || p.includes("apple")) return "Apple Music";
  if (p.includes("youtube") || p.includes("ytmusic")) return "YouTube Music";
  if (p.includes("vlc")) return "VLC";
  if (p.includes("rhythmbox")) return "Rhythmbox";
  if (p.includes("strawberry") || p.includes("clementine")) return "Strawberry";
  if (p.includes("elisa")) return "Elisa";
  if (p.includes("amberol")) return "Amberol";
  if (p.includes("chromium") || p.includes("chrome") || p.includes("firefox") || p.includes("brave") || p.includes("edge")) {
    if (/youtube/i.test(title)) return "YouTube";
    return "Navegador";
  }
  return playerName ? playerName.replace(/^org\.mpris\.MediaPlayer2\./i, "").split(".")[0] : "Linux";
}

function makeTrackId(title: string, artist: string): string {
  return crypto
    .createHash("sha256")
    .update(`${title.trim().toLowerCase()}|${artist.trim().toLowerCase()}`)
    .digest("hex")
    .slice(0, 24);
}

async function runCmd(bin: string, args: string[], timeoutMs = 1500): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync(bin, args, { timeout: timeoutMs, maxBuffer: 512 * 1024 });
    return String(stdout || "").trim();
  } catch {
    return null;
  }
}

async function queryViaPlayerctl(): Promise<{
  playback: "Playing" | "Paused" | "Stopped";
  observed: LinuxObservedTrack | null;
} | null> {
  const format = "{{playerName}}\t{{status}}\t{{title}}\t{{artist}}\t{{album}}\t{{mpris:length}}\t{{position}}\t{{mpris:artUrl}}";
  const out = await runCmd("playerctl", ["metadata", "--format", format]);
  if (!out) return null;
  const parts = out.split("\t");
  if (parts.length < 4) return null;

  const [playerName, rawStatus, title, artist, album = "", rawLenUs = "0", rawPosUs = "0", artUrl = ""] = parts;
  const playback: "Playing" | "Paused" | "Stopped" =
    rawStatus === "Playing" ? "Playing" : rawStatus === "Paused" ? "Paused" : "Stopped";

  if (!title.trim()) {
    return { playback: "Stopped", observed: null };
  }

  activePlayerName = playerName || "";
  const durationMs = Math.max(0, Math.round(Number(rawLenUs || 0) / 1000));
  const positionMs = Math.max(0, Math.round(Number(rawPosUs || 0) / 1000));
  const cleanArtist = artist.trim() || "Artista";
  const cleanTitle = title.trim();

  return {
    playback,
    observed: {
      TrackId: makeTrackId(cleanTitle, cleanArtist),
      Title: cleanTitle,
      Artist: cleanArtist,
      Album: album.trim(),
      Source: normalizeLinuxSource(playerName, cleanTitle),
      DurationMs: durationMs || 180_000,
      PositionMs: positionMs,
      ArtworkPath: artUrl.trim() || undefined,
      Utc: new Date().toISOString(),
      PlaybackRate: playback === "Playing" ? 1 : 0,
      PlayerBusName: playerName,
    },
  };
}

async function queryViaGdbus(): Promise<{
  playback: "Playing" | "Paused" | "Stopped";
  observed: LinuxObservedTrack | null;
} | null> {
  const namesRaw = await runCmd("gdbus", [
    "call",
    "--session",
    "--dest",
    "org.freedesktop.DBus",
    "--object-path",
    "/org/freedesktop/DBus",
    "--method",
    "org.freedesktop.DBus.ListNames",
  ]);
  if (!namesRaw) return null;
  const matches = namesRaw.match(/org\.mpris\.MediaPlayer2\.[A-Za-z0-9_.-]+/g) || [];
  if (!matches.length) return { playback: "Stopped", observed: null };

  for (const bus of matches) {
    const statusRaw = await runCmd("gdbus", [
      "call",
      "--session",
      "--dest",
      bus,
      "--object-path",
      "/org/mpris/MediaPlayer2",
      "--method",
      "org.freedesktop.DBus.Properties.Get",
      "org.mpris.MediaPlayer2.Player",
      "PlaybackStatus",
    ]);
    if (!statusRaw) continue;
    const playback: "Playing" | "Paused" | "Stopped" = statusRaw.includes("Playing")
      ? "Playing"
      : statusRaw.includes("Paused")
        ? "Paused"
        : "Stopped";
    if (playback === "Stopped") continue;

    const metaRaw = await runCmd("gdbus", [
      "call",
      "--session",
      "--dest",
      bus,
      "--object-path",
      "/org/mpris/MediaPlayer2",
      "--method",
      "org.freedesktop.DBus.Properties.Get",
      "org.mpris.MediaPlayer2.Player",
      "Metadata",
    ]);
    if (!metaRaw) continue;

    const titleM = metaRaw.match(/'xesam:title':\s*<'([^']*)'/);
    const artistM = metaRaw.match(/'xesam:artist':\s*<\[(?:'([^']*)'|"([^"]*)")/);
    const albumM = metaRaw.match(/'xesam:album':\s*<'([^']*)'/);
    const lenM = metaRaw.match(/'mpris:length':\s*<(?:int64|uint64)?\s*(\d+)/);
    const artM = metaRaw.match(/'mpris:artUrl':\s*<'([^']*)'/);

    const title = titleM?.[1]?.trim() || "";
    if (!title) continue;
    const artist = (artistM?.[1] || artistM?.[2] || "Artista").trim();
    const album = albumM?.[1]?.trim() || "";
    const durationMs = lenM ? Math.round(Number(lenM[1]) / 1000) : 180_000;

    const posRaw = await runCmd("gdbus", [
      "call",
      "--session",
      "--dest",
      bus,
      "--object-path",
      "/org/mpris/MediaPlayer2",
      "--method",
      "org.freedesktop.DBus.Properties.Get",
      "org.mpris.MediaPlayer2.Player",
      "Position",
    ]);
    const posM = posRaw?.match(/(\d+)/);
    const positionMs = posM ? Math.round(Number(posM[1]) / 1000) : 0;

    activePlayerName = bus;
    return {
      playback,
      observed: {
        TrackId: makeTrackId(title, artist),
        Title: title,
        Artist: artist,
        Album: album,
        Source: normalizeLinuxSource(bus, title),
        DurationMs: durationMs || 180_000,
        PositionMs: positionMs,
        ArtworkPath: artM?.[1]?.trim() || undefined,
        Utc: new Date().toISOString(),
        PlaybackRate: playback === "Playing" ? 1 : 0,
        PlayerBusName: bus,
      },
    };
  }

  return { playback: "Stopped", observed: null };
}

function flushActiveSession(): void {
  if (!activeSession) return;
  if (activeSession.listenedMs >= 10_000) {
    try {
      const db = getDb();
      db.prepare(`
        INSERT INTO listening_sessions (id, track_id, title, artist, album, source, started_at, ended_at, listened_ms, position_end_ms, duration_ms, artwork_path, qualified, excluded)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0)
        ON CONFLICT(id) DO UPDATE SET
          ended_at = excluded.ended_at,
          listened_ms = excluded.listened_ms,
          position_end_ms = excluded.position_end_ms,
          artwork_path = CASE WHEN excluded.artwork_path != '' THEN excluded.artwork_path ELSE listening_sessions.artwork_path END
      `).run(
        activeSession.id,
        activeSession.trackId,
        activeSession.title,
        activeSession.artist,
        activeSession.album,
        activeSession.source,
        activeSession.startedAtIso,
        new Date().toISOString(),
        Math.min(activeSession.listenedMs, Math.max(activeSession.durationMs * 1.5, 45 * 60_000)),
        activeSession.positionEndMs,
        activeSession.durationMs,
        activeSession.artworkPath,
      );
      activeSession.savedToDb = true;
      bumpRevision();
    } catch {
      // ignore db write errors
    }
  }
}

function updateSessionTracker(playback: "Playing" | "Paused" | "Stopped", observed: LinuxObservedTrack | null): void {
  const now = Date.now();
  if (!trackingEnabled || !observed) {
    if (activeSession) {
      flushActiveSession();
      activeSession = null;
    }
    return;
  }

  if (!activeSession || activeSession.trackId !== observed.TrackId) {
    if (activeSession) flushActiveSession();
    activeSession = {
      id: crypto.randomBytes(16).toString("hex"),
      trackId: observed.TrackId,
      title: observed.Title,
      artist: observed.Artist,
      album: observed.Album,
      source: observed.Source,
      artworkPath: observed.ArtworkPath || "",
      durationMs: observed.DurationMs || 180_000,
      startedAtIso: new Date(now).toISOString(),
      lastTickMs: now,
      listenedMs: 0,
      positionEndMs: observed.PositionMs,
      savedToDb: false,
    };
    return;
  }

  const delta = Math.max(0, Math.min(5000, now - activeSession.lastTickMs));
  activeSession.lastTickMs = now;
  activeSession.positionEndMs = observed.PositionMs;
  if (observed.ArtworkPath && !activeSession.artworkPath) {
    activeSession.artworkPath = observed.ArtworkPath;
  }
  if (playback === "Playing") {
    activeSession.listenedMs += delta;
    if (activeSession.listenedMs >= 10_000 && !activeSession.savedToDb) {
      flushActiveSession();
    }
  }
}

function readAllSessions(): LinuxSessionRecord[] {
  try {
    const db = getDb();
    const rows = db
      .prepare(`
        SELECT id, track_id, title, artist, album, source, started_at, ended_at,
               listened_ms, position_end_ms, duration_ms, artwork_path, excluded
        FROM listening_sessions
        WHERE excluded = 0
        ORDER BY started_at DESC
        LIMIT 10000
      `)
      .all() as any[];
    return rows.map((r) => ({
      Id: String(r.id),
      TrackId: String(r.track_id),
      Title: String(r.title),
      Artist: String(r.artist),
      Album: String(r.album || ""),
      Source: String(r.source || "Linux"),
      StartedAt: String(r.started_at),
      EndedAt: r.ended_at ? String(r.ended_at) : null,
      ListenedMs: Number(r.listened_ms || 0),
      PositionEndMs: Number(r.position_end_ms || 0),
      DurationMs: Number(r.duration_ms || 180_000),
      ArtworkPath: r.artwork_path ? String(r.artwork_path) : undefined,
      Excluded: Boolean(r.excluded),
    }));
  } catch {
    return [];
  }
}

function readAllFavorites(): string[] {
  try {
    const db = getDb();
    const rows = db.prepare(`SELECT track_id FROM favorites ORDER BY created_at DESC`).all() as any[];
    return rows.map((r) => String(r.track_id));
  } catch {
    return [];
  }
}

async function runMprisControl(action: "play-pause" | "next" | "previous" | "seek", seekMs?: number): Promise<string> {
  if (action === "seek" && typeof seekMs === "number") {
    const sec = Math.max(0, seekMs / 1000).toFixed(2);
    const ok = await runCmd("playerctl", ["position", sec]);
    return ok !== null ? "ok" : "unavailable";
  }
  const ok = await runCmd("playerctl", [action]);
  if (ok !== null) return "ok";

  // Fallback to gdbus if playerctl is not installed
  if (activePlayerName && activePlayerName.startsWith("org.mpris.MediaPlayer2.")) {
    const method =
      action === "play-pause" ? "PlayPause" : action === "next" ? "Next" : "Previous";
    const g = await runCmd("gdbus", [
      "call",
      "--session",
      "--dest",
      activePlayerName,
      "--object-path",
      "/org/mpris/MediaPlayer2",
      "--method",
      `org.mpris.MediaPlayer2.Player.${method}`,
    ]);
    return g !== null ? "ok" : "unavailable";
  }
  return "unavailable";
}

async function getLinuxVolume(): Promise<{ level: number; muted: boolean }> {
  const pactlOut = await runCmd("pactl", ["get-sink-volume", "@DEFAULT_SINK@"]);
  if (pactlOut) {
    const m = pactlOut.match(/(\d+)%/);
    if (m) return { level: Math.min(1, Math.max(0, Number(m[1]) / 100)), muted: false };
  }
  const wpOut = await runCmd("wpctl", ["get-volume", "@DEFAULT_AUDIO_SINK@"]);
  if (wpOut) {
    const m = wpOut.match(/([\d.]+)/);
    if (m) return { level: Math.min(1, Math.max(0, Number(m[1]))), muted: wpOut.includes("MUTED") };
  }
  return { level: 1, muted: false };
}

async function setLinuxVolume(level: number): Promise<{ ok: boolean; level: number }> {
  const pct = Math.round(Math.min(1, Math.max(0, level)) * 100);
  const ok =
    (await runCmd("pactl", ["set-sink-volume", "@DEFAULT_SINK@", `${pct}%`])) !== null ||
    (await runCmd("wpctl", ["set-volume", "@DEFAULT_AUDIO_SINK@", `${(pct / 100).toFixed(2)}`])) !== null;
  return { ok, level: pct / 100 };
}

export async function handleLinuxMoodmAgent(
  command: string,
  options?: { revision?: string },
): Promise<any> {
  if (command === "pause-tracking") {
    trackingEnabled = false;
    flushActiveSession();
    return { ok: true, Tracking: false };
  }
  if (command === "resume-tracking") {
    trackingEnabled = true;
    return { ok: true, Tracking: true };
  }
  if (command === "media:toggle") return runMprisControl("play-pause");
  if (command === "media:next") return runMprisControl("next");
  if (command === "media:previous") return runMprisControl("previous");
  if (/^seek:\d+$/.test(command)) {
    return runMprisControl("seek", Number(command.slice(5)));
  }
  if (command === "volume:get" || command.startsWith("volume:get:")) {
    return getLinuxVolume();
  }
  if (command.startsWith("volume:set:")) {
    const rawLevel = Number(command.slice(11).split(":")[0]);
    const level = rawLevel > 1 ? rawLevel / 100 : rawLevel;
    return setLinuxVolume(Number.isFinite(level) ? level : 1);
  }
  if (command.startsWith("favorite:")) {
    const trackId = command.slice(9).trim();
    const db = getDb();
    const exists = db.prepare(`SELECT 1 FROM favorites WHERE track_id = ?`).get(trackId);
    if (exists) {
      db.prepare(`DELETE FROM favorites WHERE track_id = ?`).run(trackId);
    } else {
      db.prepare(`INSERT OR REPLACE INTO favorites (track_id, created_at) VALUES (?, ?)`).run(
        trackId,
        new Date().toISOString(),
      );
    }
    bumpRevision();
    return { ok: true, status: "ok", Tracking: trackingEnabled, Favorites: readAllFavorites() };
  }
  if (/^exclude:[a-fA-F0-9]{32}$/.test(command)) {
    const id = command.slice(8);
    const db = getDb();
    db.prepare(`UPDATE listening_sessions SET excluded = 1 WHERE id = ?`).run(id);
    bumpRevision();
    return { ok: true };
  }

  const isLibrary =
    command === "library" ||
    command === "library:check" ||
    command.startsWith("library:check:") ||
    command.startsWith("library:if-changed:");

  if (isLibrary) {
    const reqRev = command.startsWith("library:if-changed:")
      ? command.slice("library:if-changed:".length)
      : command.startsWith("library:check:")
        ? command.slice("library:check:".length)
        : options?.revision || "";
    if (reqRev && reqRev === libraryRevision) {
      return { ok: true, unchanged: true, revision: libraryRevision };
    }
    return {
      ok: true,
      unchanged: false,
      Sessions: readAllSessions(),
      Favorites: readAllFavorites(),
      revision: libraryRevision,
    };
  }

  if (command === "status") {
    const result = (await queryViaPlayerctl()) ?? (await queryViaGdbus()) ?? {
      playback: "Stopped" as const,
      observed: null,
    };
    lastPlayback = result.playback;
    lastObserved = result.observed;
    updateSessionTracker(result.playback, result.observed);

    const history = readAllSessions();
    const totalMs = history.reduce((acc, s) => acc + (s.ListenedMs || 0), 0);

    return {
      Tracking: trackingEnabled,
      Status: result.observed ? "Active" : "Standby",
      Playback: lastPlayback,
      Current: activeSession
        ? {
            Id: activeSession.id,
            TrackId: activeSession.trackId,
            Title: activeSession.title,
            Artist: activeSession.artist,
            Album: activeSession.album,
            Source: activeSession.source,
            StartedAt: activeSession.startedAtIso,
            ListenedMs: activeSession.listenedMs,
            PositionEndMs: activeSession.positionEndMs,
            DurationMs: activeSession.durationMs,
            ArtworkPath: activeSession.artworkPath || undefined,
          }
        : null,
      Observed: lastObserved,
      History: history.slice(0, 20),
      TotalListenedMs: totalMs,
      TransportDelayMs: 60,
    };
  }

  if (command === "export") {
    return { ok: true, Sessions: readAllSessions(), Favorites: readAllFavorites() };
  }

  return "unavailable";
}

export function resolveLinuxArtwork(filename: string): string | null {
  try {
    if (!filename) return null;
    if (filename.startsWith("http://") || filename.startsWith("https://") || filename.startsWith("data:")) {
      return filename;
    }
    const cleanPath = filename.startsWith("file://") ? decodeURIComponent(new URL(filename).pathname) : filename;
    if (!fs.existsSync(cleanPath)) return null;
    if (fs.statSync(cleanPath).size > 8_000_000) return null;
    const bytes = fs.readFileSync(cleanPath);
    const type = bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))
      ? "image/jpeg"
      : bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
        ? "image/png"
        : bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP"
          ? "image/webp"
          : null;
    return type ? `data:${type};base64,${bytes.toString("base64")}` : null;
  } catch {
    return null;
  }
}
