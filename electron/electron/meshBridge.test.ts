import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { describe, expect, it, vi } from "vitest";
import { MeshBridge } from "./meshBridge";

class FakeChildProcess extends EventEmitter {
  public pid = Math.floor(Math.random() * 50_000) + 1000;
  public killed = false;
  public stdin = new PassThrough();
  public stdout = new PassThrough();
  public stderr = new PassThrough();
  public receivedStdin: string[] = [];

  constructor() {
    super();
    this.stdin.on("data", (buf) => {
      this.receivedStdin.push(buf.toString("utf8"));
    });
  }

  public kill(): boolean {
    this.killed = true;
    return true;
  }

  public emitNdjson(obj: Record<string, unknown>): void {
    this.stdout.write(`${JSON.stringify(obj)}\n`);
  }

  public crash(code = 1): void {
    this.killed = true;
    this.emit("exit", code, null);
  }
}

describe("MOODM MESH 0.7 — MeshBridge", () => {
  it("defaults to disabled, read-only, fallback enabled, and info logging", () => {
    const bridge = new MeshBridge({
      binaryPath: "C:\\fake\\mesh.exe",
      env: {},
      logger: () => {},
    });
    const st = bridge.getStatus();
    expect(st.enabled).toBe(false);
    expect(st.readOnly).toBe(true);
    expect(st.fallback).toBe(true);
    expect(st.status).toBe("disabled");
    expect(st.fallbackActive).toBe(false);
    expect(st.snapshot).toBeNull();
  });

  it("supports immediate kill switch activation and deactivation without restart", () => {
    const procs: FakeChildProcess[] = [];
    const spawnImpl = vi.fn((_bin: string, _args: string[]) => {
      const p = new FakeChildProcess();
      procs.push(p);
      return p as any;
    });

    const bridge = new MeshBridge({
      binaryPath: "C:\\fake\\mesh.exe",
      spawnImpl: spawnImpl as any,
      env: {},
      logger: () => {},
    });

    // Enable MESH immediately
    bridge.setConfig({ enabled: true });
    expect(spawnImpl).toHaveBeenCalledTimes(1);
    const args = spawnImpl.mock.calls[0][1] as string[];
    expect(args).toContain("host");
    expect(args).toContain("--read-only");

    procs[0].emitNdjson({ type: "ready", version: "0.7.0", pipe: "\\\\.\\pipe\\test", readOnly: true });
    expect(bridge.getStatus().status).toBe("connected");
    expect(bridge.getStatus().fallbackActive).toBe(false);

    // Disable MESH (Kill Switch) -> immediate clean return to legacy
    const afterOff = bridge.setConfig({ enabled: false });
    expect(afterOff.enabled).toBe(false);
    expect(afterOff.status).toBe("disabled");
    expect(afterOff.snapshot).toBeNull();
    expect(procs[0].killed).toBe(true);
    expect(procs[0].receivedStdin.join("")).toContain('"cmd":"shutdown"');
  });

  it("handles Spotify -> Apple Music -> Moodm provider switching without duplicate events", () => {
    const proc = new FakeChildProcess();
    const bridge = new MeshBridge({
      binaryPath: "C:\\fake\\mesh.exe",
      spawnImpl: (() => proc) as any,
      env: {},
      logger: () => {},
    });

    const updates: string[] = [];
    bridge.subscribe((st) => {
      if (st.snapshot) {
        updates.push(`${st.snapshot.sourceId}:${st.snapshot.title}:${st.snapshot.state}`);
      }
    });

    bridge.setConfig({ enabled: true });
    proc.emitNdjson({ type: "ready", version: "0.7.0", readOnly: true });

    const spotifySnap = {
      sourceId: "Spotify",
      sessionId: "Spotify.exe",
      sessionEpoch: 1,
      trackId: "trk-1",
      title: "Midnight City",
      artist: "M83",
      album: "Hurry Up",
      artworkPath: "",
      state: "Playing",
      positionMs: 12000,
      durationMs: 243000,
      playbackRate: 1,
      observedAtUnixMs: Date.now(),
      sequence: 1,
    };

    // Emit identical snapshot twice -> deduplicated!
    proc.emitNdjson({ type: "playback.snapshot", seq: 1, latencyUs: 120, snapshot: spotifySnap });
    proc.emitNdjson({ type: "playback.snapshot", seq: 2, latencyUs: 110, snapshot: spotifySnap });

    // Switch to Apple Music
    proc.emitNdjson({
      type: "playback.snapshot",
      seq: 3,
      latencyUs: 130,
      snapshot: {
        ...spotifySnap,
        sourceId: "Apple Music",
        sessionId: "AppleMusic",
        sessionEpoch: 2,
        trackId: "trk-2",
        title: "Nights",
        artist: "Frank Ocean",
        sequence: 1,
      },
    });

    // Switch to Moodm
    proc.emitNdjson({
      type: "playback.snapshot",
      seq: 4,
      latencyUs: 95,
      snapshot: {
        ...spotifySnap,
        sourceId: "Moodm",
        sessionId: "Moodm",
        sessionEpoch: 3,
        trackId: "trk-3",
        title: "Starboy",
        artist: "The Weeknd",
        state: "Paused",
        sequence: 1,
      },
    });

    expect(updates).toEqual([
      "Spotify:Midnight City:Playing",
      "Apple Music:Nights:Playing",
      "Moodm:Starboy:Paused",
    ]);

    bridge.stop("disabled");
  });

  it("blocks media controls in read-only mode and rejects non-allowlisted actions", async () => {
    const proc = new FakeChildProcess();
    const bridge = new MeshBridge({
      binaryPath: "C:\\fake\\mesh.exe",
      spawnImpl: (() => proc) as any,
      env: {},
      logger: () => {},
    });

    bridge.setConfig({ enabled: true, readOnly: true });
    proc.emitNdjson({ type: "ready", version: "0.7.0", readOnly: true });

    const roRes = await bridge.sendControl("toggle");
    expect(roRes.ok).toBe(false);
    expect(roRes.code).toBe("READ_ONLY_MODE");
    expect(proc.receivedStdin.join("")).not.toContain('"cmd":"control"');

    const badRes = await bridge.sendControl("exec:shell" as any);
    expect(badRes.ok).toBe(false);
    expect(badRes.code).toBe("INVALID_ACTION");

    bridge.stop("disabled");
  });

  it("enters legacy fallback on pipe error and recovers automatically on reconnection", () => {
    const proc = new FakeChildProcess();
    const bridge = new MeshBridge({
      binaryPath: "C:\\fake\\mesh.exe",
      spawnImpl: (() => proc) as any,
      env: {},
      logger: () => {},
    });

    bridge.setConfig({ enabled: true });
    proc.emitNdjson({ type: "ready", version: "0.7.0", readOnly: true });
    expect(bridge.getStatus().fallbackActive).toBe(false);

    // Pipe drops -> temporary fallback
    proc.emitNdjson({ type: "pipe.error", seq: 2, code: "PIPE_UNAVAILABLE", message: "agent restarting" });
    expect(bridge.getStatus().status).toBe("reconnecting");
    expect(bridge.getStatus().fallbackActive).toBe(true);

    // Pipe recovers -> back to connected MESH
    proc.emitNdjson({
      type: "playback.snapshot",
      seq: 3,
      latencyUs: 200,
      snapshot: {
        sourceId: "Apple Music",
        sessionId: "AppleMusic",
        sessionEpoch: 1,
        trackId: "trk-9",
        title: "Something's Gotta Give",
        artist: "Sammy Davis, Jr.",
        album: "The Candy Man Swings",
        artworkPath: "",
        state: "Playing",
        positionMs: 40000,
        durationMs: 124000,
        playbackRate: 1,
        observedAtUnixMs: Date.now(),
        sequence: 1,
      },
    });
    expect(bridge.getStatus().status).toBe("connected");
    expect(bridge.getStatus().fallbackActive).toBe(false);
    expect(bridge.getStatus().snapshot?.title).toBe("Something's Gotta Give");

    bridge.stop("disabled");
  });

  it("auto-restarts on unexpected crash up to maxRestarts then locks into safe legacy fallback", async () => {
    vi.useFakeTimers();
    const procs: FakeChildProcess[] = [];
    const spawnImpl = vi.fn((_bin: string, _args: string[]) => {
      const p = new FakeChildProcess();
      procs.push(p);
      return p as any;
    });

    const bridge = new MeshBridge({
      binaryPath: "C:\\fake\\mesh.exe",
      spawnImpl: spawnImpl as any,
      maxRestarts: 2,
      backoffMs: [100, 200],
      env: {},
      logger: () => {},
    });

    bridge.setConfig({ enabled: true });
    expect(spawnImpl).toHaveBeenCalledTimes(1);

    // Crash #1 -> schedules restart #1 after 100ms
    procs[0].crash(1);
    expect(bridge.getStatus().status).toBe("reconnecting");
    expect(bridge.getStatus().fallbackActive).toBe(true);
    expect(bridge.getStatus().restartCount).toBe(1);

    await vi.advanceTimersByTimeAsync(110);
    expect(spawnImpl).toHaveBeenCalledTimes(2);

    // Crash #2 -> schedules restart #2 after 200ms
    procs[1].crash(1);
    expect(bridge.getStatus().restartCount).toBe(2);

    await vi.advanceTimersByTimeAsync(210);
    expect(spawnImpl).toHaveBeenCalledTimes(3);

    // Crash #3 -> hits maxRestarts (2), stops looping, locks into safe legacy fallback
    procs[2].crash(1);
    expect(bridge.getStatus().status).toBe("fallback");
    expect(bridge.getStatus().fallbackActive).toBe(true);

    await vi.advanceTimersByTimeAsync(5000);
    expect(spawnImpl).toHaveBeenCalledTimes(3); // No infinite restart loop!

    bridge.stop("disabled");
    vi.useRealTimers();
  });

  it("transitions cleanly to fallback when mesh binary does not exist", () => {
    const bridge = new MeshBridge({
      binaryPath: null as any,
      logger: () => {},
    });

    const status = bridge.setConfig({ enabled: true });
    expect(status.status).toBe("fallback");
    expect(status.fallbackActive).toBe(true);
    expect(status.lastError).toContain("mesh.exe binary not found");
  });

  it("gracefully discards malformed JSON and incomplete chunks without crashing", () => {
    const proc = new FakeChildProcess();
    const bridge = new MeshBridge({
      binaryPath: "C:\\fake\\mesh.exe",
      spawnImpl: (() => proc) as any,
      env: {},
      logger: () => {},
    });

    bridge.setConfig({ enabled: true });
    proc.emitNdjson({ type: "ready", version: "0.7.0", readOnly: true });

    // Send broken JSON frames
    proc.stdout.write("NOT_JSON_AT_ALL\n");
    proc.stdout.write('{"incomplete": \n');
    proc.stdout.write('{"type": "playback.snapshot", "snapshot": "invalid-type"}\n');

    // Bridge status remains healthy and connected
    expect(bridge.getStatus().status).toBe("connected");
    expect(bridge.getStatus().snapshot).toBeNull();

    // Now send a valid frame; verify it still processes properly
    proc.emitNdjson({
      type: "playback.snapshot",
      seq: 1,
      snapshot: {
        sourceId: "Spotify",
        sessionId: "Spotify.exe",
        sessionEpoch: 1,
        trackId: "trk-100",
        title: "Resilient Track",
        artist: "Test Artist",
        album: "Album",
        artworkPath: "",
        state: "Playing",
        positionMs: 1000,
        durationMs: 200000,
        playbackRate: 1,
        observedAtUnixMs: Date.now(),
        sequence: 1,
      },
    });

    expect(bridge.getStatus().snapshot?.title).toBe("Resilient Track");
    bridge.stop("disabled");
  });

  it("discards late events emitted after kill switch deactivation", () => {
    const proc = new FakeChildProcess();
    const bridge = new MeshBridge({
      binaryPath: "C:\\fake\\mesh.exe",
      spawnImpl: (() => proc) as any,
      env: {},
      logger: () => {},
    });

    bridge.setConfig({ enabled: true });
    proc.emitNdjson({ type: "ready", version: "0.7.0", readOnly: true });

    // Kill switch deactivated
    bridge.setConfig({ enabled: false });
    expect(bridge.getStatus().enabled).toBe(false);
    expect(bridge.getStatus().status).toBe("disabled");
    expect(bridge.getStatus().snapshot).toBeNull();

    // The old orphaned process tries to emit an event
    proc.emitNdjson({
      type: "playback.snapshot",
      seq: 99,
      snapshot: {
        sourceId: "Apple Music",
        sessionId: "AppleMusic",
        sessionEpoch: 1,
        trackId: "trk-ghost",
        title: "Ghost Event",
        artist: "Ghost Artist",
        album: "Ghost Album",
        artworkPath: "",
        state: "Playing",
        positionMs: 5000,
        durationMs: 180000,
        playbackRate: 1,
        observedAtUnixMs: Date.now(),
        sequence: 99,
      },
    });

    // Verify snapshot is STILL null and status remains disabled
    expect(bridge.getStatus().snapshot).toBeNull();
    expect(bridge.getStatus().status).toBe("disabled");
  });

  it("strictly blocks persistence operations and unallowlisted commands", async () => {
    const proc = new FakeChildProcess();
    const bridge = new MeshBridge({
      binaryPath: "C:\\fake\\mesh.exe",
      spawnImpl: (() => proc) as any,
      env: {},
      logger: () => {},
    });

    bridge.setConfig({ enabled: true, readOnly: false });
    proc.emitNdjson({ type: "ready", version: "0.7.0", readOnly: false });

    // Attempt persistence / database mutation commands
    const forbiddenCommands = [
      "history.write",
      "history.insert",
      "database.sync",
      "database.mutate",
      "pulse.record",
      "moodm.db.exec",
      "reorderQueue",
      "deleteTrack",
    ];

    for (const cmd of forbiddenCommands) {
      const res = await bridge.sendControl(cmd as any);
      expect(res.ok).toBe(false);
      expect(res.code).toBe("INVALID_ACTION");
    }

    // Ensure none of these forbidden commands were sent to the child process stdin
    const allStdin = proc.receivedStdin.join("");
    for (const cmd of forbiddenCommands) {
      expect(allStdin).not.toContain(cmd);
    }

    bridge.stop("disabled");
  });

  it("handles rapid high-frequency provider switching in sequence", () => {
    const proc = new FakeChildProcess();
    const bridge = new MeshBridge({
      binaryPath: "C:\\fake\\mesh.exe",
      spawnImpl: (() => proc) as any,
      env: {},
      logger: () => {},
    });

    const received: string[] = [];
    bridge.subscribe((st) => {
      if (st.snapshot) {
        received.push(`${st.snapshot.sourceId}-${st.snapshot.title}`);
      }
    });

    bridge.setConfig({ enabled: true });
    proc.emitNdjson({ type: "ready", version: "0.7.0", readOnly: true });

    const providers = [
      { source: "Spotify", title: "Song 1" },
      { source: "Apple Music", title: "Song 2" },
      { source: "Moodm", title: "Song 3" },
      { source: "Spotify", title: "Song 4" },
    ];

    for (let i = 0; i < providers.length; i++) {
      proc.emitNdjson({
        type: "playback.snapshot",
        seq: i + 1,
        snapshot: {
          sourceId: providers[i].source,
          sessionId: `${providers[i].source}.exe`,
          sessionEpoch: i + 1,
          trackId: `trk-${i}`,
          title: providers[i].title,
          artist: "Artist",
          album: "Album",
          artworkPath: "",
          state: "Playing",
          positionMs: 1000,
          durationMs: 200000,
          playbackRate: 1,
          observedAtUnixMs: Date.now() + i * 10,
          sequence: i + 1,
        },
      });
    }

    expect(received).toEqual([
      "Spotify-Song 1",
      "Apple Music-Song 2",
      "Moodm-Song 3",
      "Spotify-Song 4",
    ]);

    bridge.stop("disabled");
  });
});
