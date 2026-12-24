import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const CURRENT_DIR = typeof __dirname !== "undefined" ? __dirname : path.dirname(fileURLToPath(import.meta.url));

export type MeshLogLevel = "silent" | "error" | "warn" | "info" | "debug";

export interface MeshBridgeConfig {
  enabled: boolean;
  readOnly: boolean;
  fallback: boolean;
  logLevel: MeshLogLevel;
  pipeName: string;
  pollMs: number;
}

export interface MeshPlaybackSnapshot {
  sourceId: string;
  sessionId: string;
  sessionEpoch: number;
  trackId: string;
  title: string;
  artist: string;
  album: string;
  artworkPath: string;
  state: "Playing" | "Paused" | "Stopped";
  positionMs: number;
  durationMs: number;
  playbackRate: number;
  observedAtUnixMs: number;
  sequence: number;
}

export interface MeshWidgetProjection {
  title?: string;
  playing?: boolean;
}

export type MeshBridgeLifecycle =
  | "disabled"
  | "starting"
  | "connected"
  | "reconnecting"
  | "fallback"
  | "error";

export interface MeshBridgeStatus {
  version: string;
  status: MeshBridgeLifecycle;
  enabled: boolean;
  readOnly: boolean;
  fallback: boolean;
  fallbackActive: boolean;
  pipeName: string;
  binaryPath: string | null;
  pid: number | null;
  restartCount: number;
  maxRestarts: number;
  lastError: string | null;
  lastLatencyUs: number | null;
  lastSeq: number;
  lastUpdatedAt: number | null;
  snapshot: MeshPlaybackSnapshot | null;
  widget: MeshWidgetProjection | null;
}

export type MeshControlAction = "toggle" | "next" | "previous";

export interface MeshControlResult {
  ok: boolean;
  code: string;
  detail?: string;
}

export interface MeshBridgeOptions {
  binaryPath?: string;
  maxRestarts?: number;
  restartWindowMs?: number;
  backoffMs?: number[];
  spawnImpl?: typeof spawn;
  env?: NodeJS.ProcessEnv;
  logger?: (level: MeshLogLevel, msg: string) => void;
}

const ALLOWED_CONTROL_ACTIONS = new Set<MeshControlAction>(["toggle", "next", "previous"]);

function parseBoolEnv(raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined) return fallback;
  const v = raw.trim().toLowerCase();
  if (v === "true" || v === "1" || v === "yes") return true;
  if (v === "false" || v === "0" || v === "no") return false;
  return fallback;
}

function parseLogLevel(raw: string | undefined): MeshLogLevel {
  const v = (raw || "info").trim().toLowerCase();
  if (v === "silent" || v === "error" || v === "warn" || v === "info" || v === "debug") {
    return v;
  }
  return "info";
}

export function defaultMoodmPipeName(env: NodeJS.ProcessEnv = process.env): string {
  const user = (env.USERNAME || env.USER || os.userInfo().username || "user").trim() || "user";
  return `\\\\.\\pipe\\Moodm-WinUI-MVP-${user}-v1`;
}

export function resolveMeshBinaryPath(env: NodeJS.ProcessEnv = process.env): string | null {
  const candidates: string[] = [];
  if (env.MOODM_MESH_BIN) candidates.push(env.MOODM_MESH_BIN);

  const resPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  if (resPath) {
    candidates.push(path.join(resPath, "mesh", "mesh.exe"));
  }

  // Dev / monorepo workspace paths relative to electron/dist-electron or electron/electron
  candidates.push(path.resolve(CURRENT_DIR, "..", "..", "mesh", "target", "release", "mesh.exe"));
  candidates.push(path.resolve(CURRENT_DIR, "..", "..", "mesh", "target", "debug", "mesh.exe"));
  candidates.push(path.resolve(process.cwd(), "..", "mesh", "target", "release", "mesh.exe"));
  candidates.push(path.resolve(process.cwd(), "..", "mesh", "target", "debug", "mesh.exe"));

  for (const candidate of candidates) {
    try {
      if (!candidate) continue;
      const resolved = path.resolve(candidate);
      const lower = resolved.toLowerCase();
      // Security: mesh binary must live outside app.asar and match the expected executable name
      if (lower.includes(".asar")) continue;
      const base = path.basename(lower);
      if (base !== "mesh.exe" && base !== "mesh") continue;
      const st = fs.statSync(resolved);
      if (st.isFile()) {
        return resolved;
      }
    } catch {
      // ignore fs access errors
    }
  }
  return null;
}

function isValidPlaybackState(v: unknown): v is "Playing" | "Paused" | "Stopped" {
  return v === "Playing" || v === "Paused" || v === "Stopped";
}

function validateSnapshot(raw: unknown): MeshPlaybackSnapshot | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  if (
    typeof obj.sourceId !== "string" ||
    typeof obj.sessionId !== "string" ||
    typeof obj.trackId !== "string" ||
    typeof obj.title !== "string" ||
    typeof obj.artist !== "string" ||
    !isValidPlaybackState(obj.state)
  ) {
    return null;
  }

  return {
    sourceId: obj.sourceId,
    sessionId: obj.sessionId,
    sessionEpoch: typeof obj.sessionEpoch === "number" ? obj.sessionEpoch : 1,
    trackId: obj.trackId,
    title: obj.title,
    artist: obj.artist,
    album: typeof obj.album === "string" ? obj.album : "",
    artworkPath: typeof obj.artworkPath === "string" ? obj.artworkPath : "",
    state: obj.state,
    positionMs: typeof obj.positionMs === "number" && Number.isFinite(obj.positionMs) ? Math.max(0, obj.positionMs) : 0,
    durationMs: typeof obj.durationMs === "number" && Number.isFinite(obj.durationMs) ? Math.max(0, obj.durationMs) : 0,
    playbackRate: typeof obj.playbackRate === "number" && Number.isFinite(obj.playbackRate) ? obj.playbackRate : 1,
    observedAtUnixMs:
      typeof obj.observedAtUnixMs === "number" && Number.isFinite(obj.observedAtUnixMs)
        ? obj.observedAtUnixMs
        : Date.now(),
    sequence: typeof obj.sequence === "number" && Number.isFinite(obj.sequence) ? obj.sequence : 0,
  };
}

function snapshotDedupKey(s: MeshPlaybackSnapshot | null): string {
  if (!s) return "null";
  // Round position to 500ms buckets so micro-jitter does not spam IPC
  const posBucket = Math.floor(s.positionMs / 500);
  return `${s.sourceId}|${s.sessionId}|${s.sessionEpoch}|${s.trackId}|${s.title}|${s.artist}|${s.artworkPath}|${s.state}|${s.durationMs}|${posBucket}`;
}

/**
 * Isolated native-process bridge between Electron and `mesh.exe host`.
 *
 * Defaults:
 * - MOODM_MESH_ENABLED=false
 * - MOODM_MESH_READ_ONLY=true
 * - MOODM_MESH_FALLBACK=true
 * - MOODM_MESH_LOG_LEVEL=info
 */
export class MeshBridge {
  private config: MeshBridgeConfig;
  private status: MeshBridgeLifecycle = "disabled";
  private fallbackActive = false;
  private child: ChildProcessWithoutNullStreams | null = null;
  private stdoutBuffer = "";
  private lastError: string | null = null;
  private lastLatencyUs: number | null = null;
  private lastSeq = 0;
  private lastUpdatedAt: number | null = null;
  private lastSnapshot: MeshPlaybackSnapshot | null = null;
  private lastWidget: MeshWidgetProjection | null = null;
  private lastEmittedDedupKey = "null";

  private restartTimestamps: number[] = [];
  private restartTimer: ReturnType<typeof setTimeout> | null = null;
  private stopping = false;

  private readonly maxRestarts: number;
  private readonly restartWindowMs: number;
  private readonly backoffMs: number[];
  private readonly spawnImpl: typeof spawn;
  private readonly explicitBinaryPath?: string;
  private readonly env: NodeJS.ProcessEnv;
  private readonly logger: (level: MeshLogLevel, msg: string) => void;

  private readonly listeners = new Set<(status: MeshBridgeStatus) => void>();
  private pendingReplies = new Map<
    string,
    {
      resolve: (res: MeshControlResult) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  private cmdCounter = 0;

  constructor(options: MeshBridgeOptions = {}) {
    this.env = options.env ?? process.env;
    this.explicitBinaryPath = options.binaryPath;
    this.maxRestarts = options.maxRestarts ?? 3;
    this.restartWindowMs = options.restartWindowMs ?? 60_000;
    this.backoffMs = options.backoffMs ?? [500, 1500, 3500];
    this.spawnImpl = options.spawnImpl ?? spawn;
    this.logger =
      options.logger ??
      ((level, msg) => {
        if (this.config.logLevel === "silent") return;
        if (level === "error") console.error(`[MESH] ${msg}`);
        else if (level === "warn" && this.config.logLevel !== "error") console.warn(`[MESH] ${msg}`);
        else if (level === "info" && (this.config.logLevel === "info" || this.config.logLevel === "debug")) {
          console.log(`[MESH] ${msg}`);
        } else if (level === "debug" && this.config.logLevel === "debug") {
          console.debug(`[MESH] ${msg}`);
        }
      });

    this.config = {
      enabled: parseBoolEnv(this.env.MOODM_MESH_ENABLED, false),
      readOnly: parseBoolEnv(this.env.MOODM_MESH_READ_ONLY, true),
      fallback: parseBoolEnv(this.env.MOODM_MESH_FALLBACK, true),
      logLevel: parseLogLevel(this.env.MOODM_MESH_LOG_LEVEL),
      pipeName: this.env.MOODM_MESH_PIPE?.trim() || defaultMoodmPipeName(this.env),
      pollMs: 500,
    };
  }

  public getStatus(): MeshBridgeStatus {
    return {
      version: "0.7.0",
      status: this.status,
      enabled: this.config.enabled,
      readOnly: this.config.readOnly,
      fallback: this.config.fallback,
      fallbackActive: this.fallbackActive,
      pipeName: this.config.pipeName,
      binaryPath: this.resolveBinary(),
      pid: this.child?.pid ?? null,
      restartCount: this.pruneRestartWindow().length,
      maxRestarts: this.maxRestarts,
      lastError: this.lastError,
      lastLatencyUs: this.lastLatencyUs,
      lastSeq: this.lastSeq,
      lastUpdatedAt: this.lastUpdatedAt,
      snapshot: this.lastSnapshot ? { ...this.lastSnapshot } : null,
      widget: this.lastWidget ? { ...this.lastWidget } : null,
    };
  }

  public subscribe(listener: (status: MeshBridgeStatus) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public startIfEnabled(): void {
    if (this.config.enabled) {
      this.start();
    }
  }

  public setConfig(patch: Partial<Pick<MeshBridgeConfig, "enabled" | "readOnly" | "fallback" | "logLevel">>): MeshBridgeStatus {
    const prevEnabled = this.config.enabled;
    const prevReadOnly = this.config.readOnly;

    if (typeof patch.enabled === "boolean") this.config.enabled = patch.enabled;
    if (typeof patch.readOnly === "boolean") this.config.readOnly = patch.readOnly;
    if (typeof patch.fallback === "boolean") this.config.fallback = patch.fallback;
    if (patch.logLevel) this.config.logLevel = patch.logLevel;

    if (!this.config.enabled && prevEnabled) {
      // Kill switch: immediate clean return to legacy without restart
      this.stop("disabled");
      return this.getStatus();
    }

    if (this.config.enabled && (!prevEnabled || this.status === "fallback" || this.status === "error" || this.status === "disabled")) {
      this.restartTimestamps = [];
      this.lastError = null;
      this.start();
      return this.getStatus();
    }

    if (this.config.enabled && this.child && this.config.readOnly !== prevReadOnly) {
      this.sendRawCommand({
        cmd: "setReadOnly",
        value: this.config.readOnly,
        id: `ro-${++this.cmdCounter}`,
      });
    }

    this.emitStatus();
    return this.getStatus();
  }

  public async sendControl(action: MeshControlAction): Promise<MeshControlResult> {
    if (!ALLOWED_CONTROL_ACTIONS.has(action)) {
      return { ok: false, code: "INVALID_ACTION", detail: "Control action not in allowlist" };
    }
    if (!this.config.enabled || this.fallbackActive || this.status !== "connected") {
      return { ok: false, code: "MESH_INACTIVE", detail: "MESH bridge is not active" };
    }
    if (this.config.readOnly) {
      return {
        ok: false,
        code: "READ_ONLY_MODE",
        detail: "Media controls are blocked while MOODM_MESH_READ_ONLY=true",
      };
    }
    if (!this.child || this.child.killed || !this.child.stdin.writable) {
      return { ok: false, code: "PROCESS_UNAVAILABLE", detail: "MESH host process is unavailable" };
    }

    const id = `ctrl-${++this.cmdCounter}`;
    return new Promise<MeshControlResult>((resolve) => {
      const timer = setTimeout(() => {
        this.pendingReplies.delete(id);
        resolve({ ok: false, code: "TIMEOUT", detail: "MESH host control reply timed out" });
      }, 2_500);
      this.pendingReplies.set(id, { resolve, timer });
      const written = this.sendRawCommand({ cmd: "control", action, id });
      if (!written) {
        clearTimeout(timer);
        this.pendingReplies.delete(id);
        resolve({ ok: false, code: "WRITE_FAILED", detail: "Failed to write control command to MESH host" });
      }
    });
  }

  public stop(nextLifecycle: MeshBridgeLifecycle = "disabled"): void {
    this.stopping = true;
    this.clearRestartTimer();
    this.rejectAllPending("MESH_STOPPED", "MESH host stopped");

    const proc = this.child;
    this.child = null;
    this.stdoutBuffer = "";

    if (proc && !proc.killed) {
      try {
        if (proc.stdin.writable) {
          proc.stdin.write(`${JSON.stringify({ cmd: "shutdown", id: `stop-${++this.cmdCounter}` })}\n`);
        }
      } catch {
        // ignore write errors during shutdown
      }
      try {
        proc.kill();
      } catch {
        // ignore kill errors
      }
    }

    this.status = nextLifecycle;
    this.fallbackActive = nextLifecycle === "fallback";
    this.lastSnapshot = null;
    this.lastWidget = null;
    this.lastEmittedDedupKey = "null";
    this.stopping = false;
    this.emitStatus();
  }

  private resolveBinary(): string | null {
    if (this.explicitBinaryPath !== undefined) return this.explicitBinaryPath;
    return resolveMeshBinaryPath(this.env);
  }

  private start(): void {
    this.clearRestartTimer();
    if (this.child && !this.child.killed) {
      return;
    }

    const bin = this.resolveBinary();
    const isMock = this.spawnImpl !== spawn;
    if (!bin || (!isMock && !fs.existsSync(bin))) {
      this.lastError = "mesh.exe binary not found";
      this.status = this.config.fallback ? "fallback" : "error";
      this.fallbackActive = this.config.fallback;
      this.logger("warn", `${this.lastError}; fallbackActive=${this.fallbackActive}`);
      this.emitStatus();
      return;
    }

    const args = [
      "host",
      "--pipe",
      this.config.pipeName,
      this.config.readOnly ? "--read-only" : "--allow-control",
      "--poll-ms",
      String(this.config.pollMs),
    ];

    this.status = "starting";
    this.fallbackActive = this.config.fallback;
    this.emitStatus();

    try {
      const child = this.spawnImpl(bin, args, {
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true,
        shell: false,
      });

      this.child = child;
      this.stdoutBuffer = "";

      child.stdout.setEncoding("utf8");
      child.stdout.on("data", (chunk: string) => {
        if (this.child !== child) return;
        this.handleStdoutChunk(chunk);
      });

      child.stderr.setEncoding("utf8");
      child.stderr.on("data", (chunk: string) => {
        if (this.child !== child) return;
        const msg = chunk.trim();
        if (msg) {
          this.logger("warn", `host stderr: ${msg}`);
        }
      });

      child.on("error", (err) => {
        if (this.child !== child) return;
        this.lastError = err.message;
        this.logger("error", `host spawn error: ${err.message}`);
        this.handleUnexpectedExit(child, null);
      });

      child.on("exit", (code, signal) => {
        if (this.child !== child) return;
        this.handleUnexpectedExit(child, code ?? signal);
      });
    } catch (err: any) {
      this.lastError = err?.message || String(err);
      this.status = this.config.fallback ? "fallback" : "error";
      this.fallbackActive = this.config.fallback;
      this.emitStatus();
    }
  }

  private handleStdoutChunk(chunk: string): void {
    this.stdoutBuffer += chunk;
    // Safety cap against runaway memory if malformed stream lacks newlines
    if (this.stdoutBuffer.length > 256 * 1024) {
      this.stdoutBuffer = "";
      this.logger("warn", "dropped oversized stdout buffer from MESH host");
      return;
    }

    let nl = this.stdoutBuffer.indexOf("\n");
    while (nl !== -1) {
      const line = this.stdoutBuffer.slice(0, nl).trim();
      this.stdoutBuffer = this.stdoutBuffer.slice(nl + 1);
      if (line) {
        this.handleNdjsonLine(line);
      }
      nl = this.stdoutBuffer.indexOf("\n");
    }
  }

  private handleNdjsonLine(line: string): void {
    let parsed: any;
    try {
      parsed = JSON.parse(line);
    } catch {
      this.logger("debug", "ignored malformed NDJSON line from MESH host");
      return;
    }
    if (!parsed || typeof parsed !== "object" || typeof parsed.type !== "string") {
      return;
    }

    switch (parsed.type) {
      case "ready": {
        this.status = "connected";
        this.fallbackActive = false;
        this.lastError = null;
        this.lastUpdatedAt = Date.now();
        this.logger("info", `host ready (readOnly=${Boolean(parsed.readOnly)}, pipe=${String(parsed.pipe || "")})`);
        this.emitStatus();
        break;
      }

      case "playback.snapshot": {
        const snap = validateSnapshot(parsed.snapshot);
        if (!snap) return;
        const seq = typeof parsed.seq === "number" ? parsed.seq : this.lastSeq + 1;
        // Reject stale sequence if same session & epoch
        if (
          this.lastSnapshot &&
          snap.sessionId === this.lastSnapshot.sessionId &&
          snap.sessionEpoch < this.lastSnapshot.sessionEpoch
        ) {
          return;
        }
        const dedupKey = snapshotDedupKey(snap);
        this.status = "connected";
        this.fallbackActive = false;
        this.lastError = null;
        this.lastSeq = seq;
        this.lastLatencyUs = typeof parsed.latencyUs === "number" ? parsed.latencyUs : this.lastLatencyUs;
        this.lastUpdatedAt = Date.now();
        this.lastSnapshot = snap;
        if (parsed.widget && typeof parsed.widget === "object") {
          this.lastWidget = {
            title: typeof parsed.widget.title === "string" ? parsed.widget.title : undefined,
            playing: typeof parsed.widget.playing === "boolean" ? parsed.widget.playing : undefined,
          };
        }

        if (dedupKey !== this.lastEmittedDedupKey) {
          this.lastEmittedDedupKey = dedupKey;
          this.emitStatus();
        }
        break;
      }

      case "playback.idle": {
        this.status = "connected";
        this.fallbackActive = false;
        this.lastError = null;
        this.lastSeq = typeof parsed.seq === "number" ? parsed.seq : this.lastSeq + 1;
        this.lastLatencyUs = typeof parsed.latencyUs === "number" ? parsed.latencyUs : this.lastLatencyUs;
        this.lastUpdatedAt = Date.now();
        this.lastSnapshot = null;
        this.lastWidget = null;
        if (this.lastEmittedDedupKey !== "null") {
          this.lastEmittedDedupKey = "null";
          this.emitStatus();
        }
        break;
      }

      case "pipe.error": {
        this.lastError = typeof parsed.message === "string" ? parsed.message : "Moodm.Agent pipe unavailable";
        this.lastSeq = typeof parsed.seq === "number" ? parsed.seq : this.lastSeq + 1;
        this.lastUpdatedAt = Date.now();
        // Activate legacy fallback while Moodm.Agent pipe is unreachable
        this.status = "reconnecting";
        this.fallbackActive = this.config.fallback;
        this.emitStatus();
        break;
      }

      case "command.reply": {
        const id = typeof parsed.id === "string" ? parsed.id : null;
        if (id && this.pendingReplies.has(id)) {
          const pending = this.pendingReplies.get(id)!;
          clearTimeout(pending.timer);
          this.pendingReplies.delete(id);
          pending.resolve({
            ok: Boolean(parsed.ok),
            code: typeof parsed.code === "string" ? parsed.code : parsed.ok ? "OK" : "ERROR",
            detail: typeof parsed.detail === "string" ? parsed.detail : undefined,
          });
        }
        break;
      }

      default:
        break;
    }
  }

  private handleUnexpectedExit(child: ChildProcessWithoutNullStreams, code: number | NodeJS.Signals | null): void {
    this.child = null;
    this.rejectAllPending("HOST_EXITED", `MESH host exited unexpectedly (${String(code)})`);

    if (this.stopping || !this.config.enabled) {
      return;
    }

    this.lastError = `MESH host exited (${String(code ?? "unknown")})`;
    this.lastSnapshot = null;
    this.lastWidget = null;
    this.lastEmittedDedupKey = "null";

    const recent = this.pruneRestartWindow();
    if (recent.length >= this.maxRestarts) {
      this.logger("error", `max restarts (${this.maxRestarts}) reached; staying in legacy fallback`);
      this.status = this.config.fallback ? "fallback" : "error";
      this.fallbackActive = this.config.fallback;
      this.emitStatus();
      return;
    }

    const attemptIdx = recent.length;
    recent.push(Date.now());
    this.restartTimestamps = recent;

    const delay = this.backoffMs[Math.min(attemptIdx, this.backoffMs.length - 1)] ?? 1500;
    this.status = "reconnecting";
    this.fallbackActive = this.config.fallback;
    this.logger("warn", `host exited (${String(code)}); restarting in ${delay}ms (attempt ${recent.length}/${this.maxRestarts})`);
    this.emitStatus();

    this.clearRestartTimer();
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null;
      if (this.config.enabled && !this.stopping) {
        this.start();
      }
    }, delay);
  }

  private pruneRestartWindow(): number[] {
    const cutoff = Date.now() - this.restartWindowMs;
    this.restartTimestamps = this.restartTimestamps.filter((ts) => ts >= cutoff);
    return this.restartTimestamps;
  }

  private clearRestartTimer(): void {
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
  }

  private sendRawCommand(payload: Record<string, unknown>): boolean {
    if (!this.child || this.child.killed || !this.child.stdin.writable) return false;
    try {
      this.child.stdin.write(`${JSON.stringify(payload)}\n`);
      return true;
    } catch {
      return false;
    }
  }

  private rejectAllPending(code: string, detail: string): void {
    for (const [id, entry] of this.pendingReplies) {
      clearTimeout(entry.timer);
      entry.resolve({ ok: false, code, detail });
      this.pendingReplies.delete(id);
    }
  }

  private emitStatus(): void {
    const snap = this.getStatus();
    for (const listener of this.listeners) {
      try {
        listener(snap);
      } catch {
        // isolate listener exceptions
      }
    }
  }
}
