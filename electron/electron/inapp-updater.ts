import { app, ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from "electron";
import { autoUpdater } from "electron-updater";
import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import https from "node:https";
import path from "node:path";
import { spawn } from "node:child_process";
import { getWebOrigin } from "./endpoints.js";
import {
  DEFAULT_UPDATER_PUBLIC_KEY_SPKI_HEX,
  isSafeArtifactFilename,
  isStrictHttpsUrl,
  verifyManifestAuthenticity,
  verifySha256Match,
} from "./updater-security.js";

const MOODM_DOWNLOAD_ORIGIN = (process.env.MOODM_DOWNLOAD_ORIGIN || `${getWebOrigin()}/downloads`).replace(/\/+$/, "");
const RELEASE_MANIFEST_URL = `${MOODM_DOWNLOAD_ORIGIN}/release-10.json`;

function getUpdaterPublicKeyHex(): string {
  if (app.isPackaged) return DEFAULT_UPDATER_PUBLIC_KEY_SPKI_HEX;
  return process.env.MOODM_UPDATER_PUBLIC_KEY || DEFAULT_UPDATER_PUBLIC_KEY_SPKI_HEX;
}

export interface HostedReleaseManifest {
  version: string;
  installer?: string;
  installer_sha256?: string;
  package_sha256?: string;
  package_bytes?: number;
  parts?: number;
  release_notes?: string;
  release_date?: string;
  signature?: string;
}

export interface HostedUpdateCheckResult {
  available: boolean;
  version?: string;
  releaseNotes?: string;
  releaseDate?: string;
  manifest?: HostedReleaseManifest;
  error?: string;
}

export interface PendingInAppUpdate {
  kind: "zip-replace" | "installer";
  version: string;
  filePath: string;
  targetDir: string;
  expectedSha256: string;
}

export function compareSemver(a: string, b: string): number {
  const cleanA = String(a || "0.0.0").replace(/^v/i, "").split("-")[0].split(".").map((n) => parseInt(n, 10) || 0);
  const cleanB = String(b || "0.0.0").replace(/^v/i, "").split("-")[0].split(".").map((n) => parseInt(n, 10) || 0);
  const maxLen = Math.max(cleanA.length, cleanB.length, 3);
  for (let i = 0; i < maxLen; i++) {
    const left = cleanA[i] ?? 0;
    const right = cleanB[i] ?? 0;
    if (left > right) return 1;
    if (left < right) return -1;
  }
  return 0;
}

function fetchBufferOrStream(
  url: string,
  onChunk: (chunk: Buffer, totalHeader: number) => void,
  redirectDepth = 0,
): Promise<{ status: number; contentLength: number }> {
  return new Promise((resolve, reject) => {
    if (!isStrictHttpsUrl(url)) {
      reject(new Error(`Refused insecure non-HTTPS update URL: ${url}`));
      return;
    }
    if (redirectDepth > 5) {
      reject(new Error("Too many redirects while downloading update"));
      return;
    }

    const req = https.get(
      url,
      {
        headers: {
          "User-Agent": `Moodm-Desktop/${app.getVersion()}`,
          "Cache-Control": "no-cache",
        },
        timeout: 25000,
      },
      (res) => {
        const status = res.statusCode || 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          const nextUrl = new URL(res.headers.location, url).toString();
          if (!isStrictHttpsUrl(nextUrl)) {
            reject(new Error(`Refused insecure redirect target: ${nextUrl}`));
            return;
          }
          void fetchBufferOrStream(nextUrl, onChunk, redirectDepth + 1).then(resolve, reject);
          return;
        }
        if (status < 200 || status >= 300) {
          res.resume();
          reject(new Error(`HTTP ${status} fetching ${url}`));
          return;
        }

        const totalHeader = Number(res.headers["content-length"] || 0);
        res.on("data", (chunk: Buffer) => {
          onChunk(chunk, totalHeader);
        });
        res.on("end", () => {
          resolve({ status, contentLength: totalHeader });
        });
        res.on("error", reject);
      },
    );

    req.on("timeout", () => {
      req.destroy(new Error("Timed out connecting to Moodm update server"));
    });
    req.on("error", reject);
  });
}

async function fetchJson<T>(url: string): Promise<T> {
  const chunks: Buffer[] = [];
  await fetchBufferOrStream(url, (chunk) => chunks.push(chunk));
  const text = Buffer.concat(chunks).toString("utf8").replace(/^\uFEFF/, "");
  return JSON.parse(text) as T;
}

async function hashFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    const stream = fs.createReadStream(filePath);
    stream.on("data", (d) => hash.update(d));
    stream.on("end", () => resolve(hash.digest("hex").toUpperCase()));
    stream.on("error", reject);
  });
}

function isAllowUnsignedDevUpdates(): boolean {
  return !app.isPackaged && process.env.MOODM_ALLOW_UNSIGNED_UPDATES === "1";
}

export async function checkHostedUpdate(currentVersion: string): Promise<HostedUpdateCheckResult> {
  try {
    const manifest = await fetchJson<HostedReleaseManifest>(`${RELEASE_MANIFEST_URL}?ts=${Date.now()}`);
    if (!manifest?.version) {
      return { available: false, error: "Invalid update manifest" };
    }
    const auth = verifyManifestAuthenticity(manifest, {
      publicKeyHex: getUpdaterPublicKeyHex(),
      allowUnsignedDev: isAllowUnsignedDevUpdates(),
    });
    if (!auth.ok) {
      return { available: false, error: auth.reason };
    }
    const isNewer = compareSemver(manifest.version, currentVersion) > 0;
    return {
      available: isNewer,
      version: manifest.version,
      releaseNotes:
        manifest.release_notes ||
        `Moodm v${manifest.version} disponible para descarga e instalación directa dentro de la aplicación.`,
      releaseDate: manifest.release_date,
      manifest,
    };
  } catch (err: any) {
    return {
      available: false,
      error: err?.message || "Failed to contact Moodm update server",
    };
  }
}

export async function downloadHostedUpdate(
  manifest: HostedReleaseManifest,
  onProgress: (progress: { percent: number; transferred: number; total: number; bytesPerSecond: number }) => void,
): Promise<PendingInAppUpdate> {
  const auth = verifyManifestAuthenticity(manifest, {
    publicKeyHex: getUpdaterPublicKeyHex(),
    allowUnsignedDev: isAllowUnsignedDevUpdates(),
  });
  if (!auth.ok) {
    throw new Error(auth.reason);
  }
  const version = manifest.version;
  const updateDir = path.join(app.getPath("temp"), "moodm-inapp-update", version);
  await fsp.mkdir(updateDir, { recursive: true });

  const execPath = app.getPath("exe");
  const targetDir = path.dirname(execPath);
  const runningFromNodeModules = /node_modules[\\/]+electron[\\/]/i.test(execPath);
  const canZipReplace =
    app.isPackaged &&
    !runningFromNodeModules &&
    process.platform === "win32" &&
    typeof manifest.parts === "number" &&
    manifest.parts > 0 &&
    Boolean(manifest.package_sha256);

  if (canZipReplace) {
    const zipPath = path.join(updateDir, `Moodm-v${version}-Windows.zip`);
    try {
      await fsp.unlink(zipPath).catch(() => {});
      const out = fs.createWriteStream(zipPath);
      const totalParts = manifest.parts || 1;
      let estimatedTotal = Number(manifest.package_bytes || 0);
      let transferred = 0;
      const startedAt = Date.now();
      let lastEmit = 0;

      try {
        for (let i = 1; i <= totalParts; i++) {
          const partUrl = `${MOODM_DOWNLOAD_ORIGIN}/pkg/moodm-v${version}.part${i}`;
          let partHeaderSeen = false;
          await fetchBufferOrStream(partUrl, (chunk, contentLength) => {
            if (!partHeaderSeen && contentLength > 0 && !estimatedTotal) {
              partHeaderSeen = true;
              estimatedTotal = contentLength * Math.max(1, totalParts - 0.35);
            }
            out.write(chunk);
            transferred += chunk.length;
            const now = Date.now();
            if (now - lastEmit >= 120) {
              lastEmit = now;
              const elapsedSec = Math.max(0.1, (now - startedAt) / 1000);
              const bytesPerSecond = Math.round(transferred / elapsedSec);
              const denom = Math.max(estimatedTotal, transferred + 1);
              const pct = Math.min(99.5, Math.round((transferred / denom) * 1000) / 10);
              onProgress({ percent: pct, transferred, total: denom, bytesPerSecond });
            }
          });
        }
      } finally {
        await new Promise<void>((res, rej) => {
          out.end(() => res());
          out.on("error", rej);
        });
      }

      const actualHash = await hashFileSha256(zipPath);
      if (!verifySha256Match(actualHash, manifest.package_sha256)) {
        await fsp.unlink(zipPath).catch(() => {});
        throw new Error(`SHA-256 verification failed for Moodm v${version} package`);
      }

      onProgress({ percent: 100, transferred, total: transferred, bytesPerSecond: 0 });
      return {
        kind: "zip-replace",
        version,
        filePath: zipPath,
        targetDir,
        expectedSha256: String(manifest.package_sha256 || "").toUpperCase(),
      };
    } catch (zipErr) {
      console.warn("[inapp-updater] zip-replace download failed, falling back to installer:", zipErr);
    }
  }

  // Fallback to direct Windows installer download inside temp folder (never redirects user to browser)
  const installerName = manifest.installer || `Moodm-v${version}-Windows.exe`;
  if (!isSafeArtifactFilename(installerName)) {
    throw new Error("Invalid installer artifact filename");
  }
  const installerPath = path.join(updateDir, installerName);
  await fsp.unlink(installerPath).catch(() => {});
  const out = fs.createWriteStream(installerPath);
  let transferred = 0;
  let total = 0;
  const startedAt = Date.now();
  let lastEmit = 0;

  try {
    await fetchBufferOrStream(`${MOODM_DOWNLOAD_ORIGIN}/${installerName}`, (chunk, contentLength) => {
      if (contentLength > 0) total = contentLength;
      out.write(chunk);
      transferred += chunk.length;
      const now = Date.now();
      if (now - lastEmit >= 120) {
        lastEmit = now;
        const elapsedSec = Math.max(0.1, (now - startedAt) / 1000);
        const bytesPerSecond = Math.round(transferred / elapsedSec);
        const denom = Math.max(total, transferred);
        const pct = Math.min(99.5, Math.round((transferred / Math.max(1, denom)) * 1000) / 10);
        onProgress({ percent: pct, transferred, total: denom, bytesPerSecond });
      }
    });
  } finally {
    await new Promise<void>((res, rej) => {
      out.end(() => res());
      out.on("error", rej);
    });
  }

  const actualHash = await hashFileSha256(installerPath);
  if (!verifySha256Match(actualHash, manifest.installer_sha256)) {
    await fsp.unlink(installerPath).catch(() => {});
    throw new Error(`Mandatory SHA-256 verification failed for ${installerName}`);
  }

  onProgress({ percent: 100, transferred, total: Math.max(total, transferred), bytesPerSecond: 0 });
  return {
    kind: "installer",
    version,
    filePath: installerPath,
    targetDir,
    expectedSha256: String(manifest.installer_sha256 || "").toUpperCase(),
  };
}

export async function applyDownloadedUpdateAndQuit(
  pending: PendingInAppUpdate,
  beforeQuit: () => void,
): Promise<boolean> {
  const diskHash = await hashFileSha256(pending.filePath);
  if (!verifySha256Match(diskHash, pending.expectedSha256)) {
    throw new Error("Downloaded update failed pre-execution SHA-256 integrity re-check");
  }
  if (pending.kind === "installer") {
    beforeQuit();
    const child = spawn(pending.filePath, [], { detached: true, stdio: "ignore" });
    child.unref();
    setImmediate(() => app.quit());
    return true;
  }

  const updateRoot = path.dirname(pending.filePath);
  const stagingDir = path.join(updateRoot, "staging");
  const scriptPath = path.join(updateRoot, "apply-inapp-update.ps1");
  const logPath = path.join(updateRoot, "apply-inapp-update.log");
  const exePath = path.join(pending.targetDir, "Moodm.exe");

  const psScript = [
    "$ErrorActionPreference = 'Continue'",
    `$log = '${logPath.replace(/'/g, "''")}'`,
    `function Log($m) { try { "$(Get-Date -Format o) $m" | Out-File -FilePath $log -Append -Encoding utf8 } catch {} }`,
    "Log 'Updater script started'",
    `$pidToWait = ${process.pid}`,
    `$zipPath = '${pending.filePath.replace(/'/g, "''")}'`,
    `$staging = '${stagingDir.replace(/'/g, "''")}'`,
    `$target = '${pending.targetDir.replace(/'/g, "''")}'`,
    `$exe = '${exePath.replace(/'/g, "''")}'`,
    "try {",
    "  for ($i = 0; $i -lt 60; $i++) {",
    "    if (-not (Get-Process -Id $pidToWait -ErrorAction SilentlyContinue)) { break }",
    "    Start-Sleep -Milliseconds 250",
    "  }",
    "  Get-Process -Name 'Moodm','Moodm.SystemBridge','Moodm.Agent' -ErrorAction SilentlyContinue | ForEach-Object {",
    "    try {",
    "      if ($_.Path -and $_.Path.StartsWith($target, [System.StringComparison]::OrdinalIgnoreCase)) {",
    "        Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue",
    "      }",
    "    } catch {}",
    "  }",
    "  Start-Sleep -Milliseconds 600",
    "  $ErrorActionPreference = 'Stop'",
    "  if (Test-Path -LiteralPath $staging) { Remove-Item -LiteralPath $staging -Recurse -Force -ErrorAction SilentlyContinue }",
    "  Add-Type -AssemblyName System.IO.Compression.FileSystem",
    "  Log 'Extracting zip to staging'",
    "  [System.IO.Compression.ZipFile]::ExtractToDirectory($zipPath, $staging)",
    "  $copied = $false",
    "  for ($try = 1; $try -le 5; $try++) {",
    "    try {",
    "      Copy-Item -Path (Join-Path $staging '*') -Destination $target -Recurse -Force",
    "      $copied = $true",
    "      break",
    "    } catch {",
    "      Log \"Copy attempt $try failed: $($_.Exception.Message)\"",
    "      Start-Sleep -Milliseconds 600",
    "    }",
    "  }",
    "  if (-not $copied) { throw 'Failed to copy staged update files into target directory' }",
    "  Log 'Update files copied successfully'",
    "  Remove-Item -LiteralPath $staging -Recurse -Force -ErrorAction SilentlyContinue",
    "  Remove-Item -LiteralPath $zipPath -Force -ErrorAction SilentlyContinue",
    "} catch {",
    "  Log \"FATAL: $($_.Exception.Message)\"",
    "}",
    "if (Test-Path -LiteralPath $exe) {",
    "  Log 'Relaunching Moodm.exe'",
    "  Start-Process -FilePath $exe",
    "}",
  ].join("\r\n");

  await fsp.writeFile(scriptPath, psScript, "utf8");
  beforeQuit();
  const child = spawn(
    "cmd.exe",
    [
      "/d",
      "/s",
      "/c",
      "start",
      '""',
      "/b",
      "powershell.exe",
      "-NoProfile",
      "-ExecutionPolicy",
      "Bypass",
      "-WindowStyle",
      "Hidden",
      "-File",
      scriptPath,
    ],
    { detached: true, stdio: "ignore", windowsHide: true },
  );
  child.unref();
  setTimeout(() => app.quit(), 350);
  return true;
}

export function registerInAppUpdater(options: {
  getMainWindow: () => BrowserWindow | null;
  beforeQuitForUpdate: () => void;
  isTrustedEvent?: (event: IpcMainInvokeEvent) => boolean;
}) {
  let cachedManifest: HostedReleaseManifest | null = null;
  let pendingUpdate: PendingInAppUpdate | null = null;
  let activeDownload: Promise<PendingInAppUpdate> | null = null;

  const assertTrusted = (event: IpcMainInvokeEvent) => {
    if (options.isTrustedEvent && !options.isTrustedEvent(event)) {
      throw new Error("Unauthorized updater IPC sender");
    }
  };

  const hasAppUpdateYml = () => {
    try {
      return app.isPackaged && fs.existsSync(path.join(process.resourcesPath, "app-update.yml"));
    } catch {
      return false;
    }
  };

  ipcMain.removeHandler("updater:check-for-updates");
  ipcMain.removeHandler("updater:download-update");
  ipcMain.removeHandler("updater:quit-and-install");

  ipcMain.handle("updater:check-for-updates", async (event) => {
    assertTrusted(event);
    const hosted = await checkHostedUpdate(app.getVersion());
    if (hosted.manifest) {
      cachedManifest = hosted.manifest;
    }
    if (hosted.available) {
      return {
        available: true,
        version: hosted.version,
        releaseNotes: hosted.releaseNotes,
      };
    }

    if (hasAppUpdateYml()) {
      try {
        const result = await autoUpdater.checkForUpdates();
        return {
          available: Boolean(result?.updateInfo?.version && result.updateInfo.version !== app.getVersion()),
          version: result?.updateInfo?.version,
          releaseNotes: typeof result?.updateInfo?.releaseNotes === "string" ? result.updateInfo.releaseNotes : undefined,
        };
      } catch (err: any) {
        return { available: false, error: err?.message || hosted.error };
      }
    }

    return {
      available: false,
      version: hosted.version,
      error: hosted.error,
    };
  });

  ipcMain.handle("updater:download-update", async (event) => {
    assertTrusted(event);
    if (activeDownload) {
      try {
        await activeDownload;
        return { success: true };
      } catch (err: any) {
        return { success: false, error: err?.message || "Failed to download update" };
      }
    }

    let manifest = cachedManifest;
    if (!manifest || compareSemver(manifest.version, app.getVersion()) <= 0) {
      const refreshed = await checkHostedUpdate(app.getVersion());
      if (refreshed.available && refreshed.manifest) {
        manifest = refreshed.manifest;
        cachedManifest = manifest;
      }
    }

    if (manifest && compareSemver(manifest.version, app.getVersion()) > 0) {
      try {
        pendingUpdate = null;
        activeDownload = downloadHostedUpdate(manifest, (progress) => {
          const win = options.getMainWindow();
          if (win && !win.isDestroyed()) {
            win.webContents.send("updater:download-progress", progress);
          }
        });
        pendingUpdate = await activeDownload;
        activeDownload = null;
        const win = options.getMainWindow();
        if (win && !win.isDestroyed()) {
          win.webContents.send("updater:update-downloaded", { version: pendingUpdate.version });
        }
        return { success: true };
      } catch (err: any) {
        activeDownload = null;
        const msg = err?.message || "Failed to download Moodm update";
        const win = options.getMainWindow();
        if (win && !win.isDestroyed()) {
          win.webContents.send("updater:error", { message: msg });
        }
        return { success: false, error: msg };
      }
    }

    if (hasAppUpdateYml()) {
      try {
        await autoUpdater.downloadUpdate();
        return { success: true };
      } catch (err: any) {
        return { success: false, error: err?.message || "Failed to download update" };
      }
    }

    return { success: false, error: "No hay una actualización más reciente disponible." };
  });

  ipcMain.handle("updater:quit-and-install", async (event) => {
    assertTrusted(event);
    if (pendingUpdate) {
      return applyDownloadedUpdateAndQuit(pendingUpdate, options.beforeQuitForUpdate);
    }
    if (hasAppUpdateYml()) {
      setImmediate(() => {
        autoUpdater.quitAndInstall(false, true);
      });
      return true;
    }
    return false;
  });
}
