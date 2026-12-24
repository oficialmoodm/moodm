import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import path from "node:path";
import fs from "node:fs";
import readline from "node:readline";
import { app } from "electron";

export interface TaskbarButtonItem {
  index: number;
  id: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TaskbarInspectResult {
  ok: boolean;
  dpiScale?: number;
  alignment?: "left" | "center";
  taskbarRect?: { x: number; y: number; width: number; height: number };
  startRight?: number;
  appsLeft?: number;
  appsRight?: number;
  trayLeft?: number;
  widgetsRight?: number;
  taskbarMode?: string;
  systemRects?: Array<{ id: string; name: string; x: number; y: number; width: number; height: number }>;
  items?: TaskbarButtonItem[];
  error?: string;
}

export interface VolumeResult {
  ok: boolean;
  volume?: number;
  muted?: boolean;
  target?: string;
  isMaster?: boolean;
  error?: string;
}

let bridgeProc: ChildProcessWithoutNullStreams | null = null;
let bridgeRl: readline.Interface | null = null;
let reqCounter = 0;
const pendingRequests = new Map<
  string,
  { resolve: (val: any) => void; timer: ReturnType<typeof setTimeout> }
>();

export function resolveSystemBridgeExe(): string | null {
  if (process.platform !== "win32") return null;
  const appPath = typeof app?.getAppPath === "function" ? app.getAppPath() : "";
  const candidates = [
    process.resourcesPath ? path.join(process.resourcesPath, "moodm-agent", "Moodm.SystemBridge.exe") : "",
    appPath ? path.resolve(appPath, "resources", "moodm-agent", "Moodm.SystemBridge.exe") : "",
    appPath ? path.resolve(appPath, "../windows/release/agent/Moodm.SystemBridge.exe") : "",
  ];
  for (const c of candidates) {
    if (c && fs.existsSync(c)) return c;
  }
  return null;
}

function cleanupBridge() {
  for (const [, entry] of pendingRequests) {
    clearTimeout(entry.timer);
    entry.resolve({ ok: false, error: "Bridge closed" });
  }
  pendingRequests.clear();
  try {
    bridgeRl?.close();
  } catch {}
  bridgeRl = null;
  bridgeProc = null;
}

function ensureBridge(): ChildProcessWithoutNullStreams | null {
  if (process.platform !== "win32") return null;
  if (bridgeProc && !bridgeProc.killed && bridgeProc.exitCode === null) {
    return bridgeProc;
  }

  const exe = resolveSystemBridgeExe();
  if (!exe) return null;

  try {
    const child = spawn(exe, [], {
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
    });
    const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
    rl.on("line", (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      try {
        const msg = JSON.parse(trimmed);
        const id = typeof msg?.id === "string" ? msg.id : "";
        const entry = pendingRequests.get(id);
        if (entry) {
          clearTimeout(entry.timer);
          pendingRequests.delete(id);
          entry.resolve(msg);
        }
      } catch {}
    });

    child.on("exit", cleanupBridge);
    child.on("error", cleanupBridge);
    child.stdin.on("error", cleanupBridge);
    bridgeProc = child;
    bridgeRl = rl;
    return child;
  } catch {
    return null;
  }
}

export function bridgeRequest<T = any>(payload: Record<string, unknown>, timeoutMs = 2500): Promise<T> {
  return new Promise((resolve) => {
    if (process.platform !== "win32") {
      resolve({ ok: false, error: "Windows only" } as T);
      return;
    }
    const child = ensureBridge();
    if (!child || !child.stdin.writable) {
      resolve({ ok: false, error: "SystemBridge unavailable" } as T);
      return;
    }

    const id = `sb_${++reqCounter}`;
    const timer = setTimeout(() => {
      pendingRequests.delete(id);
      resolve({ ok: false, error: "SystemBridge timeout" } as T);
    }, timeoutMs);

    pendingRequests.set(id, { resolve, timer });
    try {
      child.stdin.write(JSON.stringify({ ...payload, id }) + "\n", "utf8");
    } catch {
      clearTimeout(timer);
      pendingRequests.delete(id);
      resolve({ ok: false, error: "SystemBridge write failed" } as T);
    }
  });
}

export function shutdownSystemBridge() {
  try {
    bridgeProc?.kill();
  } catch {}
  cleanupBridge();
}
