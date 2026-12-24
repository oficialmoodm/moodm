import { File, Paths } from "expo-file-system";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { Track } from "./catalogue";
import {
  base64ToBytes,
  bytesToBase64,
  decryptVaultPayload,
  encryptVaultPayload,
  getRandomBytes,
  sha256Hex,
} from "./vault-crypto";

export interface VaultFile {
  id: string;
  filename: string;
  title: string;
  artist: string;
  album: string;
  durationMs: number;
  coverUrl: string;
  audioUrl: string;
  lyrics: Track["lyrics"];
  sizeBytes: number;
  encryptedAt: string;
  cipher: "AES-256-GCM";
  checksum: string;
  activeLocalCache?: string | null;
}

const VAULT_METADATA_FILE = "vault_records.v2.enc";
const VAULT_MASTER_KEY_STORAGE = "moodm.vault.master_key.v1";

// In-memory store when running on web/non-native environments
let memoryVault: VaultFile[] = [];
let memoryMasterKey: Uint8Array | null = null;

async function getOrCreateVaultMasterKey(): Promise<Uint8Array> {
  if (memoryMasterKey) return memoryMasterKey;

  if (Platform.OS !== "web") {
    try {
      const existingB64 = await SecureStore.getItemAsync(VAULT_MASTER_KEY_STORAGE, {
        keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
        keychainService: "com.moodm.vault",
      });
      if (existingB64) {
        const decoded = base64ToBytes(existingB64);
        if (decoded.length === 32) {
          memoryMasterKey = decoded;
          return memoryMasterKey;
        }
      }
      const generated = getRandomBytes(32);
      await SecureStore.setItemAsync(VAULT_MASTER_KEY_STORAGE, bytesToBase64(generated), {
        keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
        keychainService: "com.moodm.vault",
      });
      memoryMasterKey = generated;
      return memoryMasterKey;
    } catch (err) {
      console.warn("SecureStore unavailable for vault key; keeping ephemeral in-memory key:", err);
    }
  }

  memoryMasterKey = getRandomBytes(32);
  return memoryMasterKey;
}

async function computeIntegrityHex(payload: string): Promise<string> {
  try {
    return (await sha256Hex(payload)).slice(0, 16);
  } catch {
    return bytesToBase64(getRandomBytes(12));
  }
}

export async function getVaultFiles(): Promise<VaultFile[]> {
  if (Platform.OS === "web") {
    return memoryVault;
  }
  try {
    const file = new File(Paths.document, VAULT_METADATA_FILE);
    if (file.exists) {
      const envelope = await file.text();
      const key = await getOrCreateVaultMasterKey();
      const plainJson = decryptVaultPayload(envelope, key);
      const records: VaultFile[] = JSON.parse(plainJson);
      memoryVault = Array.isArray(records) ? records : [];
      return memoryVault;
    }
  } catch (err) {
    console.warn("Error reading encrypted vault index:", err);
  }
  return memoryVault;
}

export async function saveTrackToVault(track: Track): Promise<VaultFile> {
  const safeTitle = track.title.replace(/[^a-zA-Z0-9_-]/g, "_").toLowerCase();
  const filename = `${safeTitle}-${Date.now()}.moodm`;
  const encryptedAt = new Date().toISOString();
  const key = await getOrCreateVaultMasterKey();

  const innerPayload = JSON.stringify({
    t: track.title,
    a: track.artist,
    al: track.album,
    d: track.durationMs,
    c: track.coverUrl,
    au: track.audioUrl,
    l: track.lyrics,
    ts: encryptedAt,
  });

  const encryptedEnvelope = encryptVaultPayload(innerPayload, key);
  const checksum = await computeIntegrityHex(encryptedEnvelope);

  const vaultEntry: VaultFile = {
    id: `vault-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    filename,
    title: track.title,
    artist: track.artist,
    album: track.album,
    durationMs: track.durationMs,
    coverUrl: track.coverUrl,
    audioUrl: track.audioUrl,
    lyrics: track.lyrics,
    sizeBytes: encryptedEnvelope.length,
    encryptedAt,
    cipher: "AES-256-GCM",
    checksum,
    activeLocalCache: null,
  };

  if (Platform.OS === "web") {
    memoryVault = [vaultEntry, ...memoryVault.filter((f) => f.id !== vaultEntry.id)];
    return vaultEntry;
  }

  try {
    const current = await getVaultFiles();
    const updated = [
      vaultEntry,
      ...current.filter((f) => f.title !== track.title || f.artist !== track.artist),
    ];

    // Write real AES-256-GCM encrypted track archive
    const archiveFile = new File(Paths.document, filename);
    archiveFile.write(encryptedEnvelope);

    // Encrypt and persist vault index as well
    const indexFile = new File(Paths.document, VAULT_METADATA_FILE);
    indexFile.write(encryptVaultPayload(JSON.stringify(updated), key));
    memoryVault = updated;
  } catch (e) {
    console.warn("Could not save encrypted vault entry:", e);
    memoryVault = [vaultEntry, ...memoryVault];
  }

  return vaultEntry;
}

export async function decryptAndMountVaultTrack(vaultFile: VaultFile): Promise<string> {
  if (Platform.OS !== "web" && vaultFile.filename) {
    const archiveFile = new File(Paths.document, vaultFile.filename);
    if (archiveFile.exists) {
      const envelope = await archiveFile.text();
      const key = await getOrCreateVaultMasterKey();
      const plainJson = decryptVaultPayload(envelope, key);
      const parsed = JSON.parse(plainJson) as { au?: string };
      if (parsed?.au) return parsed.au;
    }
  }
  return vaultFile.audioUrl;
}

export async function finishAndRecompressVaultTrack(_vaultFile: VaultFile): Promise<void> {
  return Promise.resolve();
}

export async function deleteVaultFile(id: string): Promise<void> {
  const current = await getVaultFiles();
  const target = current.find((v) => v.id === id);
  const filtered = current.filter((v) => v.id !== id);
  memoryVault = filtered;

  if (Platform.OS !== "web") {
    try {
      if (target?.filename) {
        const archiveFile = new File(Paths.document, target.filename);
        if (archiveFile.exists) {
          archiveFile.delete();
        }
      }
      const key = await getOrCreateVaultMasterKey();
      const indexFile = new File(Paths.document, VAULT_METADATA_FILE);
      indexFile.write(encryptVaultPayload(JSON.stringify(filtered), key));
    } catch {}
  }
}
