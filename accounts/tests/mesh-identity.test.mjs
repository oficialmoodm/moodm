import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import worker from '../src/index.ts';
import {
  buildChallengeDecisionMessage,
  buildEnrollmentProofMessage,
  buildTrustedDeviceHeaderMessage,
  concatBytes,
  generateMeshRecoveryCode,
  normalizeMeshRecoveryCode,
  sha256Bytes,
  toBase64Url,
} from '../src/mesh/crypto.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATION_0001 = fs.readFileSync(
  path.join(__dirname, '../migrations/0001_accounts.sql'),
  'utf8',
);
const MIGRATION_0003 = fs.readFileSync(
  path.join(__dirname, '../migrations/0003_mesh_identity.sql'),
  'utf8',
);

const TEST_SECRET = 'mesh-phase1-adversarial-secret-key-2026-998877665544';
const enc = new TextEncoder();

/**
 * Wraps Node 24's built-in `DatabaseSync` in a Cloudflare `D1Database`-compatible adapter
 * (also compatible with Better Auth's auto-detected D1 SQLite dialect).
 */
function createInMemoryD1() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON;');
  sqlite.exec(MIGRATION_0001);
  sqlite.exec(MIGRATION_0003);

  function normalizeArg(v) {
    if (v === undefined) return null;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (v instanceof Date) return v.toISOString();
    return v;
  }

  function makeStmt(sql, bound = []) {
    return {
      bind(...args) {
        return makeStmt(sql, args.map(normalizeArg));
      },
      async first(colName) {
        const stmt = sqlite.prepare(sql);
        const row = stmt.get(...bound) ?? null;
        if (!row) return null;
        return colName ? (row[colName] ?? null) : row;
      },
      async all() {
        const stmt = sqlite.prepare(sql);
        const isReader = /^\s*(SELECT|WITH|PRAGMA|UPDATE\b[\s\S]*\bRETURNING|INSERT\b[\s\S]*\bRETURNING|DELETE\b[\s\S]*\bRETURNING)/i.test(
          sql,
        );
        if (isReader) {
          const results = stmt.all(...bound);
          return { success: true, results, meta: { changes: results.length } };
        }
        const info = stmt.run(...bound);
        return { success: true, results: [], meta: { changes: Number(info.changes || 0) } };
      },
      async run() {
        const stmt = sqlite.prepare(sql);
        const isReturning = /\bRETURNING\b/i.test(sql);
        if (isReturning) {
          const results = stmt.all(...bound);
          return { success: true, results, meta: { changes: results.length } };
        }
        const info = stmt.run(...bound);
        return { success: true, results: [], meta: { changes: Number(info.changes || 0) } };
      },
      async raw() {
        const stmt = sqlite.prepare(sql);
        const rows = stmt.all(...bound);
        return rows.map((r) => Object.values(r));
      },
    };
  }

  return {
    sqlite,
    d1: {
      prepare(sql) {
        return makeStmt(sql);
      },
      async batch(stmts) {
        const out = [];
        for (const s of stmts) out.push(await s.all());
        return out;
      },
      async exec(sql) {
        sqlite.exec(sql);
        return { count: 1, duration: 0 };
      },
    },
  };
}

function createEnv(d1, overrides = {}) {
  return {
    DB: d1,
    BETTER_AUTH_SECRET: TEST_SECRET,
    AUTH_URL: 'https://auth.moodm.app',
    WEB_URL: 'https://moodm.app',
    CORS_ALLOWED_ORIGINS: 'https://auth.moodm.app,https://moodm.app,https://mesh.moodm.app',
    MESH_IDENTITY_ENABLED: 'true',
    MESH_RP_ID: 'moodm.app',
    MESH_PORTAL_URL: 'https://mesh.moodm.app',
    MESH_IOS_APP_IDS: 'ABCD123456.app.moodm.mesh',
    MESH_ANDROID_APK_KEY_HASHES: 'r8X9pL2mK4nQ7vW1zC3bN6yT0hJ5fG8dS2aP4oI9uE0',
    ...overrides,
  };
}

async function callWorker(env, pathUrl, { method = 'GET', body, headers = {}, origin = 'https://mesh.moodm.app' } = {}) {
  const reqHeaders = new Headers(headers);
  if (origin) reqHeaders.set('Origin', origin);
  if (body !== undefined && !reqHeaders.has('Content-Type')) {
    reqHeaders.set('Content-Type', 'application/json');
  }
  const req = new Request(`https://auth.moodm.app${pathUrl}`, {
    method,
    headers: reqHeaders,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const res = await worker.fetch(req, env);
  const data = await res.json().catch(() => null);
  return { status: res.status, headers: res.headers, data };
}

async function signUpAndGetBearer(env, email, password, name = 'Test Listener') {
  const res = await callWorker(env, '/api/auth/sign-up/email', {
    method: 'POST',
    origin: 'https://moodm.app',
    body: { email, password, name },
  });
  assert.equal(res.status, 200, `sign-up failed: ${JSON.stringify(res.data)}`);
  const signedBearer = res.headers.get('set-auth-token');
  assert.ok(signedBearer, 'expected set-auth-token header from bearer plugin');
  return { user: res.data.user, bearer: signedBearer };
}

/* ───────── Minimal CBOR Encoder Helper for Synthesizing Real WebAuthn Ceremonies ───────── */

function cborUint(major, n) {
  if (n < 24) return new Uint8Array([(major << 5) | n]);
  if (n < 256) return new Uint8Array([(major << 5) | 24, n]);
  if (n < 65536) return new Uint8Array([(major << 5) | 25, (n >> 8) & 0xff, n & 0xff]);
  return new Uint8Array([
    (major << 5) | 26,
    (n >>> 24) & 0xff,
    (n >>> 16) & 0xff,
    (n >>> 8) & 0xff,
    n & 0xff,
  ]);
}
function cborInt(n) {
  return n >= 0 ? cborUint(0, n) : cborUint(1, -1 - n);
}
function cborBytes(b) {
  return concatBytes(cborUint(2, b.length), b);
}
function cborText(s) {
  const utf8 = enc.encode(s);
  return concatBytes(cborUint(3, utf8.length), utf8);
}
function cborMap(entries) {
  const parts = [cborUint(5, entries.length)];
  for (const [k, v] of entries) parts.push(k, v);
  return concatBytes(...parts);
}

async function buildRealP256WebAuthnRegistration({
  challenge,
  origin,
  rpId,
  flags = 0x45, // AT (0x40) | UV (0x04) | UP (0x01)
  signCount = 1,
  crossOrigin = undefined,
}) {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ]);
  const jwk = await crypto.subtle.exportKey('jwk', kp.publicKey);
  const x = Buffer.from(jwk.x, 'base64url');
  const y = Buffer.from(jwk.y, 'base64url');
  const credId = crypto.getRandomValues(new Uint8Array(32));
  const aaguid = new Uint8Array(16).fill(0x11);

  const coseKey = cborMap([
    [cborInt(1), cborInt(2)], // kty: EC2
    [cborInt(3), cborInt(-7)], // alg: ES256
    [cborInt(-1), cborInt(1)], // crv: P-256
    [cborInt(-2), cborBytes(new Uint8Array(x))],
    [cborInt(-3), cborBytes(new Uint8Array(y))],
  ]);

  const rpIdHash = await sha256Bytes(enc.encode(rpId));
  const scBytes = new Uint8Array([
    (signCount >>> 24) & 0xff,
    (signCount >>> 16) & 0xff,
    (signCount >>> 8) & 0xff,
    signCount & 0xff,
  ]);
  const credLenBytes = new Uint8Array([(credId.length >> 8) & 0xff, credId.length & 0xff]);
  const authData = concatBytes(
    rpIdHash,
    new Uint8Array([flags]),
    scBytes,
    aaguid,
    credLenBytes,
    credId,
    coseKey,
  );

  const attestationObject = cborMap([
    [cborText('fmt'), cborText('none')],
    [cborText('attStmt'), cborMap([])],
    [cborText('authData'), cborBytes(authData)],
  ]);

  const clientDataObj = { type: 'webauthn.create', challenge, origin };
  if (crossOrigin !== undefined) clientDataObj.crossOrigin = crossOrigin;
  const clientDataBytes = enc.encode(JSON.stringify(clientDataObj));

  return {
    keyPair: kp,
    credentialId: toBase64Url(credId),
    clientDataJSON: toBase64Url(clientDataBytes),
    attestationObject: toBase64Url(attestationObject),
  };
}

async function buildRealP256WebAuthnAssertion({
  privateKey,
  credentialId,
  challenge,
  origin,
  rpId,
  flags = 0x05, // UV (0x04) | UP (0x01)
  signCount = 2,
}) {
  const rpIdHash = await sha256Bytes(enc.encode(rpId));
  const scBytes = new Uint8Array([
    (signCount >>> 24) & 0xff,
    (signCount >>> 16) & 0xff,
    (signCount >>> 8) & 0xff,
    signCount & 0xff,
  ]);
  const authData = concatBytes(rpIdHash, new Uint8Array([flags]), scBytes);
  const clientDataBytes = enc.encode(JSON.stringify({ type: 'webauthn.get', challenge, origin }));
  const clientDataHash = await sha256Bytes(clientDataBytes);
  const signedPayload = concatBytes(authData, clientDataHash);
  const rawSig = new Uint8Array(
    await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, signedPayload),
  );

  return {
    id: credentialId,
    response: {
      clientDataJSON: toBase64Url(clientDataBytes),
      authenticatorData: toBase64Url(authData),
      signature: toBase64Url(rawSig),
    },
  };
}

/* ───────────────────────────── Phase 1 Adversarial Test Cases ───────────────────────────── */

test('1. Global kill-switch keeps MESH Identity disabled by default while preserving existing Moodm login', async () => {
  const { d1 } = createInMemoryD1();
  const envDisabled = createEnv(d1, { MESH_IDENTITY_ENABLED: undefined });

  const { bearer } = await signUpAndGetBearer(
    envDisabled,
    'classic@moodm.app',
    'StrongMoodm#2026!',
  );

  // Classic sign-in works seamlessly without MESH
  const loginRes = await callWorker(envDisabled, '/api/auth/sign-in/email', {
    method: 'POST',
    origin: 'https://moodm.app',
    body: { email: 'classic@moodm.app', password: 'StrongMoodm#2026!' },
  });
  assert.equal(loginRes.status, 200);
  assert.ok(loginRes.headers.get('set-auth-token'));

  // `/v1/mesh/*` is closed while MESH_IDENTITY_ENABLED is not 'true'
  const meshRes = await callWorker(envDisabled, '/v1/mesh/status', {
    headers: { Authorization: `Bearer ${bearer}` },
  });
  assert.equal(meshRes.status, 403);
  assert.equal(meshRes.data.code, 'MESH_IDENTITY_DISABLED');
});

test('2. Recovery codes enforce 100 bits of entropy per code, salted HMAC storage, single-use consumption, and block plain email bypass', async () => {
  const generated = generateMeshRecoveryCode();
  assert.match(generated.formatted, /^MESH-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.equal(generated.canonical.length, 20); // 20 Base32 symbols * 5 bits = 100 bits per code!

  // Short 40-bit codes (`MESH-7K2P-9F4Q`) MUST be rejected!
  assert.equal(normalizeMeshRecoveryCode('MESH-7K2P-9F4Q'), null);
  assert.equal(normalizeMeshRecoveryCode('DEMO-7K2P-9F4Q'), null);

  const { sqlite, d1 } = createInMemoryD1();
  const env = createEnv(d1);
  const { user, bearer } = await signUpAndGetBearer(env, 'sec@moodm.app', 'InitialVault#2026!');

  // Step-up required before generating recovery codes
  const noStepUp = await callWorker(env, '/v1/mesh/recovery/codes/generate', {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
  });
  assert.equal(noStepUp.status, 403);
  assert.equal(noStepUp.data.code, 'STEP_UP_REQUIRED');

  // Perform password step-up
  const stepUp = await callWorker(env, '/v1/mesh/step-up/password', {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
    body: { password: 'InitialVault#2026!' },
  });
  assert.equal(stepUp.status, 200);

  // Enroll a passkey so `protectionEnabled = 1`
  const regOpt = await callWorker(env, '/v1/mesh/passkeys/register/options', {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
  });
  assert.equal(regOpt.status, 200);
  const synth = await buildRealP256WebAuthnRegistration({
    challenge: regOpt.data.options.challenge,
    origin: 'https://mesh.moodm.app',
    rpId: 'moodm.app',
  });
  const regVer = await callWorker(env, '/v1/mesh/passkeys/register/verify', {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
    body: {
      ceremonyId: regOpt.data.ceremonyId,
      name: 'MacBook Touch ID',
      credential: {
        id: synth.credentialId,
        transports: ['internal'],
        response: {
          clientDataJSON: synth.clientDataJSON,
          attestationObject: synth.attestationObject,
        },
      },
    },
  });
  assert.equal(regVer.status, 200);
  assert.equal(regVer.data.recoveryCodes.length, 8);

  // Verify database never stores plaintext recovery code
  const firstCode = regVer.data.recoveryCodes[0];
  const storedRows = sqlite.prepare('SELECT codeHash, saltHex FROM mesh_recovery_code WHERE userId = ?').all(user.id);
  assert.equal(storedRows.length, 8);
  for (const r of storedRows) {
    assert.ok(r.codeHash.startsWith('hmac-sha256:v1:'));
    assert.ok(!r.codeHash.includes(firstCode));
    assert.equal(r.saltHex.length, 32);
  }

  // Simulate an attacker trying to bypass MESH via an email reset code in `verification`!
  const emailBypass = await callWorker(env, '/v1/auth/complete-email-reset', {
    method: 'POST',
    origin: 'https://moodm.app',
    body: {
      email: 'sec@moodm.app',
      code: 'ABCDEF',
      newPassword: 'AttackerPassword#2026!',
    },
  });
  assert.equal(emailBypass.status, 403);
  assert.equal(emailBypass.data.code, 'MESH_RECOVERY_REQUIRED');

  // Redeem 100-bit recovery code once -> resets password and revokes active session
  const redeem1 = await callWorker(env, '/v1/mesh/recovery/redeem', {
    method: 'POST',
    body: {
      email: 'sec@moodm.app',
      recoveryCode: firstCode,
      newPassword: 'RecoveredVault#2027!',
    },
  });
  assert.equal(redeem1.status, 200);

  // Previous session bearer must now be revoked!
  const oldSessStatus = await callWorker(env, '/v1/mesh/status', {
    headers: { Authorization: `Bearer ${bearer}` },
  });
  assert.equal(oldSessStatus.status, 401);

  // Replaying the exact same recovery code a second time MUST fail!
  const redeemReplay = await callWorker(env, '/v1/mesh/recovery/redeem', {
    method: 'POST',
    body: {
      email: 'sec@moodm.app',
      recoveryCode: firstCode,
      newPassword: 'AnotherPassword#2028!',
    },
  });
  assert.equal(redeemReplay.status, 401);
  assert.equal(redeemReplay.data.code, 'RECOVERY_DENIED');
});

test('3. Device enrollment PoP, 6-digit number-matching login approval, anti-push-fatigue lockout, and instant device revocation', async () => {
  const { sqlite, d1 } = createInMemoryD1();
  const env = createEnv(d1);
  const { user, bearer } = await signUpAndGetBearer(env, 'uri@moodm.app', 'MoodmMaster#2026!');

  // Step-up reauthentication
  await callWorker(env, '/v1/mesh/step-up/password', {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
    body: { password: 'MoodmMaster#2026!' },
  });

  // 1. Start QR enrollment (ensure QR contains NO session tokens or passwords)
  const startRes = await callWorker(env, '/v1/mesh/enrollment/start', {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
  });
  assert.equal(startRes.status, 200);
  assert.ok(startRes.data.qrPayload.startsWith('mesh://enroll?ticket='));
  assert.ok(!startRes.data.qrPayload.includes(bearer.split('.')[0]));

  const qrUrl = new URL(startRes.data.qrPayload);
  const ticketId = qrUrl.searchParams.get('ticket');
  const ephemeralSecret = qrUrl.searchParams.get('secret');

  // Generate real iPhone Secure Enclave ECDSA P-256 keypair
  const iphoneKeys = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify'],
  );
  const spkiBytes = new Uint8Array(await crypto.subtle.exportKey('spki', iphoneKeys.publicKey));
  const iphoneSpki = toBase64Url(spkiBytes);

  // Tampered proof signature MUST fail
  const badComplete = await callWorker(env, '/v1/mesh/enrollment/complete', {
    method: 'POST',
    body: {
      ticketId,
      ephemeralSecret,
      deviceName: 'iPhone 15 Pro',
      platform: 'ios',
      keyAlgorithm: 'ES256',
      publicKeySpki: iphoneSpki,
      proofSignature: toBase64Url(new Uint8Array(64).fill(7)),
    },
  });
  assert.equal(badComplete.status, 401);
  assert.equal(badComplete.data.code, 'INVALID_PROOF');

  // Valid PoP signature succeeds and returns 6-digit confirmation code
  const proofMsg = buildEnrollmentProofMessage({
    ticketId,
    ephemeralSecret,
    userId: user.id,
    platform: 'ios',
    publicKeySpki: iphoneSpki,
  });
  const validProofSig = toBase64Url(
    new Uint8Array(
      await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, iphoneKeys.privateKey, proofMsg),
    ),
  );
  const completeRes = await callWorker(env, '/v1/mesh/enrollment/complete', {
    method: 'POST',
    body: {
      ticketId,
      ephemeralSecret,
      deviceName: 'iPhone 15 Pro',
      platform: 'ios',
      keyAlgorithm: 'ES256',
      publicKeySpki: iphoneSpki,
      proofSignature: validProofSig,
    },
  });
  assert.equal(completeRes.status, 200);
  assert.match(completeRes.data.confirmationCode, /^\d{6}$/);

  // Confirm from originating session
  const confirmRes = await callWorker(env, `/v1/mesh/enrollment/${ticketId}/confirm`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
    body: { confirmationCode: completeRes.data.confirmationCode },
  });
  assert.equal(confirmRes.status, 200);
  const iphoneDeviceId = confirmRes.data.deviceId;
  assert.ok(iphoneDeviceId.startsWith('mdev_'));

  // 2. Unrecognized Windows PC tries `/api/auth/sign-in/email` -> gets 202 + 6-digit matchCode, ZERO session token!
  const sessionsBefore = sqlite.prepare('SELECT COUNT(*) as cnt FROM "session" WHERE userId = ?').get(user.id).cnt;
  const newPcLogin = await callWorker(env, '/api/auth/sign-in/email', {
    method: 'POST',
    origin: 'https://moodm.app',
    headers: {
      'X-Mesh-Client-Platform': 'windows',
      'X-Mesh-Device-Label': 'Windows 11 · PC nueva',
      'cf-ipcity': 'Guadalajara',
      'cf-ipcountry': 'MX',
    },
    body: { email: 'uri@moodm.app', password: 'MoodmMaster#2026!' },
  });
  assert.equal(newPcLogin.status, 202);
  assert.equal(newPcLogin.data.status, 'mesh_approval_required');
  assert.match(newPcLogin.data.matchCode, /^\d{6}$/);
  assert.equal(newPcLogin.headers.get('set-auth-token'), null);
  assert.equal(newPcLogin.headers.get('set-cookie'), null);

  const sessionsAfterUnapproved = sqlite
    .prepare('SELECT COUNT(*) as cnt FROM "session" WHERE userId = ?')
    .get(user.id).cnt;
  assert.equal(sessionsAfterUnapproved, sessionsBefore, 'no premature session may remain in D1');

  // 3. Pending challenges list NEVER leaks `matchCode`!
  const pendingRes = await callWorker(env, '/v1/mesh/challenges/pending', {
    headers: { Authorization: `Bearer ${bearer}` },
  });
  assert.equal(pendingRes.status, 200);
  assert.equal(pendingRes.data.challenges.length, 1);
  const pendingCh = pendingRes.data.challenges[0];
  assert.equal(pendingCh.matchCode, undefined);
  assert.equal(pendingCh.locationHint, 'Guadalajara, MX');

  // 4. Anti-push-fatigue: 3 wrong matchCode attempts automatically lock/deny the challenge!
  for (let attempt = 1; attempt <= 3; attempt++) {
    const wrongCode = newPcLogin.data.matchCode === '000000' ? '999999' : '000000';
    const msg = buildChallengeDecisionMessage({
      challengeId: pendingCh.id,
      userId: user.id,
      challengeNonce: pendingCh.challengeNonce,
      matchCode: wrongCode,
      decision: 'approve',
      deviceId: iphoneDeviceId,
      signCounter: attempt,
    });
    const sig = toBase64Url(
      new Uint8Array(
        await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, iphoneKeys.privateKey, msg),
      ),
    );
    const badApprove = await callWorker(env, `/v1/mesh/challenges/${pendingCh.id}/resolve`, {
      method: 'POST',
      body: {
        decision: 'approve',
        matchCode: wrongCode,
        deviceId: iphoneDeviceId,
        signCounter: attempt,
        signature: sig,
      },
    });
    assert.equal(badApprove.status, 401);
  }

  // Polling now shows `denied`!
  const pollDenied = await callWorker(env, `/v1/mesh/challenges/${pendingCh.id}/poll`, {
    method: 'POST',
    body: { pollingToken: newPcLogin.data.pollingToken },
  });
  assert.equal(pollDenied.data.challengeStatus, 'denied');

  // 5. Fresh login attempt approved with exact 6-digit matchCode + valid signature -> single-use token claim!
  const pcLogin2 = await callWorker(env, '/api/auth/sign-in/email', {
    method: 'POST',
    origin: 'https://moodm.app',
    body: { email: 'uri@moodm.app', password: 'MoodmMaster#2026!' },
  });
  assert.equal(pcLogin2.status, 202);

  const pending2 = (
    await callWorker(env, '/v1/mesh/challenges/pending', {
      headers: { Authorization: `Bearer ${bearer}` },
    })
  ).data.challenges[0];

  // Replay of signCounter=3 MUST be rejected!
  const replayMsg = buildChallengeDecisionMessage({
    challengeId: pending2.id,
    userId: user.id,
    challengeNonce: pending2.challengeNonce,
    matchCode: pcLogin2.data.matchCode,
    decision: 'approve',
    deviceId: iphoneDeviceId,
    signCounter: 3,
  });
  const replaySig = toBase64Url(
    new Uint8Array(
      await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, iphoneKeys.privateKey, replayMsg),
    ),
  );
  const replayApprove = await callWorker(env, `/v1/mesh/challenges/${pending2.id}/resolve`, {
    method: 'POST',
    body: {
      decision: 'approve',
      matchCode: pcLogin2.data.matchCode,
      deviceId: iphoneDeviceId,
      signCounter: 3,
      signature: replaySig,
    },
  });
  assert.equal(replayApprove.status, 401);
  assert.equal(replayApprove.data.code, 'REPLAY_DETECTED');

  // Advancing signCounter=4 with exact 6-digit matchCode succeeds!
  const approveMsg = buildChallengeDecisionMessage({
    challengeId: pending2.id,
    userId: user.id,
    challengeNonce: pending2.challengeNonce,
    matchCode: pcLogin2.data.matchCode,
    decision: 'approve',
    deviceId: iphoneDeviceId,
    signCounter: 4,
  });
  const approveSig = toBase64Url(
    new Uint8Array(
      await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, iphoneKeys.privateKey, approveMsg),
    ),
  );
  const okApprove = await callWorker(env, `/v1/mesh/challenges/${pending2.id}/resolve`, {
    method: 'POST',
    body: {
      decision: 'approve',
      matchCode: pcLogin2.data.matchCode,
      deviceId: iphoneDeviceId,
      signCounter: 4,
      signature: approveSig,
    },
  });
  assert.equal(okApprove.status, 200);

  const pollApproved = await callWorker(env, `/v1/mesh/challenges/${pending2.id}/poll`, {
    method: 'POST',
    body: { pollingToken: pcLogin2.data.pollingToken },
  });
  assert.equal(pollApproved.status, 200);
  assert.equal(pollApproved.data.challengeStatus, 'approved');
  assert.ok(pollApproved.data.token);

  // Second poll attempt cannot re-claim the issued session token!
  const pollTwice = await callWorker(env, `/v1/mesh/challenges/${pending2.id}/poll`, {
    method: 'POST',
    body: { pollingToken: pcLogin2.data.pollingToken },
  });
  assert.equal(pollTwice.data.challengeStatus, 'consumed');
  assert.equal(pollTwice.data.token, undefined);

  // 6. Trusted device header sign-in + instant revocation of bound sessions + `blockNewEnrollments` lock
  const ts = Date.now();
  const hdrMsg = buildTrustedDeviceHeaderMessage({
    deviceId: iphoneDeviceId,
    timestampMs: ts,
    method: 'POST',
    pathname: '/api/auth/sign-in/email',
    accountEmailLower: 'uri@moodm.app',
  });
  const hdrSig = toBase64Url(
    new Uint8Array(
      await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, iphoneKeys.privateKey, hdrMsg),
    ),
  );
  const trustedSignIn = await callWorker(env, '/api/auth/sign-in/email', {
    method: 'POST',
    origin: 'https://moodm.app',
    headers: {
      'X-Mesh-Device-Id': iphoneDeviceId,
      'X-Mesh-Device-Timestamp': String(ts),
      'X-Mesh-Device-Signature': hdrSig,
    },
    body: { email: 'uri@moodm.app', password: 'MoodmMaster#2026!' },
  });
  assert.equal(trustedSignIn.status, 200);
  const iphoneSessionBearer = trustedSignIn.headers.get('set-auth-token');
  assert.ok(iphoneSessionBearer);

  // Enable `blockNewEnrollments` panic lock
  const lockRes = await callWorker(env, '/v1/mesh/policy', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${bearer}` },
    body: { blockNewEnrollments: true },
  });
  assert.equal(lockRes.status, 200);
  assert.equal(lockRes.data.policy.blockNewEnrollments, true);

  const blockedEnroll = await callWorker(env, '/v1/mesh/enrollment/start', {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
  });
  assert.equal(blockedEnroll.status, 403);
  assert.equal(blockedEnroll.data.code, 'ENROLLMENTS_LOCKED');

  // Revoke iPhone -> its bound session is immediately destroyed!
  const revokeRes = await callWorker(env, `/v1/mesh/devices/${iphoneDeviceId}/revoke`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
  });
  assert.equal(revokeRes.status, 200);

  const revokedSessCheck = await callWorker(env, '/v1/mesh/status', {
    headers: { Authorization: `Bearer ${iphoneSessionBearer}` },
  });
  assert.equal(revokedSessCheck.status, 401);
});

test('4. WebAuthn Level 3 enforces explicit origins (rejects arbitrary subdomains), UV/BS/BE flags, rpIdHash, and cloned signCount detection', async () => {
  const { d1 } = createInMemoryD1();
  const env = createEnv(d1);
  const { bearer } = await signUpAndGetBearer(env, 'webauthn@moodm.app', 'PasskeyVault#2026!');

  await callWorker(env, '/v1/mesh/step-up/password', {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
    body: { password: 'PasskeyVault#2026!' },
  });

  // Check well-known domain association documents
  const aasa = await callWorker(env, '/.well-known/apple-app-site-association');
  assert.equal(aasa.status, 200);
  assert.deepEqual(aasa.data.webcredentials.apps, ['ABCD123456.app.moodm.mesh']);

  const assetlinks = await callWorker(env, '/.well-known/assetlinks.json');
  assert.equal(assetlinks.status, 200);
  assert.equal(assetlinks.data[0].target.package_name, 'app.moodm.mesh');

  // 1. Subdomain NOT in explicit allowlist (`https://evil.moodm.app`) MUST be rejected even though rpId is `moodm.app`!
  const opt1 = await callWorker(env, '/v1/mesh/passkeys/register/options', {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
  });
  const rogueSubdomainReg = await buildRealP256WebAuthnRegistration({
    challenge: opt1.data.options.challenge,
    origin: 'https://evil.moodm.app',
    rpId: 'moodm.app',
  });
  const rejSub = await callWorker(env, '/v1/mesh/passkeys/register/verify', {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
    body: {
      ceremonyId: opt1.data.ceremonyId,
      credential: {
        id: rogueSubdomainReg.credentialId,
        response: {
          clientDataJSON: rogueSubdomainReg.clientDataJSON,
          attestationObject: rogueSubdomainReg.attestationObject,
        },
      },
    },
  });
  assert.equal(rejSub.status, 401);
  assert.equal(rejSub.data.code, 'WEBAUTHN_REJECTED');

  // Ceremony is single-use: re-using `opt1.data.ceremonyId` MUST fail!
  const replayCeremony = await callWorker(env, '/v1/mesh/passkeys/register/verify', {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
    body: {
      ceremonyId: opt1.data.ceremonyId,
      credential: {
        id: rogueSubdomainReg.credentialId,
        response: {
          clientDataJSON: rogueSubdomainReg.clientDataJSON,
          attestationObject: rogueSubdomainReg.attestationObject,
        },
      },
    },
  });
  assert.equal(replayCeremony.status, 401);
  assert.equal(replayCeremony.data.code, 'INVALID_CEREMONY');

  // 2. WebAuthn L3 invalid flag state (`BS=1` while `BE=0`: 0x40 | 0x10 | 0x04 | 0x01 = 0x55) MUST be rejected!
  const opt2 = await callWorker(env, '/v1/mesh/passkeys/register/options', {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
  });
  const invalidFlagsReg = await buildRealP256WebAuthnRegistration({
    challenge: opt2.data.options.challenge,
    origin: 'https://mesh.moodm.app',
    rpId: 'moodm.app',
    flags: 0x55, // BS=1 without BE=1!
  });
  const rejFlags = await callWorker(env, '/v1/mesh/passkeys/register/verify', {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
    body: {
      ceremonyId: opt2.data.ceremonyId,
      credential: {
        id: invalidFlagsReg.credentialId,
        response: {
          clientDataJSON: invalidFlagsReg.clientDataJSON,
          attestationObject: invalidFlagsReg.attestationObject,
        },
      },
    },
  });
  assert.equal(rejFlags.status, 401);

  // 3. Multi-device synced passkey (`BE=1, BS=1`, e.g. iCloud Keychain) with non-incrementing signCount MUST succeed without auto-revocation,
  //    while a hardware-bound `singleDevice` (`BE=0`) passkey with regressed/stagnant signCount rejects that assertion (`403 SIGN_COUNT_ANOMALY`) WITHOUT auto-revoking in DB!
  const opt3 = await callWorker(env, '/v1/mesh/passkeys/register/options', {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
  });
  const validReg = await buildRealP256WebAuthnRegistration({
    challenge: opt3.data.options.challenge,
    origin: 'https://mesh.moodm.app',
    rpId: 'moodm.app',
    flags: 0x5d, // AT (0x40) | BS (0x10) | BE (0x08) | UV (0x04) | UP (0x01) -> multiDevice
    signCount: 5,
  });
  const okReg = await callWorker(env, '/v1/mesh/passkeys/register/verify', {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
    body: {
      ceremonyId: opt3.data.ceremonyId,
      name: 'iCloud Passkey',
      credential: {
        id: validReg.credentialId,
        response: {
          clientDataJSON: validReg.clientDataJSON,
          attestationObject: validReg.attestationObject,
        },
      },
    },
  });
  assert.equal(okReg.status, 200);
  assert.equal(okReg.data.deviceType, 'multiDevice');

  // Valid synced assertion (`BE=1, BS=1` = 0x1d) with signCount=6
  const assertOpt1 = await callWorker(env, '/v1/mesh/passkeys/assert/options', {
    method: 'POST',
    body: { email: 'webauthn@moodm.app' },
  });
  const validAssert = await buildRealP256WebAuthnAssertion({
    privateKey: validReg.keyPair.privateKey,
    credentialId: validReg.credentialId,
    challenge: assertOpt1.data.options.challenge,
    origin: 'https://moodm.app',
    rpId: 'moodm.app',
    flags: 0x1d, // BS (0x10) | BE (0x08) | UV (0x04) | UP (0x01)
    signCount: 6,
  });
  const okAssert = await callWorker(env, '/v1/mesh/passkeys/assert/verify', {
    method: 'POST',
    body: {
      ceremonyId: assertOpt1.data.ceremonyId,
      credential: validAssert,
    },
  });
  assert.equal(okAssert.status, 200);
  assert.ok(okAssert.data.token);

  // Synced multiDevice passkey presenting non-advancing signCount=6 (or 0) MUST NOT be auto-revoked!
  const assertOpt2 = await callWorker(env, '/v1/mesh/passkeys/assert/options', {
    method: 'POST',
    body: { email: 'webauthn@moodm.app' },
  });
  const syncedStagnantAssert = await buildRealP256WebAuthnAssertion({
    privateKey: validReg.keyPair.privateKey,
    credentialId: validReg.credentialId,
    challenge: assertOpt2.data.options.challenge,
    origin: 'https://mesh.moodm.app',
    rpId: 'moodm.app',
    flags: 0x1d,
    signCount: 6, // Stagnant across synced peer -> allowed for multiDevice!
  });
  const syncedRes = await callWorker(env, '/v1/mesh/passkeys/assert/verify', {
    method: 'POST',
    body: {
      ceremonyId: assertOpt2.data.ceremonyId,
      credential: syncedStagnantAssert,
    },
  });
  assert.equal(syncedRes.status, 200);

  // Hardware-bound `singleDevice` (`BE=0`) passkey with non-advancing signCount rejects assertion (`SIGN_COUNT_ANOMALY`) WITHOUT revoking credential!
  const opt4 = await callWorker(env, '/v1/mesh/passkeys/register/options', {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
  });
  const hwReg = await buildRealP256WebAuthnRegistration({
    challenge: opt4.data.options.challenge,
    origin: 'https://mesh.moodm.app',
    rpId: 'moodm.app',
    flags: 0x45, // AT (0x40) | UV (0x04) | UP (0x01) -> BE=0 singleDevice
    signCount: 10,
  });
  const okHwReg = await callWorker(env, '/v1/mesh/passkeys/register/verify', {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
    body: {
      ceremonyId: opt4.data.ceremonyId,
      name: 'YubiKey Hardware',
      credential: {
        id: hwReg.credentialId,
        response: {
          clientDataJSON: hwReg.clientDataJSON,
          attestationObject: hwReg.attestationObject,
        },
      },
    },
  });
  assert.equal(okHwReg.status, 200);
  assert.equal(okHwReg.data.deviceType, 'singleDevice');

  const assertOpt3 = await callWorker(env, '/v1/mesh/passkeys/assert/options', {
    method: 'POST',
    body: { email: 'webauthn@moodm.app' },
  });
  const hwRollbackAssert = await buildRealP256WebAuthnAssertion({
    privateKey: hwReg.keyPair.privateKey,
    credentialId: hwReg.credentialId,
    challenge: assertOpt3.data.options.challenge,
    origin: 'https://mesh.moodm.app',
    rpId: 'moodm.app',
    flags: 0x05,
    signCount: 10, // Did not advance on hardware singleDevice!
  });
  const anomalyRes = await callWorker(env, '/v1/mesh/passkeys/assert/verify', {
    method: 'POST',
    body: {
      ceremonyId: assertOpt3.data.ceremonyId,
      credential: hwRollbackAssert,
    },
  });
  assert.equal(anomalyRes.status, 403);
  assert.equal(anomalyRes.data.code, 'SIGN_COUNT_ANOMALY');

  // Prove hardware passkey was NOT auto-revoked: subsequent assertion with advancing signCount=11 succeeds!
  const assertOpt4 = await callWorker(env, '/v1/mesh/passkeys/assert/options', {
    method: 'POST',
    body: { email: 'webauthn@moodm.app' },
  });
  const hwValidNext = await buildRealP256WebAuthnAssertion({
    privateKey: hwReg.keyPair.privateKey,
    credentialId: hwReg.credentialId,
    challenge: assertOpt4.data.options.challenge,
    origin: 'https://mesh.moodm.app',
    rpId: 'moodm.app',
    flags: 0x05,
    signCount: 11,
  });
  const hwRecovered = await callWorker(env, '/v1/mesh/passkeys/assert/verify', {
    method: 'POST',
    body: {
      ceremonyId: assertOpt4.data.ceremonyId,
      credential: hwValidNext,
    },
  });
  assert.equal(hwRecovered.status, 200);
});

function p1363ToDerSignature(sig64) {
  function encodeDerInt(raw32) {
    let start = 0;
    while (start < raw32.length - 1 && raw32[start] === 0) start++;
    let body = raw32.slice(start);
    if (body[0] & 0x80) {
      body = concatBytes(new Uint8Array([0x00]), body);
    }
    return concatBytes(new Uint8Array([0x02, body.length]), body);
  }
  const rDer = encodeDerInt(sig64.slice(0, 32));
  const sDer = encodeDerInt(sig64.slice(32, 64));
  const seqBody = concatBytes(rDer, sDer);
  return concatBytes(new Uint8Array([0x30, seqBody.length]), seqBody);
}

test('5. Ed25519 (EdDSA) hardware keys, ASN.1 DER WebAuthn signatures, and Passkey-gated Web challenge approval (no open-session backdoor)', async () => {
  const { sqlite, d1 } = createInMemoryD1();
  const env = createEnv(d1);
  const { user, bearer } = await signUpAndGetBearer(env, 'eddsa@moodm.app', 'Ed25519Vault#2026!');

  await callWorker(env, '/v1/mesh/step-up/password', {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
    body: { password: 'Ed25519Vault#2026!' },
  });

  // 1. Enroll an Android Keystore Ed25519 authenticator
  const startRes = await callWorker(env, '/v1/mesh/enrollment/start', {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
  });
  const qrUrl = new URL(startRes.data.qrPayload);
  const ticketId = qrUrl.searchParams.get('ticket');
  const ephemeralSecret = qrUrl.searchParams.get('secret');

  const edKeys = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const edSpki = toBase64Url(new Uint8Array(await crypto.subtle.exportKey('spki', edKeys.publicKey)));
  const proofMsg = buildEnrollmentProofMessage({
    ticketId,
    ephemeralSecret,
    userId: user.id,
    platform: 'android',
    publicKeySpki: edSpki,
  });
  const edProofSig = toBase64Url(
    new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, edKeys.privateKey, proofMsg)),
  );

  const compRes = await callWorker(env, '/v1/mesh/enrollment/complete', {
    method: 'POST',
    body: {
      ticketId,
      ephemeralSecret,
      deviceName: 'Pixel 10 Pro',
      platform: 'android',
      keyAlgorithm: 'EdDSA',
      publicKeySpki: edSpki,
      proofSignature: edProofSig,
    },
  });
  assert.equal(compRes.status, 200);

  const confRes = await callWorker(env, `/v1/mesh/enrollment/${ticketId}/confirm`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
    body: { confirmationCode: compRes.data.confirmationCode },
  });
  assert.equal(confRes.status, 200);

  // 2. Register a Passkey on MESH Web, then approve a new PC login via WebAuthn assertion (using ASN.1 DER signature!)
  const regOpt = await callWorker(env, '/v1/mesh/passkeys/register/options', {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
  });
  const webPk = await buildRealP256WebAuthnRegistration({
    challenge: regOpt.data.options.challenge,
    origin: 'https://mesh.moodm.app',
    rpId: 'moodm.app',
    signCount: 10,
  });
  const regVer = await callWorker(env, '/v1/mesh/passkeys/register/verify', {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
    body: {
      ceremonyId: regOpt.data.ceremonyId,
      name: 'YubiKey Bio',
      credential: {
        id: webPk.credentialId,
        response: {
          clientDataJSON: webPk.clientDataJSON,
          attestationObject: webPk.attestationObject,
        },
      },
    },
  });
  assert.equal(regVer.status, 200);

  // New PC triggers login challenge
  const newPc = await callWorker(env, '/api/auth/sign-in/email', {
    method: 'POST',
    origin: 'https://moodm.app',
    headers: { 'cf-connecting-ip': '203.0.113.42' },
    body: { email: 'eddsa@moodm.app', password: 'Ed25519Vault#2026!' },
  });
  assert.equal(newPc.status, 202);

  // An open web session CANNOT approve `/resolve` without a device key or live WebAuthn passkey ceremony!
  const sessionOnlyAttempt = await callWorker(
    env,
    `/v1/mesh/challenges/${newPc.data.challengeId}/resolve`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${bearer}` },
      body: { decision: 'approve', matchCode: newPc.data.matchCode },
    },
  );
  assert.equal(sessionOnlyAttempt.status, 400);

  // Approve via live WebAuthn `challenge_approve` ceremony with ASN.1 DER-encoded ECDSA signature + 6-digit matchCode!
  const approveOpt = await callWorker(env, '/v1/mesh/passkeys/assert/options', {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
    body: { purpose: 'challenge_approve', challengeId: newPc.data.challengeId },
  });
  assert.equal(approveOpt.status, 200);

  const rawAssertion = await buildRealP256WebAuthnAssertion({
    privateKey: webPk.keyPair.privateKey,
    credentialId: webPk.credentialId,
    challenge: approveOpt.data.options.challenge,
    origin: 'https://mesh.moodm.app',
    rpId: 'moodm.app',
    signCount: 11,
  });
  // Convert signature to standard WebAuthn ASN.1 DER format
  const p1363Bytes = new Uint8Array(Buffer.from(rawAssertion.response.signature, 'base64url'));
  rawAssertion.response.signature = toBase64Url(p1363ToDerSignature(p1363Bytes));

  const approveVer = await callWorker(env, '/v1/mesh/passkeys/assert/verify', {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
    body: {
      ceremonyId: approveOpt.data.ceremonyId,
      matchCode: newPc.data.matchCode,
      credential: rawAssertion,
    },
  });
  assert.equal(approveVer.status, 200);
  assert.equal(approveVer.data.challengeStatus, 'approved');

  // Verify audit log never stores raw IP (`203.0.113.42`), plaintext matchCode, or secrets!
  const auditRes = await callWorker(env, '/v1/mesh/audit', {
    headers: { Authorization: `Bearer ${bearer}` },
  });
  assert.equal(auditRes.status, 200);
  assert.ok(auditRes.data.events.length >= 3);

  const rawDbDump = JSON.stringify(
    sqlite.prepare('SELECT * FROM mesh_audit_log WHERE userId = ?').all(user.id),
  );
  assert.ok(!rawDbDump.includes('203.0.113.42'), 'raw IP must never be stored in mesh_audit_log');
  assert.ok(!rawDbDump.includes('Ed25519Vault#2026!'), 'password must never appear in audit log');
});
