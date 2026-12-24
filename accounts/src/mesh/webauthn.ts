import { isLocalOrigin } from '../security-helpers.ts';
import {
  concatBytes,
  constantTimeBytesEqual,
  fromBase64Url,
  importDevicePublicKeySpki,
  sha256Bytes,
  toBase64Url,
  verifyAsymmetricSignature,
} from './crypto.ts';
import type { MeshEnvironment, MeshKeyAlgorithm } from './types.ts';

const enc = new TextEncoder();
const dec = new TextDecoder('utf-8', { fatal: true });

// ASN.1 DER SubjectPublicKeyInfo headers for P-256 uncompressed point (65B) and Ed25519 key (32B).
const P256_SPKI_PREFIX = new Uint8Array([
  0x30, 0x59, 0x30, 0x13, 0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01,
  0x06, 0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x03, 0x01, 0x07, 0x03, 0x42, 0x00,
]);
const ED25519_SPKI_PREFIX = new Uint8Array([
  0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x21, 0x00,
]);

export interface WebAuthnPolicyConfig {
  rpId: string;
  rpName: string;
  portalUrl: string;
  allowedOrigins: string[];
  iosAppIds: string[];
  androidApkKeyHashes: string[];
}

/**
 * Resolves the strict, explicit WebAuthn Relying Party & Origin allowlist.
 * Never permits wildcard subdomains (`*.moodm.app`): every origin must be explicitly listed
 * and domain-compatible with `rpId`.
 */
export function resolveWebAuthnConfig(env: MeshEnvironment): WebAuthnPolicyConfig {
  const localDev = isLocalOrigin(env.AUTH_URL || '') && env.MESH_RP_ID === 'localhost';
  const rpId = localDev ? 'localhost' : (env.MESH_RP_ID || 'moodm.app').trim().toLowerCase();
  const portalUrl = (env.MESH_PORTAL_URL || 'https://mesh.moodm.app').trim().replace(/\/+$/, '');

  const originSet = new Set<string>();
  if (localDev) {
    originSet.add('http://localhost:3000');
    originSet.add('http://localhost:5173');
  } else if (rpId === 'moodm.app') {
    originSet.add('https://moodm.app');
    originSet.add('https://www.moodm.app');
    originSet.add('https://mesh.moodm.app');
  }

  if (env.MESH_WEBAUTHN_ALLOWED_ORIGINS) {
    for (const raw of env.MESH_WEBAUTHN_ALLOWED_ORIGINS.split(',')) {
      const candidate = raw.trim().replace(/\/+$/, '');
      if (!candidate || candidate.includes('*')) continue;
      if (isValidExplicitWebOriginForRpId(candidate, rpId, localDev)) {
        originSet.add(candidate);
      }
    }
  }

  const androidApkKeyHashes: string[] = [];
  if (env.MESH_ANDROID_APK_KEY_HASHES) {
    for (const raw of env.MESH_ANDROID_APK_KEY_HASHES.split(',')) {
      const hash = raw.trim().replace(/^android:apk-key-hash:/, '');
      if (/^[A-Za-z0-9_-]{43,44}$/.test(hash)) {
        androidApkKeyHashes.push(hash);
        originSet.add(`android:apk-key-hash:${hash}`);
      }
    }
  }

  const iosAppIds: string[] = [];
  if (env.MESH_IOS_APP_IDS) {
    for (const raw of env.MESH_IOS_APP_IDS.split(',')) {
      const appId = raw.trim();
      if (/^[A-Z0-9]{10}\.[A-Za-z0-9.-]+$/.test(appId)) {
        iosAppIds.push(appId);
      }
    }
  }

  return {
    rpId,
    rpName: 'Moodm · MESH Identity',
    portalUrl,
    allowedOrigins: Array.from(originSet),
    iosAppIds,
    androidApkKeyHashes,
  };
}

function isValidExplicitWebOriginForRpId(
  origin: string,
  rpId: string,
  allowLocalHttp: boolean,
): boolean {
  try {
    const u = new URL(origin);
    if (u.pathname !== '/' || u.search || u.hash || u.username || u.password) return false;
    if (u.protocol === 'https:') {
      return u.hostname === rpId || u.hostname.endsWith(`.${rpId}`);
    }
    if (allowLocalHttp && u.protocol === 'http:' && u.hostname === 'localhost' && rpId === 'localhost') {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/* ───────────────────── Bounded Deterministic CBOR Decoder (RFC 8949) ───────────────────── */

const MAX_CBOR_BYTES = 16_384;
const MAX_CBOR_DEPTH = 8;
const MAX_CBOR_ITEMS = 128;

type CborValue =
  | number
  | string
  | boolean
  | null
  | Uint8Array
  | CborValue[]
  | Map<number | string, CborValue>;

class CborReader {
  private offset = 0;
  private itemsRead = 0;
  private readonly buf: Uint8Array;

  constructor(buf: Uint8Array) {
    this.buf = buf;
  }

  public remaining(): number {
    return this.buf.length - this.offset;
  }

  public readItem(depth = 0): CborValue {
    if (depth > MAX_CBOR_DEPTH) throw new Error('CBOR nesting depth exceeded');
    if (++this.itemsRead > MAX_CBOR_ITEMS) throw new Error('CBOR item count exceeded');
    if (this.offset >= this.buf.length) throw new Error('Unexpected end of CBOR input');

    const initial = this.buf[this.offset++];
    const major = initial >> 5;
    const addl = initial & 0x1f;
    const arg = this.readArgument(addl);

    switch (major) {
      case 0: // Unsigned integer
        return arg;
      case 1: // Negative integer (-1 - arg)
        return -1 - arg;
      case 2: { // Byte string
        if (arg > this.remaining()) throw new Error('CBOR byte string truncated');
        const slice = this.buf.slice(this.offset, this.offset + arg);
        this.offset += arg;
        return slice;
      }
      case 3: { // Text string
        if (arg > this.remaining()) throw new Error('CBOR text string truncated');
        const slice = this.buf.subarray(this.offset, this.offset + arg);
        this.offset += arg;
        return dec.decode(slice);
      }
      case 4: { // Array
        if (arg > MAX_CBOR_ITEMS) throw new Error('CBOR array too large');
        const arr: CborValue[] = [];
        for (let i = 0; i < arg; i++) {
          arr.push(this.readItem(depth + 1));
        }
        return arr;
      }
      case 5: { // Map
        if (arg > MAX_CBOR_ITEMS) throw new Error('CBOR map too large');
        const map = new Map<number | string, CborValue>();
        for (let i = 0; i < arg; i++) {
          const k = this.readItem(depth + 1);
          if (typeof k !== 'number' && typeof k !== 'string') {
            throw new Error('Unsupported CBOR map key type');
          }
          const v = this.readItem(depth + 1);
          map.set(k, v);
        }
        return map;
      }
      case 7: { // Simple / Booleans / Null
        if (addl === 20) return false;
        if (addl === 21) return true;
        if (addl === 22 || addl === 23) return null;
        throw new Error('Unsupported CBOR simple/float value');
      }
      default:
        throw new Error(`Unsupported CBOR major type ${major}`);
    }
  }

  private readArgument(addl: number): number {
    if (addl < 24) return addl;
    if (addl === 24) {
      if (this.remaining() < 1) throw new Error('CBOR uint8 truncated');
      return this.buf[this.offset++];
    }
    if (addl === 25) {
      if (this.remaining() < 2) throw new Error('CBOR uint16 truncated');
      const v = (this.buf[this.offset] << 8) | this.buf[this.offset + 1];
      this.offset += 2;
      return v;
    }
    if (addl === 26) {
      if (this.remaining() < 4) throw new Error('CBOR uint32 truncated');
      const v =
        (this.buf[this.offset] * 0x1000000) +
        ((this.buf[this.offset + 1] << 16) |
          (this.buf[this.offset + 2] << 8) |
          this.buf[this.offset + 3]);
      this.offset += 4;
      return v;
    }
    throw new Error('Indefinite or 64-bit CBOR lengths are not permitted');
  }
}

/* ───────────────────── WebAuthn Level 3 AuthenticatorData & COSE Parser ───────────────────── */

export interface ParsedAuthData {
  rpIdHash: Uint8Array;
  flags: number;
  userPresent: boolean;
  userVerified: boolean;
  backupEligible: boolean;
  backupState: boolean;
  attestedCredentialDataPresent: boolean;
  signCount: number;
  aaguid?: string;
  credentialIdBytes?: Uint8Array;
  cosePublicKeySpki?: string;
  coseAlgorithm?: -7 | -8;
  keyAlgorithm?: MeshKeyAlgorithm;
}

function formatUuid(bytes16: Uint8Array): string {
  const hex = Array.from(bytes16, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

function coseMapToSpki(cose: Map<number | string, CborValue>): {
  spkiBase64Url: string;
  coseAlgorithm: -7 | -8;
  keyAlgorithm: MeshKeyAlgorithm;
} {
  const kty = cose.get(1);
  const alg = cose.get(3);

  // COSE Key Type 2 (EC2), Algorithm -7 (ES256), Curve 1 (P-256)
  if (kty === 2 && alg === -7) {
    const crv = cose.get(-1);
    const x = cose.get(-2);
    const y = cose.get(-3);
    if (
      crv !== 1 ||
      !(x instanceof Uint8Array) ||
      !(y instanceof Uint8Array) ||
      x.length !== 32 ||
      y.length !== 32
    ) {
      throw new Error('Invalid COSE ES256 P-256 public key parameters');
    }
    const uncompressedPoint = concatBytes(new Uint8Array([0x04]), x, y);
    const spki = concatBytes(P256_SPKI_PREFIX, uncompressedPoint);
    return {
      spkiBase64Url: toBase64Url(spki),
      coseAlgorithm: -7,
      keyAlgorithm: 'ES256',
    };
  }

  // COSE Key Type 1 (OKP), Algorithm -8 (EdDSA), Curve 6 (Ed25519)
  if (kty === 1 && alg === -8) {
    const crv = cose.get(-1);
    const x = cose.get(-2);
    if (crv !== 6 || !(x instanceof Uint8Array) || x.length !== 32) {
      throw new Error('Invalid COSE EdDSA Ed25519 public key parameters');
    }
    const spki = concatBytes(ED25519_SPKI_PREFIX, x);
    return {
      spkiBase64Url: toBase64Url(spki),
      coseAlgorithm: -8,
      keyAlgorithm: 'EdDSA',
    };
  }

  throw new Error('Unsupported COSE key algorithm (only ES256 -7 and EdDSA -8 are accepted)');
}

export function parseAuthenticatorData(
  authData: Uint8Array,
  expectAttestedCredential: boolean,
): ParsedAuthData {
  if (authData.length < 37) {
    throw new Error('AuthenticatorData shorter than 37 bytes');
  }
  const rpIdHash = authData.slice(0, 32);
  const flags = authData[32];
  const userPresent = (flags & 0x01) !== 0;
  const userVerified = (flags & 0x04) !== 0;
  const backupEligible = (flags & 0x08) !== 0;
  const backupState = (flags & 0x10) !== 0;
  const attestedCredentialDataPresent = (flags & 0x40) !== 0;
  const extensionDataIncluded = (flags & 0x80) !== 0;

  // WebAuthn Level 3 §6.5: Backup State (BS) MUST NOT be 1 when Backup Eligibility (BE) is 0.
  if (backupState && !backupEligible) {
    throw new Error('Invalid WebAuthn Level 3 flags: BS=1 while BE=0');
  }

  if (!expectAttestedCredential) {
    if (attestedCredentialDataPresent) {
      throw new Error('Unexpected attested credential data (AT=1) on assertion');
    }
    if (!extensionDataIncluded && authData.length !== 37) {
      throw new Error('Unexpected trailing bytes in AuthenticatorData');
    }
  }

  const signCount =
    (authData[33] * 0x1000000) +
    ((authData[34] << 16) | (authData[35] << 8) | authData[36]);

  const parsed: ParsedAuthData = {
    rpIdHash,
    flags,
    userPresent,
    userVerified,
    backupEligible,
    backupState,
    attestedCredentialDataPresent,
    signCount,
  };

  if (expectAttestedCredential) {
    if (!attestedCredentialDataPresent) {
      throw new Error('Missing attested credential data (AT=0) on registration');
    }
    if (authData.length < 55) {
      throw new Error('Truncated attested credential data');
    }
    const aaguidBytes = authData.slice(37, 53);
    const credIdLen = (authData[53] << 8) | authData[54];
    if (credIdLen < 16 || credIdLen > 1023 || 55 + credIdLen >= authData.length) {
      throw new Error('Invalid WebAuthn credentialId length');
    }
    const credentialIdBytes = authData.slice(55, 55 + credIdLen);
    const coseBytes = authData.subarray(55 + credIdLen);
    if (coseBytes.length > MAX_CBOR_BYTES) {
      throw new Error('Oversized COSE public key');
    }
    const reader = new CborReader(coseBytes);
    const coseVal = reader.readItem();
    if (!(coseVal instanceof Map)) {
      throw new Error('COSE public key is not a CBOR map');
    }
    const { spkiBase64Url, coseAlgorithm, keyAlgorithm } = coseMapToSpki(coseVal);
    parsed.aaguid = formatUuid(aaguidBytes);
    parsed.credentialIdBytes = credentialIdBytes;
    parsed.cosePublicKeySpki = spkiBase64Url;
    parsed.coseAlgorithm = coseAlgorithm;
    parsed.keyAlgorithm = keyAlgorithm;
  }

  return parsed;
}

interface VerifiedClientData {
  rawBytes: Uint8Array;
  origin: string;
}

function verifyClientDataJson(params: {
  clientDataJSONBase64Url: string;
  expectedType: 'webauthn.create' | 'webauthn.get';
  expectedChallenge: string;
  allowedOrigins: string[];
}): VerifiedClientData {
  const rawBytes = fromBase64Url(params.clientDataJSONBase64Url);
  if (!rawBytes || rawBytes.length > 4096) {
    throw new Error('Malformed or oversized clientDataJSON');
  }
  let parsed: {
    type?: unknown;
    challenge?: unknown;
    origin?: unknown;
    crossOrigin?: unknown;
    topOrigin?: unknown;
  };
  try {
    parsed = JSON.parse(dec.decode(rawBytes));
  } catch {
    throw new Error('clientDataJSON is not valid UTF-8 JSON');
  }

  if (parsed.type !== params.expectedType) {
    throw new Error('WebAuthn ceremony type mismatch');
  }
  if (typeof parsed.challenge !== 'string') {
    throw new Error('Missing WebAuthn challenge');
  }
  const chLeft = enc.encode(parsed.challenge);
  const chRight = enc.encode(params.expectedChallenge);
  if (!constantTimeBytesEqual(chLeft, chRight)) {
    throw new Error('WebAuthn challenge mismatch');
  }
  if (typeof parsed.origin !== 'string' || !params.allowedOrigins.includes(parsed.origin)) {
    throw new Error('WebAuthn origin is not in the explicit allowlist');
  }
  if (parsed.crossOrigin === true || parsed.topOrigin !== undefined) {
    throw new Error('Cross-origin WebAuthn ceremonies are prohibited');
  }

  return { rawBytes, origin: parsed.origin };
}

export interface VerifiedPasskeyRegistration {
  credentialId: string;
  publicKeySpki: string;
  coseAlgorithm: -7 | -8;
  keyAlgorithm: MeshKeyAlgorithm;
  signCount: number;
  aaguid: string;
  backedUp: boolean;
  deviceType: 'singleDevice' | 'multiDevice';
  origin: string;
}

export async function verifyWebAuthnRegistration(params: {
  expectedChallenge: string;
  expectedRpId: string;
  allowedOrigins: string[];
  clientDataJSONBase64Url: string;
  attestationObjectBase64Url: string;
  claimedId?: string;
}): Promise<VerifiedPasskeyRegistration> {
  const client = verifyClientDataJson({
    clientDataJSONBase64Url: params.clientDataJSONBase64Url,
    expectedType: 'webauthn.create',
    expectedChallenge: params.expectedChallenge,
    allowedOrigins: params.allowedOrigins,
  });

  const attBytes = fromBase64Url(params.attestationObjectBase64Url);
  if (!attBytes || attBytes.length > MAX_CBOR_BYTES) {
    throw new Error('Invalid or oversized attestationObject');
  }

  const reader = new CborReader(attBytes);
  const attObj = reader.readItem();
  if (reader.remaining() !== 0 || !(attObj instanceof Map)) {
    throw new Error('attestationObject must be a single canonical CBOR map');
  }

  const authDataBytes = attObj.get('authData');
  if (!(authDataBytes instanceof Uint8Array)) {
    throw new Error('attestationObject missing authData bytes');
  }

  const authData = parseAuthenticatorData(authDataBytes, true);
  const expectedRpIdHash = await sha256Bytes(enc.encode(params.expectedRpId));
  if (!constantTimeBytesEqual(authData.rpIdHash, expectedRpIdHash)) {
    throw new Error('WebAuthn rpIdHash mismatch');
  }
  if (!authData.userPresent || !authData.userVerified) {
    throw new Error('WebAuthn User Presence (UP) and User Verification (UV) are mandatory');
  }

  const credentialId = toBase64Url(authData.credentialIdBytes!);
  if (params.claimedId && params.claimedId !== credentialId) {
    throw new Error('WebAuthn credential id does not match attested credentialId');
  }

  // Validate point-on-curve via Web Crypto importKey before trusting public key!
  const importedKey = await importDevicePublicKeySpki(
    authData.cosePublicKeySpki!,
    authData.keyAlgorithm!,
  );
  if (!importedKey) {
    throw new Error('Attested public key failed cryptographic curve validation');
  }

  // If packed self-attestation (`fmt === "packed"` without `x5c`) includes `sig`, verify it too.
  const fmt = attObj.get('fmt');
  const attStmt = attObj.get('attStmt');
  if (fmt === 'packed' && attStmt instanceof Map && !attStmt.has('x5c')) {
    const sig = attStmt.get('sig');
    if (!(sig instanceof Uint8Array)) {
      throw new Error('Packed self-attestation missing signature');
    }
    const clientDataHash = await sha256Bytes(client.rawBytes);
    const signedBytes = concatBytes(authDataBytes, clientDataHash);
    const ok = await verifyAsymmetricSignature({
      spkiBase64Url: authData.cosePublicKeySpki!,
      algorithm: authData.keyAlgorithm!,
      message: signedBytes,
      signatureBase64Url: toBase64Url(sig),
    });
    if (!ok) {
      throw new Error('Packed self-attestation signature invalid');
    }
  }

  return {
    credentialId,
    publicKeySpki: authData.cosePublicKeySpki!,
    coseAlgorithm: authData.coseAlgorithm!,
    keyAlgorithm: authData.keyAlgorithm!,
    signCount: authData.signCount,
    aaguid: authData.aaguid!,
    backedUp: authData.backupState,
    deviceType: authData.backupEligible ? 'multiDevice' : 'singleDevice',
    origin: client.origin,
  };
}

export interface VerifiedPasskeyAssertion {
  newSignCount: number;
  backedUp: boolean;
  origin: string;
  signCountSignal: 'normal' | 'zero_counter' | 'synced_non_monotonic';
}

export async function verifyWebAuthnAssertion(params: {
  expectedChallenge: string;
  expectedRpId: string;
  allowedOrigins: string[];
  storedPublicKeySpki: string;
  storedKeyAlgorithm: MeshKeyAlgorithm;
  storedSignCount: number;
  storedDeviceType?: 'singleDevice' | 'multiDevice';
  expectedUserId?: string;
  userHandleBase64Url?: string | null;
  clientDataJSONBase64Url: string;
  authenticatorDataBase64Url: string;
  signatureBase64Url: string;
}): Promise<VerifiedPasskeyAssertion> {
  const client = verifyClientDataJson({
    clientDataJSONBase64Url: params.clientDataJSONBase64Url,
    expectedType: 'webauthn.get',
    expectedChallenge: params.expectedChallenge,
    allowedOrigins: params.allowedOrigins,
  });

  const authDataBytes = fromBase64Url(params.authenticatorDataBase64Url);
  if (!authDataBytes || authDataBytes.length > 4096) {
    throw new Error('Invalid authenticatorData');
  }

  const authData = parseAuthenticatorData(authDataBytes, false);
  const expectedRpIdHash = await sha256Bytes(enc.encode(params.expectedRpId));
  if (!constantTimeBytesEqual(authData.rpIdHash, expectedRpIdHash)) {
    throw new Error('WebAuthn assertion rpIdHash mismatch');
  }
  if (!authData.userPresent || !authData.userVerified) {
    throw new Error('WebAuthn assertion requires both UP=1 and UV=1');
  }

  const deviceType = params.storedDeviceType || 'singleDevice';
  // WebAuthn Level 3 §6.1.2: Backup Eligibility (BE) is immutable across the credential's lifetime.
  if (deviceType === 'singleDevice' && authData.backupEligible) {
    throw new Error('WEBAUTHN_BE_TRANSITION_VIOLATION');
  }
  if (deviceType === 'multiDevice' && !authData.backupEligible) {
    throw new Error('WEBAUTHN_BE_TRANSITION_VIOLATION');
  }

  if (params.userHandleBase64Url && params.expectedUserId) {
    const uhBytes = fromBase64Url(params.userHandleBase64Url);
    if (!uhBytes) {
      throw new Error('Invalid WebAuthn userHandle encoding');
    }
    const expectedUhBytes = enc.encode(params.expectedUserId);
    if (!constantTimeBytesEqual(uhBytes, expectedUhBytes)) {
      throw new Error('WebAuthn userHandle does not match credential owner');
    }
  }

  // SECURITY CRITICAL: Verify cryptographic signature FIRST before inspecting `signCount`!
  // Otherwise an unauthenticated attacker could forge a low `signCount` with an invalid signature
  // to trigger counter anomaly alerts or DoS against a victim's credentialId.
  const clientDataHash = await sha256Bytes(client.rawBytes);
  const signedBytes = concatBytes(authDataBytes, clientDataHash);
  const validSig = await verifyAsymmetricSignature({
    spkiBase64Url: params.storedPublicKeySpki,
    algorithm: params.storedKeyAlgorithm,
    message: signedBytes,
    signatureBase64Url: params.signatureBase64Url,
  });
  if (!validSig) {
    throw new Error('WebAuthn assertion cryptographic signature invalid');
  }

  // Credential-type-aware signature counter evaluation (WebAuthn Level 3 §7.2 Step 21):
  // 1. Both stored and incoming counters are 0 -> authenticator does not use counters (valid).
  // 2. Synced / multi-device passkeys (`deviceType === 'multiDevice'`, `BE=1`): counters frequently stay 0
  //    or lag across synced peers -> allow, preserve high-water mark, emit telemetry signal if non-monotonic.
  // 3. Hardware-bound `singleDevice` (`BE=0`) with `storedSignCount > 0`: non-advancing counter rejects
  //    THIS assertion (`SIGN_COUNT_ANOMALY`) for step-up / investigation, WITHOUT auto-revoking in DB.
  let signCountSignal: 'normal' | 'zero_counter' | 'synced_non_monotonic' = 'normal';
  let nextSignCount = authData.signCount;

  if (params.storedSignCount === 0 && authData.signCount === 0) {
    signCountSignal = 'zero_counter';
    nextSignCount = 0;
  } else if (deviceType === 'multiDevice') {
    if (params.storedSignCount > 0 && authData.signCount <= params.storedSignCount) {
      signCountSignal = 'synced_non_monotonic';
      nextSignCount = params.storedSignCount;
    } else {
      nextSignCount = Math.max(params.storedSignCount, authData.signCount);
    }
  } else {
    // singleDevice
    if (params.storedSignCount > 0 && authData.signCount <= params.storedSignCount) {
      throw new Error('SIGN_COUNT_ANOMALY');
    }
    nextSignCount = authData.signCount;
  }

  return {
    newSignCount: nextSignCount,
    backedUp: authData.backupState,
    origin: client.origin,
    signCountSignal,
  };
}
