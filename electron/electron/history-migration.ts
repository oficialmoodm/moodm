import { DatabaseSync, backup } from "node:sqlite";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export type MigrationReport = { sessionsFound: number; sessionsImported: number; tracksCreated: number; artistsCreated: number; albumsCreated: number; duplicatesSkipped: number; errors: number };
export class HistoryMigrationService {
  constructor(private legacy: string, private target: string, private backupDirectory: string) {}
  detectLegacyDatabase() {
    if (!fs.existsSync(this.legacy)) return false;
    if (!fs.existsSync(this.target)) return true;
    try { const db = new DatabaseSync(this.target, { readOnly: true }); try { return !db.prepare("SELECT 1 FROM migration_state WHERE completed=1").get(); } finally { db.close(); } } catch { return true; }
  }
  inspectLegacyDatabase() {
    const db = new DatabaseSync(this.legacy, { readOnly: true });
    try {
      const row = db.prepare("SELECT count(*) AS sessions, count(DISTINCT track_id) AS tracks FROM listening_sessions WHERE ended_at IS NOT NULL").get() as { sessions: number; tracks: number };
      const artists = new Set<string>();
      for (const item of db.prepare("SELECT payload FROM listening_sessions WHERE ended_at IS NOT NULL").iterate()) {
        try { const name = JSON.parse(String(item.payload)).Artist; if (name) artists.add(String(name)); } catch { /* reported during import */ }
      }
      return { sessions: Number(row.sessions), tracks: Number(row.tracks), artists: artists.size };
    } finally { db.close(); }
  }
  async migrate(): Promise<MigrationReport> {
    if (!fs.existsSync(this.legacy)) throw new Error("No se encontró el historial original.");
    fs.mkdirSync(this.backupDirectory, { recursive: true });
    fs.mkdirSync(path.dirname(this.target), { recursive: true });
    const source = new DatabaseSync(this.legacy, { readOnly: true });
    const snapshot = path.join(this.backupDirectory, `moodm-legacy-${Date.now()}-${Math.random().toString(16).slice(2)}.db`);
    try { await backup(source, snapshot); } finally { source.close(); }
    const db = new DatabaseSync(snapshot, { readOnly: true });
    const output = new DatabaseSync(this.target);
    const report: MigrationReport = { sessionsFound: 0, sessionsImported: 0, tracksCreated: 0, artistsCreated: 0, albumsCreated: 0, duplicatesSkipped: 0, errors: 0 };
    try {
      output.exec(`CREATE TABLE IF NOT EXISTS sessions (migration_key TEXT PRIMARY KEY, legacy_record_id TEXT NOT NULL, track_id TEXT NOT NULL, started_at TEXT NOT NULL, listened_ms INTEGER NOT NULL, source TEXT NOT NULL, title TEXT NOT NULL, artist TEXT NOT NULL, album TEXT NOT NULL, qualified INTEGER NOT NULL, excluded INTEGER NOT NULL, payload TEXT NOT NULL);`);
      output.exec("CREATE TABLE IF NOT EXISTS migration_errors (legacy_record_id TEXT PRIMARY KEY, reason TEXT NOT NULL)");
      const recordError = output.prepare("INSERT OR REPLACE INTO migration_errors VALUES (?, ?)");
      const insert = output.prepare(`INSERT OR IGNORE INTO sessions VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
      output.exec("BEGIN IMMEDIATE");
      try {
        for (const row of db.prepare("SELECT id, track_id, started_at, listened_ms, qualified, excluded, payload FROM listening_sessions WHERE ended_at IS NOT NULL").iterate()) {
          report.sessionsFound++;
          try {
            const payload = JSON.parse(String(row.payload));
            if (!row.id || !row.track_id || !row.started_at || typeof payload.Title !== "string" || typeof payload.Artist !== "string" || typeof payload.Source !== "string" || Number(row.listened_ms) < 0) throw new Error("Invalid session");
            const key = createHash("sha256").update(JSON.stringify([row.track_id, row.started_at, row.listened_ms, payload.Source])).digest("hex");
            const result = insert.run(key, String(row.id), String(row.track_id), String(row.started_at), Number(row.listened_ms), payload.Source, payload.Title, payload.Artist, String(payload.Album || ""), Number(row.qualified), Number(row.excluded), String(row.payload));
            if (result.changes) report.sessionsImported++; else report.duplicatesSkipped++;
          } catch { report.errors++; recordError.run(String(row.id), "Registro inválido o incompleto"); }
        }
        const totals = output.prepare("SELECT count(DISTINCT track_id) tracks, count(DISTINCT NULLIF(artist, '')) artists, count(DISTINCT CASE WHEN album <> '' THEN artist || char(31) || album END) albums FROM sessions").get() as { tracks: number; artists: number; albums: number };
        report.tracksCreated = Number(totals.tracks); report.artistsCreated = Number(totals.artists); report.albumsCreated = Number(totals.albums);
        output.exec("CREATE TABLE IF NOT EXISTS migration_state (completed INTEGER NOT NULL); DELETE FROM migration_state; INSERT INTO migration_state VALUES (1); COMMIT");
      } catch (error) { output.exec("ROLLBACK"); throw error; }
      return report;
    } finally { output.close(); db.close(); }
  }
  summary() {
    if (!fs.existsSync(this.target)) return null;
    const db = new DatabaseSync(this.target, { readOnly: true });
    try {
      const stats = db.prepare("SELECT count(*) sessions, COALESCE(sum(listened_ms),0) listenedMs, count(DISTINCT track_id) tracks, count(DISTINCT NULLIF(artist,'')) artists FROM sessions WHERE excluded=0").get();
      const recent = db.prepare("SELECT title,artist,album,started_at,listened_ms FROM sessions WHERE excluded=0 ORDER BY started_at DESC LIMIT 20").all();
      const errors = db.prepare("SELECT legacy_record_id, reason FROM migration_errors ORDER BY legacy_record_id LIMIT 100").all();
      return { stats, recent, errors };
    } finally { db.close(); }
  }
}
