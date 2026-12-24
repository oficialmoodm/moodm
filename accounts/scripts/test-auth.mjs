import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import worker from '../src/index.ts';
import { signSessionToken, sha256Base64Url } from '../src/security-helpers.ts';

const db = new DatabaseSync(':memory:');
db.exec(readFileSync('migrations/0001_accounts.sql', 'utf8'));
try {
  db.exec(readFileSync('migrations/0002_social.sql', 'utf8'));
} catch {}

const origPrepare = db.prepare.bind(db);
db.prepare = function (query) {
  const stmt = origPrepare(query);
  stmt.bind = function (...args) {
    return {
      first: async (col) => {
        const row = stmt.get(...args);
        if (!row) return null;
        if (col && typeof col === 'string') return row[col];
        return row;
      },
      all: async () => {
        const results = stmt.all(...args);
        return { results, success: true };
      },
      run: async () => {
        const res = stmt.run(...args);
        return { success: true, meta: { changes: res.changes } };
      },
    };
  };
  return stmt;
};

const env = {
  DB: db,
  BETTER_AUTH_SECRET: randomBytes(48).toString('hex'),
  AUTH_URL: 'http://localhost:8787',
  WEB_URL: 'https://moodm.app',
};

async function request(path, body, token, options = {}) {
  const url = 'http://localhost:8787' + path;
  const method = options.method || (body !== undefined && body !== null ? 'POST' : 'GET');
  const req = new Request(url, {
    method,
    headers: {
      ...(body !== undefined && body !== null ? { 'Content-Type': 'application/json' } : {}),
      Origin: options.origin || 'http://localhost:8787',
      'cf-connecting-ip': options.ip || '127.0.0.1',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: body !== undefined && body !== null ? JSON.stringify(body) : undefined,
  });
  const res = await worker.fetch(req, env);
  const text = await res.text();
  let jsonBody = null;
  try {
    jsonBody = JSON.parse(text);
  } catch {}
  return {
    status: res.status,
    token: res.headers.get('set-auth-token') || (jsonBody && jsonBody.token),
    headers: res.headers,
    body: jsonBody,
    raw: text,
  };
}

// 0. /health minimalism, security headers & CORS enforcement
const health = await request('/health');
assert.equal(health.status, 200);
assert.deepEqual(health.body, { ok: true });
assert.equal(health.headers.get('Access-Control-Allow-Origin'), 'http://localhost:8787');
assert.equal(health.headers.get('X-Content-Type-Options'), 'nosniff');
assert.equal(health.headers.get('X-Frame-Options'), 'DENY');
assert.equal(health.headers.get('Referrer-Policy'), 'no-referrer');
const badOrigin = await request('/health', null, undefined, { origin: 'https://evil.example' });
assert.equal(badOrigin.status, 403);

// 1. Short & trivial/weak passwords must be rejected on sign-up
const shortAccount = await request('/api/auth/sign-up/email', {
  email: 'short@example.com',
  password: '123456',
  name: 'Short Password',
});
assert.equal(shortAccount.status, 400, 'Sign up with < 8 chars should fail');
assert.equal(
  (await request('/api/auth/sign-up/email', { email: 'spaces@example.com', password: '        ', name: 'Spaces' }))
    .status,
  400,
  'Whitespace-only password must be rejected',
);
assert.equal(
  (await request('/api/auth/sign-up/email', { email: 'trivial@example.com', password: '12345678', name: 'Trivial' }))
    .status,
  400,
  'Trivial password must be rejected',
);

// 2. Standard 8-character password sign-up, sign-in & signed bearer check
const email = 'usuario@example.com';
const password = 'mypassword8';
const newPassword = 'newpass888';

const created = await request('/api/auth/sign-up/email', { email, password, name: 'Test User' });
assert.equal(created.status, 200, 'Sign up with 8+ char password should succeed');
assert.ok(created.token, 'Should return signed auth token');

assert.equal((await request('/api/auth/sign-in/email', { email, password: 'wrong' })).status, 401);
const signedIn = await request('/api/auth/sign-in/email', { email, password });
assert.equal(signedIn.status, 200, 'Sign in should succeed');
assert.ok(signedIn.token?.includes('.'), 'Bearer token from set-auth-token must be signed');

// Reject unsigned raw token when requireSignature: true
const unsignedToken = signedIn.token.split('.')[0];
const unsignedSession = await request('/api/auth/get-session', null, unsignedToken);
assert.equal(unsignedSession.body, null, 'Unsigned bearer token must not authenticate a session');

// Signed token succeeds
const session = await request('/api/auth/get-session', null, signedIn.token);
assert.equal(session.status, 200);
assert.equal(session.body?.user?.email, email);

// 3. Emergency Recovery Key: created once & hashed at rest (never stored plaintext)
const recKeyRes = await request('/v1/auth/recovery-key', null, signedIn.token);
assert.equal(recKeyRes.status, 200);
assert.ok(recKeyRes.body?.recoveryKey?.startsWith('MOODM-'), 'Recovery key format check');
const userRecoveryKey = recKeyRes.body.recoveryKey;

const storedRow = db
  .prepare("SELECT value FROM verification WHERE identifier LIKE 'recovery-key:%'")
  .get();
assert.ok(storedRow?.value?.startsWith('hmac-sha256:'), 'Recovery key must be HMAC-hashed at rest');
assert.ok(!storedRow.value.includes(userRecoveryKey), 'Plaintext recovery key must never be persisted');

const secondGet = await request('/v1/auth/recovery-key', null, signedIn.token);
assert.equal(secondGet.status, 200);
assert.equal(secondGet.body?.configured, true);
assert.equal(secondGet.body?.recoveryKey, null);

// 4. Code recovery requires an actual delivery provider and never returns the code.
assert.equal((await request('/v1/auth/providers')).body.emailResetAvailable, false);
const unavailableReset = await request('/v1/auth/resend-recovery-email', { email });
assert.equal(unavailableReset.status, 503);
assert.equal(unavailableReset.body?.code, undefined);
assert.equal(db.prepare("SELECT id FROM verification WHERE identifier LIKE 'email-reset:%'").get(), undefined);
env.RESEND_API_KEY = 'test-resend-key';
env.MOODM_FROM_EMAIL = 'Moodm <no-reply@example.com>';
const nativeFetch = globalThis.fetch;
let sentEmail;
let domainStatus = 'not_started';
globalThis.fetch = async (url, options) => {
  if (url === 'https://api.resend.com/domains') {
    return Response.json({ data: [{ name: 'example.com', status: domainStatus }] });
  }
  assert.equal(url, 'https://api.resend.com/emails');
  sentEmail = JSON.parse(options.body);
  return Response.json({ id: 'test-email-id' });
};
assert.equal((await request('/v1/auth/providers')).body.emailResetAvailable, false);
assert.equal((await request('/v1/auth/resend-recovery-email', { email })).status, 503);
domainStatus = 'verified';
assert.equal((await request('/v1/auth/providers')).body.emailResetAvailable, true);
const emailResetRes = await request('/v1/auth/resend-recovery-email', { email });
globalThis.fetch = nativeFetch;
assert.equal(emailResetRes.status, 200, 'Code-based reset request must be active');
assert.ok(emailResetRes.body?.status, 'Must indicate success');
assert.equal(emailResetRes.body?.code, undefined, 'The recovery code must never be returned to the requester');
const generatedCode = sentEmail.html.match(/\n\s+([2-9A-HJ-NP-Z]{6})\s+<\/div>/)?.[1];
assert.ok(generatedCode, 'The one-time code must be delivered by email');

const resetWithCode = await request('/v1/auth/reset-password', {
  email,
  resetCode: generatedCode,
  newPassword,
});
assert.equal(resetWithCode.status, 200, 'Password reset using code must succeed');
assert.ok(resetWithCode.body?.status, 'Must indicate successful reset');

// 5. Uniform recovery errors (no account enumeration) & single-use rotated recovery key
const missingUserRec = await request('/v1/auth/recover-with-key', {
  email: 'missing@example.com',
  recoveryKey: userRecoveryKey,
  newPassword,
});
const wrongKeyRec = await request('/v1/auth/recover-with-key', {
  email,
  recoveryKey: 'MOODM-WRONG-KEY1-0000',
  newPassword,
});
assert.equal(missingUserRec.status, 401);
assert.equal(wrongKeyRec.status, 401);
assert.equal(missingUserRec.body?.message, wrongKeyRec.body?.message, 'Recovery errors must not enumerate users');

const thirdPassword = 'finalPassword99';
const recoverKeyRes = await request('/v1/auth/recover-with-key', {
  email,
  recoveryKey: userRecoveryKey,
  newPassword: thirdPassword,
});
assert.equal(recoverKeyRes.status, 200, 'Recovery with valid hashed emergency key should succeed');
assert.ok(recoverKeyRes.body?.rotatedRecoveryKey?.startsWith('MOODM-'), 'Should rotate single-use key');
assert.notEqual(recoverKeyRes.body.rotatedRecoveryKey, userRecoveryKey);

// Old key cannot be reused & previous sessions are revoked
const reuseOldKey = await request('/v1/auth/recover-with-key', {
  email,
  recoveryKey: userRecoveryKey,
  newPassword: 'anotherPassword99',
});
assert.equal(reuseOldKey.status, 401, 'Old recovery key must be rejected after rotation');

db.exec('DELETE FROM rateLimit');
const loginAfterEmergency = await request('/api/auth/sign-in/email', { email, password: thirdPassword });
assert.equal(loginAfterEmergency.status, 200, 'Sign in after emergency recovery should succeed');

// 6. PKCE Exchange Flow Verification
const codeVerifier = 'a_valid_pkce_code_verifier_with_at_least_43_chars_12345';
const challenge = await sha256Base64Url(codeVerifier);
const pkceRawSess = 'pkce_session_' + randomBytes(16).toString('hex');
const nowIso = new Date().toISOString();
const sessExp = new Date(Date.now() + 86400_000).toISOString();
const pkceUser = session.body.user;
db.prepare(
  'INSERT INTO "session"(id, expiresAt, token, createdAt, updatedAt, userId) VALUES(?,?,?,?,?,?)',
).run('sess_pkce_1', sessExp, pkceRawSess, nowIso, nowIso, pkceUser.id);
const pkceSignedSess = await signSessionToken(pkceRawSess, env.BETTER_AUTH_SECRET);
const oneTimeCode = 'pkce_once_code_' + randomBytes(16).toString('hex');
const oneTimeHash = createHash('sha256').update(oneTimeCode).digest('hex');
db.prepare(
  'INSERT INTO verification(id, identifier, value, expiresAt, createdAt, updatedAt) VALUES(?,?,?,?,?,?)',
).run(
  'ocd_test_1',
  `oauth-code:${oneTimeHash}`,
  JSON.stringify({ challenge, token: pkceSignedSess, user: pkceUser }),
  new Date(Date.now() + 60_000).toISOString(),
  nowIso,
  nowIso,
);

const exchanged = await request('/v1/auth/exchange', { code: oneTimeCode, codeVerifier });
assert.equal(exchanged.status, 200, 'PKCE exchange must succeed with matching verifier');
assert.equal(exchanged.token, pkceSignedSess);
assert.equal((await request('/api/auth/get-session', null, exchanged.token)).body?.user?.email, email);
const replayExchange = await request('/v1/auth/exchange', { code: oneTimeCode, codeVerifier });
assert.equal(replayExchange.status, 401, 'PKCE code must be strictly single-use');

// Failed PKCE exchange must clean up minted orphan OAuth session immediately
const orphanSessId = 'sess_pkce_orphan';
const orphanRaw = 'pkce_orphan_' + randomBytes(16).toString('hex');
db.prepare(
  'INSERT INTO "session"(id, expiresAt, token, createdAt, updatedAt, userId) VALUES(?,?,?,?,?,?)',
).run(orphanSessId, sessExp, orphanRaw, nowIso, nowIso, pkceUser.id);
const orphanCode = 'pkce_orphan_code_' + randomBytes(16).toString('hex');
const orphanHash = createHash('sha256').update(orphanCode).digest('hex');
db.prepare(
  'INSERT INTO verification(id, identifier, value, expiresAt, createdAt, updatedAt) VALUES(?,?,?,?,?,?)',
).run(
  'ocd_orphan_1',
  `oauth-code:${orphanHash}`,
  JSON.stringify({ sessionId: orphanSessId, challenge, token: await signSessionToken(orphanRaw, env.BETTER_AUTH_SECRET), user: pkceUser }),
  new Date(Date.now() + 60_000).toISOString(),
  nowIso,
  nowIso,
);
const badPkce = await request('/v1/auth/exchange', {
  code: orphanCode,
  codeVerifier: 'wrong_verifier_with_more_REDACTED_IN_REPO',
});
assert.equal(badPkce.status, 401);
assert.equal(db.prepare('SELECT id FROM "session" WHERE id = ?').get(orphanSessId), undefined, 'Orphaned OAuth session must be deleted on PKCE failure');

// 7. Data Export (incl. security summary) & Account Deletion
const exported = await request('/v1/auth/export', null, exchanged.token);
assert.equal(exported.status, 200);
assert.equal(exported.body?.account?.email, email);
assert.equal(typeof exported.body?.security?.recoveryKeyConfigured, 'boolean');
assert.ok(exported.body?.security?.activeSessionCount >= 1);

const deleted = await request('/v1/auth/account', { confirm: true }, exchanged.token, { method: 'DELETE' });
assert.equal(deleted.status, 200);
assert.equal(deleted.body?.deleted, true);
assert.equal((await request('/api/auth/get-session', null, exchanged.token)).body, null);

// 8. Sign-in per-account brute-force protection
for (let i = 0; i < 8; i++) {
  await request('/api/auth/sign-in/email', { email: 'brute@example.com', password: 'WrongPassword!' }, undefined, { ip: '198.51.100.10' });
}
const bruteBlocked = await request('/api/auth/sign-in/email', { email: 'brute@example.com', password: 'WrongPassword!' }, undefined, { ip: '198.51.100.10' });
assert.equal(bruteBlocked.status, 429, 'Sign-in must rate-limit repeated attempts');
assert.ok(Number(bruteBlocked.headers.get('Retry-After')) >= 1);

// 9. Production CORS strictly rejects localhost & atomic rate limiter enforces limits
const prodLocalOriginRes = await worker.fetch(
  new Request('https://auth.moodm.app/health', {
    method: 'GET',
    headers: { Origin: 'http://localhost:3000' },
  }),
  { ...env, AUTH_URL: 'https://auth.moodm.app', WEB_URL: 'https://moodm.app' },
);
assert.equal(prodLocalOriginRes.status, 403, 'Production AUTH_URL must reject localhost CORS origin');

const { checkRateLimit } = await import('../src/security-helpers.ts');
const rlKey = `test-rl:${randomBytes(6).toString('hex')}`;
const rl1 = await checkRateLimit(db, rlKey, 2, 60_000);
const rl2 = await checkRateLimit(db, rlKey, 2, 60_000);
const rl3 = await checkRateLimit(db, rlKey, 2, 60_000);
assert.equal(rl1.allowed, true);
assert.equal(rl2.allowed, true);
assert.equal(rl3.allowed, false, 'Third concurrent/sequential request must be blocked');

console.log('Todas las pruebas de seguridad, PKCE, cifrado de recuperación, CORS y privacidad pasaron.');
db.close();
