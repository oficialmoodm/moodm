import { p256 } from '@noble/curves/p256';
import { sha256 } from '@noble/hashes/sha2';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils';

const enc = new TextEncoder();

/** ASN.1 DER SubjectPublicKeyInfo prefix for uncompressed NIST P-256 public key (65 bytes). */
const P256_SPKI_PREFIX = new Uint8Array([
  0x30, 0x59, 0x30, 0x13, 0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01,
  0x06, 0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x03, 0x01, 0x07, 0x03, 0x42, 0x00,
]);

export function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function randomNonceBase64Url(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    const priv = p256.utils.randomPrivateKey();
    bytes.set(priv.subarray(0, Math.min(byteLength, priv.length)));
  }
  return toBase64Url(bytes);
}

export interface MobileHardwareKeyPair {
  privateKeyHex: string;
  publicKeySpkiBase64Url: string;
  keyAlgorithm: 'ES256';
}

/**
 * Generates an ECDSA P-256 (`ES256`) keypair and exports the public key as
 * standard 91-byte ASN.1 DER SubjectPublicKeyInfo (`base64url`), matching
 * Web Crypto `crypto.subtle.importKey('spki', ...)` in `accounts/src/mesh/crypto.ts`.
 */
export function generateMobileKeyPair(): MobileHardwareKeyPair {
  const privBytes = p256.utils.randomPrivateKey();
  const uncompressedPub = p256.getPublicKey(privBytes, false); // 65 bytes (`0x04 || X || Y`)
  const spki = new Uint8Array(P256_SPKI_PREFIX.length + uncompressedPub.length);
  spki.set(P256_SPKI_PREFIX, 0);
  spki.set(uncompressedPub, P256_SPKI_PREFIX.length);

  return {
    privateKeyHex: bytesToHex(privBytes),
    publicKeySpkiBase64Url: toBase64Url(spki),
    keyAlgorithm: 'ES256',
  };
}

function signP256Message(privateKeyHex: string, messageUtf8: string): string {
  const privBytes = hexToBytes(privateKeyHex);
  const msgHash = sha256(enc.encode(messageUtf8));
  const sig = p256.sign(msgHash, privBytes, { lowS: true });
  return toBase64Url(sig.toCompactRawBytes()); // 64-byte IEEE P1363 `r || s`
}

export function signEnrollmentProof(params: {
  privateKeyHex: string;
  ticketId: string;
  ephemeralSecret: string;
  userId: string;
  platform: 'ios' | 'android';
  publicKeySpki: string;
}): string {
  const msg = `MESH-ENROLL-V1|${params.ticketId}|${params.ephemeralSecret}|${params.userId}|${params.platform}|${params.publicKeySpki}`;
  return signP256Message(params.privateKeyHex, msg);
}

export function signChallengeDecision(params: {
  privateKeyHex: string;
  challengeId: string;
  userId: string;
  challengeNonce: string;
  matchCode: string;
  decision: 'approve' | 'deny';
  deviceId: string;
  signCounter: number;
}): string {
  const effectiveCode = params.decision === 'approve' ? params.matchCode : 'DENY';
  const msg = `MESH-CHALLENGE-RESOLVE-V1|${params.challengeId}|${params.userId}|${params.challengeNonce}|${effectiveCode}|${params.decision}|${params.deviceId}|${params.signCounter}`;
  return signP256Message(params.privateKeyHex, msg);
}

export function buildSignedDeviceHeaders(params: {
  privateKeyHex: string;
  deviceId: string;
  method: string;
  pathname: string;
  accountEmail: string;
}): Record<string, string> {
  const timestampMs = Date.now();
  const nonce = randomNonceBase64Url(16);
  const emailLower = params.accountEmail.trim().toLowerCase();
  const msg = `MESH-DEVICE-AUTH-V1|${params.deviceId}|${timestampMs}|${params.method.toUpperCase()}|${params.pathname}|${emailLower}|${nonce}`;
  const signature = signP256Message(params.privateKeyHex, msg);

  return {
    'X-Mesh-Device-Id': params.deviceId,
    'X-Mesh-Device-Timestamp': String(timestampMs),
    'X-Mesh-Device-Nonce': nonce,
    'X-Mesh-Device-Signature': signature,
    'X-Mesh-Account-Email': emailLower,
  };
}

export interface ParsedEnrollmentQr {
  ticketId: string;
  ephemeralSecret: string;
}

/** Strictly parses `mesh://enroll?ticket=<id>&secret=<secret>` QR payloads. */
export function parseEnrollmentQrUri(raw: string): ParsedEnrollmentQr | null {
  try {
    const trimmed = raw.trim();
    if (!trimmed.toLowerCase().startsWith('mesh://enroll')) return null;
    const parsed = new URL(trimmed);
    const ticketId = parsed.searchParams.get('ticket')?.trim() || '';
    const ephemeralSecret = parsed.searchParams.get('secret')?.trim() || '';
    if (!ticketId || !ephemeralSecret) return null;
    return { ticketId, ephemeralSecret };
  } catch {
    return null;
  }
}
