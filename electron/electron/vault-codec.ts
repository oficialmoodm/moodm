import crypto from "node:crypto";
import zlib from "node:zlib";

export const VAULT_MAGIC = "MDMPKG1"; // 7-byte header magic

export interface VaultContainerMeta {
  id: string;
  title: string;
  artist: string;
  album: string;
  durationMs: number;
  savedAt: string;
  coverData?: string;
  lyrics?: {
    syncedLyrics?: string | null;
    plainLyrics?: string | null;
    instrumental?: boolean;
  };
  audioMime: string;
}

export const MAX_VAULT_META_BYTES = 8 * 1024 * 1024;

export function packVaultContainerWithKey(
  meta: VaultContainerMeta,
  audioBuffer: Buffer,
  key: Buffer,
): Buffer {
  const metaJson = Buffer.from(JSON.stringify(meta), "utf8");
  const metaGzip = zlib.gzipSync(metaJson, { level: 6 });
  const metaIv = crypto.randomBytes(12);
  const metaCipher = crypto.createCipheriv("aes-256-gcm", key, metaIv);
  const encMeta = Buffer.concat([metaCipher.update(metaGzip), metaCipher.final()]);
  const metaTag = metaCipher.getAuthTag();

  const audioGzip = zlib.gzipSync(audioBuffer, { level: 6 });
  const audioIv = crypto.randomBytes(12);
  const audioCipher = crypto.createCipheriv("aes-256-gcm", key, audioIv);
  const encAudio = Buffer.concat([audioCipher.update(audioGzip), audioCipher.final()]);
  const audioTag = audioCipher.getAuthTag();

  const magicBuf = Buffer.from(VAULT_MAGIC, "utf8");
  const metaLenBuf = Buffer.alloc(4);
  metaLenBuf.writeUInt32BE(encMeta.length, 0);

  const audioLenBuf = Buffer.alloc(4);
  audioLenBuf.writeUInt32BE(encAudio.length, 0);

  return Buffer.concat([
    magicBuf,
    metaLenBuf,
    metaIv,
    metaTag,
    encMeta,
    audioLenBuf,
    audioIv,
    audioTag,
    encAudio,
  ]);
}

export function decryptVaultSlice(
  enc: Buffer,
  iv: Buffer,
  tag: Buffer,
  keys: Buffer[],
): { data: Buffer; keyUsed: Buffer } {
  for (const key of keys) {
    try {
      const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
      decipher.setAuthTag(tag);
      return { data: Buffer.concat([decipher.update(enc), decipher.final()]), keyUsed: key };
    } catch {
      // Try next fallback key if present
    }
  }
  throw new Error("No se pudo autenticar o descifrar el paquete Moodm.");
}

export function unpackVaultMetadataWithKeys(buf: Buffer, keys: Buffer[]): VaultContainerMeta {
  if (buf.length < 39 || buf.subarray(0, 7).toString("utf8") !== VAULT_MAGIC) {
    throw new Error("Formato de paquete Moodm no válido");
  }
  const metaLen = buf.readUInt32BE(7);
  if (metaLen <= 0 || metaLen > MAX_VAULT_META_BYTES || 39 + metaLen > buf.length) {
    throw new Error("Cabecera de metadatos Moodm corrupta o fuera de límites");
  }
  const metaIv = buf.subarray(11, 23);
  const metaTag = buf.subarray(23, 39);
  const encMeta = buf.subarray(39, 39 + metaLen);
  const { data: decMetaGzip } = decryptVaultSlice(encMeta, metaIv, metaTag, keys);
  const decMetaJson = zlib.gunzipSync(decMetaGzip);
  return JSON.parse(decMetaJson.toString("utf8")) as VaultContainerMeta;
}

export function unpackVaultFullWithKeys(
  buf: Buffer,
  keys: Buffer[],
): { meta: VaultContainerMeta; audio: Buffer } {
  const meta = unpackVaultMetadataWithKeys(buf, keys);
  const metaLen = buf.readUInt32BE(7);
  const offset = 39 + metaLen;
  if (offset + 32 > buf.length) {
    throw new Error("Cabecera de audio Moodm corrupta o incompleta");
  }
  const audioLen = buf.readUInt32BE(offset);
  if (audioLen <= 0 || offset + 32 + audioLen > buf.length) {
    throw new Error("Tamaño de audio Moodm corrupto o truncado");
  }
  const audioIv = buf.subarray(offset + 4, offset + 16);
  const audioTag = buf.subarray(offset + 16, offset + 32);
  const encAudio = buf.subarray(offset + 32, offset + 32 + audioLen);
  const { data: decAudioGzip } = decryptVaultSlice(encAudio, audioIv, audioTag, keys);
  const audio = zlib.gunzipSync(decAudioGzip);
  return { meta, audio };
}
