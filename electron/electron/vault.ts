import { app, BrowserWindow, ipcMain, safeStorage } from "electron";
import path from "node:path";
import fs from "node:fs";
import crypto from "node:crypto";
import {
  MAX_VAULT_META_BYTES,
  packVaultContainerWithKey,
  unpackVaultFullWithKeys,
  unpackVaultMetadataWithKeys,
  type VaultContainerMeta,
} from "./vault-codec.js";
import { moodmLyrics, moodmArtwork } from "./moodm-agent.js";

let cachedMasterKey: Buffer | null = null;
let cachedLegacyKey: Buffer | null = null;

/**
 * Generates or unwraps a random 256-bit AES master key protected by the OS keystore (`safeStorage`).
 */
function getVaultMasterKey(): Buffer {
  if (cachedMasterKey) return cachedMasterKey;

  const keyFile = path.join(app.getPath("userData"), "vault-master.bin");
  if (fs.existsSync(keyFile)) {
    try {
      const raw = fs.readFileSync(keyFile);
      if (safeStorage.isEncryptionAvailable()) {
        const b64 = safeStorage.decryptString(raw);
        const decoded = Buffer.from(b64, "base64");
        if (decoded.length === 32) {
          cachedMasterKey = decoded;
          return cachedMasterKey;
        }
      } else if (raw.length === 32) {
        cachedMasterKey = raw;
        return cachedMasterKey;
      }
    } catch {
      // Regenerate below if keystore entry cannot be read
    }
  }

  const generated = crypto.randomBytes(32);
  try {
    fs.mkdirSync(path.dirname(keyFile), { recursive: true });
    if (safeStorage.isEncryptionAvailable()) {
      fs.writeFileSync(keyFile, safeStorage.encryptString(generated.toString("base64")), { mode: 0o600 });
    } else {
      fs.writeFileSync(keyFile, generated, { mode: 0o600 });
    }
  } catch {
    // Keep per-session key in memory if disk write fails
  }
  cachedMasterKey = generated;
  return cachedMasterKey;
}

/** Legacy pre-keychain derivation kept read-only to migrate prior `.moodm` containers cleanly. */
function getLegacyReadKey(): Buffer {
  if (!cachedLegacyKey) {
    cachedLegacyKey = crypto.scryptSync("MoodmSecureContainerKey#2026", "MoodmVaultSalt-2026-MoodmKey", 32);
  }
  return cachedLegacyKey;
}

export function resolveVaultTempMediaPath(fileName: string): string | null {
  const clean = path.basename(decodeURIComponent(fileName || "").trim());
  if (!clean) return null;
  const dir = path.resolve(getTempPlayDir());
  const resolved = path.resolve(dir, clean);
  if (!resolved.startsWith(dir + path.sep) && resolved !== dir) return null;
  return fs.existsSync(resolved) ? resolved : null;
}

const activeTempFiles = new Map<string, string>();

export type SavedTrackMeta = VaultContainerMeta;

export interface VaultTrackSummary {
  trackId: string;
  title: string;
  artist: string;
  album: string;
  durationMs: number;
  savedAt: string;
  coverData?: string;
  hasLyrics: boolean;
  sizeBytes: number;
  filePath: string;
}

export function getVaultDir(): string {
  const base = process.env.LOCALAPPDATA || app.getPath("userData");
  const dir = path.join(base, "Moodm", "Vault");
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

export function getTempPlayDir(): string {
  const dir = path.join(app.getPath("temp"), "MoodmPlayback");
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

export function cleanupAllTemp(): void {
  try {
    const dir = getTempPlayDir();
    if (fs.existsSync(dir)) {
      const files = fs.readdirSync(dir);
      for (const file of files) {
        try {
          fs.unlinkSync(path.join(dir, file));
        } catch {}
      }
    }
    activeTempFiles.clear();
  } catch (err) {
    console.warn("[Vault] cleanupAllTemp error:", err);
  }
}

function sanitizeId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_\-]/g, "_").slice(0, 80);
}

function packContainer(meta: SavedTrackMeta, audioBuffer: Buffer): Buffer {
  return packVaultContainerWithKey(meta, audioBuffer, getVaultMasterKey());
}

function unpackMetadataOnly(buf: Buffer): SavedTrackMeta {
  return unpackVaultMetadataWithKeys(buf, [getVaultMasterKey(), getLegacyReadKey()]) as SavedTrackMeta;
}

function unpackFullContainer(buf: Buffer): { meta: SavedTrackMeta; audio: Buffer } {
  return unpackVaultFullWithKeys(buf, [getVaultMasterKey(), getLegacyReadKey()]) as {
    meta: SavedTrackMeta;
    audio: Buffer;
  };
}

export function registerVaultIpc(mainWindow: BrowserWindow | null): void {
  try {
    ipcMain.removeHandler("vault:save-track");
    ipcMain.removeHandler("vault:list-tracks");
    ipcMain.removeHandler("vault:unpack-for-play");
    ipcMain.removeHandler("vault:cleanup-play");
  } catch {}

  const isTrustedSender = (event: Electron.IpcMainInvokeEvent) =>
    !mainWindow ||
    (event.sender.id === mainWindow.webContents.id &&
      event.senderFrame === mainWindow.webContents.mainFrame);

  // 1. Save track to vault
  ipcMain.handle("vault:save-track", async (event, input: {
    trackId: string;
    title: string;
    artist: string;
    album?: string;
    durationMs?: number;
    coverData?: string;
    lyrics?: { syncedLyrics?: string | null; plainLyrics?: string | null; instrumental?: boolean };
    audioBase64?: string;
    audioMime?: string;
  }) => {
    try {
      if (!isTrustedSender(event)) {
        return { ok: false, error: "Acceso denegado." };
      }
      if (!input?.trackId || !input.title) {
        return { ok: false, error: "Datos de canción incompletos" };
      }

      const vaultDir = getVaultDir();
      const safe = sanitizeId(input.trackId);
      const filePath = path.join(vaultDir, `${safe}.moodm`);

      // If audioBase64 wasn't provided directly, check if we have it or if already exists
      let audioBuffer: Buffer;
      if (input.audioBase64) {
        audioBuffer = Buffer.from(input.audioBase64, "base64");
      } else if (fs.existsSync(filePath)) {
        // Already packaged
        return { ok: true, path: filePath, alreadyExisted: true };
      } else {
        return { ok: false, error: "No se proporcionó el búfer de audio para empaquetar" };
      }

      // If lyrics not provided, attempt to fetch
      let lyrics = input.lyrics;
      if (!lyrics?.syncedLyrics && !lyrics?.plainLyrics) {
        try {
          const fetched = await moodmLyrics(input.title, input.artist || "", Number.isFinite(input.durationMs) && (input.durationMs || 0) > 0 ? Math.round(input.durationMs!) : 0);
          if (fetched) {
            lyrics = {
              syncedLyrics: fetched.syncedLyrics,
              plainLyrics: fetched.plainLyrics,
              instrumental: fetched.instrumental,
            };
          }
        } catch {}
      }

      // If cover art not provided or is relative/filename, resolve
      let coverData = input.coverData || "";
      if (coverData && !coverData.startsWith("data:") && !coverData.startsWith("http")) {
        const art = moodmArtwork(coverData);
        if (art) coverData = art;
      }

      const meta: SavedTrackMeta = {
        id: input.trackId,
        title: input.title,
        artist: input.artist || "Desconocido",
        album: input.album || "Sencillo",
        durationMs: input.durationMs || 0,
        savedAt: new Date().toISOString(),
        coverData,
        lyrics,
        audioMime: input.audioMime || "audio/webm",
      };

      const container = packContainer(meta, audioBuffer);
      fs.writeFileSync(filePath, container);

      // Notify renderer
      try {
        mainWindow?.webContents.send("vault:saved", {
          trackId: meta.id,
          title: meta.title,
          artist: meta.artist,
          album: meta.album,
          durationMs: meta.durationMs,
          savedAt: meta.savedAt,
          coverData: meta.coverData,
          hasLyrics: Boolean(lyrics?.syncedLyrics || lyrics?.plainLyrics),
          sizeBytes: container.length,
          filePath,
        });
      } catch {}

      return { ok: true, path: filePath };
    } catch (err: any) {
      console.error("[Vault] Error saving track:", err);
      return { ok: false, error: err?.message || "Error al cifrar y comprimir archivo" };
    }
  });

  // 2. List tracks in vault
  ipcMain.handle("vault:list-tracks", async (event) => {
    try {
      if (!isTrustedSender(event)) return [];
      const vaultDir = getVaultDir();
      if (!fs.existsSync(vaultDir)) return [];
      const files = fs.readdirSync(vaultDir).filter((f) => f.endsWith(".moodm"));
      const list: VaultTrackSummary[] = [];

      for (const file of files) {
        try {
          const filePath = path.join(vaultDir, file);
          const stat = fs.statSync(filePath);
          const fd = fs.openSync(filePath, "r");
          // Read header (magic + meta length + meta iv + meta tag) to read encMeta
          const header = Buffer.alloc(39);
          fs.readSync(fd, header, 0, 39, 0);
          const metaLen = header.readUInt32BE(7);
          if (metaLen <= 0 || metaLen > MAX_VAULT_META_BYTES) {
            fs.closeSync(fd);
            continue;
          }
          const fullMetaBuf = Buffer.alloc(39 + metaLen);
          header.copy(fullMetaBuf, 0, 0, 39);
          fs.readSync(fd, fullMetaBuf, 39, metaLen, 39);
          fs.closeSync(fd);

          const meta = unpackMetadataOnly(fullMetaBuf);
          list.push({
            trackId: meta.id,
            title: meta.title,
            artist: meta.artist,
            album: meta.album,
            durationMs: meta.durationMs,
            savedAt: meta.savedAt,
            coverData: meta.coverData,
            hasLyrics: Boolean(meta.lyrics?.syncedLyrics || meta.lyrics?.plainLyrics),
            sizeBytes: stat.size,
            filePath,
          });
        } catch (e) {
          console.warn("[Vault] Could not read metadata from", file, e);
        }
      }

      // Sort newest first
      list.sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt));
      return list;
    } catch (err) {
      console.error("[Vault] list-tracks error:", err);
      return [];
    }
  });

  // 3. Unpack and decrypt for playback
  ipcMain.handle("vault:unpack-for-play", async (event, trackId: string) => {
    try {
      if (!isTrustedSender(event)) return { ok: false, error: "Acceso denegado." };
      if (!trackId) return { ok: false, error: "trackId requerido" };
      const vaultDir = getVaultDir();
      const safe = sanitizeId(trackId);
      const filePath = path.join(vaultDir, `${safe}.moodm`);

      if (!fs.existsSync(filePath)) {
        return { ok: false, error: "Archivo de canción cifrada no encontrado en la bóveda" };
      }

      // Clean up any previously playing temp file for this track
      if (activeTempFiles.has(trackId)) {
        try {
          fs.unlinkSync(activeTempFiles.get(trackId)!);
        } catch {}
        activeTempFiles.delete(trackId);
      }

      const fileBuf = fs.readFileSync(filePath);
      const { meta, audio } = unpackFullContainer(fileBuf);

      // Determine extension
      let ext = ".webm";
      if (meta.audioMime.includes("mp4") || meta.audioMime.includes("m4a")) ext = ".m4a";
      else if (meta.audioMime.includes("mpeg") || meta.audioMime.includes("mp3")) ext = ".mp3";
      else if (meta.audioMime.includes("ogg") || meta.audioMime.includes("opus")) ext = ".opus";
      else if (meta.audioMime.includes("wav")) ext = ".wav";

      const tempDir = getTempPlayDir();
      const tempPath = path.join(tempDir, `${safe}-${Date.now()}${ext}`);
      fs.writeFileSync(tempPath, audio, { mode: 0o600 });

      activeTempFiles.set(trackId, tempPath);

      return {
        ok: true,
        track: {
          id: meta.id,
          title: meta.title,
          artist: meta.artist,
          album: meta.album,
          durationMs: meta.durationMs,
          coverUrl: meta.coverData,
          lyrics: meta.lyrics,
          localPlayUrl: `moodm-media://vault/${encodeURIComponent(path.basename(tempPath))}`,
          mimeType: meta.audioMime,
        },
      };
    } catch (err: any) {
      console.error("[Vault] unpack-for-play error:", err);
      return { ok: false, error: err?.message || "Error al descifrar y descomprimir" };
    }
  });

  // 4. Cleanup temporary playback files (called on finish / stop)
  ipcMain.handle("vault:cleanup-play", async (event, trackId?: string) => {
    try {
      if (!isTrustedSender(event)) return { ok: false };
      if (trackId && activeTempFiles.has(trackId)) {
        const file = activeTempFiles.get(trackId);
        if (file && fs.existsSync(file)) {
          fs.unlinkSync(file);
        }
        activeTempFiles.delete(trackId);
        return { ok: true };
      } else if (!trackId) {
        cleanupAllTemp();
        return { ok: true };
      }
      return { ok: true };
    } catch (err) {
      console.warn("[Vault] cleanup-play error:", err);
      return { ok: false };
    }
  });
}
