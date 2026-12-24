import { pronunciation } from './pronunciation.js';
import { app, BrowserWindow, ipcMain, shell, screen, dialog, session, nativeImage, powerSaveBlocker, safeStorage, Tray, Menu, protocol, net as electronNet } from "electron";
import { autoUpdater } from "electron-updater";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import dns from "node:dns";
import net from "node:net";
import tls from "node:tls";
import https from "node:https";
import http from "node:http";
import crypto from "node:crypto";
import { execFile } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  signCoverUrl,
  signRequest,
  signMonitorRequest,
  signRawPayload,
  syncServerTime,
  getServerTimeOffset,
  type SignRequestInput,
} from "./crypto.js";
import {
  MAIN_NET_HOST_RE,
  MAIN_NET_MAX_HOSTS,
  MAIN_NET_TRACE_MAX_HOPS,
  maskIp,
  parseTraceOutput,
  type MainNetResult,
} from "./netdiag.js";
import { OverlayManager } from "./overlay.js";
import { NovaManager } from "./nova.js";
import { MeshBridge, type MeshControlAction } from "./meshBridge.js";
import { moodmAgent, moodmLyrics, moodmArtwork, setActiveAccountScope, isOwnerUserIdentity } from "./moodm-agent.js";
import {
  connectSpotify,
  disconnectSpotify,
  getSpotifyLibraryBundle,
  getSpotifyPlaylists,
  getSpotifyPlaylistTracks,
  getSpotifyStatus,
  importPublicSpotifyPlaylist,
} from "./spotify-bridge.js";
import {
  getOfficialServicesStatus,
  logoutOfficialService,
  openOfficialServiceLogin,
  syncOfficialServicePlaylists,
} from "./service-login-bridge.js";
import { fetchLastFmTrackInfo, lookupAcoustId } from "./external-apis.js";
import { getAccountsOrigin } from "./endpoints.js";
import { parseDeeplink, findDeeplinkArg, DEEP_LINK_SCHEME } from "./deeplink.js";
import { canonicalizeExistingPath, isAllowedExternalUrl, resolveSafeOpenTarget } from "./ipc-security.js";
import { decryptStoredAccountToken, loadStoredAccounts, recordAccountLogin, removeStoredAccount, revokeStoredAccountToken, validateDesktopPassword } from "./account-storage.js";
import {
  enrollDesktopAsTrustedDevice,
  fetchPendingChallengesForDesktop,
  getStoredMeshDevice,
  resolveDesktopMeshChallenge,
} from "./mesh-trusted-device.js";
import { registerVaultIpc, cleanupAllTemp, resolveVaultTempMediaPath } from "./vault.js";
import { registerNemotronLyricsIpc } from "./nemotron-lyrics.js";
import { registerMeshNemotronAuditsIpc } from "./mesh-nemotron-audits.js";
import { registerLyricsAsrIpc } from "./lyrics-asr-bridge.js";
import {
  undertoneGetAnalysis,
  undertoneSaveAnalysis,
  undertoneSaveOverrides,
  undertoneListAnalyses,
  undertoneFetchCredits,
  undertoneReadLocalAudio,
  undertoneSaveCorrections,
  undertoneSaveNote,
  undertoneDeleteNote,
  undertoneSaveSnapshot,
  undertoneDeleteSnapshot,
  undertoneSavePracticePreset,
  undertoneDeletePracticePreset,
  undertonePlaySaveSession,
  undertonePlayListSessions,
  undertonePlaySaveCalibration,
  undertonePlayGetCalibration,
  undertonePlayReadScoreFile,
} from "./undertone-service.js";
import {
  pulseGetState,
  pulseSetSettings,
  pulseSaveTrackScores,
  pulseAddJournalEntry,
  pulseDeleteJournalEntry,
  pulseClearHistory,
  pulseGenerateOllamaInsight,
  setPulseAccountScope,
} from "./pulse-service.js";
import { HistoryMigrationService } from "./history-migration.js";
import { createSleepBlocker } from "./sleep-blocker.js";
import { translateLyric } from "./lyric-translation.js";
import { shutdownSystemBridge } from "./system-bridge.js";
import {
  applyDownloadedUpdateAndQuit,
  registerInAppUpdater,
  checkHostedUpdate,
  downloadHostedUpdate,
  type HostedReleaseManifest,
  type PendingInAppUpdate,
} from "./inapp-updater.js";

// root error handling for main process
process.on("uncaughtException", (error) => {
  console.error("\x1b[41;37m main error \x1b[0m uncaught exception:", error);
});

process.on("unhandledRejection", (reason) => {
  console.error("\x1b[41;37m main error \x1b[0m unhandled rejection:", reason);
});

// Honor explicit GPU opt-outs and automatic fallback after repeated GPU crashes;
// healthy Windows GPUs keep full hardware acceleration and GPU compositing.
app.commandLine.appendSwitch("disable-http2");
app.commandLine.appendSwitch("disable-features", "AudioServiceOutOfProcess,AudioServiceSandbox");

export interface GpuCrashDetails {
  type?: string;
  reason?: string;
  exitCode?: number;
}

export interface GpuCrashGuardOptions {
  userDataDir: string;
  appVersion?: string;
  crashThreshold?: number;
  crashWindowMs?: number;
  cooldownMs?: number;
  now?: () => number;
}

interface PersistedGpuCrashMarker {
  crashes: number;
  disabled: boolean;
  lastCrashAt: number;
  disabledAt?: number;
  lastReason?: string;
  lastExitCode?: number;
  appVersion?: string;
}

export function createGpuCrashGuard(options: GpuCrashGuardOptions) {
  const crashThreshold = Math.max(2, options.crashThreshold ?? 2);
  const crashWindowMs = options.crashWindowMs ?? 60 * 60 * 1000;
  const cooldownMs = options.cooldownMs ?? 7 * 24 * 60 * 60 * 1000;
  const now = options.now ?? (() => Date.now());
  const markerPath = options.userDataDir ? path.join(options.userDataDir, "gpu-crash-guard.json") : "";

  let state: PersistedGpuCrashMarker = {
    crashes: 0,
    disabled: false,
    lastCrashAt: 0,
    appVersion: options.appVersion,
  };

  if (markerPath) {
    try {
      if (fs.existsSync(markerPath)) {
        const parsed = JSON.parse(fs.readFileSync(markerPath, "utf-8")) as Partial<PersistedGpuCrashMarker>;
        const versionMatches = !options.appVersion || !parsed.appVersion || parsed.appVersion === options.appVersion;
        const ts = typeof parsed.disabledAt === "number" ? parsed.disabledAt : Number(parsed.lastCrashAt || 0);
        const withinCooldown = ts > 0 && now() - ts < cooldownMs;
        if (parsed.disabled === true && versionMatches && withinCooldown) {
          state = {
            crashes: Number(parsed.crashes || crashThreshold),
            disabled: true,
            lastCrashAt: Number(parsed.lastCrashAt || ts),
            disabledAt: ts,
            lastReason: parsed.lastReason,
            lastExitCode: parsed.lastExitCode,
            appVersion: parsed.appVersion,
          };
        } else {
          try { fs.rmSync(markerPath, { force: true }); } catch {}
        }
      }
    } catch {}
  }

  const persistMarker = () => {
    if (!markerPath) return false;
    try {
      fs.mkdirSync(path.dirname(markerPath), { recursive: true });
      fs.writeFileSync(markerPath, JSON.stringify(state, null, 2), "utf-8");
      return true;
    } catch {
      return false;
    }
  };

  return {
    markerPath,
    shouldDisableHardwareAcceleration: () => state.disabled,
    getState: () => ({ ...state }),
    recordProcessGone: (details: GpuCrashDetails) => {
      const isGpuCrash = details?.type === "GPU" && details?.reason !== "clean-exit";
      if (!isGpuCrash) {
        return { isGpuCrash: false, crashes: state.crashes, disabledForNextLaunch: state.disabled, persisted: false };
      }
      const currentMs = now();
      if (state.lastCrashAt > 0 && currentMs - state.lastCrashAt > crashWindowMs && !state.disabled) {
        state.crashes = 0;
      }
      state.crashes += 1;
      state.lastCrashAt = currentMs;
      state.lastReason = details.reason;
      state.lastExitCode = details.exitCode;
      state.appVersion = options.appVersion;

      let persisted = false;
      if (state.crashes >= crashThreshold) {
        state.disabled = true;
        state.disabledAt = currentMs;
        persisted = persistMarker();
      }
      return {
        isGpuCrash: true,
        crashes: state.crashes,
        disabledForNextLaunch: state.disabled,
        persisted,
      };
    },
    reset: () => {
      state = {
        crashes: 0,
        disabled: false,
        lastCrashAt: 0,
        appVersion: options.appVersion,
      };
      if (markerPath) {
        try { fs.rmSync(markerPath, { force: true }); } catch {}
      }
    },
  };
}

export function getGpuDisableReason(input: {
  argv: string[];
  env: Record<string, string | undefined>;
  guard: ReturnType<typeof createGpuCrashGuard>;
}): "flag" | "env" | "crash-guard" | null {
  if (input.argv.includes("--disable-gpu")) return "flag";
  if (input.env.MOODM_DISABLE_GPU === "1") return "env";
  if (input.argv.includes("--reset-gpu-guard") || input.env.MOODM_RESET_GPU === "1") {
    input.guard.reset();
    return null;
  }
  if (input.guard.shouldDisableHardwareAcceleration()) return "crash-guard";
  return null;
}

export function createQueuedAsyncFileLogger(
  getLogPath: () => string,
  options?: { maxPendingChars?: number },
) {
  const maxPendingChars = options?.maxPendingChars ?? 64 * 1024;
  let pendingChunks: string[] = [];
  let pendingChars = 0;
  let flushScheduled = false;
  let writeChain: Promise<void> = Promise.resolve();

  const drain = async () => {
    flushScheduled = false;
    if (pendingChunks.length === 0) return;
    const payload = pendingChunks.join("");
    pendingChunks = [];
    pendingChars = 0;
    try {
      const target = getLogPath();
      if (!target) return;
      await fs.promises.mkdir(path.dirname(target), { recursive: true });
      await fs.promises.appendFile(target, payload, "utf-8");
    } catch {}
  };

  return {
    append: (line: string) => {
      if (!line) return;
      if (pendingChars + line.length > maxPendingChars) {
        // Bound in-memory backlog if disk writes lag behind rapid log bursts.
        const dropCount = Math.max(1, Math.floor(pendingChunks.length / 2));
        const dropped = pendingChunks.splice(0, dropCount);
        for (const d of dropped) pendingChars -= d.length;
      }
      pendingChunks.push(line);
      pendingChars += line.length;
      if (!flushScheduled) {
        flushScheduled = true;
        writeChain = writeChain.then(drain, drain);
      }
    },
    flush: async () => {
      if (pendingChunks.length > 0 && !flushScheduled) {
        flushScheduled = true;
        writeChain = writeChain.then(drain, drain);
      }
      await writeChain;
    },
  };
}

const gpuUserDataDir = (() => {
  try {
    return app.getPath("userData");
  } catch {
    return "";
  }
})();

const gpuCrashGuard = createGpuCrashGuard({
  userDataDir: gpuUserDataDir,
  appVersion: typeof app.getVersion === "function" ? app.getVersion() : undefined,
});

const gpuDisableReason = getGpuDisableReason({
  argv: process.argv,
  env: process.env,
  guard: gpuCrashGuard,
});

if (gpuDisableReason) {
  console.warn(`[moodm-main] Disabling hardware acceleration (${gpuDisableReason})`);
  app.disableHardwareAcceleration();
  app.commandLine.appendSwitch("in-process-gpu");
  app.commandLine.appendSwitch("disable-gpu-compositing");
}

app.on("child-process-gone", (_event, details) => {
  console.warn(`[moodm-main] child process gone: type=${details.type}, reason=${details.reason}, exitCode=${details.exitCode}`);
  gpuCrashGuard.recordProcessGone(details);
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));

process.env.APP_ROOT = path.join(__dirname, "..");

export const MAIN_DIST = path.join(process.env.APP_ROOT, "dist-electron");
export const RENDERER_DIST = path.join(process.env.APP_ROOT, "dist");

process.env.VITE_PUBLIC = process.env.VITE_DEV_SERVER_URL
  ? path.join(process.env.APP_ROOT, "public")
  : RENDERER_DIST;

protocol.registerSchemesAsPrivileged([
  { scheme: "moodm-media", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } },
]);

let handleIncomingDeeplink: ((raw: string) => void) | null = null;
let pendingStartupDeeplink: string | undefined = findDeeplinkArg(process.argv);
const pickedMediaRegistry = new Map<string, string>();
const pickedAudioPaths = new Set<string>();
const pickedScorePaths = new Set<string>();


if (process.platform === "win32") {
  app.setAppUserModelId("app.moodm.desktop");
}

let mainWindow: BrowserWindow | null = null;
let overlayManager: OverlayManager | null = null;
let novaManager: NovaManager | null = null;
const meshBridge = new MeshBridge();
let tray: Tray | null = null;
let quitting = false;
app.on("before-quit", () => { quitting = true; });

const DEFAULT_WINDOW_WIDTH = 1200;
const DEFAULT_WINDOW_HEIGHT = 780;
const MIN_WINDOW_WIDTH = 1100;
const MIN_WINDOW_HEIGHT = 705;

function createWindow() {
  const exeDir = path.dirname(process.execPath);
  const resIco = path.join(process.resourcesPath || "", "moodm.ico");
  const diskIco = fs.existsSync(path.join(exeDir, "moodm.ico")) ? path.join(exeDir, "moodm.ico") : resIco;
  const publicIco = path.join(process.env.VITE_PUBLIC!, "moodm.ico");
  let windowIcon: any = null;
if (process.platform === "win32") {
    if (fs.existsSync(diskIco)) {
      windowIcon = nativeImage.createFromPath(diskIco);
    } else if (fs.existsSync(publicIco)) {
      windowIcon = nativeImage.createFromPath(publicIco);
    } else if (fs.existsSync(path.join(process.env.VITE_PUBLIC!, "icon.ico"))) {
      windowIcon = nativeImage.createFromPath(path.join(process.env.VITE_PUBLIC!, "icon.ico"));
    }
  } else {
    windowIcon = nativeImage.createFromPath(path.join(process.env.VITE_PUBLIC!, "icon.png"));
  }

  const iconPath = process.platform === "win32"
    ? (fs.existsSync(diskIco)
        ? diskIco
        : (fs.existsSync(publicIco)
            ? publicIco
            : (fs.existsSync(path.join(process.env.VITE_PUBLIC!, "icon.ico"))
                ? path.join(process.env.VITE_PUBLIC!, "icon.ico")
                : path.join(process.env.VITE_PUBLIC!, "icon.png"))))
    : path.join(process.env.VITE_PUBLIC!, "icon.png");

  mainWindow = new BrowserWindow({
    title: "Moodm",
    icon: windowIcon || iconPath,
    width: DEFAULT_WINDOW_WIDTH,
    height: DEFAULT_WINDOW_HEIGHT,
    minWidth: MIN_WINDOW_WIDTH,
    minHeight: MIN_WINDOW_HEIGHT,
    frame: false,
    transparent: false,
    autoHideMenuBar: true,
    backgroundColor: "#090a0c",
    hasShadow: true,
    show: true,
    fullscreenable: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      devTools: !app.isPackaged,
      backgroundThrottling: true,
      webSecurity: true,
    },
  });

  mainWindow.setMenuBarVisibility(false);
  mainWindow.removeMenu();

  if (windowIcon && !windowIcon.isEmpty()) {
    try {
      mainWindow.setIcon(windowIcon);
    } catch {}
  }

  mainWindow.once("ready-to-show", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
    }
  });

  // Safety fallback: ensure window is presented even if ready-to-show is delayed by resource loads
  setTimeout(() => {
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible()) {
      mainWindow.show();
    }
  }, 1000);

  // sync window state changes to renderer
  const broadcastWindowState = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.webContents.send("window:state-changed", {
      isMaximized: mainWindow.isMaximized(),
      isFullScreen: mainWindow.isFullScreen(),
      isMinimized: mainWindow.isMinimized(),
      isVisible: mainWindow.isVisible(),
    });
  };

  mainWindow.on("maximize", broadcastWindowState);
  mainWindow.on("unmaximize", broadcastWindowState);
  mainWindow.on("enter-full-screen", broadcastWindowState);
  mainWindow.on("leave-full-screen", broadcastWindowState);
  mainWindow.on("minimize", broadcastWindowState);
  mainWindow.on("restore", broadcastWindowState);
  mainWindow.on("hide", broadcastWindowState);
  mainWindow.on("show", broadcastWindowState);

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedExternalUrl(url)) {
      shell.openExternal(url);
    }
    return { action: "deny" };
  });
  // The desktop renderer is a single-page application. Never let a remote
  // document replace it and inherit access to its preload bridge.
  mainWindow.webContents.on("will-navigate", (event) => event.preventDefault());

  mainWindow.webContents.on("render-process-gone", (_event, details) => {
    console.error(
      `\x1b[41;37m crash \x1b[0m renderer process gone (reason: ${details.reason}, exitCode: ${details.exitCode})`,
    );
  });

  mainWindow.webContents.on("unresponsive", () => {
    console.warn("\x1b[43;30m window \x1b[0m window is temporarily unresponsive");
  });

  mainWindow.webContents.on("responsive", () => {
    console.log("\x1b[42;30m window \x1b[0m window became responsive");
  });

  mainWindow.webContents.on("did-fail-load", (_event, errorCode, errorDescription, validatedURL) => {
    console.error(`[Renderer Fail Load] code=${errorCode}, desc=${errorDescription}, url=${validatedURL}`);
  });

  const rendererLogger = createQueuedAsyncFileLogger(() => path.join(app.getPath("userData"), "renderer.log"));
  mainWindow.webContents.on("console-message", (_event, level, message, line, sourceId) => {
    if (level >= 2 || /error/i.test(message)) {
      console.error(`[Renderer Console Error] ${message} (${sourceId}:${line})`);
      rendererLogger.append(`[${new Date().toISOString()}] [level ${level}] ${message} (${sourceId}:${line})\n`);
    }
  });

  mainWindow.webContents.on("before-input-event", (event, input) => {
    if (input.type === "keyDown") {
      if (
        input.key === "F12" ||
        ((input.control || input.meta) && input.shift && input.key.toLowerCase() === "i")
      ) {
        mainWindow?.webContents.toggleDevTools();
        return;
      }
      if ((input.control || input.meta) && !input.alt && !input.shift) {
        const keyLower = (input.key || "").toLowerCase();
        const code = input.code || "";
        if (
          keyLower === "ñ" || keyLower === ";" || keyLower === "dead" ||
          code === "Semicolon" || code === "Quote" || code === "Backquote"
        ) {
          event.preventDefault();
          overlayManager?.dispatchWidgetAction({ type: "next" });
          return;
        }
      }
    }
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(path.join(RENDERER_DIST, "index.html"));
  }

  mainWindow.on("close", () => {
    quitting = true;
  });
  mainWindow.on("closed", () => {
    mainWindow = null;
    overlayManager?.destroy();
    novaManager?.destroy();
  shutdownSystemBridge();
    if (tray) {
      try { tray.destroy(); } catch {}
      tray = null;
    }
    app.quit();
  });

  overlayManager?.setMainWindow(mainWindow);
  novaManager?.setMainWindow(mainWindow);
}

// Single instance lock
// const gotTheLock = app.requestSingleInstanceLock();
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on("second-instance", (_event, argv) => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      createWindow();
    } else {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.setAlwaysOnTop(true);
      mainWindow.setAlwaysOnTop(false);
      mainWindow.focus();
    }
    const dl = findDeeplinkArg(argv || []);
    if (dl) {
      if (handleIncomingDeeplink) handleIncomingDeeplink(dl);
      else pendingStartupDeeplink = dl;
    }
  });
  app.on("open-url", (event, rawUrl) => {
    event.preventDefault();
    if (!mainWindow || mainWindow.isDestroyed()) {
      createWindow();
    } else {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.setAlwaysOnTop(true);
      mainWindow.setAlwaysOnTop(false);
      mainWindow.focus();
    }
    if (handleIncomingDeeplink) handleIncomingDeeplink(rawUrl);
    else pendingStartupDeeplink = rawUrl;
  });

  app.whenReady().then(async () => {
    try {
      Menu.setApplicationMenu(null);
    } catch {}
    try {
      if (process.defaultApp && process.argv.length >= 2) {
        app.setAsDefaultProtocolClient(DEEP_LINK_SCHEME, process.execPath, [path.resolve(process.argv[1]!)]);
      } else {
        app.setAsDefaultProtocolClient(DEEP_LINK_SCHEME);
      }
    } catch {}
    protocol.handle("moodm-media", async (req) => {
      try {
        const u = new URL(req.url);
        let filePath: string | null = null;
        if (u.hostname === "vault") {
          filePath = resolveVaultTempMediaPath(u.pathname.replace(/^\/+/, ""));
        } else if (u.hostname === "picked") {
          const token = decodeURIComponent(u.pathname.replace(/^\/+/, ""));
          const registered = pickedMediaRegistry.get(token);
          if (registered && fs.existsSync(registered)) filePath = registered;
        }
        if (!filePath) return new Response("Not found", { status: 404 });
        return electronNet.fetch(pathToFileURL(filePath).href, { headers: req.headers });
      } catch {
        return new Response("Forbidden", { status: 403 });
      }
    });
    const publicMediaCorsHosts = [
      "ytimg.com",
      "sndcdn.com",
      "mzstatic.com",
      "fastly.net",
      "coverartarchive.org",
      "archive.org",
      "googleusercontent.com",
      "moodm.app",
    ];
    try {
      session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
        try {
          const parsed = new URL(details.url);
          const host = parsed.hostname.toLowerCase();
          const isPublicMediaCdn =
            details.method === "GET" &&
            !host.startsWith("auth.") &&
            publicMediaCorsHosts.some((d) => host === d || host.endsWith(`.${d}`));
          if (isPublicMediaCdn) {
            const headers = { ...(details.responseHeaders || {}) };
            headers["Access-Control-Allow-Origin"] = ["*"];
            callback({ responseHeaders: headers });
            return;
          }
        } catch {}
        callback({ responseHeaders: details.responseHeaders });
      });
    } catch {}
    const playAllowedPermissions = new Set(["media", "midi", "midiSysex", "audioCapture"]);
    try {
      session.defaultSession.setPermissionCheckHandler((webContents, permission) => {
        if (!playAllowedPermissions.has(permission)) return false;
        if (!mainWindow || !webContents) return true;
        return webContents.id === mainWindow.webContents.id;
      });
      session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
        const isMain = !mainWindow || webContents.id === mainWindow.webContents.id;
        callback(Boolean(isMain && playAllowedPermissions.has(permission)));
      });
    } catch (err) {
      console.warn("[permission-setup] warning:", err);
    }
    const updateSleepBlocker = createSleepBlocker(powerSaveBlocker);
    ipcMain.on("touchbar:update-state", (_event, state: { status?: string } | null | undefined) => {
      if (state && typeof state.status === "string") {
        updateSleepBlocker(state.status);
      }
    });

    overlayManager = new OverlayManager(
      path.join(__dirname, "preload.cjs"),
      RENDERER_DIST,
    );
    overlayManager.setMainWindow(mainWindow);
    overlayManager.registerShortcut();

    novaManager = new NovaManager(
      path.join(__dirname, "preload.cjs"),
      RENDERER_DIST,
    );
    novaManager.setMainWindow(mainWindow);
    novaManager.registerShortcut();

    const isHyprland = Boolean(
      process.env.HYPRLAND_INSTANCE_SIGNATURE ||
      process.env.XDG_CURRENT_DESKTOP?.toLowerCase().includes("hyprland") ||
      process.env.XDG_SESSION_DESKTOP?.toLowerCase().includes("hyprland"),
    );

    // window controls
    // Account credentials and the opaque Moodm token only go to the original Moodm service.
    let accountToken: string | null = null;
    let activeAccountMeta: { id?: string; email?: string; emailVerified?: boolean } | null = null;
    const isTrustedMainSender = (event: Electron.IpcMainInvokeEvent) => Boolean(mainWindow && event.sender.id === mainWindow.webContents.id && event.senderFrame === mainWindow.webContents.mainFrame);
    try {
      registerNemotronLyricsIpc({ ipcMain, isTrustedMainSender, app, safeStorage });
    } catch (err) {
      console.error("[main] registerNemotronLyricsIpc failed:", err);
    }
    try {
      registerMeshNemotronAuditsIpc({
        ipcMain,
        isTrustedMainSender,
        app,
        safeStorage,
        meshBridge,
        getMainWindow: () => mainWindow,
      });
    } catch (err) {
      console.error("[main] registerMeshNemotronAuditsIpc failed:", err);
    }
    ipcMain.on("window:is-hyprland", (event) => { if (!mainWindow || event.sender.id === mainWindow.webContents.id) event.returnValue = isHyprland; else event.returnValue = false; });
    const accountOrigin = getAccountsOrigin();
    const accountFile = path.join(app.getPath("userData"), "moodm-account-session.bin");
    const accountPlainFallbackFile = path.join(app.getPath("userData"), "moodm-account-session.tok");
    const savedAccountsFile = path.join(app.getPath("userData"), "moodm-saved-accounts.json");
    const meshDevicesFile = path.join(app.getPath("userData"), "mesh-trusted-devices.json");
    try {
      if (safeStorage.isEncryptionAvailable() && fs.existsSync(accountFile)) {
        accountToken = safeStorage.decryptString(fs.readFileSync(accountFile));
      } else if (fs.existsSync(accountPlainFallbackFile)) {
        accountToken = fs.readFileSync(accountPlainFallbackFile, "utf8").trim() || null;
      }
    } catch { accountToken = null; }
    let pendingPkce: { verifier: string; createdAt: number } | null = null;

    const activateAuthenticatedSession = (
      user: {
        id: string;
        email?: string | null;
        name?: string | null;
        displayName?: string | null;
        username?: string | null;
        image?: string | null;
        avatarUrl?: string | null;
      },
      token: string | null,
      options?: { isNewAccount?: boolean; remember?: boolean },
    ) => {
      const shouldRemember = options?.remember !== false;
      accountToken = token;
      if (!shouldRemember) {
        try { fs.rmSync(accountFile, { force: true }); } catch {}
        try { fs.rmSync(accountPlainFallbackFile, { force: true }); } catch {}
      } else if (accountToken) {
        if (safeStorage.isEncryptionAvailable()) {
          try { fs.writeFileSync(accountFile, safeStorage.encryptString(accountToken), { mode: 0o600 }); } catch {}
        } else {
          try { fs.writeFileSync(accountPlainFallbackFile, accountToken, { mode: 0o600 }); } catch {}
        }
      }
      const activeUser = {
        id: String(user.id),
        email: user.email || "",
        displayName: user.displayName || user.name || user.email?.split("@")[0] || "Moodm",
        username: user.username || user.email?.split("@")[0]?.replace(/[^a-z0-9_]/gi, "").toLowerCase() || "user",
        avatarUrl: user.avatarUrl ?? user.image ?? null,
      };
      activeAccountMeta = { id: activeUser.id, email: activeUser.email };
      setActiveAccountScope({
        userId: activeUser.id,
        email: activeUser.email,
        username: activeUser.username,
        isNewAccount: Boolean(options?.isNewAccount),
      });
      const isOwnerUser = isOwnerUserIdentity(activeUser.email, activeUser.username);
      setPulseAccountScope(isOwnerUser ? "owner" : activeUser.id);
      try {
        recordAccountLogin(savedAccountsFile, activeUser, accountToken, shouldRemember, safeStorage);
      } catch (err) {
        console.warn("[main] recordAccountLogin failed (non-fatal):", err);
      }
      return activeUser;
    };

    const dispatchDeeplinkTarget = async (rawUrl: string) => {
      const target = parseDeeplink(rawUrl);
      if (!target) return;
      if (target.type === "auth") {
        const pkce = pendingPkce;
        pendingPkce = null;
        if (!pkce || Date.now() - pkce.createdAt > 10 * 60_000) {
          mainWindow?.webContents.send("account:oauth-completed", {
            ok: false,
            message: "La sesi?n de inicio con Google expir?. Int?ntalo de nuevo.",
          });
          return;
        }
        try {
          const response = await fetch(accountOrigin + "/v1/auth/exchange", {
            method: "POST",
            headers: { Origin: accountOrigin, "Content-Type": "application/json" },
            body: JSON.stringify({ code: target.code, codeVerifier: pkce.verifier }),
            signal: AbortSignal.timeout(20000),
            redirect: "error",
          });
          const data: any = await response.json().catch(() => null);
          const token = response.headers.get("set-auth-token") || data?.token || null;
          if (!response.ok || !token || !data?.user?.id) {
            mainWindow?.webContents.send("account:oauth-completed", {
              ok: false,
              message: data?.message || "No se pudo completar el inicio de sesi?n con Google.",
            });
            return;
          }
          const activeUser = activateAuthenticatedSession(data.user, token, { remember: true });
          mainWindow?.webContents.send("account:oauth-completed", { ok: true, user: activeUser });
        } catch {
          mainWindow?.webContents.send("account:oauth-completed", {
            ok: false,
            message: "No se pudo conectar con el servidor de cuentas de Moodm.",
          });
        }
        return;
      }
      mainWindow?.webContents.send("deeplink:open", target);
    };

    handleIncomingDeeplink = (rawUrl: string) => {
      if (!mainWindow || mainWindow.isDestroyed()) {
        pendingStartupDeeplink = rawUrl;
        return;
      }
      if (mainWindow.webContents.isLoading()) {
        pendingStartupDeeplink = rawUrl;
        mainWindow.webContents.once("did-finish-load", () => {
          if (pendingStartupDeeplink) {
            const dl = pendingStartupDeeplink;
            pendingStartupDeeplink = undefined;
            void dispatchDeeplinkTarget(dl);
          }
        });
        return;
      }
      void dispatchDeeplinkTarget(rawUrl);
    };

    ipcMain.handle("moodm:account", async (event, input: { action: string; email?: string; password?: string; currentPassword?: string; name?: string; recoveryKey?: string; newPassword?: string; code?: string; confirm?: boolean; query?: string; username?: string; follow?: boolean; remember?: boolean; profile?: any; provider?: string; userId?: string }) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame || !input || !["session", "login", "register", "logout", "recover", "resend-email", "complete-email-reset", "send-verification-email", "verify-email-code", "recovery-key-get", "recovery-key-regenerate", "change-password", "revoke-other-sessions", "oauth-start", "providers", "export-data", "delete-account", "sync", "profile-get", "profile-save", "people-search", "person-get", "person-follow", "accounts-list", "switch-account", "remove-saved-account"].includes(input.action))
        return { ok: false, status: 400, code: "INVALID_INPUT" };
      const action = input.action;
      if (action === "providers") {
        try {
          const response = await fetch(accountOrigin + "/v1/auth/providers", {
            headers: { Origin: accountOrigin },
            signal: AbortSignal.timeout(10000),
            redirect: "error",
          });
          const data: any = await response.json().catch(() => null);
          return { ok: response.ok, status: response.status, providers: Array.isArray(data?.providers) ? data.providers : [], emailResetAvailable: Boolean(data?.emailResetAvailable) };
        } catch {
          return { ok: false, status: 0, code: "SERVER_UNAVAILABLE" };
        }
      }
      if (action === "accounts-list") {
        const list = loadStoredAccounts(savedAccountsFile);
        return {
          ok: true,
          status: 200,
          accounts: list.map(a => ({
            id: a.id,
            email: a.email,
            displayName: a.displayName,
            username: a.username,
            avatarUrl: a.avatarUrl,
            lastActive: a.lastActive,
            hasSavedSession: Boolean(a.encryptedToken),
          })),
        };
      }
      if (action === "switch-account") {
        const targetId = typeof input.userId === "string" ? input.userId.trim() : "";
        const targetEmail = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
        const list = loadStoredAccounts(savedAccountsFile);
        const target = list.find(a => (targetId && a.id === targetId) || (targetEmail && a.email.toLowerCase() === targetEmail));
        if (!target) return { ok: false, status: 404, code: "ACCOUNT_NOT_FOUND" };

        const tokenToUse = decryptStoredAccountToken(target, safeStorage);
        if (tokenToUse) {
          try {
            const check = await fetch(accountOrigin + "/api/auth/get-session", {
              headers: { Origin: accountOrigin, Authorization: `Bearer ${tokenToUse}` },
              signal: AbortSignal.timeout(15000),
              redirect: "error",
            });
            const checkData: any = await check.json().catch(() => null);
            if (check.ok && checkData?.user?.id) {
              const switchedUser = activateAuthenticatedSession(
                { ...target, ...checkData.user },
                tokenToUse,
                { isNewAccount: false, remember: true },
              );
              return { ok: true, status: 200, user: switchedUser };
            }
            revokeStoredAccountToken(savedAccountsFile, { id: target.id, email: target.email });
          } catch {
            const switchedUser = activateAuthenticatedSession(
              target,
              tokenToUse,
              { isNewAccount: false, remember: true },
            );
            return { ok: true, status: 200, user: switchedUser };
          }
        }

        return {
          ok: false,
          status: 401,
          requireCredentials: true,
          account: {
            id: target.id,
            email: target.email,
            displayName: target.displayName,
            username: target.username,
            avatarUrl: target.avatarUrl || null,
          },
        };
      }
      if (action === "remove-saved-account") {
        const targetId = typeof input.userId === "string" ? input.userId.trim() : "";
        removeStoredAccount(savedAccountsFile, targetId);
        return { ok: true, status: 200 };
      }
      if (action === "resend-email") {
        if (typeof input.email !== "string" || !input.email.trim() || input.email.length > 320) return { ok: false, status: 400, code: "INVALID_INPUT" };
        try {
          const response = await fetch(accountOrigin + "/v1/auth/resend-recovery-email", { method: "POST", headers: { Origin: accountOrigin, "Content-Type": "application/json" }, body: JSON.stringify({ email: input.email.trim().toLowerCase() }), signal: AbortSignal.timeout(20000), redirect: "error" });
          const data: any = await response.json().catch(() => null);
          return { ok: response.ok && data?.status !== false, status: response.status, message: data?.message, code: data?.code };
        } catch { return { ok: false, status: 0, code: "SERVER_UNAVAILABLE" }; }
      }
      if (action === "complete-email-reset") {
        if (typeof input.email !== "string" || typeof input.code !== "string" || typeof input.newPassword !== "string" || input.email.length > 320 || input.code.trim().length > 16 || input.newPassword.length < 8 || input.newPassword.length > 128)
          return { ok: false, status: 400, code: "INVALID_INPUT", message: "Verifica tu correo, el c?digo temporal y una contrase?a de al menos 8 caracteres." };
        try {
          const response = await fetch(accountOrigin + "/v1/auth/complete-email-reset", { method: "POST", headers: { Origin: accountOrigin, "Content-Type": "application/json" }, body: JSON.stringify({ email: input.email.trim().toLowerCase(), code: input.code.trim().toUpperCase(), newPassword: input.newPassword }), signal: AbortSignal.timeout(20000), redirect: "error" });
          const data: any = await response.json().catch(() => null);
          return { ok: response.ok && data?.status !== false, status: response.status, message: data?.message, code: data?.code };
        } catch { return { ok: false, status: 0, code: "SERVER_UNAVAILABLE" }; }
      }
      if (action === "send-verification-email") {
        const targetEmail = typeof input.email === "string" ? input.email.trim().toLowerCase() : (activeAccountMeta?.email || "");
        if (!targetEmail || targetEmail.length > 320) {
          return { ok: false, status: 400, code: "INVALID_INPUT", message: "Introduce un correo electrónico válido." };
        }
        try {
          const response = await fetch(accountOrigin + "/v1/auth/send-verification-email", {
            method: "POST",
            headers: {
              Origin: accountOrigin,
              "Content-Type": "application/json",
              ...(accountToken ? { Authorization: `Bearer ${accountToken}` } : {}),
            },
            body: JSON.stringify({ email: targetEmail }),
            signal: AbortSignal.timeout(20000),
            redirect: "error",
          });
          const data: any = await response.json().catch(() => null);
          return {
            ok: response.ok && data?.status !== false,
            status: response.status,
            alreadyVerified: Boolean(data?.alreadyVerified),
            message: data?.message,
            code: data?.code,
          };
        } catch { return { ok: false, status: 0, code: "SERVER_UNAVAILABLE" }; }
      }
      if (action === "verify-email-code") {
        const targetEmail = typeof input.email === "string" ? input.email.trim().toLowerCase() : (activeAccountMeta?.email || "");
        const code = typeof input.code === "string" ? input.code.trim().toUpperCase() : "";
        if (!targetEmail || !code || code.length > 16) {
          return { ok: false, status: 400, code: "INVALID_INPUT", message: "Introduce tu correo y el código de 6 caracteres." };
        }
        try {
          const response = await fetch(accountOrigin + "/v1/auth/verify-email-code", {
            method: "POST",
            headers: {
              Origin: accountOrigin,
              "Content-Type": "application/json",
              ...(accountToken ? { Authorization: `Bearer ${accountToken}` } : {}),
            },
            body: JSON.stringify({ email: targetEmail, code }),
            signal: AbortSignal.timeout(20000),
            redirect: "error",
          });
          const data: any = await response.json().catch(() => null);
          if (response.ok && data?.emailVerified && activeAccountMeta) {
            activeAccountMeta = { ...activeAccountMeta, emailVerified: true };
          }
          return {
            ok: response.ok && data?.status !== false,
            status: response.status,
            emailVerified: Boolean(data?.emailVerified),
            message: data?.message,
            code: data?.code,
          };
        } catch { return { ok: false, status: 0, code: "SERVER_UNAVAILABLE" }; }
      }
      if (action === "recovery-key-get" || action === "recovery-key-regenerate") {
        if (!accountToken) return { ok: false, status: 401, code: "NOT_AUTHENTICATED" };
        const endpoint = action === "recovery-key-regenerate" ? "/v1/auth/recovery-key/regenerate" : "/v1/auth/recovery-key";
        try {
          const response = await fetch(accountOrigin + endpoint, {
            method: action === "recovery-key-regenerate" ? "POST" : "GET",
            headers: { Origin: accountOrigin, Authorization: `Bearer ${accountToken}` },
            signal: AbortSignal.timeout(15000),
            redirect: "error",
          });
          const data: any = await response.json().catch(() => null);
          return { ok: response.ok, status: response.status, configured: Boolean(data?.configured), recoveryKey: data?.recoveryKey || null, message: data?.message };
        } catch { return { ok: false, status: 0, code: "SERVER_UNAVAILABLE" }; }
      }
      if (action === "change-password") {
        if (!accountToken) return { ok: false, status: 401, code: "NOT_AUTHENTICATED" };
        if (typeof input.currentPassword !== "string" || !input.currentPassword || typeof input.newPassword !== "string") {
          return { ok: false, status: 400, code: "INVALID_INPUT", message: "Introduce tu contraseña actual y la nueva contraseña." };
        }
        const pwErr = validateDesktopPassword(input.newPassword, activeAccountMeta?.email);
        if (pwErr) return { ok: false, status: 400, code: "WEAK_PASSWORD", message: pwErr };
        try {
          const response = await fetch(accountOrigin + "/api/auth/change-password", {
            method: "POST",
            headers: { Origin: accountOrigin, Authorization: `Bearer ${accountToken}`, "Content-Type": "application/json" },
            body: JSON.stringify({
              currentPassword: input.currentPassword,
              newPassword: input.newPassword,
              revokeOtherSessions: true,
            }),
            signal: AbortSignal.timeout(20000),
            redirect: "error",
          });
          const data: any = await response.json().catch(() => null);
          const rotatedToken = response.headers.get("set-auth-token") || data?.token;
          if (response.ok && rotatedToken && safeStorage.isEncryptionAvailable()) {
            accountToken = rotatedToken;
            try { fs.writeFileSync(accountFile, safeStorage.encryptString(rotatedToken), { mode: 0o600 }); } catch {}
          }
          return { ok: response.ok, status: response.status, message: data?.message };
        } catch { return { ok: false, status: 0, code: "SERVER_UNAVAILABLE" }; }
      }
      if (action === "revoke-other-sessions") {
        if (!accountToken) return { ok: false, status: 401, code: "NOT_AUTHENTICATED" };
        try {
          const response = await fetch(accountOrigin + "/api/auth/revoke-other-sessions", {
            method: "POST",
            headers: { Origin: accountOrigin, Authorization: `Bearer ${accountToken}`, "Content-Type": "application/json" },
            body: JSON.stringify({}),
            signal: AbortSignal.timeout(15000),
            redirect: "error",
          });
          const data: any = await response.json().catch(() => null);
          return { ok: response.ok, status: response.status, message: data?.message };
        } catch { return { ok: false, status: 0, code: "SERVER_UNAVAILABLE" }; }
      }
      if (action === "export-data") {
        if (!accountToken) return { ok: false, status: 401, code: "NOT_AUTHENTICATED" };
        try {
          const response = await fetch(accountOrigin + "/v1/auth/export", {
            method: "GET",
            headers: { Origin: accountOrigin, Authorization: `Bearer ${accountToken}` },
            signal: AbortSignal.timeout(20000),
            redirect: "error",
          });
          const data: any = await response.json().catch(() => null);
          return { ok: response.ok, status: response.status, data, message: data?.message };
        } catch { return { ok: false, status: 0, code: "SERVER_UNAVAILABLE" }; }
      }
      if (action === "delete-account") {
        if (!accountToken) return { ok: false, status: 401, code: "NOT_AUTHENTICATED" };
        if (input.confirm !== true) return { ok: false, status: 400, code: "CONFIRM_REQUIRED", message: "Confirma la eliminaci?n permanente de tu cuenta." };
        try {
          const response = await fetch(accountOrigin + "/v1/auth/account", {
            method: "DELETE",
            headers: { Origin: accountOrigin, Authorization: `Bearer ${accountToken}`, "Content-Type": "application/json" },
            body: JSON.stringify({ confirm: true }),
            signal: AbortSignal.timeout(20000),
            redirect: "error",
          });
          const data: any = await response.json().catch(() => null);
          if (response.ok && data?.deleted) {
            if (activeAccountMeta?.id) {
              removeStoredAccount(savedAccountsFile, activeAccountMeta.id);
            } else if (activeAccountMeta?.email) {
              revokeStoredAccountToken(savedAccountsFile, activeAccountMeta);
            }
            accountToken = null;
            activeAccountMeta = null;
            setActiveAccountScope(null);
            setPulseAccountScope(null);
            try { fs.rmSync(accountFile, { force: true }); } catch {}
          }
          return { ok: response.ok && Boolean(data?.deleted), status: response.status, deleted: Boolean(data?.deleted), message: data?.message };
        } catch { return { ok: false, status: 0, code: "SERVER_UNAVAILABLE" }; }
      }
      if (action === "oauth-start") {
        if (input.provider && input.provider !== "google") {
          return { ok: false, status: 400, code: "UNSUPPORTED_PROVIDER", message: "Proveedor de autenticaci?n no compatible." };
        }
        try {
          const availability = await fetch(accountOrigin + "/v1/auth/providers", {
            headers: { Origin: accountOrigin }, signal: AbortSignal.timeout(10000), redirect: "error",
          });
          const methods: any = await availability.json().catch(() => null);
          if (!availability.ok || !Array.isArray(methods?.providers) || !methods.providers.includes("google")) {
            return { ok: false, status: 503, code: "GOOGLE_UNAVAILABLE", message: "El acceso con Google aún no está configurado en el servidor." };
          }
          const verifier = crypto.randomBytes(32).toString("base64url");
          const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
          pendingPkce = { verifier, createdAt: Date.now() };

          let redirectUri = "moodm://auth";
          try {
            const loopbackPort = await new Promise<number>((resolvePort, rejectPort) => {
              const server = http.createServer(async (req, res) => {
                try {
                  const reqUrl = new URL(req.url || "/", "http://127.0.0.1");
                  if (reqUrl.pathname !== "/callback") {
                    res.writeHead(404);
                    res.end();
                    return;
                  }
                  const code = (reqUrl.searchParams.get("code") || "").trim();
                  if (!code) {
                    res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
                    res.end("<html><body style='background:#0b0c0e;color:#f4f1ea;font-family:sans-serif;display:grid;place-items:center;height:100vh'><h2>No se recibió código de Google.</h2></body></html>");
                    return;
                  }
                  const pkce = pendingPkce;
                  pendingPkce = null;
                  if (!pkce || Date.now() - pkce.createdAt > 10 * 60_000) {
                    mainWindow?.webContents.send("account:oauth-completed", {
                      ok: false,
                      message: "La sesión de inicio con Google expiró. Inténtalo de nuevo.",
                    });
                    res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
                    res.end("<html><body style='background:#0b0c0e;color:#f4f1ea;font-family:sans-serif;display:grid;place-items:center;height:100vh'><h2>La sesión expiró. Vuelve a intentarlo en Moodm.</h2></body></html>");
                    server.close();
                    return;
                  }

                  const exchangeRes = await fetch(accountOrigin + "/v1/auth/exchange", {
                    method: "POST",
                    headers: { Origin: accountOrigin, "Content-Type": "application/json" },
                    body: JSON.stringify({ code, codeVerifier: pkce.verifier }),
                    signal: AbortSignal.timeout(20000),
                    redirect: "error",
                  });
                  const exchangeData: any = await exchangeRes.json().catch(() => null);
                  const token = exchangeRes.headers.get("set-auth-token") || exchangeData?.token || null;
                  if (!exchangeRes.ok || !token || !exchangeData?.user?.id) {
                    mainWindow?.webContents.send("account:oauth-completed", {
                      ok: false,
                      message: exchangeData?.message || "No se pudo completar el inicio de sesión con Google.",
                    });
                    res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
                    res.end("<html><body style='background:#0b0c0e;color:#f4f1ea;font-family:sans-serif;display:grid;place-items:center;height:100vh'><h2>Error al validar tu cuenta de Google.</h2></body></html>");
                    server.close();
                    return;
                  }

                  const activeUser = activateAuthenticatedSession(exchangeData.user, token, { remember: true });
                  mainWindow?.webContents.send("account:oauth-completed", { ok: true, user: activeUser });
                  if (mainWindow && !mainWindow.isDestroyed()) {
                    if (mainWindow.isMinimized()) mainWindow.restore();
                    mainWindow.focus();
                  }

                  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
                  res.end("<!doctype html><html lang='es'><body style='margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0c0e;color:#f4f1ea;font-family:system-ui,sans-serif;text-align:center'><div><h2>Listo, iniciaste sesión con Google en Moodm</h2><p style='opacity:.72'>Ya puedes cerrar esta pestaña y volver a la aplicación.</p><script>setTimeout(()=>window.close(),1200)</script></div></body></html>");
                  server.close();
                } catch {
                  res.writeHead(500);
                  res.end();
                  server.close();
                }
              });

              server.on("error", rejectPort);
              server.listen(0, "127.0.0.1", () => {
                const addr = server.address();
                if (addr && typeof addr === "object") {
                  setTimeout(() => { try { server.close(); } catch {} }, 180_000);
                  resolvePort(addr.port);
                } else {
                  rejectPort(new Error("NO_PORT"));
                }
              });
            });
            redirectUri = `http://127.0.0.1:${loopbackPort}/callback`;
          } catch {
            redirectUri = "moodm://auth";
          }

          const authUrl = `${accountOrigin}/v1/auth/oauth/google/start?challenge=${encodeURIComponent(challenge)}&redirect_uri=${encodeURIComponent(redirectUri)}`;
          await shell.openExternal(authUrl);
          return { ok: true, status: 200, url: authUrl };
        } catch {
          pendingPkce = null;
          return { ok: false, status: 0, code: "SERVER_UNAVAILABLE" };
        }
      }
      if (action === "profile-get") {
        if (!accountToken) return { ok: false, status: 401, code: "NOT_AUTHENTICATED" };
        try {
          const response = await fetch(accountOrigin + "/v1/social/me", { headers: { Origin: accountOrigin, Authorization: `Bearer ${accountToken}` }, signal: AbortSignal.timeout(15000) });
          const data: any = await response.json().catch(() => null);
          return { ok: response.ok, status: response.status, profile: data };
        } catch { return { ok: false, status: 0, code: "SERVER_UNAVAILABLE" }; }
      }
      if (action === "profile-save") {
        if (!accountToken || !input.profile) return { ok: false, status: 401, code: "NOT_AUTHENTICATED" };
        try {
          const response = await fetch(accountOrigin + "/v1/social/me", { method: "PUT", headers: { Origin: accountOrigin, Authorization: `Bearer ${accountToken}`, "Content-Type": "application/json" }, body: JSON.stringify(input.profile), signal: AbortSignal.timeout(15000) });
          const data: any = await response.json().catch(() => null);
          return { ok: response.ok, status: response.status, profile: data, message: data?.message };
        } catch { return { ok: false, status: 0, code: "SERVER_UNAVAILABLE" }; }
      }
      if (action === "people-search") {
        const q = encodeURIComponent((input.query || "ul").trim());
        try {
          const response = await fetch(accountOrigin + `/v1/social/people?q=${q}`, { headers: { Origin: accountOrigin, ...(accountToken ? { Authorization: `Bearer ${accountToken}` } : {}) }, signal: AbortSignal.timeout(15000) });
          const data: any = await response.json().catch(() => []);
          return { ok: response.ok, status: response.status, people: Array.isArray(data) ? data : [] };
        } catch { return { ok: false, status: 0, people: [] }; }
      }
      if (action === "person-get") {
        const u = encodeURIComponent((input.username || "").trim());
        if (!u) return { ok: false, status: 400 };
        try {
          const response = await fetch(accountOrigin + `/v1/social/users/${u}`, { headers: { Origin: accountOrigin, ...(accountToken ? { Authorization: `Bearer ${accountToken}` } : {}) }, signal: AbortSignal.timeout(15000) });
          const data: any = await response.json().catch(() => null);
          return { ok: response.ok, status: response.status, profile: data };
        } catch { return { ok: false, status: 0 }; }
      }
      if (action === "person-follow") {
        const u = encodeURIComponent((input.username || "").trim());
        if (!accountToken || !u) return { ok: false, status: 401 };
        try {
          const response = await fetch(accountOrigin + `/v1/social/users/${u}/follow`, { method: input.follow === false ? "DELETE" : "POST", headers: { Origin: accountOrigin, Authorization: `Bearer ${accountToken}` }, signal: AbortSignal.timeout(15000) });
          const data: any = await response.json().catch(() => null);
          return { ok: response.ok, status: response.status, following: data?.following };
        } catch { return { ok: false, status: 0 }; }
      }
      if (action === "recover") {
        if (typeof input.email !== "string" || typeof input.recoveryKey !== "string" || typeof input.newPassword !== "string" || input.email.length > 320 || input.recoveryKey.length > 64 || input.newPassword.length > 128 || input.newPassword.length < 8)
          return { ok: false, status: 400, code: "INVALID_INPUT", message: "La nueva contraseña debe tener al menos 8 caracteres." };
        const cleanEmail = input.email.trim().toLowerCase();
        const cleanKey = input.recoveryKey.trim().toUpperCase();
        const normalizedMeshKey = cleanKey.replace(/[\s-]+/g, "").replace(/^MESH/, "");
        const isMeshCode = cleanKey.startsWith("MESH-") || (/^[A-HJ-NP-Z2-9]{20}$/.test(normalizedMeshKey));
        try {
          if (isMeshCode) {
            const response = await fetch(accountOrigin + "/v1/mesh/recovery/redeem", {
              method: "POST",
              headers: {
                Origin: accountOrigin,
                "Content-Type": "application/json",
                "User-Agent": `MoodmDesktop/${app.getVersion()} (${process.platform}; ${os.hostname()})`,
              },
              body: JSON.stringify({
                email: cleanEmail,
                recoveryCode: cleanKey,
                newPassword: input.newPassword,
              }),
              signal: AbortSignal.timeout(20000),
              redirect: "error",
            });
            const data: any = await response.json().catch(() => null);
            if (!response.ok || data?.status === false) {
              return {
                ok: false,
                status: response.status,
                code: data?.code || (response.status === 401 ? "INVALID_RECOVERY_KEY" : undefined),
                message: data?.message || "Código de recuperación MESH inválido o ya utilizado.",
              };
            }
            const issuedToken = response.headers.get("set-auth-token") || data?.token || null;
            let recoveredUser: any = null;
            if (issuedToken) {
              const check = await fetch(accountOrigin + "/api/auth/get-session", {
                headers: { Origin: accountOrigin, Authorization: `Bearer ${issuedToken}` },
                signal: AbortSignal.timeout(15000),
                redirect: "error",
              });
              const sessData: any = await check.json().catch(() => null);
              if (check.ok && sessData?.user?.id) {
                recoveredUser = activateAuthenticatedSession(sessData.user, issuedToken, { remember: true });
              }
            }
            return {
              ok: true,
              status: 200,
              recoveredWithMesh: true,
              remainingRecoveryCodes: data?.remainingRecoveryCodes ?? null,
              user: recoveredUser,
              message: data?.message || "Cuenta recuperada con código MESH de 100 bits.",
            };
          }

          const response = await fetch(accountOrigin + "/v1/auth/recover-with-key", { method: "POST", headers: { Origin: accountOrigin, "Content-Type": "application/json" }, body: JSON.stringify({ email: cleanEmail, recoveryKey: cleanKey, newPassword: input.newPassword }), signal: AbortSignal.timeout(20000), redirect: "error" });
          const data: any = await response.json().catch(() => null);
          return { ok: response.ok && data?.status !== false, status: response.status, code: response.ok ? undefined : (response.status === 401 ? "INVALID_RECOVERY_KEY" : undefined), message: data?.message, rotatedRecoveryKey: data?.rotatedRecoveryKey || null };
        } catch { return { ok: false, status: 0, code: "SERVER_UNAVAILABLE" }; }
      }
      if (action === "sync") {
        if (!accountToken) return { ok: false, status: 401, code: "NOT_AUTHENTICATED" };
        try {
          const response = await fetch(accountOrigin + "/v1/social/me", { headers: { Origin: accountOrigin, Authorization: `Bearer ${accountToken}` }, signal: AbortSignal.timeout(20000), redirect: "error" });
          return { ok: response.ok, status: response.status, synced: response.ok };
        } catch { return { ok: false, status: 0, code: "SERVER_UNAVAILABLE" }; }
      }
      if ((action === "login" || action === "register") && (typeof input.email !== "string" || typeof input.password !== "string" || input.email.length > 320 || input.password.length > 1024 || !input.password || (action === "register" && (typeof input.name !== "string" || !input.name.trim() || input.name.length > 200))))
        return { ok: false, status: 400, code: "INVALID_INPUT" };
      if (action === "register") {
        const pwErr = validateDesktopPassword(input.password, input.email);
        if (pwErr) return { ok: false, status: 400, code: "WEAK_PASSWORD", message: pwErr };
      }
      if ((action === "session" || action === "logout") && !accountToken) return { ok: true, status: 200, user: null };
      const logoutToken = action === "logout" ? accountToken : null;
      if (action === "logout") {
        if (activeAccountMeta) {
          revokeStoredAccountToken(savedAccountsFile, activeAccountMeta);
        }
        accountToken = null;
        activeAccountMeta = null;
        setActiveAccountScope(null);
        setPulseAccountScope(null);
        try { fs.rmSync(accountFile, { force: true }); } catch {}
      }
      try {
        const apiPath = action === "login" ? "/api/auth/sign-in/email" : action === "register" ? "/api/auth/sign-up/email" : action === "logout" ? "/api/auth/sign-out" : "/api/auth/get-session";
        const body = action === "login" ? { email: input.email!.trim().toLowerCase(), password: input.password } : action === "register" ? { email: input.email!.trim().toLowerCase(), password: input.password, name: input.name!.trim() } : action === "logout" ? {} : undefined;
        const desktopPlatform = process.platform === "darwin" ? "macos" : process.platform === "linux" ? "linux" : "windows";
        const desktopLabel = `Moodm Desktop (${os.hostname()})`.slice(0, 64);
        const desktopUa = `MoodmDesktop/${app.getVersion()} (${desktopPlatform}; ${os.hostname()})`;
        const response = await fetch(accountOrigin + apiPath, {
          method: body ? "POST" : "GET",
          headers: {
            Origin: accountOrigin,
            "User-Agent": desktopUa,
            ...(action === "login"
              ? {
                  "X-Mesh-Client-Platform": desktopPlatform,
                  "X-Mesh-Device-Label": desktopLabel,
                }
              : {}),
            ...(body ? { "Content-Type": "application/json" } : {}),
            ...((action === "session" && accountToken) || logoutToken ? { Authorization: `Bearer ${logoutToken || accountToken}` } : {}),
          },
          body: body ? JSON.stringify(body) : undefined,
          signal: AbortSignal.timeout(20000),
          redirect: "error",
        });
        const data: any = await response.json().catch(() => null);
        if (!response.ok) {
          if (action === "session" && response.status === 401) {
            accountToken = null;
            try { fs.rmSync(accountFile, { force: true }); } catch {}
            return { ok: true, status: 200, user: null };
          }
          return { ok: false, status: response.status, code: response.status === 401 ? "INVALID_CREDENTIALS" : data?.code === "USER_ALREADY_EXISTS" || data?.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL" ? "EMAIL_ALREADY_USED" : undefined };
        }
        if (response.status === 202 && data?.challengeId) {
          return {
            ok: false,
            status: 202,
            code: "MESH_APPROVAL_REQUIRED",
            message: `Confirma este acceso en tu dispositivo MESH con el código ${data.matchCode || ""}.`,
            challenge: {
              challengeId: String(data.challengeId),
              matchCode: String(data.matchCode || ""),
              pollingToken: String(data.pollingToken || ""),
              expiresAt: String(data.expiresAt || new Date(Date.now() + 180_000).toISOString()),
            },
          };
        }
        if (action === "logout") { accountToken = null; try { fs.rmSync(accountFile, { force: true }); } catch {} return { ok: true, status: 200, user: null }; }
        if (action === "login" || action === "register") {
          accountToken = response.headers.get("set-auth-token") || data?.token || null;
          if (!accountToken) return { ok: false, status: 502 };
        }
        let user = data?.user;
        if ((action === "login" || action === "register") && !user) {
          const check = await fetch(accountOrigin + "/api/auth/get-session", { headers: { Origin: accountOrigin, Authorization: `Bearer ${accountToken}` }, signal: AbortSignal.timeout(20000), redirect: "error" });
          user = (await check.json().catch(() => null))?.user;
          if (!check.ok) user = null;
        }
        if (!user?.id) {
          if (action === "session") {
            accountToken = null;
            try { fs.rmSync(accountFile, { force: true }); } catch {}
            return { ok: true, status: 200, user: null };
          }
          accountToken = null;
          try { fs.rmSync(accountFile, { force: true }); } catch {}
          return { ok: false, status: 401, code: "NOT_AUTHENTICATED" };
        }
        const activeUser = activateAuthenticatedSession(user, accountToken, {
          isNewAccount: action === "register",
          remember: input.remember,
        });
        if (action === "login" && accountToken && !getStoredMeshDevice(meshDevicesFile, activeUser.id)) {
          void enrollDesktopAsTrustedDevice({
            accountOrigin,
            accountToken,
            filePath: meshDevicesFile,
            safeStorage,
            userId: activeUser.id,
            email: activeUser.email,
            password: input.password,
          }).catch(() => {});
        }
        return { ok: true, status: 200, user: activeUser };
      } catch {
        if (action === "session" && accountToken) {
          const list = loadStoredAccounts(savedAccountsFile);
          const cached = list[0];
          if (cached) {
            const switchedUser = activateAuthenticatedSession(
              cached,
              accountToken,
              { isNewAccount: false, remember: true },
            );
            return { ok: true, status: 200, user: switchedUser };
          }
        }
        return { ok: false, status: 0, code: "SERVER_UNAVAILABLE" };
      }
    });

    const historyMigration = new HistoryMigrationService(
      path.join(process.env.LOCALAPPDATA || path.join(app.getPath("appData"), "..", "Local"), "Moodm", "WindowsMvp", "moodm.db"),
      path.join(app.getPath("userData"), "history", "moodm-history.db"),
      path.join(app.getPath("userData"), "migration-backup"),
    );
    ipcMain.handle("moodm:history", async (event, action: string) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame) throw new Error("Acceso no permitido");
      if (action === "inspect") return historyMigration.detectLegacyDatabase() ? historyMigration.inspectLegacyDatabase() : null;
      if (action === "import") return historyMigration.migrate();
      if (action === "summary") return historyMigration.summary();
      throw new Error("Operación no permitida");
    });

    ipcMain.handle("moodm:agent", (event, command: string, options?: { revision?: string }) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame || typeof command !== "string") throw new Error("Acceso no permitido");
      const safeOptions = options && typeof options === "object" && typeof options.revision === "string"
        ? { revision: options.revision }
        : undefined;
      return moodmAgent(command, safeOptions);
    });
    ipcMain.handle("moodm:pronunciation",async(event,text:string)=>{
      if(!mainWindow || event.sender.id!==mainWindow.webContents.id || event.senderFrame!==mainWindow.webContents.mainFrame)throw new Error("Acceso no permitido");
      try{return {parts:await pronunciation(text)};}catch{return {error:"No se pudo consultar la pronunciación. Comprueba la conexión."};}
    });
    const googleTranslateFallbackCache = new Map<string, string>();
    ipcMain.handle("moodm:translate", async (event, text: string, source: string, target: string) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame) throw new Error("Acceso no permitido");
      const clean = typeof text === "string" ? text.trim() : "";
      if (!clean) return { text: "" };
      if (source === target) return { text: clean };
      try {
        return { text: await translateLyric(clean, source, target) };
      } catch (primaryError) {
        const gKey = `${source}\u001f${target}\u001f${clean.toLowerCase()}`;
        const gHit = googleTranslateFallbackCache.get(gKey);
        if (gHit) return { text: gHit };
        try {
          const gUrl = new URL("https://translate.googleapis.com/translate_a/single");
          gUrl.searchParams.set("client", "gtx");
          gUrl.searchParams.set("sl", source === "auto" ? "auto" : source);
          gUrl.searchParams.set("tl", target);
          gUrl.searchParams.set("dt", "t");
          gUrl.searchParams.set("q", clean);
          const gRes = await fetch(gUrl, { signal: AbortSignal.timeout(7000) });
          if (gRes.ok) {
            const gData: any = await gRes.json().catch(() => null);
            if (Array.isArray(gData?.[0])) {
              const translated = gData[0]
                .map((seg: any) => (Array.isArray(seg) && typeof seg[0] === "string" ? seg[0] : ""))
                .join("")
                .trim();
              if (translated) {
                if (googleTranslateFallbackCache.size > 4000) googleTranslateFallbackCache.clear();
                googleTranslateFallbackCache.set(gKey, translated);
                return { text: translated };
              }
            }
          }
        } catch {}
        return { error: primaryError instanceof Error ? primaryError.message : "No se pudo conectar con el servicio de traducción." };
      }
    });
    ipcMain.handle("moodm:lyrics", (event, title: string, artist: string, duration: number, options?: { force?: boolean }) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame || typeof title !== "string" || typeof artist !== "string" || typeof duration !== "number") throw new Error("Acceso no permitido");
      return moodmLyrics(title, artist, duration, options?.force === true ? { force: true } : undefined);
    });
    ipcMain.handle("spotify:status", (event) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame) throw new Error("Acceso no permitido");
      return getSpotifyStatus();
    });
    ipcMain.handle("spotify:connect", (event, clientId: string) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame) throw new Error("Acceso no permitido");
      return connectSpotify(clientId);
    });
    ipcMain.handle("spotify:disconnect", (event) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame) throw new Error("Acceso no permitido");
      return disconnectSpotify();
    });
    ipcMain.handle("spotify:playlists", (event) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame) throw new Error("Acceso no permitido");
      return getSpotifyPlaylists();
    });
    ipcMain.handle("spotify:playlist-tracks", (event, playlistId: string) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame) throw new Error("Acceso no permitido");
      return getSpotifyPlaylistTracks(playlistId);
    });
    ipcMain.handle("spotify:library", (event) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame) throw new Error("Acceso no permitido");
      return getSpotifyLibraryBundle();
    });
    ipcMain.handle("spotify:import-public", (event, rawUrl: string) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame) throw new Error("Acceso no permitido");
      return importPublicSpotifyPlaylist(rawUrl);
    });
    ipcMain.handle("service-login:status", (event) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame) throw new Error("Acceso no permitido");
      return getOfficialServicesStatus();
    });
    ipcMain.handle("service-login:open", (event, appId: string) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame) throw new Error("Acceso no permitido");
      return openOfficialServiceLogin(mainWindow, appId);
    });
    ipcMain.handle("service-login:logout", (event, appId: string) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame) throw new Error("Acceso no permitido");
      return logoutOfficialService(appId);
    });
    ipcMain.handle("service-login:sync-playlists", (event, appId: string) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame) throw new Error("Acceso no permitido");
      return syncOfficialServicePlaylists(appId);
    });
    registerLyricsAsrIpc(() => mainWindow);
    const imageProxyCache = new Map<string, string>();
    const ALLOWED_IMAGE_PROXY_HOSTS = new Set([
      "is1-ssl.mzstatic.com",
      "is2-ssl.mzstatic.com",
      "is3-ssl.mzstatic.com",
      "is4-ssl.mzstatic.com",
      "is5-ssl.mzstatic.com",
      "i.scdn.co",
      "lh3.googleusercontent.com",
      "images.unsplash.com",
      "i.ytimg.com",
    ]);
    const ALLOWED_IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);
    ipcMain.handle("moodm:image-proxy", async (event, rawUrl: string) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame || typeof rawUrl !== "string") return null;
      const hit = imageProxyCache.get(rawUrl);
      if (hit) return hit;
      try {
        const parsed = new URL(rawUrl);
        if (parsed.protocol !== "https:") return null;
        const hostOk =
          ALLOWED_IMAGE_PROXY_HOSTS.has(parsed.hostname) ||
          parsed.hostname.endsWith(".mzstatic.com") ||
          parsed.hostname.endsWith(".supabase.co");
        if (!hostOk) return null;
        const upstream = await fetch(parsed.toString(), {
          method: "GET",
          signal: AbortSignal.timeout(8000),
          redirect: "follow",
          headers: { Accept: "image/avif,image/webp,image/png,image/jpeg,*/*" },
        });
        if (!upstream.ok) return null;
        const contentType = (upstream.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
        if (!ALLOWED_IMAGE_MIMES.has(contentType)) return null;
        const maxBytes = 5 * 1024 * 1024;
        const len = Number(upstream.headers.get("content-length") || 0);
        if (len > maxBytes) return null;
        const buf = Buffer.from(await upstream.arrayBuffer());
        if (buf.byteLength > maxBytes) return null;
        const dataUrl = `data:${contentType};base64,${buf.toString("base64")}`;
        if (imageProxyCache.size >= 64) {
          const first = imageProxyCache.keys().next().value;
          if (first) imageProxyCache.delete(first);
        }
        imageProxyCache.set(rawUrl, dataUrl);
        return dataUrl;
      } catch {
        return null;
      }
    });
    ipcMain.handle("moodm:artwork", (event, filename: string) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame || typeof filename !== "string") return null;
      return moodmArtwork(filename);
    });
    ipcMain.handle("moodm:mesh", async (event, input: {
      action:
        | "status"
        | "pollChallenges"
        | "startLoginChallenge"
        | "pollLoginChallenge"
        | "enroll"
        | "resolveChallenge"
        | "getOverview"
        | "generateRecoveryCodes"
        | "revokeDevice"
        | "revokeSession"
        | "revokeOtherSessions";
      email?: string;
      password?: string;
      challengeId?: string;
      challengeNonce?: string;
      pollingToken?: string;
      decision?: "approve" | "deny";
      matchCode?: string;
      deviceId?: string;
      sessionId?: string;
    }) => {
      if (!isTrustedMainSender(event) || !input) {
        return { ok: false, status: 400, code: "INVALID_INPUT" };
      }

      const runStepUpIfProvided = async (password?: string) => {
        if (!password || !accountToken) return { ok: true };
        const stepRes = await fetch(`${accountOrigin}/v1/mesh/step-up/password`, {
          method: "POST",
          headers: {
            Origin: accountOrigin,
            Authorization: `Bearer ${accountToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ password }),
          signal: AbortSignal.timeout(10000),
          redirect: "error",
        });
        const stepData: any = await stepRes.json().catch(() => null);
        if (!stepRes.ok) {
          return {
            ok: false,
            status: stepRes.status,
            code: stepData?.code || "STEP_UP_FAILED",
            message: stepData?.message || "Contraseña incorrecta.",
          };
        }
        return { ok: true };
      };

      // Pre-auth passwordless MESH login start (user enters email, gets 6-digit code to confirm on trusted device)
      if (input.action === "startLoginChallenge") {
        const cleanEmail = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
        if (!cleanEmail || cleanEmail.length > 320) {
          return { ok: false, status: 400, code: "INVALID_EMAIL", message: "Introduce un correo válido." };
        }
        try {
          const desktopPlatform = process.platform === "darwin" ? "macos" : process.platform === "linux" ? "linux" : "windows";
          const desktopLabel = `Moodm Desktop (${os.hostname()})`.slice(0, 64);
          const res = await fetch(`${accountOrigin}/v1/mesh/login/start`, {
            method: "POST",
            headers: {
              Origin: accountOrigin,
              "Content-Type": "application/json",
              "User-Agent": `MoodmDesktop/${app.getVersion()} (${desktopPlatform}; ${os.hostname()})`,
            },
            body: JSON.stringify({
              email: cleanEmail,
              platform: desktopPlatform,
              deviceLabel: desktopLabel,
            }),
            signal: AbortSignal.timeout(15000),
            redirect: "error",
          });
          const data: any = await res.json().catch(() => null);
          if (!res.ok || !data?.challengeId) {
            return {
              ok: false,
              status: res.status,
              code: data?.code || "MESH_LOGIN_FAILED",
              message: data?.message || "No se pudo iniciar la solicitud de acceso MESH.",
            };
          }
          return {
            ok: true,
            status: 200,
            trustedDevices: Number(data.trustedDevices || 1),
            challenge: {
              challengeId: String(data.challengeId),
              matchCode: String(data.matchCode || ""),
              pollingToken: String(data.pollingToken || ""),
              expiresAt: String(data.expiresAt || new Date(Date.now() + 180_000).toISOString()),
            },
          };
        } catch (err) {
          return {
            ok: false,
            status: 0,
            code: "SERVER_UNAVAILABLE",
            message: err instanceof Error ? `No se pudo conectar con MESH (${err.message})` : "No se pudo conectar con el servidor MESH.",
          };
        }
      }

      // Pre-auth login polling (user is waiting for approval on trusted MESH device)
      if (input.action === "pollLoginChallenge") {
        if (!input.challengeId || !input.pollingToken) {
          return { ok: false, status: 400, code: "INVALID_INPUT" };
        }
        try {
          const res = await fetch(`${accountOrigin}/v1/mesh/challenges/${encodeURIComponent(input.challengeId)}/poll`, {
            method: "POST",
            headers: {
              Origin: accountOrigin,
              "Content-Type": "application/json",
              "User-Agent": `MoodmDesktop/${app.getVersion()} (${process.platform}; ${os.hostname()})`,
            },
            body: JSON.stringify({ pollingToken: input.pollingToken }),
            signal: AbortSignal.timeout(10000),
            redirect: "error",
          });
          const data: any = await res.json().catch(() => null);
          if (!res.ok) {
            return { ok: false, status: res.status, code: data?.code, message: data?.message };
          }
          if (data?.challengeStatus === "approved" && data?.token) {
            const issuedToken = String(data.token);
            const check = await fetch(`${accountOrigin}/api/auth/get-session`, {
              headers: { Origin: accountOrigin, Authorization: `Bearer ${issuedToken}` },
              signal: AbortSignal.timeout(15000),
              redirect: "error",
            });
            const sessData: any = await check.json().catch(() => null);
            if (check.ok && sessData?.user?.id) {
              const activeUser = activateAuthenticatedSession(sessData.user, issuedToken, { remember: true });
              return { ok: true, status: 200, challengeStatus: "approved", user: activeUser };
            }
          }
          return { ok: true, status: 200, challengeStatus: data?.challengeStatus || "pending" };
        } catch {
          return { ok: false, status: 0, code: "SERVER_UNAVAILABLE" };
        }
      }

      const userId = activeAccountMeta?.id || "";
      const email = activeAccountMeta?.email || "";
      if (!userId || !email) {
        return { ok: false, status: 401, code: "NOT_AUTHENTICATED", enrolled: false, challenges: [] };
      }

      if (input.action === "status") {
        const stored = getStoredMeshDevice(meshDevicesFile, userId);
        return {
          ok: true,
          status: 200,
          enrolled: Boolean(stored),
          deviceId: stored?.deviceId || null,
          deviceName: stored?.displayName || null,
        };
      }

      if (input.action === "getOverview") {
        if (!accountToken) {
          return { ok: false, status: 401, code: "NOT_AUTHENTICATED" };
        }
        const stored = getStoredMeshDevice(meshDevicesFile, userId);
        const authHeaders = { Origin: accountOrigin, Authorization: `Bearer ${accountToken}` };
        const isLocal = accountOrigin.includes("127.0.0.1") || accountOrigin.includes("localhost");
        const portalUrl = isLocal ? "http://localhost:3001" : "https://mesh.moodm.app";
        try {
          const [stRes, devRes, sessRes, recRes] = await Promise.all([
            fetch(`${accountOrigin}/v1/mesh/status`, { headers: authHeaders, signal: AbortSignal.timeout(10000) }),
            fetch(`${accountOrigin}/v1/mesh/devices`, { headers: authHeaders, signal: AbortSignal.timeout(10000) }),
            fetch(`${accountOrigin}/v1/mesh/sessions`, { headers: authHeaders, signal: AbortSignal.timeout(10000) }),
            fetch(`${accountOrigin}/v1/mesh/recovery/codes/status`, { headers: authHeaders, signal: AbortSignal.timeout(10000) }),
          ]);
          const [stData, devData, sessData, recData]: any[] = await Promise.all([
            stRes.json().catch(() => null),
            devRes.json().catch(() => null),
            sessRes.json().catch(() => null),
            recRes.json().catch(() => null),
          ]);
          if (!stRes.ok) {
            return { ok: false, status: stRes.status, code: stData?.code, message: stData?.message, portalUrl };
          }
          const activeDevices = Array.isArray(devData?.devices) ? devData.devices : [];
          const locallyActive = Boolean(
            stored && activeDevices.some((d: any) => d.id === stored.deviceId && !d.revokedAt),
          );
          return {
            ok: true,
            status: 200,
            enrolled: locallyActive,
            localDeviceId: locallyActive ? stored?.deviceId || null : null,
            localDeviceName: stored?.displayName || null,
            portalUrl,
            meshStatus: stData,
            devices: activeDevices,
            passkeys: Array.isArray(devData?.passkeys) ? devData.passkeys : [],
            sessions: Array.isArray(sessData?.sessions) ? sessData.sessions : [],
            recoveryStatus: recData?.status ? recData : null,
          };
        } catch {
          return { ok: false, status: 0, code: "SERVER_UNAVAILABLE", portalUrl };
        }
      }

      if (input.action === "generateRecoveryCodes") {
        if (!accountToken) return { ok: false, status: 401, code: "NOT_AUTHENTICATED" };
        const step = await runStepUpIfProvided(input.password);
        if (!step.ok) return step;
        try {
          const res = await fetch(`${accountOrigin}/v1/mesh/recovery/codes/generate`, {
            method: "POST",
            headers: { Origin: accountOrigin, Authorization: `Bearer ${accountToken}`, "Content-Type": "application/json" },
            body: JSON.stringify({}),
            signal: AbortSignal.timeout(10000),
            redirect: "error",
          });
          const data: any = await res.json().catch(() => null);
          if (!res.ok) return { ok: false, status: res.status, code: data?.code, message: data?.message };
          return { ok: true, status: 200, recoveryCodes: data?.recoveryCodes || [], entropyBitsPerCode: data?.entropyBitsPerCode || 100 };
        } catch {
          return { ok: false, status: 0, code: "SERVER_UNAVAILABLE" };
        }
      }

      if (input.action === "revokeDevice") {
        if (!accountToken || !input.deviceId) return { ok: false, status: 400, code: "INVALID_INPUT" };
        const step = await runStepUpIfProvided(input.password);
        if (!step.ok) return step;
        try {
          const res = await fetch(`${accountOrigin}/v1/mesh/devices/${encodeURIComponent(input.deviceId)}/revoke`, {
            method: "POST",
            headers: { Origin: accountOrigin, Authorization: `Bearer ${accountToken}`, "Content-Type": "application/json" },
            body: JSON.stringify({}),
            signal: AbortSignal.timeout(10000),
            redirect: "error",
          });
          const data: any = await res.json().catch(() => null);
          if (!res.ok) return { ok: false, status: res.status, code: data?.code, message: data?.message };
          return { ok: true, status: 200 };
        } catch {
          return { ok: false, status: 0, code: "SERVER_UNAVAILABLE" };
        }
      }

      if (input.action === "revokeSession") {
        if (!accountToken || !input.sessionId) return { ok: false, status: 400, code: "INVALID_INPUT" };
        const step = await runStepUpIfProvided(input.password);
        if (!step.ok) return step;
        try {
          const res = await fetch(`${accountOrigin}/v1/mesh/sessions/${encodeURIComponent(input.sessionId)}/revoke`, {
            method: "POST",
            headers: { Origin: accountOrigin, Authorization: `Bearer ${accountToken}`, "Content-Type": "application/json" },
            body: JSON.stringify({}),
            signal: AbortSignal.timeout(10000),
            redirect: "error",
          });
          const data: any = await res.json().catch(() => null);
          if (!res.ok) return { ok: false, status: res.status, code: data?.code, message: data?.message };
          return { ok: true, status: 200 };
        } catch {
          return { ok: false, status: 0, code: "SERVER_UNAVAILABLE" };
        }
      }

      if (input.action === "revokeOtherSessions") {
        if (!accountToken) return { ok: false, status: 401, code: "NOT_AUTHENTICATED" };
        const step = await runStepUpIfProvided(input.password);
        if (!step.ok) return step;
        try {
          const res = await fetch(`${accountOrigin}/v1/mesh/sessions/revoke-others`, {
            method: "POST",
            headers: { Origin: accountOrigin, Authorization: `Bearer ${accountToken}`, "Content-Type": "application/json" },
            body: JSON.stringify({}),
            signal: AbortSignal.timeout(10000),
            redirect: "error",
          });
          const data: any = await res.json().catch(() => null);
          if (!res.ok) return { ok: false, status: res.status, code: data?.code, message: data?.message };
          return { ok: true, status: 200 };
        } catch {
          return { ok: false, status: 0, code: "SERVER_UNAVAILABLE" };
        }
      }

      if (input.action === "pollChallenges") {
        return fetchPendingChallengesForDesktop({
          accountOrigin,
          accountToken,
          filePath: meshDevicesFile,
          safeStorage,
          userId,
          email,
        });
      }

      if (input.action === "enroll") {
        if (!accountToken) {
          return { ok: false, status: 401, code: "NOT_AUTHENTICATED", message: "Inicia sesión en Moodm primero." };
        }
        return enrollDesktopAsTrustedDevice({
          accountOrigin,
          accountToken,
          filePath: meshDevicesFile,
          safeStorage,
          userId,
          email,
          password: input.password,
        });
      }

      if (input.action === "resolveChallenge") {
        if (!input.challengeId || !input.challengeNonce || (input.decision !== "approve" && input.decision !== "deny")) {
          return { ok: false, status: 400, code: "INVALID_INPUT", message: "Datos de solicitud incompletos." };
        }
        return resolveDesktopMeshChallenge({
          accountOrigin,
          filePath: meshDevicesFile,
          safeStorage,
          userId,
          challengeId: input.challengeId,
          challengeNonce: input.challengeNonce,
          decision: input.decision,
          matchCode: input.matchCode,
        });
      }

      return { ok: false, status: 400, code: "UNKNOWN_ACTION" };
    });

    ipcMain.handle("moodm:cache-size", async (event) => {
      if (!isTrustedMainSender(event)) return { ok: false, bytes: 0 };
      try {
        const bytes = await session.defaultSession.getCacheSize();
        return { ok: true, bytes };
      } catch {
        return { ok: false, bytes: 0 };
      }
    });

    ipcMain.handle("moodm:clear-cache", async (event) => {
      if (!isTrustedMainSender(event)) return { ok: false, clearedBytes: 0 };
      try {
        const beforeBytes = await session.defaultSession.getCacheSize().catch(() => 0);
        await session.defaultSession.clearCache();
        await session.defaultSession.clearCodeCaches({}).catch(() => {});
        await session.defaultSession
          .clearStorageData({ storages: ["cachestorage", "shadercache", "serviceworkers"] })
          .catch(() => {});
        cleanupAllTemp();
        return {
          ok: true,
          clearedBytes: beforeBytes,
          message: "Caché de la aplicación borrado correctamente (tu sesión y biblioteca se conservaron).",
        };
      } catch {
        return {
          ok: false,
          clearedBytes: 0,
          message: "No se pudo borrar el caché en este momento.",
        };
      }
    });

    ipcMain.handle("moodm:external-track-info", async (event, title: string, artist: string) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame || typeof title !== "string" || typeof artist !== "string") return null;
      return fetchLastFmTrackInfo(title, artist);
    });
    ipcMain.handle("moodm:external-acoustid", async (event, fingerprint: string, durationSec: number) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame || typeof fingerprint !== "string" || typeof durationSec !== "number") return null;
      return lookupAcoustId(fingerprint, durationSec);
    });
    ipcMain.handle("moodm:external-apis-status", (event) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame) return null;
      return {
        metadataProxy: true,
        origin: accountOrigin,
        providersUrl: `${accountOrigin}/v1/auth/providers`,
      };
    });
    registerVaultIpc(mainWindow);
    cleanupAllTemp();

    ipcMain.handle("moodm:undertone-get", (event, trackKey: string) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame) {
        return { analysis: null, overrides: null };
      }
      return undertoneGetAnalysis(String(trackKey || ""));
    });

    ipcMain.handle("moodm:undertone-save", (event, input: {
      trackKey: string;
      title: string;
      artist: string;
      album?: string;
      durationSec?: number;
      bpm?: number;
      keyLabel?: string;
      energyPct?: number;
      analysis: Record<string, unknown>;
      overrides?: Record<string, unknown> | null;
    }) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame) {
        return { ok: false };
      }
      return undertoneSaveAnalysis(input);
    });

    ipcMain.handle("moodm:undertone-overrides", (event, trackKey: string, overrides: Record<string, unknown>) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame) {
        return { ok: false };
      }
      return undertoneSaveOverrides(String(trackKey || ""), overrides || {});
    });

    ipcMain.handle("moodm:undertone-list", (event) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame) {
        return [];
      }
      return undertoneListAnalyses();
    });

    ipcMain.handle("moodm:undertone-credits", async (event, title: string, artist: string, album?: string) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame) {
        return { found: false, producers: [], composers: [], engineers: [], performers: [], genres: [], tags: [], source: "unavailable" };
      }
      return undertoneFetchCredits(String(title || ""), String(artist || ""), album ? String(album) : undefined);
    });

    ipcMain.handle("moodm:undertone-read-audio", async (event, filePath: string) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame) {
        return { ok: false, error: "Acceso denegado." };
      }
      const canonical = canonicalizeExistingPath(String(filePath || ""));
      if (!canonical || !pickedAudioPaths.has(canonical)) return { ok: false, error: "Selecciona el archivo de audio desde el selector de Moodm." };
      return undertoneReadLocalAudio(canonical);
    });

    ipcMain.handle("moodm:undertone-save-corrections", (event, input: Record<string, any>) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame) return { ok: false };
      return undertoneSaveCorrections(input as any);
    });
    ipcMain.handle("moodm:undertone-save-note", (event, input: Record<string, any>) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame) return { ok: false };
      return undertoneSaveNote(input as any);
    });
    ipcMain.handle("moodm:undertone-delete-note", (event, id: string) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame) return { ok: false };
      return undertoneDeleteNote(String(id || ""));
    });
    ipcMain.handle("moodm:undertone-save-snapshot", (event, input: Record<string, any>) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame) return { ok: false };
      return undertoneSaveSnapshot(input as any);
    });
    ipcMain.handle("moodm:undertone-delete-snapshot", (event, id: string) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame) return { ok: false };
      return undertoneDeleteSnapshot(String(id || ""));
    });
    ipcMain.handle("moodm:undertone-save-practice", (event, input: Record<string, any>) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame) return { ok: false };
      return undertoneSavePracticePreset(input as any);
    });
    ipcMain.handle("moodm:undertone-delete-practice", (event, id: string) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame) return { ok: false };
      return undertoneDeletePracticePreset(String(id || ""));
    });
    ipcMain.handle("moodm:undertone-play-save-session", (event, input: Record<string, any>) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame) return { ok: false };
      return undertonePlaySaveSession(input as any);
    });
    ipcMain.handle("moodm:undertone-play-list-sessions", (event, trackKey?: string) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame) return [];
      return undertonePlayListSessions(trackKey ? String(trackKey) : undefined);
    });
    ipcMain.handle("moodm:undertone-play-save-calibration", (event, input: Record<string, any>) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame) return { ok: false };
      return undertonePlaySaveCalibration(input as any);
    });
    ipcMain.handle("moodm:undertone-play-get-calibration", (event, deviceKey?: string) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame) return { deviceKey: "default", inputSource: "microphone", noiseFloorDb: -52, latencyMs: 25, referenceHz: 440 };
      return undertonePlayGetCalibration(deviceKey ? String(deviceKey) : "default");
    });
    ipcMain.handle("moodm:undertone-play-read-score", (event, filePath: string) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame) return { ok: false };
      const canonical = canonicalizeExistingPath(String(filePath || ""));
      if (!canonical || !pickedScorePaths.has(canonical)) return { ok: false, error: "Selecciona la partitura desde el selector de Moodm." };
      return undertonePlayReadScoreFile(canonical);
    });

    ipcMain.handle("moodm:pulse-get-state", (event) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame) {
        return { settings: { enabled: false, publicPortrait: false, ollamaModel: "llama3.2" }, journal: [], cachedTrackCount: 0 };
      }
      return pulseGetState();
    });

    ipcMain.handle("moodm:pulse-set-settings", (event, partial: Record<string, unknown>) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame) {
        return { enabled: false, publicPortrait: false, ollamaModel: "llama3.2" };
      }
      return pulseSetSettings(partial as any);
    });

    ipcMain.handle("moodm:pulse-save-track-scores", (event, entry: any) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame) {
        return { ok: false };
      }
      return pulseSaveTrackScores(entry);
    });

    ipcMain.handle("moodm:pulse-add-journal", (event, input: { declaredMood: string; note: string; musicSummary: string }) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame) {
        return null;
      }
      return pulseAddJournalEntry(input);
    });

    ipcMain.handle("moodm:pulse-delete-journal", (event, id: string) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame) {
        return { ok: false };
      }
      return pulseDeleteJournalEntry(String(id || ""));
    });

    ipcMain.handle("moodm:pulse-clear-history", (event) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame) {
        return { ok: false };
      }
      return pulseClearHistory();
    });

    ipcMain.handle("moodm:pulse-ollama-insight", async (event, payload: any) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame) {
        return { ok: false, source: "local", text: "" };
      }
      return pulseGenerateOllamaInsight(payload || {});
    });

    ipcMain.handle("window:minimize", () => {
      // cannot minimize a native fullscreen window or under hyprland tiling wm
      if (!mainWindow || mainWindow.isFullScreen() || isHyprland) return;
      mainWindow.minimize();
    });

    ipcMain.handle("window:toggle-maximize", () => {
      if (!mainWindow) return;
      // on macos, frameless windows enter native fullscreen mode
      if (process.platform === "darwin") {
        mainWindow.setFullScreen(!mainWindow.isFullScreen());
      } else {
        if (mainWindow.isFullScreen()) {
          mainWindow.setFullScreen(false);
        } else if (mainWindow.isMaximized()) {
          mainWindow.unmaximize();
        } else {
          mainWindow.maximize();
        }
      }
    });

    ipcMain.handle("window:toggle-fullscreen", () => {
      if (!mainWindow) return;
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
    });

    ipcMain.handle("window:close", () => {
      mainWindow?.close();
    });

    ipcMain.handle("window:is-maximized", () => {
      return mainWindow?.isMaximized() ?? false;
    });

    ipcMain.handle("window:is-fullscreen", () => {
      return mainWindow?.isFullScreen() ?? false;
    });

    ipcMain.handle("app:get-version", () => {
      return app.getVersion();
    });

    ipcMain.handle("app:set-icon", async (_event, dataUrl: string) => {
      if (!mainWindow || !dataUrl) return;
      try {
        const icon = nativeImage.createFromDataURL(dataUrl);
        if (!icon.isEmpty()) {
          mainWindow.setIcon(icon);
          if (process.platform === "darwin" && app.dock) {
            app.dock.setIcon(icon);
          }
        }
      } catch (err) {
        console.error("\x1b[41;37m icon \x1b[0m set-icon error:", err);
      }
    });

    let lastSavedExportPath: string | null = null;

    session.defaultSession.on("will-download", (_event, item) => {
      item.once("done", (_e, state) => {
        if (state === "completed") {
          lastSavedExportPath = item.getSavePath();
        }
      });
    });

    ipcMain.handle("dialog:save-dump", async (event, { filename, content }: { filename: string; content: string }) => {
      if (!isTrustedMainSender(event)) return { success: false, canceled: true };
      if (!mainWindow) return { success: false, canceled: true };
      try {
        const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
          defaultPath: path.join(app.getPath("downloads"), filename),
          filters: [{ name: "JSON", extensions: ["json"] }],
        });
        if (canceled || !filePath) {
          return { success: false, canceled: true };
        }
        await fs.promises.writeFile(filePath, content, "utf-8");
        lastSavedExportPath = filePath;
        return { success: true, filePath };
      } catch (err) {
        console.error("\x1b[41;37m dialog \x1b[0m save-dump error:", err);
        return { success: false, error: String(err) };
      }
    });

    ipcMain.handle("dialog:pick-score-file", async (event) => {
      if (!mainWindow || event.sender.id !== mainWindow.webContents.id || event.senderFrame !== mainWindow.webContents.mainFrame) return [];
      const options = {
        title: "Abrir partitura o tablatura en UNDERTONE Play",
        properties: ["openFile"] as Array<"openFile">,
        filters: [
          { name: "Partituras y Tablaturas", extensions: ["musicxml", "xml", "mxl", "gp", "gp3", "gp4", "gp5", "gpx", "mid", "midi", "tex"] },
        ],
      };
      const result = mainWindow ? await dialog.showOpenDialog(mainWindow, options) : await dialog.showOpenDialog(options);
      if (result.canceled) return [];
      for (const fp of result.filePaths) { const c = canonicalizeExistingPath(fp); if (c) pickedScorePaths.add(c); }
      return result.filePaths.map((filePath) => ({
        // authorized score path recorded
        path: filePath,
        name: path.basename(filePath, path.extname(filePath)),
        ext: path.extname(filePath).toLowerCase(),
      }));
    });
    ipcMain.handle("dialog:pick-media-files", async (event) => {
      if (!isTrustedMainSender(event)) return [];
      const options = {
        title: "Añadir música a Moodm",
        properties: ["openFile", "multiSelections"] as Array<"openFile" | "multiSelections">,
        filters: [
          { name: "Audio", extensions: ["mp3", "m4a", "aac", "wav", "flac", "ogg", "opus", "webm"] },
        ],
      };
      const result = mainWindow
        ? await dialog.showOpenDialog(mainWindow, options)
        : await dialog.showOpenDialog(options);
      if (result.canceled) return [];
      return result.filePaths.map((filePath) => {
        const token = `${crypto.randomUUID()}${path.extname(filePath).toLowerCase()}`;
        pickedMediaRegistry.set(token, filePath);
        const canonical = canonicalizeExistingPath(filePath);
        if (canonical) pickedAudioPaths.add(canonical);
        return {
          path: filePath,
          url: `moodm-media://picked/${encodeURIComponent(token)}`,
          name: path.basename(filePath, path.extname(filePath)),
        };
      });
    });

    const openFolderOrItem = async (customPath?: string) => {
      try {
        // open fallback downloads directory
        const allowedBases = [
          app.getPath("downloads"),
          app.getPath("userData"),
          ...(process.env.LOCALAPPDATA ? [path.join(process.env.LOCALAPPDATA, "Moodm")] : []),
        ];
        const targetPath = resolveSafeOpenTarget(customPath, lastSavedExportPath, allowedBases);
        if (targetPath && fs.existsSync(targetPath)) {
          // opens explorer/finder highlighting the exported file
          shell.showItemInFolder(targetPath);
          return true;
        }
        if (targetPath) {
          const dir = path.dirname(targetPath);
          if (fs.existsSync(dir)) {
            await shell.openPath(dir);
            return true;
          }
        }
        // open fallback downloads directory
        await shell.openPath(app.getPath("downloads"));
        return true;
      } catch (err) {
        console.error("\x1b[41;37m shell \x1b[0m open-export-folder error:", err);
        return false;
      }
    };

    ipcMain.handle("shell:open-downloads", async (event, customPath?: string) => {
      if (!isTrustedMainSender(event)) return false;
      return openFolderOrItem(customPath);
    });

    ipcMain.handle("shell:open-export-folder", async (event, customPath?: string) => {
      if (!isTrustedMainSender(event)) return false;
      return openFolderOrItem(customPath);
    });

    // locates provider path where cache is collected
    const getCacheDirectory = () => {
      const userData = app.getPath("userData");
      const subCache = path.join(userData, "Cache");
      if (fs.existsSync(subCache)) return subCache;
      return userData;
    };

    // recursively sums folder size in bytes safely
    const getDirectorySizeSafe = async (dirPath: string): Promise<number> => {
      let total = 0;
      try {
        if (!fs.existsSync(dirPath)) return 0;
        const entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
        for (const entry of entries) {
          const full = path.join(dirPath, entry.name);
          if (entry.isDirectory()) {
            total += await getDirectorySizeSafe(full);
          } else if (entry.isFile()) {
            const s = await fs.promises.stat(full);
            total += s.size;
          }
        }
      } catch {}
      return total;
    };

    // recursively deletes all files and subdirectories inside dirPath safely
    const clearDirectoryContentsSafe = async (dirPath: string): Promise<void> => {
      try {
        if (!fs.existsSync(dirPath)) return;
        const entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
        for (const entry of entries) {
          const full = path.join(dirPath, entry.name);
          try {
            await fs.promises.rm(full, { recursive: true, force: true });
          } catch {}
        }
      } catch {}
    };

    // recursively clears all *.indexeddb.blob directories within IndexedDB folder
    const clearIndexedDbBlobsSafe = async (idbDir: string): Promise<void> => {
      try {
        if (!fs.existsSync(idbDir)) return;
        const entries = await fs.promises.readdir(idbDir, { withFileTypes: true });
        for (const entry of entries) {
          if (entry.isDirectory() && entry.name.endsWith(".indexeddb.blob")) {
            await clearDirectoryContentsSafe(path.join(idbDir, entry.name));
            try {
              await fs.promises.rm(path.join(idbDir, entry.name), { recursive: true, force: true });
            } catch {}
          }
        }
      } catch {}
    };

    ipcMain.handle("storage:get-cache-stats", async () => {
      try {
        const userData = app.getPath("userData");
        const cachePath = getCacheDirectory();

        const [sessionCache, diskHttpCache, diskCodeCache, swCache, idbCache, lsCache, blobCache] = await Promise.all([
          session.defaultSession.getCacheSize().catch(() => 0),
          getDirectorySizeSafe(path.join(userData, "Cache")),
          getDirectorySizeSafe(path.join(userData, "Code Cache")),
          getDirectorySizeSafe(path.join(userData, "Service Worker")),
          getDirectorySizeSafe(path.join(userData, "IndexedDB")),
          getDirectorySizeSafe(path.join(userData, "Local Storage")),
          getDirectorySizeSafe(path.join(userData, "blob_storage")),
        ]);

        const httpCacheSize = Math.max(sessionCache, diskHttpCache);

        return {
          cacheSize: httpCacheSize + diskCodeCache,
          httpCacheSize,
          codeCacheSize: diskCodeCache,
          serviceWorkerSize: swCache,
          indexedDbSize: idbCache,
          localStorageSize: lsCache,
          blobStorageSize: blobCache,
          cachePath,
        };
      } catch (err) {
        console.error("\x1b[41;37m storage \x1b[0m get-cache-stats error:", err);
        return {
          cacheSize: 0,
          httpCacheSize: 0,
          codeCacheSize: 0,
          serviceWorkerSize: 0,
          indexedDbSize: 0,
          localStorageSize: 0,
          blobStorageSize: 0,
          cachePath: app.getPath("userData"),
        };
      }
    });

    ipcMain.handle("shell:open-cache-folder", async (event) => {
      if (!isTrustedMainSender(event)) return false;
      try {
        const cachePath = getCacheDirectory();
        await shell.openPath(cachePath);
        return true;
      } catch (err) {
        console.error("\x1b[41;37m shell \x1b[0m open-cache-folder error:", err);
        return false;
      }
    });

    ipcMain.handle("storage:clear-covers-cache", async () => {
      try {
        await session.defaultSession.clearStorageData({
          storages: ["serviceworkers", "cachestorage"],
        });
        const userData = app.getPath("userData");
        await clearDirectoryContentsSafe(path.join(userData, "Service Worker"));
        return true;
      } catch (err) {
        console.error("\x1b[41;37m storage \x1b[0m clear-covers-cache error:", err);
        return false;
      }
    });

    ipcMain.handle("storage:clear-audio-cache", async (_event, clearEntireDb?: boolean) => {
      try {
        const userData = app.getPath("userData");
        if (clearEntireDb) {
          await session.defaultSession.clearStorageData({
            storages: ["indexdb"],
          }).catch(() => {});
        }
        await clearIndexedDbBlobsSafe(path.join(userData, "IndexedDB"));
        await clearDirectoryContentsSafe(path.join(userData, "blob_storage"));
        await session.defaultSession.clearCache().catch(() => {});
        return true;
      } catch (err) {
        console.error("\x1b[41;37m storage \x1b[0m clear-audio-cache error:", err);
        return false;
      }
    });

    // clears chromium http and v8 code cache
    ipcMain.handle("storage:clear-http-cache", async () => {
      try {
        await session.defaultSession.clearCache();
        await session.defaultSession.clearCodeCaches({});
        const userData = app.getPath("userData");
        await clearDirectoryContentsSafe(path.join(userData, "Cache"));
        await clearDirectoryContentsSafe(path.join(userData, "Code Cache"));
        return true;
      } catch (err) {
        console.error("\x1b[41;37m storage \x1b[0m clear-http-cache error:", err);
        return false;
      }
    });

    // manual window move for windows/macos, anchored on the system cursor.
    // linux uses css app-region instead (see useWindowDrag): wayland ignores setPosition
    let dragStartCursor: { x: number; y: number } | null = null;
    let dragStartWinPos: { x: number; y: number } | null = null;

    ipcMain.on("window:drag-start", () => {
      if (!mainWindow || mainWindow.isFullScreen()) return;
      if (mainWindow.isMaximized()) {
        mainWindow.unmaximize();
      }
      const [wx, wy] = mainWindow.getPosition();
      dragStartCursor = screen.getCursorScreenPoint();
      dragStartWinPos = { x: wx, y: wy };
    });

    ipcMain.on("window:drag-end", () => {
      dragStartCursor = null;
      dragStartWinPos = null;
    });

    ipcMain.on("window:drag-move", (_event, { deltaX, deltaY }: { deltaX: number; deltaY: number }) => {
      if (!mainWindow || mainWindow.isFullScreen()) return;
      if (mainWindow.isMaximized()) {
        mainWindow.unmaximize();
        const [wx, wy] = mainWindow.getPosition();
        dragStartCursor = screen.getCursorScreenPoint();
        dragStartWinPos = { x: wx, y: wy };
      }

      if (!dragStartCursor || !dragStartWinPos) {
        const [wx, wy] = mainWindow.getPosition();
        dragStartCursor = screen.getCursorScreenPoint();
        dragStartWinPos = { x: wx, y: wy };
      }

      const currentCursor = screen.getCursorScreenPoint();
      const dx = currentCursor.x - dragStartCursor.x;
      const dy = currentCursor.y - dragStartCursor.y;

      if ((dx !== 0 || dy !== 0) && dragStartWinPos) {
        mainWindow.setPosition(Math.round(dragStartWinPos.x + dx), Math.round(dragStartWinPos.y + dy));
      } else {
        const [x, y] = mainWindow.getPosition();
        mainWindow.setPosition(Math.round(x + deltaX), Math.round(y + deltaY));
      }
    });

    // signing ipc handlers
    ipcMain.handle("signer:sign-cover-url", (event, payload: string) => {
      if (!isTrustedMainSender(event)) return payload;
      try {
        return signCoverUrl(payload);
      } catch (err: any) {
        console.error("\x1b[41;37m signer \x1b[0m signCoverUrl error:", err);
        return payload;
      }
    });

    ipcMain.handle(
      "signer:sign-request",
      (_event, request: SignRequestInput) => {
        try {
          return signRequest(request);
        } catch (err: any) {
          console.error("\x1b[41;37m signer \x1b[0m signRequest error:", err);
          return { error: String(err?.message || err) };
        }
      },
    );

    ipcMain.handle(
      "signer:sign-monitor-request",
      (_event, request: SignRequestInput) => {
        try {
          return signMonitorRequest(request);
        } catch (err: any) {
          console.error("\x1b[41;37m signer \x1b[0m signMonitorRequest error:", err);
          return { error: String(err?.message || err) };
        }
      },
    );

    ipcMain.handle(
      "signer:sign-raw-payload",
      (_event, payload: number[] | Uint8Array) => {
        try {
          const buf = Buffer.from(payload);
          return signRawPayload(buf);
        } catch (err) {
          console.error("\x1b[41;37m signer \x1b[0m signRawPayload error:", err);
          return "";
        }
      },
    );

    ipcMain.handle(
      "signer:sync-time",
      (_event, dateHeaderOrMs: string | number) => {
        try {
          return syncServerTime(dateHeaderOrMs);
        } catch (err) {
          console.error("\x1b[41;37m signer \x1b[0m syncServerTime error:", err);
          return 0;
        }
      },
    );

    ipcMain.handle("signer:get-time-offset", () => {
      return getServerTimeOffset();
    });

    createWindow();
    if (pendingStartupDeeplink && mainWindow) {
      const startupDl = pendingStartupDeeplink;
      pendingStartupDeeplink = undefined;
      handleIncomingDeeplink?.(startupDl);
    }
  if (process.platform === "win32") {
      try {
        const exeDir = path.dirname(process.execPath);
        const resIco = path.join(process.resourcesPath || "", "moodm.ico");
  const diskIco = fs.existsSync(path.join(exeDir, "moodm.ico")) ? path.join(exeDir, "moodm.ico") : resIco;
        let trayIcon: any = null;
        if (fs.existsSync(diskIco)) {
          trayIcon = nativeImage.createFromPath(diskIco);
        } else {
          const publicIco = path.join(process.env.VITE_PUBLIC!, "moodm.ico");
          if (fs.existsSync(publicIco)) {
            trayIcon = nativeImage.createFromPath(publicIco);
          }
        }
        if (trayIcon && !trayIcon.isEmpty()) {
          tray = new Tray(trayIcon);
          tray.setToolTip("Moodm");
          const showMain = () => { if (mainWindow && !mainWindow.isDestroyed()) { mainWindow.show(); mainWindow.focus(); } };
          tray.on("double-click", showMain);
          tray.setContextMenu(Menu.buildFromTemplate([
            { label: "Abrir Moodm", click: showMain },
            { label: "Widget Nova (Barra de tareas)", click: () => novaManager?.showNova() },
            { label: "Mostrar widget flotante", click: () => overlayManager?.showOverlay() },
            { type: "separator" },
            { label: "Salir de Moodm", click: () => { quitting = true; app.quit(); } },
          ]));
        }
      } catch { tray = null; }
    }

    // offline-dump diagnostics: real dns + tcp from the user machine.
    // hosts come from the renderer but are re-validated here.
    ipcMain.handle("net:diagnose", async (event, hosts: unknown): Promise<MainNetResult> => {
      if (!isTrustedMainSender(event)) return { dns: [], tcp: [], tls: [], controls: [], trace: null, platform: process.platform };
      const list = (
        Array.isArray(hosts)
          ? hosts.filter(
              (h): h is string => typeof h === "string" && MAIN_NET_HOST_RE.test(h),
            )
          : []
      ).slice(0, MAIN_NET_MAX_HOSTS);

      const timed = async <T>(
        fn: () => Promise<T>,
      ): Promise<{ ok: boolean; ms: number; value?: T; error?: string }> => {
        const start = Date.now();
        try {
          return { ok: true, ms: Date.now() - start, value: await fn() };
        } catch (err: any) {
          return {
            ok: false,
            ms: Date.now() - start,
            error: String(err?.code || err?.message || err).slice(0, 120),
          };
        }
      };

      const dnsChecks = await Promise.all(
        list.map(async (host) => {
          const r = await timed(() => dns.promises.lookup(host));
          return {
            host,
            ok: r.ok,
            ...(r.value ? { addresses: [r.value.address] } : {}),
            ms: r.ms,
            ...(!r.ok ? { error: r.error } : {}),
          };
        }),
      );

      const tcpChecks = await Promise.all(
        list.map(
          (host) =>
            new Promise<{ host: string; port: number; ok: boolean; ms: number; error?: string }>(
              (resolve) => {
                const start = Date.now();
                const done = (ok: boolean, error?: string) =>
                  resolve({ host, port: 443, ok, ms: Date.now() - start, ...(error ? { error } : {}) });
                const sock = new net.Socket();
                sock.setTimeout(5000);
                sock.once("connect", () => {
                  sock.destroy();
                  done(true);
                });
                sock.once("timeout", () => {
                  sock.destroy();
                  done(false, "timed out");
                });
                sock.once("error", (err) => {
                  sock.destroy();
                  done(false, String((err as any)?.code || err.message).slice(0, 120));
                });
                sock.connect(443, host);
              },
            ),
        ),
      );

      // tls handshake with verification off on purpose: a portal or proxy
      // still answers, and its (untrusted) cert + failed authorized flag
      // is exactly the evidence support needs.
      const tlsChecks = await Promise.all(
        list.map(
          (host) =>
            new Promise<{
              host: string;
              ok: boolean;
              protocol?: string;
              authorized?: boolean;
              subject?: string;
              issuer?: string;
              ms: number;
              error?: string;
            }>((resolve) => {
              const start = Date.now();
              const done = (patch: Record<string, unknown>) =>
                resolve({ host, ms: Date.now() - start, ...patch } as any);
              let sock: tls.TLSSocket;
              try {
                sock = tls.connect(
                  { host, port: 443, servername: host, rejectUnauthorized: false, timeout: 5000 },
                  () => {
                    const cert = sock.getPeerCertificate() as any;
                    const subject =
                      cert?.subject?.CN || JSON.stringify(cert?.subject || {}).slice(0, 120) || undefined;
                    const issuer =
                      cert?.issuer?.O || cert?.issuer?.CN || JSON.stringify(cert?.issuer || {}).slice(0, 120) || undefined;
                    const protocol = sock.getProtocol() || undefined;
                    const authorized = sock.authorized;
                    sock.destroy();
                    done({ ok: true, protocol, authorized, ...(subject ? { subject } : {}), ...(issuer ? { issuer } : {}) });
                  },
                );
              } catch (err: any) {
                done({ ok: false, error: String(err?.message || err).slice(0, 120) });
                return;
              }
              sock!.once("error", (err) => {
                sock.destroy();
                done({ ok: false, error: String((err as any)?.code || err.message).slice(0, 120) });
              });
              sock!.once("timeout", () => {
                sock.destroy();
                done({ ok: false, error: "timed out" });
              });
            }),
        ),
      );

      // control endpoints outside our infra: if these pass but ours fail,
      // the break is past the user's lan, not on their machine.
      const fetchControl = (
        name: string,
        url: string,
        pick?: (body: string) => string | undefined,
      ): Promise<{ name: string; ok: boolean; status?: number; detail?: string; ms: number; error?: string }> =>
        new Promise((resolve) => {
          const start = Date.now();
          const done = (patch: Record<string, unknown>) =>
            resolve({ name, ms: Date.now() - start, ...patch } as any);
          let req: ReturnType<typeof https.get>;
          try {
            req = https.get(
              url,
              { timeout: 6000, headers: { "user-agent": "moodm-connectivity/1.0" } },
              (res) => {
                let body = "";
                res.on("data", (chunk) => {
                  if (body.length < 2048) body += chunk.toString().slice(0, 2048 - body.length);
                });
                res.on("end", () => {
                  const detail = pick?.(body);
                  done({
                    ok: (res.statusCode ?? 0) < 400,
                    status: res.statusCode,
                    ...(detail ? { detail } : {}),
                  });
                });
              },
            );
          } catch (err: any) {
            done({ ok: false, error: String(err?.message || err).slice(0, 120) });
            return;
          }
          req!.once("timeout", () => {
            req.destroy(new Error("timed out"));
          });
          req!.once("error", (err) => {
            done({ ok: false, error: String((err as any)?.code || err.message).slice(0, 120) });
          });
        });

      const controls = await Promise.all([
        fetchControl("google", "https://www.google.com/generate_204"),
        fetchControl("cloudflare", "https://cloudflare.com/cdn-cgi/trace", (body) => {
          // egress fingerprint for support: masked exit ip + colo, nothing else
          const ip = /^ip=(.+)$/m.exec(body)?.[1]?.trim();
          const loc = /^loc=(.+)$/m.exec(body)?.[1]?.trim();
          return ip ? `ip ${maskIp(ip)}${loc ? ` · ${loc}` : ""}` : loc ? loc : undefined;
        }),
      ]);

      // best-effort system traceroute to the api host, shows the dying hop.
      // unprivileged udp mode, skipped quietly when the tool is missing.
      const traceHost = list[0];
      let trace: MainNetResult["trace"] = null;
      if (traceHost) {
        const start = Date.now();
        const isWin = process.platform === "win32";
        const cmd = isWin ? "tracert" : "traceroute";
        const args = isWin
          ? ["-d", "-w", "1000", "-h", String(MAIN_NET_TRACE_MAX_HOPS), traceHost]
          : ["-n", "-w", "1", "-q", "1", "-m", String(MAIN_NET_TRACE_MAX_HOPS), traceHost];
        trace = await new Promise((resolve) => {
          execFile(cmd, args, { timeout: 30000, maxBuffer: 16 * 1024 }, (err, stdout) => {
            const hops = parseTraceOutput(String(stdout || ""));
            if (err && (err as any)?.code === "ENOENT") {
              resolve({ host: traceHost, ok: false, hops: [], ms: Date.now() - start, error: "traceroute not installed" });
            } else {
              resolve({
                host: traceHost,
                ok: hops.length > 0,
                hops,
                ms: Date.now() - start,
                ...(!err ? {} : { error: String((err as any)?.code || err.message).slice(0, 120) }),
              });
            }
          });
        });
      }

      let resolvers: string[] | undefined;
      try {
        resolvers = dns.getServers();
      } catch {
        resolvers = undefined;
      }

      return {
        dns: dnsChecks.map((d) => ({ ...d, ...(resolvers ? { resolvers } : {}) })),
        tcp: tcpChecks,
        tls: tlsChecks,
        controls,
        trace,
        platform: `${process.platform} ${process.arch}`,
      };
    });

    // updater config: production github releases only, no prereleases or auto-install on close
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = false;
    autoUpdater.allowPrerelease = false;
    autoUpdater.allowDowngrade = false;

    autoUpdater.on("update-available", (info) => {
      mainWindow?.webContents.send("updater:update-available", {
        version: info.version,
        releaseDate: info.releaseDate,
        releaseNotes: typeof info.releaseNotes === "string" ? info.releaseNotes : undefined,
      });
    });

    autoUpdater.on("download-progress", (progressObj) => {
      mainWindow?.webContents.send("updater:download-progress", {
        percent: Math.round(progressObj.percent * 10) / 10,
        transferred: progressObj.transferred,
        total: progressObj.total,
        bytesPerSecond: progressObj.bytesPerSecond,
      });
    });

    autoUpdater.on("update-downloaded", (info) => {
      mainWindow?.webContents.send("updater:update-downloaded", {
        version: info.version,
      });
    });

    autoUpdater.on("error", (err) => {
      console.error("\x1b[31m updater \x1b[0m autoUpdater error:", err?.message || err);
      mainWindow?.webContents.send("updater:error", {
        message: err?.message || "Update check failed",
      });
    });

    ipcMain.handle("updater:check-for-updates", async (event) => {
      if (!isTrustedMainSender(event)) return { available: false, error: "Forbidden" };
      if (!app.isPackaged) {
        return { available: false, error: "Updater is disabled in dev mode" };
      }
      try {
        const result = await autoUpdater.checkForUpdates();
        return {
          available: Boolean(result?.updateInfo?.version && result.updateInfo.version !== app.getVersion()),
          version: result?.updateInfo?.version,
          releaseNotes: typeof result?.updateInfo?.releaseNotes === "string" ? result.updateInfo.releaseNotes : undefined,
        };
      } catch (err: any) {
        return { available: false, error: err?.message || "Failed to check for updates" };
      }
    });

    ipcMain.handle("updater:download-update", async (event) => {
      if (!isTrustedMainSender(event)) return { success: false, error: "Forbidden" };
      if (!app.isPackaged) {
        return { success: false, error: "Updater is disabled in dev mode" };
      }
      try {
        await autoUpdater.downloadUpdate();
        return { success: true };
      } catch (err: any) {
        return { success: false, error: err?.message || "Failed to download update" };
      }
    });

    ipcMain.handle("updater:quit-and-install", (event) => {
      if (!isTrustedMainSender(event)) return false;
      setImmediate(() => {
        autoUpdater.quitAndInstall(false, true);
      });
      return true;
    });

    // External reference-app updates and previously downloaded bundles are disabled.
    ipcMain.handle("bundle:check", async () => ({ available: false, reason: "Actualizaciones externas desactivadas" }));
    ipcMain.handle("bundle:download-and-install", async () => ({ success: false, error: "Actualizaciones externas desactivadas" }));
    ipcMain.handle("bundle:hot-swap", () => false);
    ipcMain.handle("bundle:rollback", () => false);
    ipcMain.handle("bundle:get-status", () => ({ appVersion: app.getVersion(), bundleVersion: app.getVersion(), isOta: false, sha256: null, effectivePath: RENDERER_DIST }));
    registerInAppUpdater({
      isTrustedEvent: isTrustedMainSender,
      getMainWindow: () => mainWindow,
      beforeQuitForUpdate: () => {
        shutdownSystemBridge();
        novaManager?.destroy();
        overlayManager?.destroy();
      },
    });

    // MOODM MESH 0.7 — Native isolated bridge IPC (disabled by default, read-only by default)
    meshBridge.subscribe((meshStatus) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send("mesh:status", meshStatus);
      }
    });

    ipcMain.handle("mesh:get-status", () => meshBridge.getStatus());
    ipcMain.handle("mesh:set-config", (_event, patch: unknown) => {
      if (!patch || typeof patch !== "object") {
        return meshBridge.getStatus();
      }
      const obj = patch as Record<string, unknown>;
      return meshBridge.setConfig({
        enabled: typeof obj.enabled === "boolean" ? obj.enabled : undefined,
        readOnly: typeof obj.readOnly === "boolean" ? obj.readOnly : undefined,
        fallback: typeof obj.fallback === "boolean" ? obj.fallback : undefined,
      });
    });
    ipcMain.handle("mesh:control", async (_event, action: unknown) => {
      if (action !== "toggle" && action !== "next" && action !== "previous") {
        return { ok: false, code: "INVALID_ACTION", detail: "Action not in MESH allowlist" };
      }
      return meshBridge.sendControl(action as MeshControlAction);
    });

    meshBridge.startIfEnabled();

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      }
    });
  });
}

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("will-quit", () => {
  cleanupAllTemp();
  overlayManager?.unregisterShortcut();
  overlayManager?.destroy();
  novaManager?.unregisterShortcut();
  novaManager?.destroy();
  meshBridge.stop("disabled");
  shutdownSystemBridge();
});
