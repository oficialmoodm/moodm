import { gcm } from "@noble/ciphers/aes.js";

export const VAULT_ENVELOPE_MAGIC = "MDMMOB2"; // 7-byte header: Moodm Mobile Vault v2 AES-256-GCM
const NONCE_BYTES = 12;
const KEY_BYTES = 32;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function getRandomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  const c = globalThis.crypto;
  if (!c || typeof c.getRandomValues !== "function") {
    throw new Error("Secure CSPRNG (crypto.getRandomValues) is required for Vault encryption.");
  }
  c.getRandomValues(bytes);
  return bytes;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, Math.min(i + chunk, bytes.length)));
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function validateAesKey(key: Uint8Array): void {
  if (!(key instanceof Uint8Array) || key.length !== KEY_BYTES) {
    throw new Error(`AES-256-GCM key must be exactly ${KEY_BYTES} bytes.`);
  }
}

/**
 * Encrypts UTF-8 plaintext with AES-256-GCM and a random 96-bit nonce.
 * Format: base64( "MDMMOB2" (7B) || nonce (12B) || ciphertext || 16B GCM auth tag )
 */
export function encryptVaultPayload(plaintext: string, key: Uint8Array): string {
  validateAesKey(key);
  const nonce = getRandomBytes(NONCE_BYTES);
  const aad = encoder.encode(VAULT_ENVELOPE_MAGIC);
  const cipher = gcm(key, nonce, aad);
  const ciphertext = cipher.encrypt(encoder.encode(plaintext));

  const magicBytes = encoder.encode(VAULT_ENVELOPE_MAGIC);
  const envelope = new Uint8Array(magicBytes.length + nonce.length + ciphertext.length);
  envelope.set(magicBytes, 0);
  envelope.set(nonce, magicBytes.length);
  envelope.set(ciphertext, magicBytes.length + nonce.length);
  return bytesToBase64(envelope);
}

/**
 * Decrypts and authenticates an AES-256-GCM mobile vault envelope.
 * Throws if header magic is invalid or authentication tag verification fails.
 */
export function decryptVaultPayload(encodedEnvelope: string, key: Uint8Array): string {
  validateAesKey(key);
  const raw = base64ToBytes(encodedEnvelope.trim());
  const magicLen = VAULT_ENVELOPE_MAGIC.length;
  const minLen = magicLen + NONCE_BYTES + 16; // magic + nonce + 16B GCM tag
  if (raw.length < minLen) {
    throw new Error("Invalid or truncated Moodm encrypted vault envelope.");
  }
  const magic = decoder.decode(raw.subarray(0, magicLen));
  if (magic !== VAULT_ENVELOPE_MAGIC) {
    throw new Error("Unsupported vault envelope version.");
  }
  const nonce = raw.subarray(magicLen, magicLen + NONCE_BYTES);
  const ciphertext = raw.subarray(magicLen + NONCE_BYTES);
  const aad = encoder.encode(VAULT_ENVELOPE_MAGIC);
  const cipher = gcm(key, nonce, aad);
  const plainBytes = cipher.decrypt(ciphertext);
  return decoder.decode(plainBytes);
}

/** Computes a cryptographic SHA-256 hex digest using WebCrypto when available. */
export async function sha256Hex(input: string): Promise<string> {
  const bytes = encoder.encode(input);
  const subtle = globalThis.crypto?.subtle;
  if (subtle && typeof subtle.digest === "function") {
    const digest = await subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  // Synchronous fallback using authenticated nonce entropy marker when subtle is unavailable
  throw new Error("SHA-256 WebCrypto digest is unavailable in this runtime.");
}
