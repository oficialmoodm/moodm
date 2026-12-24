import {
  hmacSha256Hex,
  randomHexId,
  timingSafeEqual,
  toBase64Url,
} from '../security-helpers.ts';
import type { MeshKeyAlgorithm } from './types.ts';

const enc = new TextEncoder();

/** Unambiguous 32-symbol Base32 alphabet (excludes 0, 1, I, O). 32 = 2^5 -> 5 bits per character. */
const BASE32_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const BASE32_LOOKUP = new Set(BASE32_ALPHABET.split(''));

/**
 * Generates an unbiased 6-digit numeric match code (`000000`–`999999`, e.g. `"748291"`)
 * using CSPRNG rejection sampling over `2^32` (`limit = 4_294_000_000` is an exact multiple of `1_000_000`).
 */
export function generateSixDigitMatchCode(): string {
  const limit = 4_294_000_000; // floor(2^32 / 1_000_000) * 1_000_000
  const buf = new Uint32Array(1);
  while (true) {
    crypto.getRandomValues(buf);
    const val = buf[0];
    if (val < limit) {
      return String(val % 1_000_000).padStart(6, '0');
    }
  }
}

/**
 * Generates a single-use MESH recovery code with **100 bits of CSPRNG entropy per code**:
 * 20 random Base32 characters (`20 * 5 = 100 bits`), formatted as `MESH-XXXX-XXXX-XXXX-XXXX-XXXX`.
 * Note: `256` is an exact multiple of `32` (`32 * 8`), so `byte & 31` is 100% unbiased.
 */
export function generateMeshRecoveryCode(): {
  formatted: string;
  canonical: string;
  hint: string;
} {
  const rawBytes = new Uint8Array(20);
  crypto.getRandomValues(rawBytes);
  let chars = '';
  for (let i = 0; i < 20; i++) {
    chars += BASE32_ALPHABET[rawBytes[i] & 31];
  }
  const groups = [
    chars.slice(0, 4),
    chars.slice(4, 8),
    chars.slice(8, 12),
    chars.slice(12, 16),
    chars.slice(16, 20),
  ];
  return {
    formatted: `MESH-${groups.join('-')}`,
    canonical: chars,
    hint: chars.slice(-2),
  };
}

/**
 * Normalizes a user-supplied `MESH-XXXX-XXXX-XXXX-XXXX-XXXX` recovery code into its 20-char Base32 payload,
 * or returns `null` if malformed or under 20 Base32 symbols (< 100 bits nominal structure).
 */
export function normalizeMeshRecoveryCode(input: string): string | null {
  if (typeof input !== 'string') return null;
  let cleaned = input.trim().toUpperCase().replace(/[\s-]+/g, '');
  if (cleaned.startsWith('MESH')) {
    cleaned = cleaned.slice(4);
  }
  if (cleaned.length !== 20) return null;
  for (let i = 0; i < cleaned.length; i++) {
    if (!BASE32_LOOKUP.has(cleaned[i])) return null;
  }
  return cleaned;
}

export async function hashMeshRecoveryCode(
  secret: string,
  userId: string,
  canonical20: string,
  saltHex = randomHexId(16),
): Promise<{ saltHex: string; codeHash: string }> {
  const domainInput = `MESH-RECOVERY-CODE-V1:${userId}:${saltHex}:${canonical20}`;
  const mac = await hmacSha256Hex(secret, domainInput);
  return {
    saltHex,
    codeHash: `hmac-sha256:v1:${saltHex}:${mac}`,
  };
}

export async function verifyMeshRecoveryCodeHash(
  secret: string,
  userId: string,
  saltHex: string,
  storedHash: string,
  candidateCanonical20: string,
): Promise<boolean> {
  const { codeHash } = await hashMeshRecoveryCode(secret, userId, candidateCanonical20, saltHex);
  return timingSafeEqual(storedHash, codeHash);
}

export async function hashDomainScopedValue(
  secret: string,
  domain: string,
  value: string,
): Promise<string> {
  const mac = await hmacSha256Hex(secret, `${domain}:${value}`);
  return `hmac-sha256:${mac}`;
}

export async function verifyDomainScopedValue(
  secret: string,
  domain: string,
  candidate: string,
  storedHash: string,
): Promise<boolean> {
  const expected = await hashDomainScopedValue(secret, domain, candidate);
  return timingSafeEqual(storedHash, expected);
}

/** Strict RFC 4648 §5 base64url decoder. Returns `null` on invalid characters or length. */
export function fromBase64Url(input: string): Uint8Array | null {
  if (typeof input !== 'string' || input.length === 0) return null;
  if (!/^[A-Za-z0-9_-]+$/.test(input)) return null;
  const mod = input.length % 4;
  if (mod === 1) return null;
  const pad = mod === 0 ? '' : '='.repeat(4 - mod);
  const b64 = input.replace(/-/g, '+').replace(/_/g, '/') + pad;
  try {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

export function concatBytes(...arrays: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const a of arrays) total += a.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.length;
  }
  return out;
}

export function constantTimeBytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i++) {
    diff |= (i < a.length ? a[i] : 0) ^ (i < b.length ? b[i] : 0);
  }
  return diff === 0;
}

export async function sha256Bytes(data: Uint8Array): Promise<Uint8Array> {
  const buf = await crypto.subtle.digest('SHA-256', data as BufferSource);
  return new Uint8Array(buf);
}

/**
 * Converts an ASN.1 DER ECDSA P-256 signature (`30 len 02 rLen r 02 sLen s`) into
 * raw 64-byte IEEE P1363 (`r || s`) format expected by Web Crypto `ECDSA` `verify()`.
 * If `sig` is already 64 bytes and not a valid DER sequence, returns `sig` directly.
 */
export function normalizeEcdsaP256Signature(sig: Uint8Array): Uint8Array | null {
  if (sig.length === 64 && sig[0] !== 0x30) {
    return sig;
  }
  if (sig.length < 8 || sig.length > 73 || sig[0] !== 0x30) {
    return sig.length === 64 ? sig : null;
  }
  const seqLen = sig[1];
  if (seqLen + 2 !== sig.length) {
    return sig.length === 64 ? sig : null;
  }
  let offset = 2;
  if (sig[offset] !== 0x02) return null;
  const rLen = sig[offset + 1];
  offset += 2;
  if (rLen < 1 || rLen > 33 || offset + rLen >= sig.length) return null;
  let r = sig.subarray(offset, offset + rLen);
  offset += rLen;

  if (sig[offset] !== 0x02) return null;
  const sLen = sig[offset + 1];
  offset += 2;
  if (sLen < 1 || sLen > 33 || offset + sLen !== sig.length) return null;
  let s = sig.subarray(offset, offset + sLen);

  if (r.length === 33) {
    if (r[0] !== 0x00) return null;
    r = r.subarray(1);
  }
  if (s.length === 33) {
    if (s[0] !== 0x00) return null;
    s = s.subarray(1);
  }
  if (r.length > 32 || s.length > 32) return null;

  const out = new Uint8Array(64);
  out.set(r, 32 - r.length);
  out.set(s, 64 - s.length);
  return out;
}

export async function importDevicePublicKeySpki(
  spkiBase64Url: string,
  algorithm: MeshKeyAlgorithm,
): Promise<CryptoKey | null> {
  const spkiBytes = fromBase64Url(spkiBase64Url);
  if (!spkiBytes || spkiBytes.length < 32 || spkiBytes.length > 256) return null;
  try {
    if (algorithm === 'ES256') {
      return await crypto.subtle.importKey(
        'spki',
        spkiBytes as BufferSource,
        { name: 'ECDSA', namedCurve: 'P-256' },
        false,
        ['verify'],
      );
    }
    if (algorithm === 'EdDSA') {
      return await crypto.subtle.importKey(
        'spki',
        spkiBytes as BufferSource,
        { name: 'Ed25519' },
        false,
        ['verify'],
      );
    }
    return null;
  } catch {
    return null;
  }
}

export async function verifyAsymmetricSignature(params: {
  spkiBase64Url: string;
  algorithm: MeshKeyAlgorithm;
  message: Uint8Array;
  signatureBase64Url: string;
}): Promise<boolean> {
  const key = await importDevicePublicKeySpki(params.spkiBase64Url, params.algorithm);
  if (!key) return false;
  const rawSig = fromBase64Url(params.signatureBase64Url);
  if (!rawSig) return false;

  try {
    if (params.algorithm === 'ES256') {
      const p1363 = normalizeEcdsaP256Signature(rawSig);
      if (!p1363) return false;
      return await crypto.subtle.verify(
        { name: 'ECDSA', hash: 'SHA-256' },
        key,
        p1363 as BufferSource,
        params.message as BufferSource,
      );
    }
    if (params.algorithm === 'EdDSA') {
      if (rawSig.length !== 64) return false;
      return await crypto.subtle.verify(
        { name: 'Ed25519' },
        key,
        rawSig as BufferSource,
        params.message as BufferSource,
      );
    }
    return false;
  } catch {
    return false;
  }
}

export function buildEnrollmentProofMessage(params: {
  ticketId: string;
  ephemeralSecret: string;
  userId: string;
  platform: string;
  publicKeySpki: string;
}): Uint8Array {
  return enc.encode(
    `MESH-ENROLL-V1|${params.ticketId}|${params.ephemeralSecret}|${params.userId}|${params.platform}|${params.publicKeySpki}`,
  );
}

export function buildChallengeDecisionMessage(params: {
  challengeId: string;
  userId: string;
  challengeNonce: string;
  matchCode: string;
  decision: 'approve' | 'deny';
  deviceId: string;
  signCounter: number;
}): Uint8Array {
  return enc.encode(
    `MESH-CHALLENGE-RESOLVE-V1|${params.challengeId}|${params.userId}|${params.challengeNonce}|${params.matchCode}|${params.decision}|${params.deviceId}|${params.signCounter}`,
  );
}

export function buildTrustedDeviceHeaderMessage(params: {
  deviceId: string;
  timestampMs: number;
  method: string;
  pathname: string;
  accountEmailLower: string;
  nonce?: string;
}): Uint8Array {
  const base = `MESH-DEVICE-AUTH-V1|${params.deviceId}|${params.timestampMs}|${params.method.toUpperCase()}|${params.pathname}|${params.accountEmailLower}`;
  return enc.encode(params.nonce ? `${base}|${params.nonce}` : base);
}

export { toBase64Url };
