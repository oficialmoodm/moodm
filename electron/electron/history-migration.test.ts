import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { HistoryMigrationService } from "./history-migration";

describe("legacy history migration", () => {
  it("backs up a live SQLite database, imports once and reports bad and duplicate records", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "moodm-migrate-test-"));
    const legacy = path.join(dir, "original.db");
    const old = new DatabaseSync(legacy);
    try {
      old.exec("PRAGMA journal_mode=WAL; CREATE TABLE listening_sessions(id TEXT, track_id TEXT, started_at TEXT, ended_at TEXT, listened_ms INTEGER, qualified INTEGER, excluded INTEGER, payload TEXT)");
      const put = old.prepare("INSERT INTO listening_sessions VALUES(?,?,?,?,?,?,?,?)");
      const payload = JSON.stringify({ Title: "Track", Artist: "Artist", Album: "Album", Source: "test" });
      put.run("1", "track-1", "2026-01-01T00:00:00Z", "2026-01-01T00:01:00Z", 60000, 1, 0, payload);
      put.run("2", "track-1", "2026-01-01T00:00:00Z", "2026-01-01T00:01:00Z", 60000, 1, 0, payload);
      put.run("3", "track-2", "2026-01-02T00:00:00Z", "2026-01-02T00:01:00Z", 5000, 0, 0, "invalid");
      const service = new HistoryMigrationService(legacy, path.join(dir, "new", "history.db"), path.join(dir, "backup"));
      expect(service.detectLegacyDatabase()).toBe(true);
      expect(service.inspectLegacyDatabase().sessions).toBe(3);
      const report = await service.migrate();
      expect(report).toMatchObject({ sessionsFound: 3, sessionsImported: 1, duplicatesSkipped: 1, errors: 1, tracksCreated: 1, artistsCreated: 1, albumsCreated: 1 });
      expect(service.detectLegacyDatabase()).toBe(false);
      expect((service.summary()!.stats as any).sessions).toBe(1);
      const second = await service.migrate();
      expect(second.sessionsImported).toBe(0);
      expect(readdirSync(path.join(dir, "backup")).filter((file) => file.endsWith(".db"))).toHaveLength(2);
      expect((old.prepare("SELECT count(*) n FROM listening_sessions").get() as any).n).toBe(3);
    } finally { old.close(); rmSync(dir, { recursive: true, force: true }); }
  });
});
