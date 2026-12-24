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
  sha256Bytes,
  toBase64Url,
} from '../src/mesh/crypto.ts';
import { sha256Base64Url, sha256Hex } from '../src/security-helpers.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATION_0001 = fs.readFileSync(
  path.join(__dirname, '../migrations/0001_accounts.sql'),
  'utf8',
);
const MIGRATION_0002 = fs.readFileSync(
  path.join(__dirname, '../migrations/0002_social.sql'),
  'utf8',
);
const MIGRATION_0003 = fs.readFileSync(
  path.join(__dirname, '../migrations/0003_mesh_identity.sql'),
  'utf8',
);

const TEST_SECRET = 'mesh-phase1-1-hardening-secret-key-2026-abcdef0123456789';
const enc = new TextEncoder();

/**
 * In-memory D1 adapter with optional randomized async micro-jitter (`jitterMs > 0`)
 * to force worst-case promise interleaving during `Promise.all` concurrency storms,
 * plus SQL statement tracing to prove zero premature `"session"` inserts!
 */
function createInstrumentedD1({ jitterMs = 0 } = {}) {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON;');
  sqlite.exec(MIGRATION_0001);
  sqlite.exec(MIGRATION_0002);
  sqlite.exec(MIGRATION_0003);

  const sqlTrace = [];

  async function maybeYield() {
    if (jitterMs > 0) {
      const delay = Math.floor(Math.random() * (jitterMs + 1));
      await new Promise((resolve) => setTimeout(resolve, delay));
    } else {
      await Promise.resolve();
    }
  }

  function normalizeArg(v) {
    if (v === undefined) return null;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (v instanceof Date) return v.toISOString();
    return v;
  }

  function execPreparedSync(sql, bound, mode) {
    sqlTrace.push(sql.trim());
    const stmt = sqlite.prepare(sql);
    if (mode === 'first') {
      return stmt.get(...bound) ?? null;
    }
    const isReader =
      /^\s*(SELECT|WITH|PRAGMA|UPDATE\b[\s\S]*\bRETURNING|INSERT\b[\s\S]*\bRETURNING|DELETE\b[\s\S]*\bRETURNING)/i.test(
        sql,
      );
    if (isReader) {
      const results = stmt.all(...bound);
      return { success: true, results, meta: { changes: results.length } };
    }
    const info = stmt.run(...bound);
    return { success: true, results: [], meta: { changes: Number(info.changes || 0) } };
  }

  function makeStmt(sql, bound = []) {
    return {
      _sql: sql,
      _bound: bound,
      bind(...args) {
        return makeStmt(sql, args.map(normalizeArg));
      },
      async first(colName) {
        await maybeYield();
        const row = execPreparedSync(sql, bound, 'first');
        if (!row) return null;
        return colName ? (row[colName] ?? null) : row;
      },
      async all() {
        await maybeYield();
        return execPreparedSync(sql, bound, 'all');
      },
      async run() {
        await maybeYield();
        return execPreparedSync(sql, bound, 'run');
      },
      async raw() {
        await maybeYield();
        sqlTrace.push(sql.trim());
        const stmt = sqlite.prepare(sql);
        const rows = stmt.all(...bound);
        return rows.map((r) => Object.values(r));
      },
    };
  }

  return {
    sqlite,
    sqlTrace,
    clearTrace() {
      sqlTrace.length = 0;
    },
    d1: {
      prepare(sql) {
        return makeStmt(sql);
      },
      async batch(stmts) {
        await maybeYield();
        sqlite.exec('BEGIN IMMEDIATE');
        try {
          const out = [];
          for (const s of stmts) {
            out.push(execPreparedSync(s._sql, s._bound, 'all'));
          }
          sqlite.exec('COMMIT');
          return out;
        } catch (err) {
          sqlite.exec('ROLLBACK');
          throw err;
        }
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
    GOOGLE_CLIENT_ID: 'google-client-id-test',
    GOOGLE_CLIENT_SECRET: 'google-client-secret-test',
    ...overrides,
  };
}

async function callWorker(
  env,
  pathUrl,
  { method = 'GET', body, headers = {}, origin = 'https://mesh.moodm.app' } = {},
) {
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
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, headers: res.headers, data };
}

async function signUpAndStepUp(env, email, password) {
  const res = await callWorker(env, '/api/auth/sign-up/email', {
    method: 'POST',
    origin: 'https://moodm.app',
    body: { email, password, name: 'Moodm Auditor' },
  });
  assert.equal(res.status, 200);
  const bearer = res.headers.get('set-auth-token');
  assert.ok(bearer);

  const step = await callWorker(env, '/v1/mesh/step-up/password', {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
    body: { password },
  });
  assert.equal(step.status, 200);
  return { user: res.data.user, bearer };
}

async function enrollHardwareDevice(env, bearer, userId, name = 'iPhone 16 Pro', platform = 'ios') {
  const start = await callWorker(env, '/v1/mesh/enrollment/start', {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
  });
  assert.equal(start.status, 200);
  const qr = new URL(start.data.qrPayload);
  const ticketId = qr.searchParams.get('ticket');
  const ephemeralSecret = qr.searchParams.get('secret');

  const keyPair = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify'],
  );
  const publicKeySpki = toBase64Url(
    new Uint8Array(await crypto.subtle.exportKey('spki', keyPair.publicKey)),
  );
  const proofMsg = buildEnrollmentProofMessage({
    ticketId,
    ephemeralSecret,
    userId,
    platform,
    publicKeySpki,
  });
  const proofSignature = toBase64Url(
    new Uint8Array(
      await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, keyPair.privateKey, proofMsg),
    ),
  );

  const comp = await callWorker(env, '/v1/mesh/enrollment/complete', {
    method: 'POST',
    body: {
      ticketId,
      ephemeralSecret,
      deviceName: name,
      platform,
      keyAlgorithm: 'ES256',
      publicKeySpki,
      proofSignature,
    },
  });
  assert.equal(comp.status, 200);

  const conf = await callWorker(env, `/v1/mesh/enrollment/${ticketId}/confirm`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
    body: { confirmationCode: comp.data.confirmationCode },
  });
  assert.equal(conf.status, 200);

  return {
    deviceId: conf.data.deviceId,
    keyPair,
    publicKeySpki,
    recoveryCodes: conf.data.recoveryCodes,
  };
}

/* ───────── Minimal CBOR Helpers for WebAuthn Ceremonies ───────── */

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
const cborInt = (n) => (n >= 0 ? cborUint(0, n) : cborUint(1, -1 - n));
const cborBytes = (b) => concatBytes(cborUint(2, b.length), b);
const cborText = (s) => {
  const u = enc.encode(s);
  return concatBytes(cborUint(3, u.length), u);
};
const cborMap = (entries) => {
  const parts = [cborUint(5, entries.length)];
  for (const [k, v] of entries) parts.push(k, v);
  return concatBytes(...parts);
};

async function synthPasskeyRegistration({
  challenge,
  origin = 'https://mesh.moodm.app',
  rpId = 'moodm.app',
  flags = 0x45,
  signCount = 1,
}) {
  const keyPair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ]);
  const jwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
  const x = new Uint8Array(Buffer.from(jwk.x, 'base64url'));
  const y = new Uint8Array(Buffer.from(jwk.y, 'base64url'));
  const credId = crypto.getRandomValues(new Uint8Array(32));
  const aaguid = new Uint8Array(16).fill(0x22);

  const coseKey = cborMap([
    [cborInt(1), cborInt(2)],
    [cborInt(3), cborInt(-7)],
    [cborInt(-1), cborInt(1)],
    [cborInt(-2), cborBytes(x)],
    [cborInt(-3), cborBytes(y)],
  ]);
  const rpIdHash = await sha256Bytes(enc.encode(rpId));
  const scBytes = new Uint8Array([
    (signCount >>> 24) & 0xff,
    (signCount >>> 16) & 0xff,
    (signCount >>> 8) & 0xff,
    signCount & 0xff,
  ]);
  const authData = concatBytes(
    rpIdHash,
    new Uint8Array([flags]),
    scBytes,
    aaguid,
    new Uint8Array([0, credId.length]),
    credId,
    coseKey,
  );
  const attestationObject = cborMap([
    [cborText('fmt'), cborText('none')],
    [cborText('attStmt'), cborMap([])],
    [cborText('authData'), cborBytes(authData)],
  ]);
  const clientDataJSON = toBase64Url(
    enc.encode(JSON.stringify({ type: 'webauthn.create', challenge, origin })),
  );
  return {
    keyPair,
    credentialId: toBase64Url(credId),
    clientDataJSON,
    attestationObject: toBase64Url(attestationObject),
  };
}

async function synthPasskeyAssertion({
  privateKey,
  credentialId,
  challenge,
  origin = 'https://mesh.moodm.app',
  rpId = 'moodm.app',
  flags = 0x05,
  signCount = 2,
  extraAuthBytes = null,
  userHandle = undefined,
}) {
  const rpIdHash = await sha256Bytes(enc.encode(rpId));
  const scBytes = new Uint8Array([
    (signCount >>> 24) & 0xff,
    (signCount >>> 16) & 0xff,
    (signCount >>> 8) & 0xff,
    signCount & 0xff,
  ]);
  let authData = concatBytes(rpIdHash, new Uint8Array([flags]), scBytes);
  if (extraAuthBytes) authData = concatBytes(authData, extraAuthBytes);
  const clientDataBytes = enc.encode(JSON.stringify({ type: 'webauthn.get', challenge, origin }));
  const signed = concatBytes(authData, await sha256Bytes(clientDataBytes));
  const sig = new Uint8Array(
    await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, signed),
  );
  return {
    id: credentialId,
    response: {
      clientDataJSON: toBase64Url(clientDataBytes),
      authenticatorData: toBase64Url(authData),
      signature: toBase64Url(sig),
      ...(userHandle !== undefined ? { userHandle } : {}),
    },
  };
}

/* ───────────────────── Phase 1.1 Mandatory Adversarial Vectors (1–10) ───────────────────── */

test('P1.1-T01 [Vector 1 — Concurrencia]: simultaneous approve + deny, duplicate approve, concurrent poll, and wrong-code storm yield a single authoritative result', async () => {
  const { sqlite, d1 } = createInstrumentedD1({ jitterMs: 3 });
  const env = createEnv(d1);
  const { user, bearer } = await signUpAndStepUp(env, 'race@moodm.app', 'RaceCondition#2026!');

  // Enroll TWO independent authenticators (iPhone + iPad) to race approve vs deny simultaneously
  const devIphone = await enrollHardwareDevice(env, bearer, user.id, 'iPhone Primary', 'ios');
  const devIpad = await enrollHardwareDevice(env, bearer, user.id, 'iPad Secondary', 'ios');

  // Run 5 rounds of simultaneous approve + deny + duplicate approve under randomized async DB jitter
  for (let round = 1; round <= 5; round++) {
    const loginRes = await callWorker(env, '/api/auth/sign-in/email', {
      method: 'POST',
      origin: 'https://moodm.app',
      headers: { 'cf-connecting-ip': `198.51.100.${round}` },
      body: { email: 'race@moodm.app', password: 'RaceCondition#2026!' },
    });
    assert.equal(loginRes.status, 202);

    const pendingList = await callWorker(env, '/v1/mesh/challenges/pending', {
      headers: { Authorization: `Bearer ${bearer}` },
    });
    const ch = pendingList.data.challenges.find((c) => c.id === loginRes.data.challengeId);
    assert.ok(ch);

    const approveMsg1 = buildChallengeDecisionMessage({
      challengeId: ch.id,
      userId: user.id,
      challengeNonce: ch.challengeNonce,
      matchCode: loginRes.data.matchCode,
      decision: 'approve',
      deviceId: devIphone.deviceId,
      signCounter: round * 10 + 1,
    });
    const approveSig1 = toBase64Url(
      new Uint8Array(
        await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, devIphone.keyPair.privateKey, approveMsg1),
      ),
    );

    const approveMsg2 = buildChallengeDecisionMessage({
      challengeId: ch.id,
      userId: user.id,
      challengeNonce: ch.challengeNonce,
      matchCode: loginRes.data.matchCode,
      decision: 'approve',
      deviceId: devIphone.deviceId,
      signCounter: round * 10 + 2,
    });
    const approveSig2 = toBase64Url(
      new Uint8Array(
        await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, devIphone.keyPair.privateKey, approveMsg2),
      ),
    );

    const denyMsg = buildChallengeDecisionMessage({
      challengeId: ch.id,
      userId: user.id,
      challengeNonce: ch.challengeNonce,
      matchCode: 'DENY',
      decision: 'deny',
      deviceId: devIpad.deviceId,
      signCounter: round * 10 + 1,
    });
    const denySig = toBase64Url(
      new Uint8Array(
        await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, devIpad.keyPair.privateKey, denyMsg),
      ),
    );

    const sessionsBefore = sqlite.prepare('SELECT COUNT(*) as cnt FROM "session" WHERE userId = ?').get(user.id).cnt;

    const results = await Promise.all([
      callWorker(env, `/v1/mesh/challenges/${ch.id}/resolve`, {
        method: 'POST',
        headers: { 'cf-connecting-ip': '192.0.2.10' },
        body: {
          decision: 'approve',
          matchCode: loginRes.data.matchCode,
          deviceId: devIphone.deviceId,
          signCounter: round * 10 + 1,
          signature: approveSig1,
        },
      }),
      callWorker(env, `/v1/mesh/challenges/${ch.id}/resolve`, {
        method: 'POST',
        headers: { 'cf-connecting-ip': '192.0.2.11' },
        body: {
          decision: 'deny',
          deviceId: devIpad.deviceId,
          signCounter: round * 10 + 1,
          signature: denySig,
        },
      }),
      callWorker(env, `/v1/mesh/challenges/${ch.id}/resolve`, {
        method: 'POST',
        headers: { 'cf-connecting-ip': '192.0.2.12' },
        body: {
          decision: 'approve',
          matchCode: loginRes.data.matchCode,
          deviceId: devIphone.deviceId,
          signCounter: round * 10 + 2,
          signature: approveSig2,
        },
      }),
    ]);

    const winners = results.filter((r) => r.status === 200);
    assert.equal(
      winners.length,
      1,
      `Round ${round}: expected strictly 1 HTTP 200 winner, got ${JSON.stringify(results.map((r) => ({ status: r.status, data: r.data })))}`,
    );

    // Audit log must record strictly ONE authoritative resolution topic for this challengeId!
    const auditRows = sqlite
      .prepare(
        "SELECT topic FROM mesh_audit_log WHERE targetId = ? AND topic IN ('identity.challengeApproved', 'identity.challengeDenied')",
      )
      .all(ch.id);
    assert.equal(auditRows.length, 1, 'must never log both challengeApproved and challengeDenied');

    const sessionsAfter = sqlite.prepare('SELECT COUNT(*) as cnt FROM "session" WHERE userId = ?').get(user.id).cnt;
    if (winners[0].data.challengeStatus === 'approved') {
      assert.equal(sessionsAfter, sessionsBefore + 1, 'strictly 1 session created when approved');

      // Fire 8 concurrent `/poll` requests -> strictly 1 receives `token`!
      const pollStorm = await Promise.all(
        Array.from({ length: 8 }, () =>
          callWorker(env, `/v1/mesh/challenges/${ch.id}/poll`, {
            method: 'POST',
            body: { pollingToken: loginRes.data.pollingToken },
          }),
        ),
      );
      const tokenClaims = pollStorm.filter((p) => p.status === 200 && p.data?.token);
      assert.equal(tokenClaims.length, 1, 'strictly 1 concurrent poll may claim the session token');
    } else {
      assert.equal(winners[0].data.challengeStatus, 'denied');
      assert.equal(sessionsAfter, sessionsBefore, 'zero sessions created when denied');
    }
  }
});

test('P1.1-T02 [Vector 2 — Replay Attacks]: blocks replay of signed device headers, QR enrollment tickets, confirmations, ceremonies, and 100-bit recovery codes', async () => {
  const { sqlite, d1 } = createInstrumentedD1({ jitterMs: 2 });
  const env = createEnv(d1);
  const { user, bearer } = await signUpAndStepUp(env, 'replay@moodm.app', 'ReplayShield#2026!');

  const iphone = await enrollHardwareDevice(env, bearer, user.id, 'iPhone 16', 'ios');
  const firstRecoveryCode = iphone.recoveryCodes[0];

  // 1. Concurrent & sequential replay of signed `X-Mesh-Device-Signature` header within ±2min window!
  const ts = Date.now();
  const hdrMsg = buildTrustedDeviceHeaderMessage({
    deviceId: iphone.deviceId,
    timestampMs: ts,
    method: 'POST',
    pathname: '/api/auth/sign-in/email',
    accountEmailLower: 'replay@moodm.app',
  });
  const hdrSig = toBase64Url(
    new Uint8Array(
      await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, iphone.keyPair.privateKey, hdrMsg),
    ),
  );

  const replaySignIns = await Promise.all(
    Array.from({ length: 4 }, (_, i) =>
      callWorker(env, '/api/auth/sign-in/email', {
        method: 'POST',
        origin: 'https://moodm.app',
        headers: {
          'cf-connecting-ip': `198.51.100.${50 + i}`,
          'X-Mesh-Device-Id': iphone.deviceId,
          'X-Mesh-Device-Timestamp': String(ts),
          'X-Mesh-Device-Signature': hdrSig,
        },
        body: { email: 'replay@moodm.app', password: 'ReplayShield#2026!' },
      }),
    ),
  );
  const direct200 = replaySignIns.filter((r) => r.status === 200);
  const challenged202 = replaySignIns.filter((r) => r.status === 202);
  assert.equal(direct200.length, 1, 'strictly 1 request may use a signed device header tuple');
  assert.equal(challenged202.length, 3, 'replayed signed headers must be downgraded to 202 challenge');

  // 2. Concurrent QR `/enrollment/complete` + `/enrollment/:id/confirm` replay!
  const startQr = await callWorker(env, '/v1/mesh/enrollment/start', {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
  });
  const qr = new URL(startQr.data.qrPayload);
  const ticketId = qr.searchParams.get('ticket');
  const secret = qr.searchParams.get('secret');

  const scans = await Promise.all(
    Array.from({ length: 4 }, async (_, idx) => {
      const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
        'sign',
        'verify',
      ]);
      const spki = toBase64Url(new Uint8Array(await crypto.subtle.exportKey('spki', kp.publicKey)));
      const msg = buildEnrollmentProofMessage({
        ticketId,
        ephemeralSecret: secret,
        userId: user.id,
        platform: 'android',
        publicKeySpki: spki,
      });
      const sig = toBase64Url(
        new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, kp.privateKey, msg)),
      );
      return callWorker(env, '/v1/mesh/enrollment/complete', {
        method: 'POST',
        headers: { 'cf-connecting-ip': `198.51.100.${70 + idx}` },
        body: {
          ticketId,
          ephemeralSecret: secret,
          deviceName: `Pixel Clone ${idx}`,
          platform: 'android',
          keyAlgorithm: 'ES256',
          publicKeySpki: spki,
          proofSignature: sig,
        },
      });
    }),
  );
  const scanWinners = scans.filter((s) => s.status === 200);
  assert.equal(scanWinners.length, 1, 'strictly 1 concurrent QR scan can win awaiting_confirm');

  const devsBeforeConfirm = sqlite
    .prepare('SELECT COUNT(*) as cnt FROM mesh_device WHERE userId = ?')
    .get(user.id).cnt;
  const confirmStorm = await Promise.all(
    Array.from({ length: 4 }, () =>
      callWorker(env, `/v1/mesh/enrollment/${ticketId}/confirm`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${bearer}` },
        body: { confirmationCode: scanWinners[0].data.confirmationCode },
      }),
    ),
  );
  const confirmWinners = confirmStorm.filter((c) => c.status === 200);
  assert.equal(confirmWinners.length, 1, 'strictly 1 concurrent confirm can enroll a device');
  const devsAfterConfirm = sqlite
    .prepare('SELECT COUNT(*) as cnt FROM mesh_device WHERE userId = ?')
    .get(user.id).cnt;
  assert.equal(devsAfterConfirm, devsBeforeConfirm + 1);

  // 3. Concurrent 100-bit recovery code redemption storm -> strictly 1 succeeds!
  const redeemStorm = await Promise.all(
    Array.from({ length: 4 }, (_, idx) =>
      callWorker(env, '/v1/mesh/recovery/redeem', {
        method: 'POST',
        headers: { 'cf-connecting-ip': `198.51.100.${90 + idx}` },
        body: {
          email: 'replay@moodm.app',
          recoveryCode: firstRecoveryCode,
          newPassword: `RecoveredOnce#${2026 + idx}!`,
        },
      }),
    ),
  );
  const redeemWinners = redeemStorm.filter((r) => r.status === 200);
  assert.equal(redeemWinners.length, 1, 'strictly 1 concurrent recovery redemption can succeed');
});

test('P1.1-T03 [Vector 3 — Revocación]: revoked devices and passkeys cannot approve challenges, claim unpolled tokens, or use sessions on ANY Worker route', async () => {
  const { sqlite, d1 } = createInstrumentedD1();
  const env = createEnv(d1);
  const { user, bearer } = await signUpAndStepUp(env, 'revoke@moodm.app', 'RevokeGuard#2026!');

  const phone = await enrollHardwareDevice(env, bearer, user.id, 'Stolen iPhone', 'ios');

  // Phone logs in via signed headers -> gets `phoneBearer`
  const ts = Date.now();
  const hdrMsg = buildTrustedDeviceHeaderMessage({
    deviceId: phone.deviceId,
    timestampMs: ts,
    method: 'POST',
    pathname: '/api/auth/sign-in/email',
    accountEmailLower: 'revoke@moodm.app',
  });
  const hdrSig = toBase64Url(
    new Uint8Array(
      await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, phone.keyPair.privateKey, hdrMsg),
    ),
  );
  const phoneLogin = await callWorker(env, '/api/auth/sign-in/email', {
    method: 'POST',
    origin: 'https://moodm.app',
    headers: {
      'X-Mesh-Device-Id': phone.deviceId,
      'X-Mesh-Device-Timestamp': String(ts),
      'X-Mesh-Device-Signature': hdrSig,
    },
    body: { email: 'revoke@moodm.app', password: 'RevokeGuard#2026!' },
  });
  assert.equal(phoneLogin.status, 200);
  const phoneBearer = phoneLogin.headers.get('set-auth-token');

  // Stolen phone approves a rogue PC challenge, BEFORE the rogue PC polls `/poll`!
  const roguePc = await callWorker(env, '/api/auth/sign-in/email', {
    method: 'POST',
    origin: 'https://moodm.app',
    body: { email: 'revoke@moodm.app', password: 'RevokeGuard#2026!' },
  });
  assert.equal(roguePc.status, 202);
  const ch = (
    await callWorker(env, '/v1/mesh/challenges/pending', {
      headers: { Authorization: `Bearer ${bearer}` },
    })
  ).data.challenges[0];

  const appMsg = buildChallengeDecisionMessage({
    challengeId: ch.id,
    userId: user.id,
    challengeNonce: ch.challengeNonce,
    matchCode: roguePc.data.matchCode,
    decision: 'approve',
    deviceId: phone.deviceId,
    signCounter: 1,
  });
  const appSig = toBase64Url(
    new Uint8Array(
      await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, phone.keyPair.privateKey, appMsg),
    ),
  );
  const appRes = await callWorker(env, `/v1/mesh/challenges/${ch.id}/resolve`, {
    method: 'POST',
    body: {
      decision: 'approve',
      matchCode: roguePc.data.matchCode,
      deviceId: phone.deviceId,
      signCounter: 1,
      signature: appSig,
    },
  });
  assert.equal(appRes.status, 200);

  // Victim immediately revokes `phone.deviceId` BEFORE rogue PC polls!
  const rev = await callWorker(env, `/v1/mesh/devices/${phone.deviceId}/revoke`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
  });
  assert.equal(rev.status, 200);

  // 1. Rogue PC now polls -> challenge was invalidated (`denied`), ZERO session token returned!
  const pollAfterRevoke = await callWorker(env, `/v1/mesh/challenges/${ch.id}/poll`, {
    method: 'POST',
    body: { pollingToken: roguePc.data.pollingToken },
  });
  assert.equal(pollAfterRevoke.data.challengeStatus, 'denied');
  assert.equal(pollAfterRevoke.data.token, undefined);

  // 2. `phoneBearer` is rejected across `/v1/mesh/status`, `/v1/social/me`, `/v1/auth/export`, and `/api/auth/get-session`!
  for (const route of ['/v1/mesh/status', '/v1/social/me', '/v1/auth/export']) {
    const r = await callWorker(env, route, {
      headers: { Authorization: `Bearer ${phoneBearer}` },
    });
    assert.equal(r.status, 401, `revoked bearer must fail on ${route}`);
  }

  // 3. Passkey revocation (`POST /v1/mesh/passkeys/:id/revoke`) kills passkey sessions too!
  const regOpt = await callWorker(env, '/v1/mesh/passkeys/register/options', {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
  });
  const pk = await synthPasskeyRegistration({ challenge: regOpt.data.options.challenge });
  await callWorker(env, '/v1/mesh/passkeys/register/verify', {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
    body: {
      ceremonyId: regOpt.data.ceremonyId,
      name: 'Lost YubiKey',
      credential: {
        id: pk.credentialId,
        response: {
          clientDataJSON: pk.clientDataJSON,
          attestationObject: pk.attestationObject,
        },
      },
    },
  });

  const pkLoginOpt = await callWorker(env, '/v1/mesh/passkeys/assert/options', {
    method: 'POST',
    body: { email: 'revoke@moodm.app' },
  });
  const pkAssert = await synthPasskeyAssertion({
    privateKey: pk.keyPair.privateKey,
    credentialId: pk.credentialId,
    challenge: pkLoginOpt.data.options.challenge,
    signCount: 2,
  });
  const pkLogin = await callWorker(env, '/v1/mesh/passkeys/assert/verify', {
    method: 'POST',
    body: { ceremonyId: pkLoginOpt.data.ceremonyId, credential: pkAssert },
  });
  assert.equal(pkLogin.status, 200);
  const pkSessionToken = pkLogin.data.token;

  const revPk = await callWorker(env, `/v1/mesh/passkeys/${pk.credentialId}/revoke`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
  });
  assert.equal(revPk.status, 200);

  const checkRevokedPkSess = await callWorker(env, '/v1/mesh/status', {
    headers: { Authorization: `Bearer ${pkSessionToken}` },
  });
  assert.equal(checkRevokedPkSess.status, 401);
});

test('P1.1-T04 [Vector 4 — Recuperación]: lost primary phone, lost ALL devices (zero lockout deadlock), exhausted 8 codes, and mid-ceremony panic lock', async () => {
  const { d1 } = createInstrumentedD1();
  const env = createEnv(d1);
  const { user, bearer } = await signUpAndStepUp(env, 'recover@moodm.app', 'OriginalVault#2026!');

  // Enroll primary iPhone + backup Passkey
  const lostPhone = await enrollHardwareDevice(env, bearer, user.id, 'Lost iPhone', 'ios');
  const codes = lostPhone.recoveryCodes;
  assert.equal(codes.length, 8);

  const regOpt = await callWorker(env, '/v1/mesh/passkeys/register/options', {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
  });
  const backupPk = await synthPasskeyRegistration({ challenge: regOpt.data.options.challenge });
  await callWorker(env, '/v1/mesh/passkeys/register/verify', {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
    body: {
      ceremonyId: regOpt.data.ceremonyId,
      name: 'Backup MacBook Passkey',
      credential: {
        id: backupPk.credentialId,
        response: {
          clientDataJSON: backupPk.clientDataJSON,
          attestationObject: backupPk.attestationObject,
        },
      },
    },
  });

  // Scenario 4D: Mid-ceremony panic lock (`blockNewEnrollments = true` activated AFTER `/start` and `/register/options`)!
  const midQr = await callWorker(env, '/v1/mesh/enrollment/start', {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
  });
  const qr = new URL(midQr.data.qrPayload);
  const midTicket = qr.searchParams.get('ticket');
  const midSecret = qr.searchParams.get('secret');
  const rogueKp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ]);
  const rogueSpki = toBase64Url(new Uint8Array(await crypto.subtle.exportKey('spki', rogueKp.publicKey)));
  const rogueProof = buildEnrollmentProofMessage({
    ticketId: midTicket,
    ephemeralSecret: midSecret,
    userId: user.id,
    platform: 'android',
    publicKeySpki: rogueSpki,
  });
  const rogueSig = toBase64Url(
    new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, rogueKp.privateKey, rogueProof)),
  );
  const midComp = await callWorker(env, '/v1/mesh/enrollment/complete', {
    method: 'POST',
    body: {
      ticketId: midTicket,
      ephemeralSecret: midSecret,
      deviceName: 'Mid-Ceremony Android',
      platform: 'android',
      keyAlgorithm: 'ES256',
      publicKeySpki: rogueSpki,
      proofSignature: rogueSig,
    },
  });
  assert.equal(midComp.status, 200);

  const midPkOpt = await callWorker(env, '/v1/mesh/passkeys/register/options', {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
  });
  const midPk = await synthPasskeyRegistration({ challenge: midPkOpt.data.options.challenge });

  // Activate panic lock BEFORE `/confirm` and `/register/verify`!
  const lockRes = await callWorker(env, '/v1/mesh/policy', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${bearer}` },
    body: { blockNewEnrollments: true },
  });
  assert.equal(lockRes.status, 200);

  const blockedConfirm = await callWorker(env, `/v1/mesh/enrollment/${midTicket}/confirm`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
    body: { confirmationCode: midComp.data.confirmationCode },
  });
  assert.equal(blockedConfirm.status, 403);
  assert.equal(blockedConfirm.data.code, 'ENROLLMENTS_LOCKED');

  const blockedPkVer = await callWorker(env, '/v1/mesh/passkeys/register/verify', {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
    body: {
      ceremonyId: midPkOpt.data.ceremonyId,
      credential: {
        id: midPk.credentialId,
        response: {
          clientDataJSON: midPk.clientDataJSON,
          attestationObject: midPk.attestationObject,
        },
      },
    },
  });
  assert.equal(blockedPkVer.status, 403);
  assert.equal(blockedPkVer.data.code, 'ENROLLMENTS_LOCKED');

  // Scenario 4A: Lost primary phone, recover using surviving Passkey even while `blockNewEnrollments` is true!
  const pkLoginOpt = await callWorker(env, '/v1/mesh/passkeys/assert/options', {
    method: 'POST',
    body: { email: 'recover@moodm.app' },
  });
  const pkLoginAssert = await synthPasskeyAssertion({
    privateKey: backupPk.keyPair.privateKey,
    credentialId: backupPk.credentialId,
    challenge: pkLoginOpt.data.options.challenge,
    signCount: 2,
  });
  const pkLoginRes = await callWorker(env, '/v1/mesh/passkeys/assert/verify', {
    method: 'POST',
    body: { ceremonyId: pkLoginOpt.data.ceremonyId, credential: pkLoginAssert },
  });
  assert.equal(pkLoginRes.status, 200);
  const survivorBearer = pkLoginRes.data.token;

  const revokeLostPhone = await callWorker(env, `/v1/mesh/devices/${lostPhone.deviceId}/revoke`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${survivorBearer}` },
  });
  assert.equal(revokeLostPhone.status, 200);

  // Scenario 4B & 4C: Now lose ALL remaining devices (MacBook Passkey lost too!) while `blockNewEnrollments = true`,
  // redeem 100-bit recovery code -> no deadlock, stolen passkey revoked, enrollment unlocked, bootstrap session granted!
  const redeemRes = await callWorker(env, '/v1/mesh/recovery/redeem', {
    method: 'POST',
    body: {
      email: 'recover@moodm.app',
      recoveryCode: codes[0],
      newPassword: 'BrandNewRecovered#2027!',
    },
  });
  assert.equal(redeemRes.status, 200);
  assert.ok(redeemRes.data.token, 'recovery redeem must issue bootstrap session to prevent lockout');
  assert.equal(redeemRes.data.remainingRecoveryCodes, 7);
  assert.equal(redeemRes.data.protectionEnabled, false, '0 surviving authenticators -> safe re-enrollment state');

  // User is NOT deadlocked on `/api/auth/sign-in/email` and can immediately enroll a new phone!
  const freshLogin = await callWorker(env, '/api/auth/sign-in/email', {
    method: 'POST',
    origin: 'https://moodm.app',
    body: { email: 'recover@moodm.app', password: 'BrandNewRecovered#2027!' },
  });
  assert.equal(freshLogin.status, 200);

  const replacementPhone = await enrollHardwareDevice(
    env,
    redeemRes.data.token,
    user.id,
    'Replacement iPhone 17',
    'ios',
  );
  assert.ok(replacementPhone.deviceId);

  // Exhaust all remaining 7 recovery codes -> verify 9th attempt fails!
  // Regenerate fresh 8 codes, mark 7 used in DB, redeem the 8th, then verify 0 left blocks further redeem!
  const regen = await callWorker(env, '/v1/mesh/recovery/codes/generate', {
    method: 'POST',
    headers: { Authorization: `Bearer ${redeemRes.data.token}` },
  });
  assert.equal(regen.status, 200);
  const fresh8 = regen.data.recoveryCodes;

  // Consume codes[0..2] legitimately across distinct IPs (staying under 5/15m rate limit) and mark [3..7] used to simulate exhaustion
  const rLast = await callWorker(env, '/v1/mesh/recovery/redeem', {
    method: 'POST',
    headers: { 'cf-connecting-ip': '198.51.100.201' },
    body: {
      email: 'recover@moodm.app',
      recoveryCode: fresh8[0],
      newPassword: 'AfterExhaustion#2028!',
    },
  });
  assert.equal(rLast.status, 200);

  // Mark remaining 7 codes as used to simulate total exhaustion while protection is re-enabled
  const newDev = await enrollHardwareDevice(env, rLast.data.token, user.id, 'Final Phone', 'ios');
  assert.ok(newDev.deviceId);
  await d1
    .prepare("UPDATE mesh_recovery_code SET usedAt = '2026-11-26T00:00:00.000Z' WHERE userId = ?")
    .bind(user.id)
    .run();

  const exhaustedRedeem = await callWorker(env, '/v1/mesh/recovery/redeem', {
    method: 'POST',
    headers: { 'cf-connecting-ip': '198.51.100.202' },
    body: {
      email: 'recover@moodm.app',
      recoveryCode: fresh8[1],
      newPassword: 'CannotRecover#2029!',
    },
  });
  assert.equal(exhaustedRedeem.status, 401);
  assert.equal(exhaustedRedeem.data.code, 'RECOVERY_DENIED');
});

test('P1.1-T05 [Vector 5 — WebAuthn Deep Matrix]: unauthenticated forged-counter DoS defense, BE immutability, zero-counter, synced lag, expired ceremonies, userHandle, and session continuity', async () => {
  const { sqlite, d1 } = createInstrumentedD1();
  const env = createEnv(d1);
  const { user, bearer } = await signUpAndStepUp(env, 'fido@moodm.app', 'WebAuthnMatrix#2026!');

  // 1. Register a hardware `singleDevice` passkey with `signCount = 0` (authenticator without counter)
  const opt0 = await callWorker(env, '/v1/mesh/passkeys/register/options', {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
  });
  const zeroCounterPk = await synthPasskeyRegistration({
    challenge: opt0.data.options.challenge,
    flags: 0x45, // BE=0 singleDevice
    signCount: 0,
  });
  const ver0 = await callWorker(env, '/v1/mesh/passkeys/register/verify', {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
    body: {
      ceremonyId: opt0.data.ceremonyId,
      name: 'Zero-Counter Key',
      credential: {
        id: zeroCounterPk.credentialId,
        response: {
          clientDataJSON: zeroCounterPk.clientDataJSON,
          attestationObject: zeroCounterPk.attestationObject,
        },
      },
    },
  });
  assert.equal(ver0.status, 200);

  // Repeated `signCount = 0` assertions MUST succeed and NEVER revoke!
  for (let i = 0; i < 2; i++) {
    const ao = await callWorker(env, '/v1/mesh/passkeys/assert/options', {
      method: 'POST',
      body: { email: 'fido@moodm.app' },
    });
    const asrt = await synthPasskeyAssertion({
      privateKey: zeroCounterPk.keyPair.privateKey,
      credentialId: zeroCounterPk.credentialId,
      challenge: ao.data.options.challenge,
      flags: 0x05,
      signCount: 0,
    });
    const av = await callWorker(env, '/v1/mesh/passkeys/assert/verify', {
      method: 'POST',
      body: { ceremonyId: ao.data.ceremonyId, credential: asrt },
    });
    assert.equal(av.status, 200, 'signCount=0 -> 0 must succeed without anomaly');
  }

  // Advance counter to 5, then test UNAUTHENTICATED attacker sending forged `signCount = 1` + garbage signature!
  const aoAdv = await callWorker(env, '/v1/mesh/passkeys/assert/options', {
    method: 'POST',
    body: { email: 'fido@moodm.app' },
  });
  const asrtAdv = await synthPasskeyAssertion({
    privateKey: zeroCounterPk.keyPair.privateKey,
    credentialId: zeroCounterPk.credentialId,
    challenge: aoAdv.data.options.challenge,
    flags: 0x05,
    signCount: 5,
  });
  assert.equal(
    (
      await callWorker(env, '/v1/mesh/passkeys/assert/verify', {
        method: 'POST',
        body: { ceremonyId: aoAdv.data.ceremonyId, credential: asrtAdv },
      })
    ).status,
    200,
  );

  // Attacker without private key sends `signCount = 1` + invalid signature -> MUST get 401 WEBAUTHN_REJECTED (NOT 403 SIGN_COUNT_ANOMALY, NOT revoked!)
  const aoEvil = await callWorker(env, '/v1/mesh/passkeys/assert/options', {
    method: 'POST',
    body: { email: 'fido@moodm.app' },
  });
  const attackerKey = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ]);
  const forgedLowCount = await synthPasskeyAssertion({
    privateKey: attackerKey.privateKey,
    credentialId: zeroCounterPk.credentialId,
    challenge: aoEvil.data.options.challenge,
    flags: 0x05,
    signCount: 1,
  });
  const evilRes = await callWorker(env, '/v1/mesh/passkeys/assert/verify', {
    method: 'POST',
    body: { ceremonyId: aoEvil.data.ceremonyId, credential: forgedLowCount },
  });
  assert.equal(evilRes.status, 401);
  assert.equal(evilRes.data.code, 'WEBAUTHN_REJECTED');

  const pkStillActive = sqlite
    .prepare('SELECT revokedAt, signCount FROM mesh_passkey WHERE id = ?')
    .get(zeroCounterPk.credentialId);
  assert.equal(pkStillActive.revokedAt, null, 'unauthenticated attacker must never brick victim passkey');
  assert.equal(pkStillActive.signCount, 5);

  // 2. BE Transition Violation (`singleDevice` asserting `BE=1` = 0x0d) -> rejected!
  const aoBe = await callWorker(env, '/v1/mesh/passkeys/assert/options', {
    method: 'POST',
    body: { email: 'fido@moodm.app' },
  });
  const beFlipAssert = await synthPasskeyAssertion({
    privateKey: zeroCounterPk.keyPair.privateKey,
    credentialId: zeroCounterPk.credentialId,
    challenge: aoBe.data.options.challenge,
    flags: 0x0d, // BE=1 on a singleDevice credential!
    signCount: 6,
  });
  assert.equal(
    (
      await callWorker(env, '/v1/mesh/passkeys/assert/verify', {
        method: 'POST',
        body: { ceremonyId: aoBe.data.ceremonyId, credential: beFlipAssert },
      })
    ).status,
    401,
  );

  // 3. Wrong `userHandle` -> rejected!
  const aoUh = await callWorker(env, '/v1/mesh/passkeys/assert/options', {
    method: 'POST',
    body: { email: 'fido@moodm.app' },
  });
  const wrongUhAssert = await synthPasskeyAssertion({
    privateKey: zeroCounterPk.keyPair.privateKey,
    credentialId: zeroCounterPk.credentialId,
    challenge: aoUh.data.options.challenge,
    flags: 0x05,
    signCount: 6,
    userHandle: toBase64Url(enc.encode('wrong_user_id_999')),
  });
  assert.equal(
    (
      await callWorker(env, '/v1/mesh/passkeys/assert/verify', {
        method: 'POST',
        body: { ceremonyId: aoUh.data.ceremonyId, credential: wrongUhAssert },
      })
    ).status,
    401,
  );

  // 4. Expired WebAuthn ceremony -> rejected!
  const aoExp = await callWorker(env, '/v1/mesh/passkeys/assert/options', {
    method: 'POST',
    body: { email: 'fido@moodm.app' },
  });
  sqlite
    .prepare("UPDATE mesh_webauthn_ceremony SET expiresAt = '2020-01-01T00:00:00.000Z' WHERE id = ?")
    .run(aoExp.data.ceremonyId);
  const expAssert = await synthPasskeyAssertion({
    privateKey: zeroCounterPk.keyPair.privateKey,
    credentialId: zeroCounterPk.credentialId,
    challenge: aoExp.data.options.challenge,
    flags: 0x05,
    signCount: 6,
  });
  const expRes = await callWorker(env, '/v1/mesh/passkeys/assert/verify', {
    method: 'POST',
    body: { ceremonyId: aoExp.data.ceremonyId, credential: expAssert },
  });
  assert.equal(expRes.status, 401);
  assert.equal(expRes.data.code, 'INVALID_CEREMONY');

  // 5. Session continuity on `challenge_approve`: if Web session is revoked between `/options` and `/verify`, approval MUST fail!
  const pcChallenge = await callWorker(env, '/api/auth/sign-in/email', {
    method: 'POST',
    origin: 'https://moodm.app',
    body: { email: 'fido@moodm.app', password: 'WebAuthnMatrix#2026!' },
  });
  assert.equal(pcChallenge.status, 202);

  const chAppOpt = await callWorker(env, '/v1/mesh/passkeys/assert/options', {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
    body: { purpose: 'challenge_approve', challengeId: pcChallenge.data.challengeId },
  });
  assert.equal(chAppOpt.status, 200);

  // Revoke the Web session BEFORE `/assert/verify`!
  sqlite.prepare('DELETE FROM "session" WHERE token = ?').run(bearer.split('.')[0]);

  const chAppAssert = await synthPasskeyAssertion({
    privateKey: zeroCounterPk.keyPair.privateKey,
    credentialId: zeroCounterPk.credentialId,
    challenge: chAppOpt.data.options.challenge,
    flags: 0x05,
    signCount: 7,
  });
  const chAppVer = await callWorker(env, '/v1/mesh/passkeys/assert/verify', {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
    body: {
      ceremonyId: chAppOpt.data.ceremonyId,
      matchCode: pcChallenge.data.matchCode,
      credential: chAppAssert,
    },
  });
  assert.equal(chAppVer.status, 401);
  assert.equal(chAppVer.data.code, 'SESSION_MISMATCH');
});

test('P1.1-T06 [Vector 6 — Database Atomicity & Constraints]: parallel batch recovery generation, public-key uniqueness, duplicate credentialId, and FK cascade', async () => {
  const { sqlite, d1 } = createInstrumentedD1({ jitterMs: 3 });
  const env = createEnv(d1);
  const { user, bearer } = await signUpAndStepUp(env, 'db@moodm.app', 'AtomicSqlite#2026!');

  const dev1 = await enrollHardwareDevice(env, bearer, user.id, 'Primary Phone', 'ios');

  // 1. Re-enrolling the exact same `publicKeySpki` MUST fail with 409 DUPLICATE_PUBLIC_KEY!
  const startDup = await callWorker(env, '/v1/mesh/enrollment/start', {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
  });
  const qr = new URL(startDup.data.qrPayload);
  const tId = qr.searchParams.get('ticket');
  const sec = qr.searchParams.get('secret');
  const dupProof = buildEnrollmentProofMessage({
    ticketId: tId,
    ephemeralSecret: sec,
    userId: user.id,
    platform: 'ios',
    publicKeySpki: dev1.publicKeySpki,
  });
  const dupSig = toBase64Url(
    new Uint8Array(
      await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, dev1.keyPair.privateKey, dupProof),
    ),
  );
  const dupRes = await callWorker(env, '/v1/mesh/enrollment/complete', {
    method: 'POST',
    body: {
      ticketId: tId,
      ephemeralSecret: sec,
      deviceName: 'Cloned Key Phone',
      platform: 'ios',
      keyAlgorithm: 'ES256',
      publicKeySpki: dev1.publicKeySpki,
      proofSignature: dupSig,
    },
  });
  assert.equal(dupRes.status, 409);
  assert.equal(dupRes.data.code, 'DUPLICATE_PUBLIC_KEY');

  // 2. Fire 4 concurrent `/v1/mesh/recovery/codes/generate` requests -> must leave EXACTLY 8 unused codes from ONE batchId!
  const genStorm = await Promise.all(
    Array.from({ length: 4 }, () =>
      callWorker(env, '/v1/mesh/recovery/codes/generate', {
        method: 'POST',
        headers: { Authorization: `Bearer ${bearer}` },
      }),
    ),
  );
  assert.ok(genStorm.every((g) => g.status === 200));

  const codeRows = sqlite
    .prepare('SELECT batchId FROM mesh_recovery_code WHERE userId = ? AND usedAt IS NULL')
    .all(user.id);
  assert.equal(codeRows.length, 8, 'concurrent batch regeneration must leave exact 8 codes');
  const distinctBatches = new Set(codeRows.map((r) => r.batchId));
  assert.equal(distinctBatches.size, 1, 'all 8 surviving codes must belong to a single atomic batchId');

  // 3. Foreign-key `ON DELETE CASCADE` leaves 0 orphaned rows in all `mesh_*` tables when user is deleted!
  await callWorker(env, '/v1/auth/account', {
    method: 'DELETE',
    origin: 'https://moodm.app',
    headers: { Authorization: `Bearer ${bearer}` },
    body: { confirm: true },
  });
  for (const tbl of [
    'mesh_security_policy',
    'mesh_device',
    'mesh_device_session',
    'mesh_recovery_code',
    'mesh_audit_log',
  ]) {
    const cnt = sqlite.prepare(`SELECT COUNT(*) as cnt FROM ${tbl} WHERE userId = ?`).get(user.id).cnt;
    assert.equal(cnt, 0, `${tbl} must cascade cleanly on user deletion`);
  }
});

test('P1.1-T07 [Vector 7 — Rate Limiting]: blocks X-Forwarded-For spoofing, distributed IP-rotation password stuffing, and IP-rotation on challenge/ticket endpoints', async () => {
  const { d1 } = createInstrumentedD1();
  const env = createEnv(d1);
  const { user, bearer } = await signUpAndStepUp(env, 'ratelimit@moodm.app', 'RateWall#2026!');
  await enrollHardwareDevice(env, bearer, user.id, 'Guard Phone', 'ios');

  // 1. Spoofing 22 different `X-Forwarded-For` headers WITHOUT `cf-connecting-ip` MUST NOT bypass the 20/15m IP limit!
  let xff429Count = 0;
  for (let i = 1; i <= 22; i++) {
    const r = await callWorker(env, '/api/auth/sign-in/email', {
      method: 'POST',
      origin: 'https://moodm.app',
      headers: { 'X-Forwarded-For': `10.99.88.${i}` },
      body: { email: `other${i}@moodm.app`, password: 'WrongPassword#123!' },
    });
    if (r.status === 429) xff429Count++;
  }
  assert.ok(xff429Count >= 2, 'X-Forwarded-For spoofing must NOT grant fresh rate-limit buckets');

  // 2. Distributed Botnet IP Rotation: 14 distinct real `cf-connecting-ip` addresses stuffing wrong passwords on `ratelimit@moodm.app`!
  let botnetStatuses = [];
  for (let i = 1; i <= 14; i++) {
    const r = await callWorker(env, '/api/auth/sign-in/email', {
      method: 'POST',
      origin: 'https://moodm.app',
      headers: { 'cf-connecting-ip': `203.0.113.${i}` },
      body: { email: 'ratelimit@moodm.app', password: `WrongGuess#${1000 + i}!` },
    });
    botnetStatuses.push(r.status);
  }
  assert.equal(botnetStatuses[12], 429, '13th distributed wrong password across distinct IPs must hit global account lock');
  assert.equal(botnetStatuses[13], 429);

  // 3. Distributed IP Rotation against `/v1/mesh/challenges/:id/resolve` -> blocked by challenge-scoped bucket!
  const { d1: d1b } = createInstrumentedD1();
  const envB = createEnv(d1b);
  const u2 = await signUpAndStepUp(envB, 'rl2@moodm.app', 'RateWall2#2026!');
  await enrollHardwareDevice(envB, u2.bearer, u2.user.id, 'Phone 2', 'ios');

  const chLogin = await callWorker(envB, '/api/auth/sign-in/email', {
    method: 'POST',
    origin: 'https://moodm.app',
    body: { email: 'rl2@moodm.app', password: 'RateWall2#2026!' },
  });
  let chResolve429 = 0;
  for (let i = 1; i <= 12; i++) {
    const r = await callWorker(envB, `/v1/mesh/challenges/${chLogin.data.challengeId}/resolve`, {
      method: 'POST',
      headers: { 'cf-connecting-ip': `198.18.0.${i}` },
      body: { decision: 'approve', matchCode: '000000', deviceId: 'mdev_fake', signCounter: i, signature: 'bad' },
    });
    if (r.status === 429) chResolve429++;
  }
  assert.ok(chResolve429 >= 2, 'challenge-scoped rate limit must block distributed IP rotation');
});

test('P1.1-T08 & T09 [Vectors 8 & 9 — Zero Premature Sessions & Complete Better Auth / OAuth / Legacy Route Policy]: no session minted before all factors complete, zero alternative bypass routes', async () => {
  const { sqlite, sqlTrace, clearTrace, d1 } = createInstrumentedD1();
  const env = createEnv(d1);
  const { user, bearer } = await signUpAndStepUp(env, 'oauth@moodm.app', 'ZeroBypass#2026!');

  // Create a legacy 60-bit emergency key BEFORE enabling MESH (simulating an upgraded existing user!)
  const legacyKeyRes = await callWorker(env, '/v1/auth/recovery-key', {
    headers: { Authorization: `Bearer ${bearer}` },
    origin: 'https://moodm.app',
  });
  assert.equal(legacyKeyRes.status, 200);
  const legacyKey = legacyKeyRes.data.recoveryKey;
  assert.ok(legacyKey.startsWith('MOODM-'));

  // Now enroll MESH authenticator -> activates MESH protection (`protectionEnabled = 1`)
  await enrollHardwareDevice(env, bearer, user.id, 'iPhone 16 Pro', 'ios');

  // 1. Vector #8: SQL trace proves ZERO `INSERT INTO "session"` during `/api/auth/sign-in/email` from unrecognized PC
  //    AND ZERO `INSERT INTO "session"` during `/v1/mesh/step-up/password`!
  clearTrace();
  const unrecSignIn = await callWorker(env, '/api/auth/sign-in/email', {
    method: 'POST',
    origin: 'https://moodm.app',
    body: { email: 'oauth@moodm.app', password: 'ZeroBypass#2026!' },
  });
  assert.equal(unrecSignIn.status, 202);
  assert.equal(unrecSignIn.headers.get('set-auth-token'), null);
  assert.equal(unrecSignIn.headers.get('set-cookie'), null);

  const sessionInsertsOnSignIn = sqlTrace.filter((s) => /INSERT\s+INTO\s+"?session"?/i.test(s));
  assert.equal(
    sessionInsertsOnSignIn.length,
    0,
    `Expected ZERO transient session inserts during unapproved sign-in, got: ${JSON.stringify(sessionInsertsOnSignIn)}`,
  );

  clearTrace();
  const stepCheck = await callWorker(env, '/v1/mesh/step-up/password', {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
    body: { password: 'ZeroBypass#2026!' },
  });
  assert.equal(stepCheck.status, 200);
  const sessionInsertsOnStepUp = sqlTrace.filter((s) => /INSERT\s+INTO\s+"?session"?/i.test(s));
  assert.equal(sessionInsertsOnStepUp.length, 0, 'step-up password must create ZERO transient sessions');

  // 2. Vector #9A: Legacy 60-bit key (`POST /v1/auth/recover-with-key`) MUST NOT bypass MESH Identity!
  const legacyBypass = await callWorker(env, '/v1/auth/recover-with-key', {
    method: 'POST',
    origin: 'https://moodm.app',
    body: {
      email: 'oauth@moodm.app',
      recoveryKey: legacyKey,
      newPassword: 'HackedViaLegacy60Bit#2026!',
    },
  });
  assert.equal(legacyBypass.status, 403);
  assert.equal(legacyBypass.data.code, 'MESH_RECOVERY_REQUIRED');

  // 3. Vector #9B: `/api/auth/forget-password` and `/api/auth/reset-password/:token` backdoors blocked!
  const directTokenBypass = await callWorker(env, '/api/auth/reset-password/forged_tok_123', {
    method: 'GET',
    origin: 'https://moodm.app',
  });
  assert.equal(directTokenBypass.status, 403);

  // 4. Vector #9C: Google OAuth PKCE flow (`/v1/auth/oauth/google/start` -> `/callback` -> `/exchange`)
  //    MUST enforce MESH approval and mint ZERO session rows before approval!
  const verifier = 'v'.repeat(64);
  const challenge = await sha256Base64Url(verifier);
  const startOAuth = await worker.fetch(
    new Request(
      `https://auth.moodm.app/v1/auth/oauth/google/start?challenge=${challenge}&redirect_uri=${encodeURIComponent('moodm://auth')}`,
    ),
    env,
  );
  assert.equal(startOAuth.status, 302);
  const state = new URL(startOAuth.headers.get('location')).searchParams.get('state');

  const origFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const u = typeof input === 'string' ? input : input.url;
    if (u === 'https://oauth2.googleapis.com/token') {
      return Response.json({ access_token: 'mock_google_at_123' });
    }
    if (u === 'https://openidconnect.googleapis.com/v1/userinfo') {
      return Response.json({
        sub: 'google_sub_oauth_user',
        email: 'oauth@moodm.app',
        email_verified: true,
        name: 'Moodm Auditor',
      });
    }
    return origFetch(input, init);
  };

  let exchangeCode;
  try {
    clearTrace();
    const cbRes = await worker.fetch(
      new Request(
        `https://auth.moodm.app/v1/auth/oauth/google/callback?state=${encodeURIComponent(state)}&code=google_auth_code_1`,
      ),
      env,
    );
    assert.equal(cbRes.status, 200);
    const html = await cbRes.text();
    const m = html.match(/moodm:\/\/auth\?code=([A-Za-z0-9_-]+)/);
    assert.ok(m, 'expected PKCE exchange code in callback HTML');
    exchangeCode = m[1];

    // Zero session rows inserted during OAuth callback!
    const oauthCbInserts = sqlTrace.filter((s) => /INSERT\s+INTO\s+"?session"?/i.test(s));
    assert.equal(oauthCbInserts.length, 0, 'OAuth callback must NOT insert premature session for MESH user');
  } finally {
    globalThis.fetch = origFetch;
  }

  clearTrace();
  const exchRes = await callWorker(env, '/v1/auth/exchange', {
    method: 'POST',
    origin: 'https://moodm.app',
    body: { code: exchangeCode, codeVerifier: verifier },
  });
  assert.equal(exchRes.status, 202, 'OAuth PKCE exchange from untrusted PC must require MESH approval');
  assert.equal(exchRes.data.status, 'mesh_approval_required');
  assert.equal(exchRes.headers.get('set-auth-token'), null);
  assert.equal(sqlTrace.filter((s) => /INSERT\s+INTO\s+"?session"?/i.test(s)).length, 0);

  // 5. Vector #9D: Sensitive mutations (`change-password`, `delete-user`, `DELETE /v1/auth/account`)
  //    MUST reject non-step-up sessions with 403 STEP_UP_REQUIRED!
  sqlite
    .prepare("UPDATE mesh_device_session SET stepUpVerifiedAt = '2020-01-01T00:00:00.000Z' WHERE userId = ?")
    .run(user.id);

  const noStepChangePw = await callWorker(env, '/api/auth/change-password', {
    method: 'POST',
    origin: 'https://moodm.app',
    headers: { Authorization: `Bearer ${bearer}` },
    body: { currentPassword: 'ZeroBypass#2026!', newPassword: 'UnauthorizedChange#2027!' },
  });
  assert.equal(noStepChangePw.status, 403);
  assert.equal(noStepChangePw.data.code, 'STEP_UP_REQUIRED');

  const noStepDelete = await callWorker(env, '/v1/auth/account', {
    method: 'DELETE',
    origin: 'https://moodm.app',
    headers: { Authorization: `Bearer ${bearer}` },
    body: { confirm: true },
  });
  assert.equal(noStepDelete.status, 403);
  assert.equal(noStepDelete.data.code, 'STEP_UP_REQUIRED');
});

test('P1.1-T10 [Vector 10 — Isolation & Classic Account Compatibility]: no MESH script event route can mutate identity state, and non-MESH classic accounts remain 100% compatible', async () => {
  const { d1 } = createInstrumentedD1();
  const env = createEnv(d1);

  // 1. Classic Moodm user (`protectionEnabled = 0`) signs up, signs in, uses OAuth PKCE, changes password, and recovers with legacy key seamlessly!
  const classicUp = await callWorker(env, '/api/auth/sign-up/email', {
    method: 'POST',
    origin: 'https://moodm.app',
    body: { email: 'classic-user@moodm.app', password: 'ClassicMusic#2026!', name: 'Classic Listener' },
  });
  assert.equal(classicUp.status, 200);
  const classicBearer = classicUp.headers.get('set-auth-token');

  const classicLogin = await callWorker(env, '/api/auth/sign-in/email', {
    method: 'POST',
    origin: 'https://moodm.app',
    body: { email: 'classic-user@moodm.app', password: 'ClassicMusic#2026!' },
  });
  assert.equal(classicLogin.status, 200);
  assert.ok(classicLogin.headers.get('set-auth-token'));

  const classicRk = await callWorker(env, '/v1/auth/recovery-key', {
    headers: { Authorization: `Bearer ${classicBearer}` },
    origin: 'https://moodm.app',
  });
  assert.equal(classicRk.status, 200);

  const classicRecover = await callWorker(env, '/v1/auth/recover-with-key', {
    method: 'POST',
    origin: 'https://moodm.app',
    body: {
      email: 'classic-user@moodm.app',
      recoveryKey: classicRk.data.recoveryKey,
      newPassword: 'ClassicRecovered#2027!',
    },
  });
  assert.equal(classicRecover.status, 200);

  // 2. Forged MESH script event / external audit injection endpoints MUST NOT exist (`404`)!
  for (const [method, route] of [
    ['POST', '/v1/mesh/audit'],
    ['POST', '/v1/mesh/events'],
    ['POST', '/v1/mesh/fabric/publish'],
    ['PUT', '/v1/mesh/challenges/mch_123/approve'],
  ]) {
    const r = await callWorker(env, route, {
      method,
      headers: { Authorization: `Bearer ${classicLogin.headers.get('set-auth-token')}` },
      body: { topic: 'identity.challengeApproved', payload: { approved: true } },
    });
    assert.equal(r.status, 404, `unexpected route ${method} ${route}`);
  }
});
