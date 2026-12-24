import { afterEach, describe, expect, it, vi } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";

let tempRoot = "";
let tempLocalAppData = "";

vi.mock("electron", () => ({
  app: {
    isPackaged: false,
    getPath: () => path.join(tempRoot || tmpdir(), "userData"),
    getAppPath: () => path.join(tempRoot || tmpdir(), "appPath"),
  },
}));

vi.mock("node:net", () => {
  const createConnection = vi.fn(() => {
    const socket = new EventEmitter() as EventEmitter & {
      setTimeout: (ms: number) => void;
      write: (data: string) => boolean;
      end: () => void;
      destroy: () => void;
    };
    socket.setTimeout = () => {};
    socket.end = () => {};
    socket.destroy = () => {};
    socket.write = () => {
      queueMicrotask(() => {
        socket.emit("data", Buffer.from("ok\n"));
        socket.emit("end");
      });
      return true;
    };
    queueMicrotask(() => socket.emit("connect"));
    return socket;
  });
  return {
    default: { createConnection },
    createConnection,
  };
});

describe("moodm-agent readLocalLibrary and caching", () => {
  const prevLocalAppData = process.env.LOCALAPPDATA;

  afterEach(() => {
    vi.useRealTimers();
    if (prevLocalAppData === undefined) delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA = prevLocalAppData;
    if (tempRoot) {
      rmSync(tempRoot, { recursive: true, force: true });
      tempRoot = "";
      tempLocalAppData = "";
    }
  });

  it("loads all 25,000+ historical sessions without 20k truncation, incrementally appends tail sessions, and clears cache on exclude", async () => {
    vi.useFakeTimers();
    const baseWallMs = new Date("2027-02-01T12:00:00.000Z").getTime();
    vi.setSystemTime(baseWallMs);

    tempRoot = mkdtempSync(path.join(tmpdir(), "moodm-agent-test-"));
    tempLocalAppData = path.join(tempRoot, "LocalAppData");
    process.env.LOCALAPPDATA = tempLocalAppData;

    const dbDir = path.join(tempLocalAppData, "Moodm", "WindowsMvp");
    mkdirSync(dbDir, { recursive: true });
    const dbPath = path.join(dbDir, "moodm.db");

    const db = new DatabaseSync(dbPath);
    try {
      db.exec(
        "CREATE TABLE IF NOT EXISTS listening_sessions (id TEXT PRIMARY KEY, started_at TEXT, ended_at TEXT, payload TEXT, excluded INTEGER DEFAULT 0);" +
          "CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);",
      );

      const insert = db.prepare(
        "INSERT INTO listening_sessions (id, started_at, ended_at, payload, excluded) VALUES (?, ?, ?, ?, ?)",
      );

      const totalBulkRows = 25_000;
      const startAnchorMs = new Date("2026-10-01T00:00:00.000Z").getTime();
      db.exec("BEGIN");
      for (let i = 0; i < totalBulkRows; i += 1) {
        // Space tracks 40s apart (with 35s listened + >300s every 500 tracks to avoid any cross-merge)
        const sMs = startAnchorMs + i * 350_000;
        const eMs = sMs + 35_000;
        const startedAt = new Date(sMs).toISOString();
        const endedAt = new Date(eMs).toISOString();
        const id = `bulk-${i}`;
        const payload = JSON.stringify({
          Id: id,
          TrackId: `track-${i}`,
          Title: `Song ${i}`,
          Artist: `Artist ${i % 100}`,
          Album: "Album",
          Source: "Spotify",
          StartedAt: startedAt,
          EndedAt: endedAt,
          DurationMs: 180_000,
          ListenedMs: 35_000,
          PositionStartMs: 0,
          PositionEndMs: 35_000,
          EndReason: "TrackChanged",
          Completed: false,
          Excluded: false,
        });
        insert.run(id, startedAt, endedAt, payload, 0);
      }

      // Add a fragmented ReadError track separated by a transient 'Conectando…' buffering row
      const fragAnchor = startAnchorMs + totalBulkRows * 350_000 + 600_000;
      insert.run(
        "frag-1",
        new Date(fragAnchor).toISOString(),
        new Date(fragAnchor + 110_000).toISOString(),
        JSON.stringify({
          Id: "frag-1",
          TrackId: "t-73",
          Title: "7-3",
          Artist: "Artist X",
          Album: "Album X",
          Source: "MusicBee",
          StartedAt: new Date(fragAnchor).toISOString(),
          EndedAt: new Date(fragAnchor + 110_000).toISOString(),
          DurationMs: 0,
          ListenedMs: 110_000,
          PositionStartMs: 0,
          PositionEndMs: 110_000,
          EndReason: "ReadError",
          Completed: false,
          Excluded: false,
        }),
        0,
      );
      insert.run(
        "frag-buf",
        new Date(fragAnchor + 110_010).toISOString(),
        new Date(fragAnchor + 110_019).toISOString(),
        JSON.stringify({
          Id: "frag-buf",
          TrackId: "t-buf",
          Title: "Conectando…",
          Artist: "",
          Album: "",
          Source: "MusicBee",
          StartedAt: new Date(fragAnchor + 110_010).toISOString(),
          EndedAt: new Date(fragAnchor + 110_019).toISOString(),
          DurationMs: 0,
          ListenedMs: 9,
          PositionStartMs: 0,
          PositionEndMs: 9,
          EndReason: "Skipped",
          Completed: false,
          Excluded: false,
        }),
        0,
      );
      insert.run(
        "frag-2",
        new Date(fragAnchor + 110_500).toISOString(),
        new Date(fragAnchor + 250_500).toISOString(),
        JSON.stringify({
          Id: "frag-2",
          TrackId: "t-73",
          Title: "7-3",
          Artist: "Artist X",
          Album: "Album X",
          Source: "MusicBee",
          StartedAt: new Date(fragAnchor + 110_500).toISOString(),
          EndedAt: new Date(fragAnchor + 250_500).toISOString(),
          DurationMs: 0,
          ListenedMs: 140_000,
          PositionStartMs: 110_500,
          PositionEndMs: 250_500,
          EndReason: "ReadError",
          Completed: false,
          Excluded: false,
        }),
        0,
      );
      db.exec("COMMIT");

      const { setActiveAccountScope, readLocalLibrary, moodmAgent } = await import("./moodm-agent.js");
      setActiveAccountScope(null);

      // 1. Initial load must include ALL 25,000 bulk rows + consolidated '7-3' (250_500 ms)
      const first = readLocalLibrary();
      expect(first).not.toBeNull();
      expect(first!.Sessions).toHaveLength(totalBulkRows + 1);
      expect(first!.Sessions[first!.Sessions.length - 1].TrackId).toBe("track-0");
      const consolidated73 = first!.Sessions.find((s) => s.Title === "7-3");
      expect(consolidated73?.ListenedMs).toBe(250_500);
      const expectedFirstMs = totalBulkRows * 35_000 + 250_500;
      const actualFirstMs = first!.Sessions.reduce((acc, s) => acc + s.ListenedMs, 0);
      expect(actualFirstMs).toBe(expectedFirstMs);

      // 2. Append 1 new session after advancing beyond the 5s TTL to exercise incremental tail-splicing cache
      const tailStart = fragAnchor + 1_000_000;
      insert.run(
        "tail-1",
        new Date(tailStart).toISOString(),
        new Date(tailStart + 45_000).toISOString(),
        JSON.stringify({
          Id: "tail-1",
          TrackId: "track-tail",
          Title: "New Tail Song",
          Artist: "Tail Artist",
          Album: "Tail Album",
          Source: "Spotify",
          StartedAt: new Date(tailStart).toISOString(),
          EndedAt: new Date(tailStart + 45_000).toISOString(),
          DurationMs: 180_000,
          ListenedMs: 45_000,
          PositionStartMs: 0,
          PositionEndMs: 45_000,
          EndReason: "Completed",
          Completed: true,
          Excluded: false,
        }),
        0,
      );
      vi.advanceTimersByTime(6_000);

      const second = readLocalLibrary();
      expect(second).not.toBeNull();
      expect(second!.Sessions).toHaveLength(totalBulkRows + 2);
      const actualSecondMs = second!.Sessions.reduce((acc, s) => acc + s.ListenedMs, 0);
      expect(actualSecondMs).toBe(expectedFirstMs + 45_000);

      // 3. Exclude must invalidate both cachedLibrary and incrementalLibraryCache immediately (within 5s TTL)
      db.prepare("UPDATE listening_sessions SET excluded = 1 WHERE id = ?").run("tail-1");
      await moodmAgent("exclude:0123456789abcdef0123456789abcdef");

      const third = (await moodmAgent("library")) as { Sessions: Array<{ Id: string; Excluded: boolean }> };
      const excludedTail = third.Sessions.find((s) => s.Id === "tail-1");
      expect(excludedTail?.Excluded).toBe(true);

      // 4. Owner account scope (el.ulices67@gmail.com) must keep using the full WindowsMvp DB instead of an empty profile DB
      setActiveAccountScope({
        userId: "YDx1GVeXUNBzffwm9b5GCjrV7xC3JjEZ",
        email: "el.ulices67@gmail.com",
        username: "elulices67",
      });
      const ownerLib = readLocalLibrary();
      expect(ownerLib).not.toBeNull();
      expect(ownerLib!.Sessions).toHaveLength(totalBulkRows + 2);

      // 5. Non-owner account must still stay isolated in its own scoped profile DB
      setActiveAccountScope({
        userId: "other-user-123",
        email: "other@example.com",
        username: "otheruser",
      });
      const otherLib = readLocalLibrary();
      expect(otherLib).not.toBeNull();
      expect(otherLib!.Sessions).toHaveLength(0);
    } finally {
      db.close();
    }
  });

  it("short-circuits library polling with { ok: true, unchanged: true, revision } when moodm.db has not changed", async () => {
    tempRoot = mkdtempSync(path.join(tmpdir(), "moodm-agent-rev-"));
    tempLocalAppData = path.join(tempRoot, "LocalAppData");
    process.env.LOCALAPPDATA = tempLocalAppData;

    const dbDir = path.join(tempLocalAppData, "Moodm", "WindowsMvp");
    mkdirSync(dbDir, { recursive: true });
    const dbPath = path.join(dbDir, "moodm.db");

    const db = new DatabaseSync(dbPath);
    try {
      db.exec(
        "CREATE TABLE IF NOT EXISTS listening_sessions (id TEXT PRIMARY KEY, started_at TEXT, ended_at TEXT, payload TEXT, excluded INTEGER DEFAULT 0);" +
          "CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);",
      );
      const startedAt = "2026-10-01T10:00:00.000Z";
      const endedAt = "2026-10-01T10:03:00.000Z";
      db.prepare(
        "INSERT INTO listening_sessions (id, started_at, ended_at, payload, excluded) VALUES (?, ?, ?, ?, 0)",
      ).run(
        "rev-1",
        startedAt,
        endedAt,
        JSON.stringify({
          Id: "rev-1",
          TrackId: "track-rev-1",
          Title: "Rev Song",
          Artist: "Rev Artist",
          Album: "Rev Album",
          Source: "Spotify",
          StartedAt: startedAt,
          EndedAt: endedAt,
          DurationMs: 180_000,
          ListenedMs: 180_000,
          PositionStartMs: 0,
          PositionEndMs: 180_000,
          EndReason: "Completed",
          Completed: true,
          Excluded: false,
        }),
      );

      const { setActiveAccountScope, moodmAgent } = await import("./moodm-agent.js");
      setActiveAccountScope(null);

      // Initial full load preserves full response shape and returns revision token
      const initial = (await moodmAgent("library")) as {
        ok: boolean;
        Sessions: Array<{ Id: string }>;
        Favorites: string[];
        revision: string;
      };
      expect(initial.ok).toBe(true);
      expect(initial.Sessions).toHaveLength(1);
      expect(typeof initial.revision).toBe("string");
      expect(initial.revision.length).toBeGreaterThan(0);

      // Polling via library:check:<rev>, library:if-changed:<rev>, and library:check + options omits Sessions
      const checkPrefix = (await moodmAgent(`library:check:${initial.revision}`)) as Record<string, unknown>;
      expect(checkPrefix).toEqual({
        ok: true,
        unchanged: true,
        revision: initial.revision,
      });
      expect("Sessions" in checkPrefix).toBe(false);

      const checkIfChanged = (await moodmAgent(`library:if-changed:${initial.revision}`)) as Record<string, unknown>;
      expect(checkIfChanged).toEqual({
        ok: true,
        unchanged: true,
        revision: initial.revision,
      });

      const checkWithOptions = (await moodmAgent("library:check", { revision: initial.revision })) as Record<string, unknown>;
      expect(checkWithOptions).toEqual({
        ok: true,
        unchanged: true,
        revision: initial.revision,
      });

      // Mutating via favorite: invalidates cache epoch and returns full updated library
      await moodmAgent("favorite:track-rev-1");
      const afterFavorite = (await moodmAgent(`library:check:${initial.revision}`)) as {
        ok: boolean;
        unchanged: boolean;
        Sessions: Array<{ Id: string }>;
        Favorites: string[];
        revision: string;
      };
      expect(afterFavorite.ok).toBe(true);
      expect(afterFavorite.unchanged).toBe(false);
      expect(afterFavorite.Sessions).toHaveLength(1);
      expect(afterFavorite.Favorites).toContain("track-rev-1");
      expect(afterFavorite.revision).not.toBe(initial.revision);
    } finally {
      db.close();
    }
  });
});

