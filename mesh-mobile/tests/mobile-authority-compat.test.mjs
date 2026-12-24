import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  buildSignedDeviceHeaders,
  generateMobileKeyPair,
  parseEnrollmentQrUri,
  signChallengeDecision,
  signEnrollmentProof,
} from '../src/lib/crypto.ts';
import accountsWorker from '../../accounts/src/index.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIG_0001 = fs.readFileSync(
  path.join(__dirname, '../../accounts/migrations/0001_accounts.sql'),
  'utf8',
);
const MIG_0003 = fs.readFileSync(
  path.join(__dirname, '../../accounts/migrations/0003_mesh_identity.sql'),
  'utf8',
);

function createD1() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON;');
  sqlite.exec(MIG_0001);
  sqlite.exec(MIG_0003);
  const norm = (v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v instanceof Date ? v.toISOString() : v);
  const execSync = (sql, bound, mode) => {
    const stmt = sqlite.prepare(sql);
    if (mode === 'first') return stmt.get(...bound) ?? null;
    const isReader = /^\s*(SELECT|WITH|PRAGMA|UPDATE\b[\s\S]*\bRETURNING|INSERT\b[\s\S]*\bRETURNING|DELETE\b[\s\S]*\bRETURNING)/i.test(sql);
    if (isReader) {
      const results = stmt.all(...bound);
      return { success: true, results, meta: { changes: results.length } };
    }
    const info = stmt.run(...bound);
    return { success: true, results: [], meta: { changes: Number(info.changes || 0) } };
  };
  const makeStmt = (sql, bound = []) => ({
    _sql: sql,
    _bound: bound,
    bind(...a) { return makeStmt(sql, a.map(norm)); },
    async first(col) { const r = execSync(sql, bound, 'first'); return r ? (col ? r[col] ?? null : r) : null; },
    async all() { return execSync(sql, bound, 'all'); },
    async run() { return execSync(sql, bound, 'run'); },
    async raw() { return sqlite.prepare(sql).all(...bound).map((r) => Object.values(r)); },
  });
  return {
    prepare: (sql) => makeStmt(sql),
    async batch(stmts) {
      sqlite.exec('BEGIN IMMEDIATE');
      try {
        const out = stmts.map((s) => execSync(s._sql, s._bound, 'all'));
        sqlite.exec('COMMIT');
        return out;
      } catch (e) {
        sqlite.exec('ROLLBACK');
        throw e;
      }
    },
    async exec(sql) { sqlite.exec(sql); return { count: 1, duration: 0 }; },
  };
}

async function callApi(env, urlPath, { method = 'GET', body, headers = {}, origin = 'https://mesh.moodm.app' } = {}) {
  const h = new Headers(headers);
  h.set('Origin', origin);
  if (body !== undefined) h.set('Content-Type', 'application/json');
  const res = await accountsWorker.fetch(
    new Request(`https://auth.moodm.app${urlPath}`, {
      method,
      headers: h,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),
    env,
  );
  return { status: res.status, headers: res.headers, data: await res.json().catch(() => null) };
}

test('MESH Mobile @noble/curves P-256 crypto interoperates 100% end-to-end with accounts/ Web Crypto authority', async () => {
  const env = {
    DB: createD1(),
    BETTER_AUTH_SECRET: 'mesh-mobile-e2e-compat-secret-2026-9988776655443322',
    AUTH_URL: 'https://auth.moodm.app',
    WEB_URL: 'https://moodm.app',
    CORS_ALLOWED_ORIGINS: 'https://auth.moodm.app,https://moodm.app,https://mesh.moodm.app',
    MESH_IDENTITY_ENABLED: 'true',
    MESH_RP_ID: 'moodm.app',
  };

  // 1. MESH Web signs up & performs password step-up, then generates QR payload
  const up = await callApi(env, '/api/auth/sign-up/email', {
    method: 'POST',
    origin: 'https://moodm.app',
    body: { email: 'mobile-e2e@moodm.app', password: 'MobileBridge#2026!', name: 'Alejandro' },
  });
  assert.equal(up.status, 200);
  const webBearer = up.headers.get('set-auth-token');
  const userId = up.data.user.id;

  await callApi(env, '/v1/mesh/step-up/password', {
    method: 'POST',
    headers: { Authorization: `Bearer ${webBearer}` },
    body: { password: 'MobileBridge#2026!' },
  });

  const qrStart = await callApi(env, '/v1/mesh/enrollment/start', {
    method: 'POST',
    headers: { Authorization: `Bearer ${webBearer}` },
  });
  assert.equal(qrStart.status, 200);

  // 2. MESH Mobile scans QR URI, generates real P-256 keypair, and signs PoP proof!
  const parsedQr = parseEnrollmentQrUri(qrStart.data.qrPayload);
  assert.ok(parsedQr);
  const mobileKeys = generateMobileKeyPair();
  const proofSignature = signEnrollmentProof({
    privateKeyHex: mobileKeys.privateKeyHex,
    ticketId: parsedQr.ticketId,
    ephemeralSecret: parsedQr.ephemeralSecret,
    userId,
    platform: 'ios',
    publicKeySpki: mobileKeys.publicKeySpkiBase64Url,
  });

  const complete = await callApi(env, '/v1/mesh/enrollment/complete', {
    method: 'POST',
    body: {
      ticketId: parsedQr.ticketId,
      ephemeralSecret: parsedQr.ephemeralSecret,
      deviceName: 'iPhone 16 Pro',
      platform: 'ios',
      keyAlgorithm: mobileKeys.keyAlgorithm,
      publicKeySpki: mobileKeys.publicKeySpkiBase64Url,
      proofSignature,
    },
  });
  assert.equal(complete.status, 200);

  // 3. MESH Web confirms 6-digit code from MESH Mobile -> device active!
  const confirm = await callApi(env, `/v1/mesh/enrollment/${parsedQr.ticketId}/confirm`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${webBearer}` },
    body: { confirmationCode: complete.data.confirmationCode },
  });
  assert.equal(confirm.status, 200);
  const deviceId = confirm.data.deviceId;

  // 4. New Windows PC attempts login -> receives 202 + 6-digit matchCode
  const pcLogin = await callApi(env, '/api/auth/sign-in/email', {
    method: 'POST',
    origin: 'https://moodm.app',
    body: { email: 'mobile-e2e@moodm.app', password: 'MobileBridge#2026!' },
  });
  assert.equal(pcLogin.status, 202);

  // 5. MESH Mobile fetches pending challenges using signed X-Mesh-Device-* headers (with unique nonce!)
  const signedHeaders = buildSignedDeviceHeaders({
    privateKeyHex: mobileKeys.privateKeyHex,
    deviceId,
    method: 'GET',
    pathname: '/v1/mesh/challenges/pending',
    accountEmail: 'mobile-e2e@moodm.app',
  });
  const pending = await callApi(env, '/v1/mesh/challenges/pending', {
    method: 'GET',
    headers: signedHeaders,
  });
  assert.equal(pending.status, 200);
  assert.equal(pending.data.challenges.length, 1);
  const ch = pending.data.challenges[0];

  // 6. MESH Mobile signs challenge approval with 6-digit matchCode + signCounter=1!
  const decisionSig = signChallengeDecision({
    privateKeyHex: mobileKeys.privateKeyHex,
    challengeId: ch.id,
    userId,
    challengeNonce: ch.challengeNonce,
    matchCode: pcLogin.data.matchCode,
    decision: 'approve',
    deviceId,
    signCounter: 1,
  });

  const resolved = await callApi(env, `/v1/mesh/challenges/${ch.id}/resolve`, {
    method: 'POST',
    body: {
      decision: 'approve',
      matchCode: pcLogin.data.matchCode,
      deviceId,
      signCounter: 1,
      signature: decisionSig,
    },
  });
  assert.equal(resolved.status, 200);
  assert.equal(resolved.data.challengeStatus, 'approved');

  // 7. Windows PC polls `/poll` and claims the authorized session token!
  const polled = await callApi(env, `/v1/mesh/challenges/${ch.id}/poll`, {
    method: 'POST',
    body: { pollingToken: pcLogin.data.pollingToken },
  });
  assert.equal(polled.status, 200);
  assert.ok(polled.data.token);
});
