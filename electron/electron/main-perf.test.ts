import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const electronMocks = vi.hoisted(() => ({
  appendSwitch: vi.fn(),
  disableHardwareAcceleration: vi.fn(),
  exposeInMainWorld: vi.fn(),
  sendSync: vi.fn(() => false),
  appEvents: new Map<string, (...args: any[]) => void>(),
}));

vi.mock("electron", () => ({
  app: {
    commandLine: { appendSwitch: electronMocks.appendSwitch },
    disableHardwareAcceleration: electronMocks.disableHardwareAcceleration,
    on: (name: string, fn: (...args: any[]) => void) => electronMocks.appEvents.set(name, fn),
    getPath: () => os.tmpdir(),
    getVersion: () => "1.0.0",
    setAppUserModelId: vi.fn(),
    requestSingleInstanceLock: () => false,
    quit: vi.fn(),
    isPackaged: false,
    getAppPath: () => os.tmpdir(),
  },
  BrowserWindow: class {},
  ipcMain: { on: vi.fn(), handle: vi.fn() },
  ipcRenderer: {
    sendSync: electronMocks.sendSync,
    invoke: vi.fn(),
    send: vi.fn(),
    on: vi.fn(),
    removeListener: vi.fn(),
  },
  contextBridge: {
    exposeInMainWorld: electronMocks.exposeInMainWorld,
  },
  shell: { openExternal: vi.fn() },
  screen: { getPrimaryDisplay: () => ({ bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1032 } }) },
  dialog: {},
  session: {},
  nativeImage: { createFromPath: vi.fn() },
  powerSaveBlocker: { start: vi.fn(() => 1), stop: vi.fn() },
  safeStorage: { isEncryptionAvailable: () => false },
  Tray: class {},
  Menu: { setApplicationMenu: vi.fn(), buildFromTemplate: vi.fn() },
  protocol: { registerSchemesAsPrivileged: vi.fn(), handle: vi.fn() },
  net: {},
}));

vi.mock("electron-updater", () => ({
  autoUpdater: {
    on: vi.fn(),
    checkForUpdates: vi.fn(),
    downloadUpdate: vi.fn(),
    quitAndInstall: vi.fn(),
  },
}));

import {
  createGpuCrashGuard,
  createQueuedAsyncFileLogger,
  getGpuDisableReason,
} from "./main.js";
import { detectIsHyprland } from "./preload.js";

describe("M1 main/preload performance & GPU guard", () => {
  let tmpDir = "";

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "moodm-m1-perf-"));
    electronMocks.sendSync.mockReset();
  });

  afterEach(() => {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {}
  });

  it("keeps Windows hardware acceleration enabled on healthy startup and honors explicit opt-outs", () => {
    const guard = createGpuCrashGuard({ userDataDir: tmpDir, appVersion: "1.0.0" });
    expect(getGpuDisableReason({ argv: ["electron"], env: {}, guard })).toBeNull();
    expect(fs.existsSync(guard.markerPath)).toBe(false);

    expect(getGpuDisableReason({ argv: ["electron", "--disable-gpu"], env: {}, guard })).toBe("flag");
    expect(getGpuDisableReason({ argv: ["electron"], env: { MOODM_DISABLE_GPU: "1" }, guard })).toBe("env");
  });

  it("persists GPU fallback marker only after >=2 unexpected GPU crashes and recovers on reset", () => {
    let nowMs = 1_000_000;
    const guard = createGpuCrashGuard({
      userDataDir: tmpDir,
      appVersion: "1.0.0",
      crashThreshold: 2,
      now: () => nowMs,
    });

    // Non-GPU process crashes and clean GPU exits must not disable hardware acceleration
    expect(guard.recordProcessGone({ type: "Utility", reason: "crashed", exitCode: 1 })).toMatchObject({
      isGpuCrash: false,
      crashes: 0,
      disabledForNextLaunch: false,
      persisted: false,
    });
    expect(guard.recordProcessGone({ type: "GPU", reason: "clean-exit", exitCode: 0 })).toMatchObject({
      isGpuCrash: false,
      crashes: 0,
      disabledForNextLaunch: false,
      persisted: false,
    });
    expect(fs.existsSync(guard.markerPath)).toBe(false);

    // 1st unexpected GPU crash keeps GPU enabled and does not persist disable marker
    const first = guard.recordProcessGone({ type: "GPU", reason: "crashed", exitCode: -1073741819 });
    expect(first).toMatchObject({
      isGpuCrash: true,
      crashes: 1,
      disabledForNextLaunch: false,
      persisted: false,
    });
    expect(fs.existsSync(guard.markerPath)).toBe(false);

    // 2nd unexpected GPU crash persists marker for future launches
    nowMs += 5_000;
    const second = guard.recordProcessGone({ type: "GPU", reason: "abnormal-exit", exitCode: 1 });
    expect(second).toMatchObject({
      isGpuCrash: true,
      crashes: 2,
      disabledForNextLaunch: true,
      persisted: true,
    });
    expect(fs.existsSync(guard.markerPath)).toBe(true);

    // Subsequent launch reads persisted marker and disables hardware acceleration
    const nextLaunchGuard = createGpuCrashGuard({
      userDataDir: tmpDir,
      appVersion: "1.0.0",
      now: () => nowMs + 10_000,
    });
    expect(nextLaunchGuard.shouldDisableHardwareAcceleration()).toBe(true);
    expect(getGpuDisableReason({ argv: ["electron"], env: {}, guard: nextLaunchGuard })).toBe("crash-guard");

    // Reset flag clears marker and restores hardware acceleration
    expect(getGpuDisableReason({ argv: ["electron", "--reset-gpu-guard"], env: {}, guard: nextLaunchGuard })).toBeNull();
    expect(nextLaunchGuard.shouldDisableHardwareAcceleration()).toBe(false);
    expect(fs.existsSync(guard.markerPath)).toBe(false);
  });

  it("writes renderer console errors asynchronously via queued file logger without blocking", async () => {
    const logPath = path.join(tmpDir, "logs", "renderer.log");
    const logger = createQueuedAsyncFileLogger(() => logPath);

    logger.append("[line-1] first error\n");
    logger.append("[line-2] second error\n");

    // Not written synchronously on append()
    expect(fs.existsSync(logPath)).toBe(false);

    await logger.flush();
    const content = fs.readFileSync(logPath, "utf-8");
    expect(content).toBe("[line-1] first error\n[line-2] second error\n");
  });

  it("never calls synchronous window:is-hyprland IPC on non-Linux platforms", () => {
    const syncSpy = vi.fn(() => true);
    expect(detectIsHyprland("win32", { HYPRLAND_INSTANCE_SIGNATURE: "ignored" }, syncSpy)).toBe(false);
    expect(detectIsHyprland("darwin", {}, syncSpy)).toBe(false);
    expect(syncSpy).not.toHaveBeenCalled();

    // Linux with env var skips sync IPC
    expect(detectIsHyprland("linux", { XDG_CURRENT_DESKTOP: "Hyprland" }, syncSpy)).toBe(true);
    expect(syncSpy).not.toHaveBeenCalled();

    // Linux without env var falls back to sync IPC
    expect(detectIsHyprland("linux", {}, syncSpy)).toBe(true);
    expect(syncSpy).toHaveBeenCalledWith("window:is-hyprland");
  });
});
