import { createAuth } from '../auth.ts';
import {
  checkRateLimit,
  clientIp,
  consumeSingleUseReplayKey,
  randomHexId,
  randomToken,
  sha256Hex,
  signSessionToken,
  toBase64Url,
  validatePasswordStrength,
} from '../security-helpers.ts';
import { recordMeshAudit } from './audit.ts';
import {
  buildChallengeDecisionMessage,
  buildEnrollmentProofMessage,
  buildTrustedDeviceHeaderMessage,
  generateMeshRecoveryCode,
  generateSixDigitMatchCode,
  hashDomainScopedValue,
  hashMeshRecoveryCode,
  importDevicePublicKeySpki,
  normalizeMeshRecoveryCode,
  verifyAsymmetricSignature,
  verifyDomainScopedValue,
  verifyMeshRecoveryCodeHash,
} from './crypto.ts';
import type {
  MeshChallengeKind,
  MeshEnvironment,
  MeshKeyAlgorithm,
  MeshPlatform,
  MeshSecurityPolicy,
} from './types.ts';
import {
  resolveWebAuthnConfig,
  verifyWebAuthnAssertion,
  verifyWebAuthnRegistration,
} from './webauthn.ts';

const enc = new TextEncoder();

const STEP_UP_TTL_MS = 5 * 60_000; // 5 minutes
const ENROLLMENT_TTL_MS = 5 * 60_000; // 5 minutes
const CHALLENGE_TTL_MS = 3 * 60_000; // 180 seconds
const WEBAUTHN_CEREMONY_TTL_MS = 5 * 60_000; // 5 minutes
const DEVICE_HEADER_WINDOW_MS = 2 * 60_000; // ±120 seconds clock skew
const DEVICE_HEADER_REPLAY_TTL_MS = 5 * 60_000; // > 2x skew window for strict single-use
const RECOVERY_BATCH_SIZE = 8;

const VALID_PLATFORMS = new Set<MeshPlatform>([
  'ios',
  'android',
  'windows',
  'macos',
  'linux',
  'web',
]);

const json = (data: unknown, status = 200, extraHeaders?: Record<string, string>) =>
  Response.json(data, { status, headers: extraHeaders });

const fail = (message: string, status = 400, code = 'MESH_ERROR', extraHeaders?: Record<string, string>) =>
  json({ status: false, code, message }, status, extraHeaders);

export function isMeshFeatureEnabled(env: MeshEnvironment): boolean {
  return env.MESH_IDENTITY_ENABLED === 'true';
}

export function deriveLocationHint(request: Request): string {
  const country = request.headers.get('cf-ipcountry') || '';
  const city = request.headers.get('cf-ipcity') || '';
  if (city && country) return `${city.slice(0, 40)}, ${country.slice(0, 8)}`;
  if (country) return country.slice(0, 16);
  return 'Ubicación no verificada';
}

export async function getOrDefaultPolicy(
  db: D1Database,
  userId: string,
): Promise<MeshSecurityPolicy> {
  try {
    const row = await db
      .prepare('SELECT * FROM mesh_security_policy WHERE userId = ?')
      .bind(userId)
      .first<{
        userId: string;
        protectionEnabled: number;
        blockNewEnrollments: number;
        requireStepUpForSensitiveOps: number;
        requireNumberMatch: number;
        createdAt: string;
        updatedAt: string;
      }>();
    if (row) {
      return {
        userId: row.userId,
        protectionEnabled: row.protectionEnabled === 1,
        blockNewEnrollments: row.blockNewEnrollments === 1,
        requireStepUpForSensitiveOps: row.requireStepUpForSensitiveOps === 1,
        requireNumberMatch: row.requireNumberMatch === 1,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      };
    }
  } catch {
    // Table not migrated yet -> safe default (protectionEnabled = false)
  }
  const now = new Date().toISOString();
  return {
    userId,
    protectionEnabled: false,
    blockNewEnrollments: false,
    requireStepUpForSensitiveOps: true,
    requireNumberMatch: true,
    createdAt: now,
    updatedAt: now,
  };
}

export async function isMeshProtectionActiveForUser(
  env: MeshEnvironment,
  userId: string,
): Promise<boolean> {
  if (!isMeshFeatureEnabled(env)) return false;
  const policy = await getOrDefaultPolicy(env.DB, userId);
  return policy.protectionEnabled;
}

export async function hasRecentStepUp(db: D1Database, sessionId: string): Promise<boolean> {
  try {
    const row = await db
      .prepare('SELECT stepUpVerifiedAt FROM mesh_device_session WHERE sessionId = ?')
      .bind(sessionId)
      .first<{ stepUpVerifiedAt: string | null }>();
    if (!row?.stepUpVerifiedAt) return false;
    const ts = Date.parse(row.stepUpVerifiedAt);
    return Number.isFinite(ts) && Date.now() - ts <= STEP_UP_TTL_MS;
  } catch {
    return false;
  }
}

/**
 * Extracts raw session token candidates from `Authorization: Bearer <raw>.<sig>` or Better Auth cookies.
 */
export function extractRawSessionTokensFromRequest(request: Request): string[] {
  const tokens = new Set<string>();
  const authHdr = request.headers.get('Authorization')?.trim() || '';
  if (/^Bearer\s+/i.test(authHdr)) {
    const bearerVal = authHdr.replace(/^Bearer\s+/i, '').trim();
    const raw = decodeURIComponent(bearerVal).split('.')[0]?.trim();
    if (raw) tokens.add(raw);
  }
  const cookieHdr = request.headers.get('Cookie') || '';
  if (cookieHdr) {
    for (const part of cookieHdr.split(';')) {
      const eq = part.indexOf('=');
      if (eq === -1) continue;
      const name = part.slice(0, eq).trim();
      if (name.endsWith('better-auth.session_token') || name === 'session_token') {
        const val = decodeURIComponent(part.slice(eq + 1).trim());
        const raw = val.split('.')[0]?.trim();
        if (raw) tokens.add(raw);
      }
    }
  }
  return Array.from(tokens);
}

/**
 * Worker-wide defense-in-depth guard: if a session token is bound in `mesh_device_session`
 * to a revoked `mesh_device` or a revoked `mesh_passkey`, immediately purge the session in D1
 * and reject the request before any route handler executes.
 */
export async function purgeAndRejectIfRevokedDeviceSession(
  request: Request,
  env: MeshEnvironment,
): Promise<boolean> {
  if (!isMeshFeatureEnabled(env)) return false;
  const rawTokens = extractRawSessionTokensFromRequest(request);
  if (rawTokens.length === 0) return false;

  for (const rawToken of rawTokens) {
    try {
      const row = await env.DB.prepare(
        `SELECT s.id AS sessionId,
                mds.deviceId AS deviceId,
                mds.authMethod AS authMethod,
                md.revokedAt AS deviceRevokedAt
         FROM "session" s
         JOIN mesh_device_session mds ON mds.sessionId = s.id
         LEFT JOIN mesh_device md ON md.id = mds.deviceId
         WHERE s.token = ?`,
      )
        .bind(rawToken)
        .first<{
          sessionId: string;
          deviceId: string | null;
          authMethod: string;
          deviceRevokedAt: string | null;
        }>();

      if (!row) continue;

      let revoked = Boolean(row.deviceId && row.deviceRevokedAt);
      if (!revoked && row.authMethod.startsWith('passkey_login:')) {
        const pkId = row.authMethod.slice('passkey_login:'.length);
        if (pkId) {
          const pk = await env.DB.prepare('SELECT revokedAt FROM mesh_passkey WHERE id = ?')
            .bind(pkId)
            .first<{ revokedAt: string | null }>();
          if (!pk || pk.revokedAt) revoked = true;
        }
      }

      if (revoked) {
        await env.DB.prepare('DELETE FROM "session" WHERE id = ?').bind(row.sessionId).run();
        return true;
      }
    } catch {
      // Ignore if MESH tables are not initialized in legacy test DBs.
    }
  }
  return false;
}

/**
 * Verifies an account's password directly against Better Auth's credential `account` record
 * WITHOUT calling `signInEmail` (guaranteeing ZERO premature/transient rows in `"session"`).
 */
export async function verifyUserPasswordWithoutSession(
  auth: ReturnType<typeof createAuth>,
  db: D1Database,
  userId: string,
  password: string,
): Promise<boolean> {
  const cred = await db
    .prepare(
      `SELECT password FROM "account"
       WHERE userId = ? AND providerId = 'credential' AND password IS NOT NULL
       LIMIT 1`,
    )
    .bind(userId)
    .first<{ password: string }>();
  if (!cred?.password) return false;
  const ctx = await auth.$context;
  return await ctx.password.verify({ hash: cred.password, password });
}

async function ensurePolicyEnabled(db: D1Database, userId: string): Promise<void> {
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO mesh_security_policy
        (userId, protectionEnabled, blockNewEnrollments, requireStepUpForSensitiveOps, requireNumberMatch, createdAt, updatedAt)
       VALUES (?, 1, 0, 1, 1, ?, ?)
       ON CONFLICT(userId) DO UPDATE SET protectionEnabled = 1, updatedAt = ?`,
    )
    .bind(userId, now, now, now)
    .run();
}

async function markSessionStepUpVerified(
  db: D1Database,
  sessionId: string,
  userId: string,
  authMethod: string,
): Promise<void> {
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO mesh_device_session (sessionId, userId, deviceId, authMethod, stepUpVerifiedAt, createdAt)
       VALUES (?, ?, NULL, ?, ?, ?)
       ON CONFLICT(sessionId) DO UPDATE SET stepUpVerifiedAt = ?, authMethod = ?`,
    )
    .bind(sessionId, userId, authMethod, now, now, now, authMethod)
    .run();
}

/**
 * Atomically issues or replaces a batch of 8 100-bit recovery codes using `db.batch([...])`
 * so concurrent requests can NEVER produce partial batches or > 8 unused codes.
 */
async function issueRecoveryCodesBatchIfEmpty(
  db: D1Database,
  secret: string,
  userId: string,
  forceRegenerate = false,
): Promise<string[] | null> {
  if (!forceRegenerate) {
    const existing = await db
      .prepare('SELECT COUNT(*) as cnt FROM mesh_recovery_code WHERE userId = ? AND usedAt IS NULL')
      .bind(userId)
      .first<{ cnt: number }>();
    if (Number(existing?.cnt || 0) > 0) return null;
  }

  const batchId = `mrb_${randomHexId(10)}`;
  const now = new Date().toISOString();
  const preparedEntries: Array<{
    id: string;
    saltHex: string;
    codeHash: string;
    hint: string;
    formatted: string;
  }> = [];

  // Pre-compute all 8 salted HMACs before entering the atomic DB batch transaction.
  for (let i = 0; i < RECOVERY_BATCH_SIZE; i++) {
    const generated = generateMeshRecoveryCode();
    const { saltHex, codeHash } = await hashMeshRecoveryCode(secret, userId, generated.canonical);
    preparedEntries.push({
      id: `mrc_${randomHexId(12)}`,
      saltHex,
      codeHash,
      hint: generated.hint,
      formatted: generated.formatted,
    });
  }

  if (forceRegenerate) {
    const stmts = [
      db.prepare('DELETE FROM mesh_recovery_code WHERE userId = ?').bind(userId),
      ...preparedEntries.map((e) =>
        db
          .prepare(
            `INSERT INTO mesh_recovery_code
              (id, userId, batchId, saltHex, codeHash, codeHint, usedAt, usedIpHash, createdAt)
             VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, ?)`,
          )
          .bind(e.id, userId, batchId, e.saltHex, e.codeHash, e.hint, now),
      ),
    ];
    await db.batch(stmts);
    return preparedEntries.map((e) => e.formatted);
  }

  // Conditional atomic batch for first-enrollment: only inserts while unused count < 8.
  const stmts = preparedEntries.map((e) =>
    db
      .prepare(
        `INSERT INTO mesh_recovery_code
          (id, userId, batchId, saltHex, codeHash, codeHint, usedAt, usedIpHash, createdAt)
         SELECT ?, ?, ?, ?, ?, ?, NULL, NULL, ?
         WHERE (SELECT COUNT(*) FROM mesh_recovery_code WHERE userId = ? AND usedAt IS NULL) < ?`,
      )
      .bind(e.id, userId, batchId, e.saltHex, e.codeHash, e.hint, now, userId, RECOVERY_BATCH_SIZE),
  );
  const results = await db.batch(stmts);
  const insertedCount = results.reduce((acc, r) => acc + Number(r?.meta?.changes || 0), 0);
  if (insertedCount === 0) return null;
  return preparedEntries.map((e) => e.formatted);
}

export async function createBoundMeshSession(
  db: D1Database,
  secret: string,
  userId: string,
  ip: string,
  userAgent: string,
  deviceId: string | null,
  authMethod: string,
  grantRecentStepUp = true,
): Promise<{ sessionId: string; signedToken: string }> {
  const sessionId = `sess_${randomHexId(16)}`;
  const rawToken = randomToken(32);
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60_000).toISOString();

  await db.batch([
    db
      .prepare(
        `INSERT INTO "session" ("id", "expiresAt", "token", "createdAt", "updatedAt", "ipAddress", "userAgent", "userId")
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(sessionId, expiresAt, rawToken, now, now, ip.slice(0, 64), userAgent.slice(0, 255), userId),
    db
      .prepare(
        `INSERT INTO mesh_device_session (sessionId, userId, deviceId, authMethod, stepUpVerifiedAt, createdAt)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .bind(sessionId, userId, deviceId, authMethod, grantRecentStepUp ? now : null, now),
  ]);

  const signedToken = await signSessionToken(rawToken, secret);
  return { sessionId, signedToken };
}

export async function createLoginApprovalChallenge(params: {
  env: MeshEnvironment;
  userId: string;
  requestingPlatform: MeshPlatform;
  requestingDeviceLabel: string;
  ip: string;
  locationHint: string;
  kind?: MeshChallengeKind;
}): Promise<{
  challengeId: string;
  matchCode: string;
  pollingToken: string;
  expiresAt: string;
}> {
  const challengeId = `mch_${randomHexId(16)}`;
  const matchCode = generateSixDigitMatchCode();
  const challengeNonce = randomToken(32);
  const pollingToken = randomToken(32);
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + CHALLENGE_TTL_MS).toISOString();

  const matchCodeHash = await hashDomainScopedValue(
    params.env.BETTER_AUTH_SECRET,
    `mesh-match:${challengeId}`,
    matchCode,
  );
  const pollingTokenHash = await hashDomainScopedValue(
    params.env.BETTER_AUTH_SECRET,
    `mesh-poll:${challengeId}`,
    pollingToken,
  );
  const ipHash = (await sha256Hex(`mesh-ip:${params.ip}`)).slice(0, 24);

  await params.env.DB.prepare(
    `INSERT INTO mesh_auth_challenge
      (id, userId, kind, status, requestingPlatform, requestingDeviceLabel, ipHash, locationHint,
       matchCodeHash, challengeNonce, pollingTokenHash, attempts, maxAttempts, expiresAt, createdAt)
     VALUES (?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, 0, 3, ?, ?)`,
  )
    .bind(
      challengeId,
      params.userId,
      params.kind ?? 'login_approval',
      params.requestingPlatform,
      params.requestingDeviceLabel.slice(0, 80) || 'Dispositivo nuevo',
      ipHash,
      params.locationHint.slice(0, 80),
      matchCodeHash,
      challengeNonce,
      pollingTokenHash,
      expiresAt,
      now,
    )
    .run();

  await recordMeshAudit(params.env.DB, {
    userId: params.userId,
    topic: 'identity.challengeCreated',
    targetId: challengeId,
    riskLevel: 'medium',
    locationHint: params.locationHint,
    clientIpRaw: params.ip,
    metadata: {
      kind: params.kind ?? 'login_approval',
      platform: params.requestingPlatform,
      deviceLabel: params.requestingDeviceLabel.slice(0, 64),
    },
  });

  return { challengeId, matchCode, pollingToken, expiresAt };
}

/**
 * Verifies optional signed MESH device proof headers (`X-Mesh-Device-Id`, `X-Mesh-Device-Timestamp`,
 * `X-Mesh-Device-Signature`, and optional `X-Mesh-Device-Nonce`) with strict atomic single-use
 * replay protection so captured headers can NEVER be replayed within the ±2 min clock skew window.
 */
export async function verifyTrustedDeviceSignInHeaders(
  request: Request,
  env: MeshEnvironment,
  userId: string,
  emailLower: string,
): Promise<string | null> {
  const deviceId = request.headers.get('X-Mesh-Device-Id')?.trim();
  const tsRaw = request.headers.get('X-Mesh-Device-Timestamp')?.trim();
  const sig = request.headers.get('X-Mesh-Device-Signature')?.trim();
  const nonce = request.headers.get('X-Mesh-Device-Nonce')?.trim() || undefined;
  if (!deviceId || !tsRaw || !sig) return null;

  const ts = Number(tsRaw);
  if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > DEVICE_HEADER_WINDOW_MS) return null;

  const device = await env.DB.prepare(
    'SELECT id, publicKeySpki, keyAlgorithm, revokedAt FROM mesh_device WHERE id = ? AND userId = ?',
  )
    .bind(deviceId, userId)
    .first<{
      id: string;
      publicKeySpki: string;
      keyAlgorithm: MeshKeyAlgorithm;
      revokedAt: string | null;
    }>();
  if (!device || device.revokedAt) return null;

  const url = new URL(request.url);
  const message = buildTrustedDeviceHeaderMessage({
    deviceId: device.id,
    timestampMs: ts,
    method: request.method,
    pathname: url.pathname,
    accountEmailLower: emailLower,
    nonce,
  });
  const ok = await verifyAsymmetricSignature({
    spkiBase64Url: device.publicKeySpki,
    algorithm: device.keyAlgorithm,
    message,
    signatureBase64Url: sig,
  });
  if (!ok) return null;

  // Enforce strict single-use replay protection AFTER verifying cryptographic proof!
  const sigDigest = await sha256Hex(`${device.id}|${ts}|${url.pathname}|${nonce || ''}|${sig}`);
  const firstUse = await consumeSingleUseReplayKey(
    env.DB,
    `mesh-dev-hdr-replay:${sigDigest}`,
    DEVICE_HEADER_REPLAY_TTL_MS,
  );
  if (!firstUse) {
    await recordMeshAudit(env.DB, {
      userId,
      topic: 'security.suspiciousActivityDetected',
      actorDeviceId: device.id,
      riskLevel: 'high',
      locationHint: deriveLocationHint(request),
      clientIpRaw: clientIp(request),
      metadata: { reason: 'trusted_device_header_replay', pathname: url.pathname },
    });
    return null;
  }

  // Re-verify unrevoked status atomically while updating `lastSeenAt`.
  const touched = await env.DB.prepare(
    'UPDATE mesh_device SET lastSeenAt = ? WHERE id = ? AND userId = ? AND revokedAt IS NULL RETURNING id',
  )
    .bind(new Date().toISOString(), device.id, userId)
    .first<{ id: string }>();
  if (!touched) return null;

  return device.id;
}

/**
 * Serves mobile platform domain-association documents (`/.well-known/apple-app-site-association`
 * and `/.well-known/assetlinks.json`) strictly from explicit configuration (no wildcards).
 */
export function handleWellKnownMeshAssociation(
  request: Request,
  env: MeshEnvironment,
  cors: Record<string, string>,
): Response | null {
  const url = new URL(request.url);
  const cfg = resolveWebAuthnConfig(env);

  if (url.pathname === '/.well-known/apple-app-site-association') {
    return Response.json(
      {
        webcredentials: { apps: cfg.iosAppIds },
      },
      { headers: { ...cors, 'Content-Type': 'application/json' } },
    );
  }

  if (url.pathname === '/.well-known/assetlinks.json') {
    return Response.json(
      cfg.androidApkKeyHashes.map((hash) => ({
        relation: ['delegate_permission/common.get_login_creds'],
        target: {
          namespace: 'android_app',
          package_name: 'app.moodm.mesh',
          sha256_cert_fingerprints: [hash],
        },
      })),
      { headers: { ...cors, 'Content-Type': 'application/json' } },
    );
  }

  return null;
}

/* ───────────────────── Main `/v1/mesh/*` HTTP Authority Dispatcher ───────────────────── */

export async function handleMeshIdentity(
  request: Request,
  env: MeshEnvironment,
): Promise<Response> {
  if (!isMeshFeatureEnabled(env)) {
    return fail(
      'MESH Identity no está habilitado para uso general todavía.',
      403,
      'MESH_IDENTITY_DISABLED',
    );
  }

  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();
  const ip = clientIp(request);
  const locationHint = deriveLocationHint(request);
  const webauthnCfg = resolveWebAuthnConfig(env);
  const effectiveBaseUrl = (
    url.hostname.includes('workers.dev') ? url.origin : env.AUTH_URL || url.origin
  ).replace(/\/+$/, '');
  const auth = createAuth(env.DB, env.BETTER_AUTH_SECRET, effectiveBaseUrl, env);

  const getActiveSession = async () => {
    if (await purgeAndRejectIfRevokedDeviceSession(request, env)) {
      return null;
    }
    const sess = await auth.api.getSession({ headers: request.headers });
    if (!sess?.user || !sess?.session) return null;
    return sess;
  };

  /* ── 0. POST /v1/mesh/login/start (Passwordless MESH Trusted-Device Login by Email) ── */
  if (path === '/v1/mesh/login/start' && method === 'POST') {
    let body: { email?: string; platform?: string; deviceLabel?: string };
    try {
      body = await request.json();
    } catch {
      return fail('JSON inválido.', 400);
    }
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 320) {
      return fail('Introduce un correo electrónico válido.', 400, 'INVALID_EMAIL');
    }

    const [ipRl, emailRl] = await Promise.all([
      checkRateLimit(env.DB, `mesh-login-start:ip:${ip}`, 15, 5 * 60_000),
      checkRateLimit(env.DB, `mesh-login-start:email:${email}`, 10, 5 * 60_000),
    ]);
    if (!ipRl.allowed || !emailRl.allowed) {
      return fail('Demasiados intentos de acceso MESH. Espera unos minutos.', 429, 'RATE_LIMITED');
    }

    const user = await env.DB.prepare('SELECT id, email, name FROM "user" WHERE lower(email) = ?')
      .bind(email)
      .first<{ id: string; email: string; name: string | null }>();
    if (!user) {
      return fail('No existe una cuenta de Moodm asociada a ese correo.', 404, 'ACCOUNT_NOT_FOUND');
    }

    const devRow = await env.DB.prepare(
      'SELECT COUNT(*) as cnt FROM mesh_device WHERE userId = ? AND revokedAt IS NULL',
    )
      .bind(user.id)
      .first<{ cnt: number }>();
    const trustedCount = Number(devRow?.cnt || 0);
    if (trustedCount < 1) {
      return fail(
        'Esta cuenta aún no tiene un dispositivo de confianza MESH activo. Inicia sesión primero en tu PC principal para vincularlo.',
        409,
        'NO_TRUSTED_DEVICE',
      );
    }

    const rawPlat = typeof body.platform === 'string' ? body.platform.trim().toLowerCase() : '';
    const requestingPlatform: MeshPlatform =
      rawPlat === 'linux' || rawPlat === 'macos' || rawPlat === 'windows' || rawPlat === 'android' || rawPlat === 'ios' || rawPlat === 'web'
        ? (rawPlat as MeshPlatform)
        : 'web';
    const requestingDeviceLabel =
      typeof body.deviceLabel === 'string' && body.deviceLabel.trim()
        ? body.deviceLabel.trim().slice(0, 80)
        : 'Moodm Desktop';

    const challenge = await createLoginApprovalChallenge({
      env,
      userId: user.id,
      requestingPlatform,
      requestingDeviceLabel,
      ip,
      locationHint,
      kind: 'login_approval',
    });

    return json({
      status: true,
      challengeId: challenge.challengeId,
      matchCode: challenge.matchCode,
      pollingToken: challenge.pollingToken,
      expiresAt: challenge.expiresAt,
      trustedDevices: trustedCount,
    });
  }

  /* ── 1. GET /v1/mesh/status (Dashboard Overview) ── */
  if (path === '/v1/mesh/status' && method === 'GET') {
    const sess = await getActiveSession();
    if (!sess) return fail('Autenticación requerida.', 401, 'UNAUTHENTICATED');
    const userId = sess.user.id;

    const policy = await getOrDefaultPolicy(env.DB, userId);
    const [devRow, reqRow, pkRow, actRow, rkRow] = await Promise.all([
      env.DB.prepare(
        'SELECT COUNT(*) as cnt FROM mesh_device WHERE userId = ? AND revokedAt IS NULL',
      )
        .bind(userId)
        .first<{ cnt: number }>(),
      env.DB.prepare(
        "SELECT COUNT(*) as cnt FROM mesh_auth_challenge WHERE userId = ? AND status IN ('pending', 'approving') AND expiresAt > ?",
      )
        .bind(userId, new Date().toISOString())
        .first<{ cnt: number }>(),
      env.DB.prepare(
        'SELECT COUNT(*) as cnt FROM mesh_passkey WHERE userId = ? AND revokedAt IS NULL',
      )
        .bind(userId)
        .first<{ cnt: number }>(),
      env.DB.prepare(
        'SELECT COUNT(*) as cnt FROM mesh_audit_log WHERE userId = ? AND createdAt >= ?',
      )
        .bind(userId, new Date(Date.now() - 24 * 60 * 60_000).toISOString())
        .first<{ cnt: number }>(),
      env.DB.prepare(
        'SELECT COUNT(*) as cnt FROM mesh_recovery_code WHERE userId = ? AND usedAt IS NULL',
      )
        .bind(userId)
        .first<{ cnt: number }>(),
    ]);

    return json({
      status: true,
      rpId: webauthnCfg.rpId,
      portalUrl: webauthnCfg.portalUrl,
      policy,
      stepUpActive: await hasRecentStepUp(env.DB, sess.session.id),
      counts: {
        trustedDevices: Number(devRow?.cnt || 0),
        pendingRequests: Number(reqRow?.cnt || 0),
        passkeys: Number(pkRow?.cnt || 0),
        activity24h: Number(actRow?.cnt || 0),
        unusedRecoveryCodes: Number(rkRow?.cnt || 0),
      },
    });
  }

  /* ── 2. POST /v1/mesh/step-up/password (Reauthentication — Zero Transient Sessions) ── */
  if (path === '/v1/mesh/step-up/password' && method === 'POST') {
    const sess = await getActiveSession();
    if (!sess) return fail('Autenticación requerida.', 401, 'UNAUTHENTICATED');

    const [userRl, ipRl] = await Promise.all([
      checkRateLimit(env.DB, `mesh-stepup:${sess.user.id}`, 8, 15 * 60_000),
      checkRateLimit(env.DB, `mesh-stepup:ip:${ip}`, 15, 15 * 60_000),
    ]);
    if (!userRl.allowed || !ipRl.allowed) {
      const retry = Math.max(userRl.retryAfterSec, ipRl.retryAfterSec);
      return fail('Demasiados intentos de verificación.', 429, 'RATE_LIMITED', {
        'Retry-After': String(retry),
      });
    }

    let body: { password?: unknown };
    try {
      body = await request.json();
    } catch {
      return fail('JSON inválido.', 400);
    }
    const password = typeof body.password === 'string' ? body.password : '';
    if (!password) return fail('Introduce tu contraseña actual.', 400);

    const valid = await verifyUserPasswordWithoutSession(auth, env.DB, sess.user.id, password);
    if (!valid) {
      return fail('Contraseña incorrecta.', 401, 'INVALID_CREDENTIALS');
    }

    await markSessionStepUpVerified(env.DB, sess.session.id, sess.user.id, 'password_step_up');
    return json({
      status: true,
      stepUpExpiresAt: new Date(Date.now() + STEP_UP_TTL_MS).toISOString(),
    });
  }

  /* ── 3. Device Enrollment (Start -> Mobile PoP Complete -> Origin Confirm) ── */
  if (path === '/v1/mesh/enrollment/start' && method === 'POST') {
    const sess = await getActiveSession();
    if (!sess) return fail('Autenticación requerida.', 401, 'UNAUTHENTICATED');
    if (!(await hasRecentStepUp(env.DB, sess.session.id))) {
      return fail(
        'Se requiere reautenticación reciente para vincular un autenticador MESH.',
        403,
        'STEP_UP_REQUIRED',
      );
    }

    const policy = await getOrDefaultPolicy(env.DB, sess.user.id);
    if (policy.blockNewEnrollments) {
      return fail(
        'Las nuevas vinculaciones están bloqueadas por política de seguridad de la cuenta.',
        403,
        'ENROLLMENTS_LOCKED',
      );
    }

    const rl = await checkRateLimit(env.DB, `mesh-enroll-start:${sess.user.id}`, 6, 15 * 60_000);
    if (!rl.allowed) return fail('Demasiadas solicitudes de vinculación.', 429, 'RATE_LIMITED');

    const ticketId = `met_${randomHexId(16)}`;
    const ephemeralSecret = randomToken(32);
    const secretHash = await hashDomainScopedValue(
      env.BETTER_AUTH_SECRET,
      `mesh-enroll-secret:${ticketId}`,
      ephemeralSecret,
    );
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + ENROLLMENT_TTL_MS).toISOString();

    await env.DB.prepare(
      `INSERT INTO mesh_enrollment_ticket
        (id, userId, originSessionId, secretHash, status, attempts, expiresAt, createdAt)
       VALUES (?, ?, ?, ?, 'pending_scan', 0, ?, ?)`,
    )
      .bind(ticketId, sess.user.id, sess.session.id, secretHash, expiresAt, now)
      .run();

    await recordMeshAudit(env.DB, {
      userId: sess.user.id,
      topic: 'device.enrollmentRequested',
      targetId: ticketId,
      riskLevel: 'medium',
      locationHint,
      clientIpRaw: ip,
    });

    // QR payload carries ONLY the ticket identifier, ephemeral enrollment nonce and userId — never session tokens!
    const qrPayload = `mesh://enroll?ticket=${encodeURIComponent(ticketId)}&secret=${encodeURIComponent(ephemeralSecret)}&uid=${encodeURIComponent(sess.user.id)}`;
    return json({
      status: true,
      ticketId,
      userId: sess.user.id,
      qrPayload,
      expiresAt,
    });
  }

  if (path === '/v1/mesh/enrollment/complete' && method === 'POST') {
    const ipRl = await checkRateLimit(env.DB, `mesh-enroll-complete:ip:${ip}`, 12, 15 * 60_000);
    if (!ipRl.allowed) return fail('Demasiados intentos desde esta red.', 429, 'RATE_LIMITED');

    let body: {
      ticketId?: unknown;
      ephemeralSecret?: unknown;
      deviceName?: unknown;
      platform?: unknown;
      keyAlgorithm?: unknown;
      publicKeySpki?: unknown;
      proofSignature?: unknown;
    };
    try {
      body = await request.json();
    } catch {
      return fail('JSON inválido.', 400);
    }

    const ticketId = typeof body.ticketId === 'string' ? body.ticketId.trim() : '';
    const ephemeralSecret = typeof body.ephemeralSecret === 'string' ? body.ephemeralSecret.trim() : '';
    const deviceName = typeof body.deviceName === 'string' ? body.deviceName.trim().slice(0, 64) : '';
    const platform = typeof body.platform === 'string' ? (body.platform.trim() as MeshPlatform) : 'ios';
    const keyAlgorithm: MeshKeyAlgorithm | null =
      body.keyAlgorithm === 'ES256' || body.keyAlgorithm === 'EdDSA' ? body.keyAlgorithm : null;
    const publicKeySpki = typeof body.publicKeySpki === 'string' ? body.publicKeySpki.trim() : '';
    const proofSignature = typeof body.proofSignature === 'string' ? body.proofSignature.trim() : '';

    if (!ticketId || !ephemeralSecret || !deviceName || !VALID_PLATFORMS.has(platform) || !keyAlgorithm || !publicKeySpki || !proofSignature) {
      return fail('Parámetros de vinculación incompletos o inválidos.', 400);
    }

    // Target-scoped rate limit blocks distributed IP-rotation brute force against `ticketId`.
    const ticketRl = await checkRateLimit(env.DB, `mesh-enroll-complete:ticket:${ticketId}`, 5, 15 * 60_000);
    if (!ticketRl.allowed) {
      return fail('Demasiados intentos sobre esta solicitud de vinculación.', 429, 'RATE_LIMITED');
    }

    const nowIso = new Date().toISOString();
    const ticket = await env.DB.prepare('SELECT * FROM mesh_enrollment_ticket WHERE id = ?')
      .bind(ticketId)
      .first<{
        id: string;
        userId: string;
        secretHash: string;
        status: string;
        attempts: number;
        expiresAt: string;
      }>();

    if (!ticket || ticket.status !== 'pending_scan' || ticket.attempts >= 3 || Date.parse(ticket.expiresAt) <= Date.now()) {
      return fail('La solicitud de vinculación no es válida o ha expirado.', 401, 'INVALID_TICKET');
    }

    const policy = await getOrDefaultPolicy(env.DB, ticket.userId);
    if (policy.blockNewEnrollments) {
      return fail('Las nuevas vinculaciones están bloqueadas.', 403, 'ENROLLMENTS_LOCKED');
    }

    const secretValid = await verifyDomainScopedValue(
      env.BETTER_AUTH_SECRET,
      `mesh-enroll-secret:${ticket.id}`,
      ephemeralSecret,
      ticket.secretHash,
    );
    if (!secretValid) {
      await env.DB.prepare(
        `UPDATE mesh_enrollment_ticket
         SET attempts = attempts + 1,
             status = CASE WHEN attempts + 1 >= 3 THEN 'cancelled' ELSE status END
         WHERE id = ? AND status = 'pending_scan'`,
      )
        .bind(ticket.id)
        .run();
      return fail('La solicitud de vinculación no es válida o ha expirado.', 401, 'INVALID_TICKET');
    }

    const keyObj = await importDevicePublicKeySpki(publicKeySpki, keyAlgorithm);
    if (!keyObj) {
      return fail('Clave pública del dispositivo inválida.', 400, 'INVALID_PUBLIC_KEY');
    }

    const existingKey = await env.DB.prepare('SELECT id FROM mesh_device WHERE publicKeySpki = ?')
      .bind(publicKeySpki)
      .first();
    if (existingKey) {
      return fail('Esta clave pública de dispositivo ya fue registrada anteriormente.', 409, 'DUPLICATE_PUBLIC_KEY');
    }

    const proofMessage = buildEnrollmentProofMessage({
      ticketId: ticket.id,
      ephemeralSecret,
      userId: ticket.userId,
      platform,
      publicKeySpki,
    });
    const sigValid = await verifyAsymmetricSignature({
      spkiBase64Url: publicKeySpki,
      algorithm: keyAlgorithm,
      message: proofMessage,
      signatureBase64Url: proofSignature,
    });
    if (!sigValid) {
      await env.DB.prepare(
        `UPDATE mesh_enrollment_ticket
         SET attempts = attempts + 1,
             status = CASE WHEN attempts + 1 >= 3 THEN 'cancelled' ELSE status END
         WHERE id = ? AND status = 'pending_scan'`,
      )
        .bind(ticket.id)
        .run();
      return fail('La prueba criptográfica de posesión de clave falló.', 401, 'INVALID_PROOF');
    }

    const confirmationCode = generateSixDigitMatchCode();
    const confirmationCodeHash = await hashDomainScopedValue(
      env.BETTER_AUTH_SECRET,
      `mesh-enroll-confirm:${ticket.id}`,
      confirmationCode,
    );

    // Atomic CAS: strictly ONE concurrent caller can transition `pending_scan` -> `awaiting_confirm`!
    const claimedScan = await env.DB.prepare(
      `UPDATE mesh_enrollment_ticket
       SET status = 'awaiting_confirm',
           attempts = 0,
           confirmationCodeHash = ?,
           pendingDeviceName = ?,
           pendingPlatform = ?,
           pendingPublicKeySpki = ?,
           pendingKeyAlgorithm = ?
       WHERE id = ? AND status = 'pending_scan' AND attempts < 3 AND expiresAt > ?
       RETURNING id`,
    )
      .bind(confirmationCodeHash, deviceName, platform, publicKeySpki, keyAlgorithm, ticket.id, nowIso)
      .first<{ id: string }>();

    if (!claimedScan) {
      return fail('Esta solicitud de vinculación ya fue procesada o expiró.', 409, 'TICKET_ALREADY_USED');
    }

    return json({
      status: true,
      confirmationCode,
      message: 'Introduce este código de 6 dígitos en Moodm para confirmar la vinculación.',
    });
  }

  const enrollConfirmMatch = path.match(/^\/v1\/mesh\/enrollment\/([A-Za-z0-9_-]+)\/confirm$/);
  if (enrollConfirmMatch && method === 'POST') {
    const sess = await getActiveSession();
    if (!sess) return fail('Autenticación requerida.', 401, 'UNAUTHENTICATED');
    if (!(await hasRecentStepUp(env.DB, sess.session.id))) {
      return fail('Se requiere reautenticación reciente.', 403, 'STEP_UP_REQUIRED');
    }

    const ticketId = enrollConfirmMatch[1];
    const [ticketRl, userRl] = await Promise.all([
      checkRateLimit(env.DB, `mesh-enroll-confirm:ticket:${ticketId}`, 5, 15 * 60_000),
      checkRateLimit(env.DB, `mesh-enroll-confirm:user:${sess.user.id}`, 10, 15 * 60_000),
    ]);
    if (!ticketRl.allowed || !userRl.allowed) {
      return fail('Demasiados intentos de confirmación.', 429, 'RATE_LIMITED');
    }

    // Re-check `blockNewEnrollments` at confirmation time to prevent mid-ceremony panic-lock bypass!
    const policy = await getOrDefaultPolicy(env.DB, sess.user.id);
    if (policy.blockNewEnrollments) {
      return fail('Las nuevas vinculaciones están bloqueadas.', 403, 'ENROLLMENTS_LOCKED');
    }

    let body: { confirmationCode?: unknown };
    try {
      body = await request.json();
    } catch {
      return fail('JSON inválido.', 400);
    }
    const confirmationCode = typeof body.confirmationCode === 'string' ? body.confirmationCode.trim() : '';
    if (!/^\d{6}$/.test(confirmationCode)) {
      return fail('El código de confirmación debe tener 6 dígitos.', 400);
    }

    const now = new Date().toISOString();
    const ticket = await env.DB.prepare('SELECT * FROM mesh_enrollment_ticket WHERE id = ? AND userId = ?')
      .bind(ticketId, sess.user.id)
      .first<{
        id: string;
        userId: string;
        originSessionId: string;
        confirmationCodeHash: string | null;
        status: string;
        pendingDeviceName: string | null;
        pendingPlatform: MeshPlatform | null;
        pendingPublicKeySpki: string | null;
        pendingKeyAlgorithm: MeshKeyAlgorithm | null;
        attempts: number;
        expiresAt: string;
      }>();

    if (
      !ticket ||
      ticket.originSessionId !== sess.session.id ||
      ticket.status !== 'awaiting_confirm' ||
      !ticket.confirmationCodeHash ||
      Date.parse(ticket.expiresAt) <= Date.now()
    ) {
      return fail('Solicitud de vinculación inválida o expirada.', 401, 'INVALID_TICKET');
    }

    if (ticket.attempts >= 3) {
      await env.DB.prepare("UPDATE mesh_enrollment_ticket SET status = 'cancelled' WHERE id = ?")
        .bind(ticket.id)
        .run();
      return fail('Se superó el número máximo de intentos de vinculación.', 429, 'MAX_ATTEMPTS');
    }

    const codeOk = await verifyDomainScopedValue(
      env.BETTER_AUTH_SECRET,
      `mesh-enroll-confirm:${ticket.id}`,
      confirmationCode,
      ticket.confirmationCodeHash,
    );
    if (!codeOk) {
      const wrongRow = await env.DB.prepare(
        `UPDATE mesh_enrollment_ticket
         SET attempts = attempts + 1,
             status = CASE WHEN attempts + 1 >= 3 THEN 'cancelled' ELSE 'awaiting_confirm' END
         WHERE id = ? AND status = 'awaiting_confirm'
         RETURNING attempts, status`,
      )
        .bind(ticket.id)
        .first<{ attempts: number; status: string }>();
      if (!wrongRow) {
        return fail('Solicitud de vinculación ya resuelta.', 409, 'ALREADY_RESOLVED');
      }
      return fail('Código de confirmación incorrecto.', 401, 'INVALID_CONFIRMATION_CODE');
    }

    const deviceId = `mdev_${randomHexId(16)}`;
    // Atomic CAS: claim ticket completion FIRST so concurrent confirm calls CANNOT insert duplicate devices!
    const claimedTicket = await env.DB.prepare(
      `UPDATE mesh_enrollment_ticket
       SET status = 'completed', createdDeviceId = ?, completedAt = ?
       WHERE id = ? AND userId = ? AND originSessionId = ? AND status = 'awaiting_confirm' AND attempts < 3 AND expiresAt > ?
       RETURNING pendingDeviceName, pendingPlatform, pendingPublicKeySpki, pendingKeyAlgorithm`,
    )
      .bind(deviceId, now, ticket.id, sess.user.id, sess.session.id, now)
      .first<{
        pendingDeviceName: string;
        pendingPlatform: MeshPlatform;
        pendingPublicKeySpki: string;
        pendingKeyAlgorithm: MeshKeyAlgorithm;
      }>();

    if (!claimedTicket) {
      return fail('Esta vinculación ya fue confirmada o expiró.', 409, 'ALREADY_CONFIRMED');
    }

    const trustLevel =
      claimedTicket.pendingPlatform === 'ios' || claimedTicket.pendingPlatform === 'android'
        ? 'primary_authenticator'
        : 'trusted_client';

    try {
      await env.DB.prepare(
        `INSERT INTO mesh_device
          (id, userId, displayName, platform, trustLevel, publicKeySpki, keyAlgorithm, signCounter, lastIpCountry, lastSeenAt, enrolledAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
      )
        .bind(
          deviceId,
          sess.user.id,
          claimedTicket.pendingDeviceName,
          claimedTicket.pendingPlatform,
          trustLevel,
          claimedTicket.pendingPublicKeySpki,
          claimedTicket.pendingKeyAlgorithm,
          locationHint,
          now,
          now,
        )
        .run();
    } catch {
      await env.DB.prepare("UPDATE mesh_enrollment_ticket SET status = 'cancelled', createdDeviceId = NULL WHERE id = ?")
        .bind(ticket.id)
        .run();
      return fail('Esta clave pública de dispositivo ya está registrada.', 409, 'DUPLICATE_PUBLIC_KEY');
    }

    await ensurePolicyEnabled(env.DB, sess.user.id);
    const initialRecoveryCodes = await issueRecoveryCodesBatchIfEmpty(
      env.DB,
      env.BETTER_AUTH_SECRET,
      sess.user.id,
      false,
    );

    await recordMeshAudit(env.DB, {
      userId: sess.user.id,
      topic: 'device.enrollmentCompleted',
      actorDeviceId: deviceId,
      targetId: deviceId,
      riskLevel: 'high',
      locationHint,
      clientIpRaw: ip,
      metadata: {
        deviceName: claimedTicket.pendingDeviceName,
        platform: claimedTicket.pendingPlatform,
        algorithm: claimedTicket.pendingKeyAlgorithm,
      },
    });

    return json({
      status: true,
      deviceId,
      recoveryCodes: initialRecoveryCodes,
    });
  }

  const enrollStatusMatch = path.match(/^\/v1\/mesh\/enrollment\/([A-Za-z0-9_-]+)\/status$/);
  if (enrollStatusMatch && method === 'GET') {
    const sess = await getActiveSession();
    if (!sess) return fail('Autenticación requerida.', 401, 'UNAUTHENTICATED');

    const ticketId = enrollStatusMatch[1];
    const ticket = await env.DB.prepare(
      `SELECT id, status, pendingDeviceName, pendingPlatform, pendingKeyAlgorithm, createdDeviceId, expiresAt, completedAt
       FROM mesh_enrollment_ticket
       WHERE id = ? AND userId = ?`,
    )
      .bind(ticketId, sess.user.id)
      .first<{
        id: string;
        status: string;
        pendingDeviceName: string | null;
        pendingPlatform: string | null;
        pendingKeyAlgorithm: string | null;
        createdDeviceId: string | null;
        expiresAt: string;
        completedAt: string | null;
      }>();

    if (!ticket) {
      return fail('Ticket de vinculación no encontrado.', 404, 'NOT_FOUND');
    }

    const isExpired =
      (ticket.status === 'pending_scan' || ticket.status === 'awaiting_confirm') &&
      Date.parse(ticket.expiresAt) <= Date.now();

    return json({
      status: true,
      ticketId: ticket.id,
      ticketStatus: isExpired ? 'expired' : ticket.status,
      pendingDeviceName: ticket.pendingDeviceName,
      pendingPlatform: ticket.pendingPlatform,
      pendingKeyAlgorithm: ticket.pendingKeyAlgorithm,
      createdDeviceId: ticket.createdDeviceId,
      expiresAt: ticket.expiresAt,
      completedAt: ticket.completedAt,
    });
  }

  /* ── 4. WebAuthn Level 3 Passkey Registration & Assertion ── */
  if (path === '/v1/mesh/passkeys/register/options' && method === 'POST') {
    const sess = await getActiveSession();
    if (!sess) return fail('Autenticación requerida.', 401, 'UNAUTHENTICATED');
    if (!(await hasRecentStepUp(env.DB, sess.session.id))) {
      return fail('Se requiere reautenticación reciente para crear una passkey.', 403, 'STEP_UP_REQUIRED');
    }
    const policy = await getOrDefaultPolicy(env.DB, sess.user.id);
    if (policy.blockNewEnrollments) {
      return fail('Las nuevas vinculaciones están bloqueadas.', 403, 'ENROLLMENTS_LOCKED');
    }

    const rl = await checkRateLimit(env.DB, `mesh-pk-reg-opt:${sess.user.id}`, 10, 15 * 60_000);
    if (!rl.allowed) return fail('Demasiadas solicitudes de registro WebAuthn.', 429, 'RATE_LIMITED');

    const challenge = randomToken(32);
    const ceremonyId = `mwc_${randomHexId(16)}`;
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + WEBAUTHN_CEREMONY_TTL_MS).toISOString();

    const existing = await env.DB.prepare(
      'SELECT id, transportsJson FROM mesh_passkey WHERE userId = ? AND revokedAt IS NULL',
    )
      .bind(sess.user.id)
      .all<{ id: string; transportsJson: string }>();

    await env.DB.prepare(
      `INSERT INTO mesh_webauthn_ceremony
        (id, userId, purpose, challenge, rpId, expectedOriginsJson, contextJson, expiresAt, createdAt)
       VALUES (?, ?, 'register', ?, ?, ?, '{}', ?, ?)`,
    )
      .bind(
        ceremonyId,
        sess.user.id,
        challenge,
        webauthnCfg.rpId,
        JSON.stringify(webauthnCfg.allowedOrigins),
        expiresAt,
        now,
      )
      .run();

    return json({
      status: true,
      ceremonyId,
      options: {
        rp: { id: webauthnCfg.rpId, name: webauthnCfg.rpName },
        user: {
          id: toBase64Url(enc.encode(sess.user.id)),
          name: sess.user.email,
          displayName: sess.user.name || sess.user.email,
        },
        challenge,
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 }, // ES256
          { type: 'public-key', alg: -8 }, // EdDSA
        ],
        timeout: 180_000,
        attestation: 'none',
        authenticatorSelection: {
          residentKey: 'required',
          userVerification: 'required',
        },
        excludeCredentials: (existing.results || []).map((r) => ({
          id: r.id,
          type: 'public-key',
          transports: JSON.parse(r.transportsJson || '[]'),
        })),
      },
    });
  }

  if (path === '/v1/mesh/passkeys/register/verify' && method === 'POST') {
    const sess = await getActiveSession();
    if (!sess) return fail('Autenticación requerida.', 401, 'UNAUTHENTICATED');
    if (!(await hasRecentStepUp(env.DB, sess.session.id))) {
      return fail('Se requiere reautenticación reciente.', 403, 'STEP_UP_REQUIRED');
    }

    // Re-check `blockNewEnrollments` at verification time to block mid-ceremony panic-lock bypass!
    const policy = await getOrDefaultPolicy(env.DB, sess.user.id);
    if (policy.blockNewEnrollments) {
      return fail('Las nuevas vinculaciones están bloqueadas.', 403, 'ENROLLMENTS_LOCKED');
    }

    let body: {
      ceremonyId?: unknown;
      name?: unknown;
      credential?: {
        id?: string;
        transports?: string[];
        response?: {
          clientDataJSON?: string;
          attestationObject?: string;
        };
      };
    };
    try {
      body = await request.json();
    } catch {
      return fail('JSON inválido.', 400);
    }

    const ceremonyId = typeof body.ceremonyId === 'string' ? body.ceremonyId : '';
    const passkeyName = typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 64) : 'Passkey de Moodm';
    const clientDataJSON = body.credential?.response?.clientDataJSON || '';
    const attestationObject = body.credential?.response?.attestationObject || '';
    if (!ceremonyId || !clientDataJSON || !attestationObject) {
      return fail('Respuesta WebAuthn incompleta.', 400);
    }

    const now = new Date().toISOString();
    const ceremony = await env.DB.prepare(
      `UPDATE mesh_webauthn_ceremony
       SET consumedAt = ?
       WHERE id = ? AND userId = ? AND purpose = 'register' AND consumedAt IS NULL AND expiresAt > ?
       RETURNING challenge, rpId, expectedOriginsJson`,
    )
      .bind(now, ceremonyId, sess.user.id, now)
      .first<{ challenge: string; rpId: string; expectedOriginsJson: string }>();

    if (!ceremony) {
      return fail('Ceremonia WebAuthn inválida, expirada o ya utilizada.', 401, 'INVALID_CEREMONY');
    }

    let verified;
    try {
      verified = await verifyWebAuthnRegistration({
        expectedChallenge: ceremony.challenge,
        expectedRpId: ceremony.rpId,
        allowedOrigins: JSON.parse(ceremony.expectedOriginsJson),
        clientDataJSONBase64Url: clientDataJSON,
        attestationObjectBase64Url: attestationObject,
        claimedId: body.credential?.id,
      });
    } catch (err) {
      return fail(
        `Verificación WebAuthn rechazada: ${(err as Error).message}`,
        401,
        'WEBAUTHN_REJECTED',
      );
    }

    const transports = Array.isArray(body.credential?.transports)
      ? body.credential.transports.filter((t) => typeof t === 'string').slice(0, 6)
      : [];

    try {
      await env.DB.prepare(
        `INSERT INTO mesh_passkey
          (id, userId, name, publicKeySpki, coseAlgorithm, signCount, transportsJson, aaguid, backedUp, deviceType, rpId, createdAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(
          verified.credentialId,
          sess.user.id,
          passkeyName,
          verified.publicKeySpki,
          verified.coseAlgorithm,
          verified.signCount,
          JSON.stringify(transports),
          verified.aaguid,
          verified.backedUp ? 1 : 0,
          verified.deviceType,
          ceremony.rpId,
          now,
        )
        .run();
    } catch {
      return fail('Esta credencial WebAuthn ya está registrada.', 409, 'DUPLICATE_CREDENTIAL');
    }

    await ensurePolicyEnabled(env.DB, sess.user.id);
    const initialRecoveryCodes = await issueRecoveryCodesBatchIfEmpty(
      env.DB,
      env.BETTER_AUTH_SECRET,
      sess.user.id,
      false,
    );

    await recordMeshAudit(env.DB, {
      userId: sess.user.id,
      topic: 'device.enrollmentCompleted',
      targetId: verified.credentialId,
      riskLevel: 'high',
      locationHint,
      clientIpRaw: ip,
      metadata: {
        kind: 'passkey',
        name: passkeyName,
        deviceType: verified.deviceType,
        origin: verified.origin,
        rpId: ceremony.rpId,
      },
    });

    return json({
      status: true,
      credentialId: verified.credentialId,
      deviceType: verified.deviceType,
      recoveryCodes: initialRecoveryCodes,
    });
  }

  /* ── 5. WebAuthn Assertion (Passwordless Login / Step-Up / Challenge Approval) ── */
  if (path === '/v1/mesh/passkeys/assert/options' && method === 'POST') {
    const rl = await checkRateLimit(env.DB, `mesh-pk-assert-opt:ip:${ip}`, 20, 15 * 60_000);
    if (!rl.allowed) return fail('Demasiadas solicitudes.', 429, 'RATE_LIMITED');

    let body: {
      purpose?: 'authenticate' | 'step_up' | 'challenge_approve';
      email?: string;
      challengeId?: string;
    } = {};
    try {
      body = await request.json();
    } catch {
      // Empty body defaults to discoverable `authenticate`.
    }

    const purpose =
      body.purpose === 'step_up' || body.purpose === 'challenge_approve' || body.purpose === 'authenticate'
        ? body.purpose
        : 'authenticate';
    let targetUserId: string | null = null;
    let contextJson = '{}';

    if (purpose === 'step_up' || purpose === 'challenge_approve') {
      const sess = await getActiveSession();
      if (!sess) return fail('Autenticación requerida.', 401, 'UNAUTHENTICATED');
      targetUserId = sess.user.id;

      if (purpose === 'challenge_approve') {
        const chId = typeof body.challengeId === 'string' ? body.challengeId.trim() : '';
        if (!chId) {
          return fail('Identificador de solicitud requerido.', 400, 'CHALLENGE_ID_REQUIRED');
        }
        const pendingCh = await env.DB.prepare(
          "SELECT id FROM mesh_auth_challenge WHERE id = ? AND userId = ? AND status = 'pending' AND expiresAt > ?",
        )
          .bind(chId, sess.user.id, new Date().toISOString())
          .first<{ id: string }>();
        if (!pendingCh) {
          return fail('La solicitud ya no está pendiente o expiró.', 401, 'CHALLENGE_EXPIRED');
        }
        contextJson = JSON.stringify({
          sessionId: sess.session.id,
          challengeId: chId,
        });
      } else {
        contextJson = JSON.stringify({
          sessionId: sess.session.id,
          challengeId: null,
        });
      }
    } else if (body.email) {
      const u = await env.DB.prepare('SELECT id FROM "user" WHERE lower(email) = ?')
        .bind(body.email.trim().toLowerCase())
        .first<{ id: string }>();
      targetUserId = u?.id ?? null;
    }

    const allowCredentials = targetUserId
      ? (
          (
            await env.DB.prepare(
              'SELECT id, transportsJson FROM mesh_passkey WHERE userId = ? AND revokedAt IS NULL',
            )
              .bind(targetUserId)
              .all<{ id: string; transportsJson: string }>()
          ).results || []
        ).map((r) => ({
          id: r.id,
          type: 'public-key',
          transports: JSON.parse(r.transportsJson || '[]'),
        }))
      : [];

    const ceremonyId = `mwc_${randomHexId(16)}`;
    const challenge = randomToken(32);
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + WEBAUTHN_CEREMONY_TTL_MS).toISOString();

    await env.DB.prepare(
      `INSERT INTO mesh_webauthn_ceremony
        (id, userId, purpose, challenge, rpId, expectedOriginsJson, contextJson, expiresAt, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(
        ceremonyId,
        targetUserId,
        purpose,
        challenge,
        webauthnCfg.rpId,
        JSON.stringify(webauthnCfg.allowedOrigins),
        contextJson,
        expiresAt,
        now,
      )
      .run();

    return json({
      status: true,
      ceremonyId,
      options: {
        challenge,
        rpId: webauthnCfg.rpId,
        timeout: 180_000,
        userVerification: 'required',
        allowCredentials,
      },
    });
  }

  if (path === '/v1/mesh/passkeys/assert/verify' && method === 'POST') {
    const ipRl = await checkRateLimit(env.DB, `mesh-pk-assert-ver:ip:${ip}`, 20, 15 * 60_000);
    if (!ipRl.allowed) return fail('Demasiados intentos.', 429, 'RATE_LIMITED');

    let body: {
      ceremonyId?: string;
      matchCode?: string;
      credential?: {
        id?: string;
        response?: {
          clientDataJSON?: string;
          authenticatorData?: string;
          signature?: string;
          userHandle?: string | null;
        };
      };
    };
    try {
      body = await request.json();
    } catch {
      return fail('JSON inválido.', 400);
    }

    const ceremonyId = typeof body.ceremonyId === 'string' ? body.ceremonyId.trim() : '';
    const credId = typeof body.credential?.id === 'string' ? body.credential.id.trim() : '';
    const clientDataJSON = body.credential?.response?.clientDataJSON || '';
    const authenticatorData = body.credential?.response?.authenticatorData || '';
    const signature = body.credential?.response?.signature || '';
    const userHandle = body.credential?.response?.userHandle ?? null;
    if (!ceremonyId || !credId || !clientDataJSON || !authenticatorData || !signature) {
      return fail('Aserción WebAuthn incompleta.', 400);
    }

    // Target-scoped credential rate limit defeats distributed IP rotation!
    const credRl = await checkRateLimit(env.DB, `mesh-pk-assert-cred:${credId}`, 15, 15 * 60_000);
    if (!credRl.allowed) {
      return fail('Demasiados intentos sobre esta credencial WebAuthn.', 429, 'RATE_LIMITED');
    }

    const now = new Date().toISOString();
    const ceremony = await env.DB.prepare(
      `UPDATE mesh_webauthn_ceremony
       SET consumedAt = ?
       WHERE id = ? AND consumedAt IS NULL AND expiresAt > ?
       RETURNING userId, purpose, challenge, rpId, expectedOriginsJson, contextJson`,
    )
      .bind(now, ceremonyId, now)
      .first<{
        userId: string | null;
        purpose: string;
        challenge: string;
        rpId: string;
        expectedOriginsJson: string;
        contextJson: string;
      }>();

    if (!ceremony) {
      return fail('Ceremonia WebAuthn inválida, expirada o ya consumida.', 401, 'INVALID_CEREMONY');
    }

    const passkey = await env.DB.prepare(
      'SELECT * FROM mesh_passkey WHERE id = ? AND revokedAt IS NULL',
    )
      .bind(credId)
      .first<{
        id: string;
        userId: string;
        publicKeySpki: string;
        coseAlgorithm: number;
        signCount: number;
        deviceType: string;
        rpId: string;
      }>();

    if (!passkey || (ceremony.userId && passkey.userId !== ceremony.userId) || passkey.rpId !== ceremony.rpId) {
      return fail('Passkey no reconocida o revocada.', 401, 'UNKNOWN_PASSKEY');
    }

    const storedDeviceType: 'singleDevice' | 'multiDevice' =
      passkey.deviceType === 'multiDevice' ? 'multiDevice' : 'singleDevice';
    const keyAlg: MeshKeyAlgorithm = passkey.coseAlgorithm === -8 ? 'EdDSA' : 'ES256';

    let assertion;
    try {
      assertion = await verifyWebAuthnAssertion({
        expectedChallenge: ceremony.challenge,
        expectedRpId: ceremony.rpId,
        allowedOrigins: JSON.parse(ceremony.expectedOriginsJson),
        storedPublicKeySpki: passkey.publicKeySpki,
        storedKeyAlgorithm: keyAlg,
        storedSignCount: passkey.signCount,
        storedDeviceType,
        expectedUserId: passkey.userId,
        userHandleBase64Url: userHandle,
        clientDataJSONBase64Url: clientDataJSON,
        authenticatorDataBase64Url: authenticatorData,
        signatureBase64Url: signature,
      });
    } catch (err) {
      const msg = (err as Error).message;
      if (msg === 'SIGN_COUNT_ANOMALY') {
        // Reject THIS single-device hardware assertion and emit high-risk audit alert,
        // WITHOUT auto-revoking (`revokedAt`) the authenticator in the database!
        await recordMeshAudit(env.DB, {
          userId: passkey.userId,
          topic: 'security.suspiciousActivityDetected',
          targetId: passkey.id,
          riskLevel: 'high',
          locationHint,
          clientIpRaw: ip,
          metadata: {
            reason: 'single_device_sign_count_anomaly',
            deviceType: storedDeviceType,
            autoRevoked: false,
          },
        });
        return fail(
          'Anomalía de contador de firma detectada en llave física: esta operación fue rechazada por seguridad. Verifica tu autenticador o utiliza otro método.',
          403,
          'SIGN_COUNT_ANOMALY',
        );
      }
      return fail('Verificación WebAuthn fallida.', 401, 'WEBAUTHN_REJECTED');
    }

    if (assertion.signCountSignal === 'synced_non_monotonic') {
      await recordMeshAudit(env.DB, {
        userId: passkey.userId,
        topic: 'security.suspiciousActivityDetected',
        targetId: passkey.id,
        riskLevel: 'low',
        locationHint,
        clientIpRaw: ip,
        metadata: {
          reason: 'synced_passkey_non_monotonic_counter',
          deviceType: 'multiDevice',
        },
      });
    }

    // Monotonic high-water update (`MAX(signCount, ?)`) ensures concurrent synced assertions never regress!
    const touchedPk = await env.DB.prepare(
      `UPDATE mesh_passkey
       SET signCount = CASE WHEN ? > signCount THEN ? ELSE signCount END,
           lastUsedAt = ?,
           backedUp = ?
       WHERE id = ? AND revokedAt IS NULL
       RETURNING id`,
    )
      .bind(assertion.newSignCount, assertion.newSignCount, now, assertion.backedUp ? 1 : 0, passkey.id)
      .first<{ id: string }>();

    if (!touchedPk) {
      return fail('Passkey revocada.', 401, 'UNKNOWN_PASSKEY');
    }

    const ctx = JSON.parse(ceremony.contextJson || '{}') as {
      sessionId?: string;
      challengeId?: string | null;
    };

    if (ceremony.purpose === 'step_up') {
      const sess = await getActiveSession();
      if (!sess || sess.session.id !== ctx.sessionId || sess.user.id !== passkey.userId) {
        return fail('La sesión de origen no coincide.', 401, 'SESSION_MISMATCH');
      }
      await markSessionStepUpVerified(env.DB, sess.session.id, passkey.userId, 'passkey_step_up');
      return json({
        status: true,
        stepUpExpiresAt: new Date(Date.now() + STEP_UP_TTL_MS).toISOString(),
      });
    }

    if (ceremony.purpose === 'challenge_approve') {
      // Enforce session continuity: originating MESH Web session MUST still be active and match!
      const sess = await getActiveSession();
      if (!sess || sess.session.id !== ctx.sessionId || sess.user.id !== passkey.userId) {
        return fail('La sesión administrativa de origen expiró o fue revocada.', 401, 'SESSION_MISMATCH');
      }
      if (!ctx.challengeId || !body.matchCode || !/^\d{6}$/.test(body.matchCode)) {
        return fail('Se requiere el código de coincidencia de 6 dígitos.', 400, 'MATCH_CODE_REQUIRED');
      }
      return await finalizeChallengeApproval({
        env,
        challengeId: ctx.challengeId,
        userId: passkey.userId,
        matchCode: body.matchCode,
        decision: 'approve',
        approvedByDeviceId: null,
        approvedByPasskeyId: passkey.id,
        ip,
        locationHint,
        userAgent: request.headers.get('user-agent') || 'MESH Web Passkey',
      });
    }

    const ownerExists = await env.DB.prepare('SELECT id FROM "user" WHERE id = ?')
      .bind(passkey.userId)
      .first<{ id: string }>();
    if (!ownerExists) {
      return fail('Cuenta no encontrada.', 401, 'UNAUTHENTICATED');
    }

    const issued = await createBoundMeshSession(
      env.DB,
      env.BETTER_AUTH_SECRET,
      passkey.userId,
      ip,
      request.headers.get('user-agent') || 'WebAuthn',
      null,
      `passkey_login:${passkey.id}`,
      true,
    );
    await recordMeshAudit(env.DB, {
      userId: passkey.userId,
      topic: 'identity.challengeApproved',
      targetId: passkey.id,
      riskLevel: 'low',
      locationHint,
      clientIpRaw: ip,
      metadata: { method: 'passkey_login', origin: assertion.origin },
    });

    return json({
      status: true,
      token: issued.signedToken,
    });
  }

  /* ── 6. Approval Challenges (Pending List, Cryptographic Resolve, Short-Lived Poll) ── */
  if (path === '/v1/mesh/challenges/pending' && method === 'GET') {
    let userId: string | null = null;
    const sess = await getActiveSession();
    if (sess) {
      userId = sess.user.id;
    } else {
      const emailHeader = request.headers.get('X-Mesh-Account-Email')?.trim().toLowerCase() || '';
      if (emailHeader) {
        const u = await env.DB.prepare('SELECT id FROM "user" WHERE lower(email) = ?')
          .bind(emailHeader)
          .first<{ id: string }>();
        if (u) {
          const verifiedDev = await verifyTrustedDeviceSignInHeaders(request, env, u.id, emailHeader);
          if (verifiedDev) userId = u.id;
        }
      }
    }
    if (!userId) return fail('Autenticación requerida.', 401, 'UNAUTHENTICATED');

    const rows = await env.DB.prepare(
      `SELECT id, kind, requestingPlatform, requestingDeviceLabel, locationHint, challengeNonce, expiresAt, createdAt
       FROM mesh_auth_challenge
       WHERE userId = ? AND status = 'pending' AND expiresAt > ?
       ORDER BY createdAt DESC LIMIT 10`,
    )
      .bind(userId, new Date().toISOString())
      .all();

    // Security invariant: NEVER include `matchCode` in pending challenge payloads!
    return json({ status: true, challenges: rows.results || [] });
  }

  const resolveMatch = path.match(/^\/v1\/mesh\/challenges\/([A-Za-z0-9_-]+)\/resolve$/);
  if (resolveMatch && method === 'POST') {
    const challengeId = resolveMatch[1];
    // Enforce BOTH IP-scoped AND global challenge-scoped limits so IP rotation cannot bypass!
    const [ipRl, globalRl] = await Promise.all([
      checkRateLimit(env.DB, `mesh-ch-resolve:${challengeId}:${ip}`, 10, 5 * 60_000),
      checkRateLimit(env.DB, `mesh-ch-resolve:id:${challengeId}`, 10, 5 * 60_000),
    ]);
    if (!ipRl.allowed || !globalRl.allowed) {
      return fail('Demasiados intentos sobre esta solicitud.', 429, 'RATE_LIMITED');
    }

    let body: {
      decision?: 'approve' | 'deny';
      matchCode?: string;
      deviceId?: string;
      signCounter?: number;
      signature?: string;
    };
    try {
      body = await request.json();
    } catch {
      return fail('JSON inválido.', 400);
    }

    const decision = body.decision === 'approve' || body.decision === 'deny' ? body.decision : null;
    const deviceId = typeof body.deviceId === 'string' ? body.deviceId.trim() : '';
    const signCounter = typeof body.signCounter === 'number' && Number.isSafeInteger(body.signCounter) ? body.signCounter : -1;
    const signature = typeof body.signature === 'string' ? body.signature.trim() : '';
    const matchCode = typeof body.matchCode === 'string' ? body.matchCode.trim() : '';

    if (!decision || !deviceId || signCounter < 1 || !signature) {
      return fail('Firma criptográfica del dispositivo autenticador requerida.', 400);
    }
    if (decision === 'approve' && !/^\d{6}$/.test(matchCode)) {
      return fail('El código de coincidencia de 6 dígitos es obligatorio para aprobar.', 400, 'MATCH_CODE_REQUIRED');
    }

    const ch = await env.DB.prepare('SELECT * FROM mesh_auth_challenge WHERE id = ?')
      .bind(challengeId)
      .first<{
        id: string;
        userId: string;
        status: string;
        challengeNonce: string;
        expiresAt: string;
      }>();

    if (!ch || ch.status !== 'pending' || Date.parse(ch.expiresAt) <= Date.now()) {
      return fail('La solicitud ya no está activa o ha expirado.', 401, 'CHALLENGE_EXPIRED');
    }

    const device = await env.DB.prepare(
      'SELECT * FROM mesh_device WHERE id = ? AND userId = ? AND revokedAt IS NULL',
    )
      .bind(deviceId, ch.userId)
      .first<{
        id: string;
        userId: string;
        publicKeySpki: string;
        keyAlgorithm: MeshKeyAlgorithm;
        signCounter: number;
      }>();

    if (!device) {
      return fail('Dispositivo autenticador no válido o revocado.', 401, 'INVALID_DEVICE');
    }
    if (signCounter <= device.signCounter) {
      await recordMeshAudit(env.DB, {
        userId: ch.userId,
        topic: 'security.suspiciousActivityDetected',
        actorDeviceId: device.id,
        targetId: ch.id,
        riskLevel: 'high',
        locationHint,
        clientIpRaw: ip,
        metadata: { reason: 'device_sign_counter_replay' },
      });
      return fail('Contador de firma repetido o inválido.', 401, 'REPLAY_DETECTED');
    }

    const signedMsg = buildChallengeDecisionMessage({
      challengeId: ch.id,
      userId: ch.userId,
      challengeNonce: ch.challengeNonce,
      matchCode: decision === 'approve' ? matchCode : 'DENY',
      decision,
      deviceId: device.id,
      signCounter,
    });
    const sigOk = await verifyAsymmetricSignature({
      spkiBase64Url: device.publicKeySpki,
      algorithm: device.keyAlgorithm,
      message: signedMsg,
      signatureBase64Url: signature,
    });
    if (!sigOk) {
      return fail('Firma criptográfica inválida.', 401, 'INVALID_SIGNATURE');
    }

    // Atomic CAS on `signCounter`: blocks concurrent duplicate `signCounter` replays AND prevents out-of-order counter regression!
    const advanced = await env.DB.prepare(
      `UPDATE mesh_device
       SET signCounter = ?, lastSeenAt = ?
       WHERE id = ? AND userId = ? AND revokedAt IS NULL AND signCounter < ?
       RETURNING id`,
    )
      .bind(signCounter, new Date().toISOString(), device.id, ch.userId, signCounter)
      .first<{ id: string }>();

    if (!advanced) {
      // Check if device was revoked concurrently vs signCounter replay race
      const recheck = await env.DB.prepare('SELECT revokedAt FROM mesh_device WHERE id = ?')
        .bind(device.id)
        .first<{ revokedAt: string | null }>();
      if (!recheck || recheck.revokedAt) {
        return fail('Dispositivo autenticador revocado.', 401, 'INVALID_DEVICE');
      }
      await recordMeshAudit(env.DB, {
        userId: ch.userId,
        topic: 'security.suspiciousActivityDetected',
        actorDeviceId: device.id,
        targetId: ch.id,
        riskLevel: 'high',
        locationHint,
        clientIpRaw: ip,
        metadata: { reason: 'device_sign_counter_concurrent_replay' },
      });
      return fail('Contador de firma repetido o inválido.', 401, 'REPLAY_DETECTED');
    }

    return await finalizeChallengeApproval({
      env,
      challengeId: ch.id,
      userId: ch.userId,
      matchCode,
      decision,
      approvedByDeviceId: device.id,
      approvedByPasskeyId: null,
      ip,
      locationHint,
      userAgent: 'Moodm Authorized Client',
    });
  }

  const pollMatch = path.match(/^\/v1\/mesh\/challenges\/([A-Za-z0-9_-]+)\/poll$/);
  if (pollMatch && method === 'POST') {
    const challengeId = pollMatch[1];
    const [ipRl, globalRl] = await Promise.all([
      checkRateLimit(env.DB, `mesh-ch-poll:${challengeId}:${ip}`, 45, 3 * 60_000),
      checkRateLimit(env.DB, `mesh-ch-poll:id:${challengeId}`, 60, 3 * 60_000),
    ]);
    if (!ipRl.allowed || !globalRl.allowed) {
      return fail('Demasiadas consultas.', 429, 'RATE_LIMITED');
    }

    let body: { pollingToken?: string };
    try {
      body = await request.json();
    } catch {
      return fail('JSON inválido.', 400);
    }
    const pollingToken = typeof body.pollingToken === 'string' ? body.pollingToken.trim() : '';
    if (!pollingToken) return fail('Token de consulta requerido.', 400);

    const ch = await env.DB.prepare('SELECT * FROM mesh_auth_challenge WHERE id = ?')
      .bind(challengeId)
      .first<{
        id: string;
        userId: string;
        status: string;
        pollingTokenHash: string;
        approvedByDeviceId: string | null;
        approvedByPasskeyId: string | null;
        issuedSessionToken: string | null;
        issuedDeviceId: string | null;
        expiresAt: string;
      }>();

    if (!ch) return fail('Solicitud no encontrada.', 404, 'NOT_FOUND');

    const pollOk = await verifyDomainScopedValue(
      env.BETTER_AUTH_SECRET,
      `mesh-poll:${ch.id}`,
      pollingToken,
      ch.pollingTokenHash,
    );
    if (!pollOk) return fail('No autorizado.', 401, 'INVALID_POLL_TOKEN');

    if (ch.status === 'pending' && Date.parse(ch.expiresAt) <= Date.now()) {
      await env.DB.prepare("UPDATE mesh_auth_challenge SET status = 'expired' WHERE id = ? AND status = 'pending'")
        .bind(ch.id)
        .run();
      return json({ status: true, challengeStatus: 'expired' });
    }

    if (ch.status === 'approving') {
      // Sub-millisecond commit in progress; report pending until session row is committed.
      return json({ status: true, challengeStatus: 'pending' });
    }

    if (ch.status === 'approved' && ch.issuedSessionToken) {
      // Verify the approving device/passkey was NOT revoked between approval and poll!
      if (ch.approvedByDeviceId) {
        const approverDev = await env.DB.prepare(
          'SELECT revokedAt FROM mesh_device WHERE id = ? AND userId = ?',
        )
          .bind(ch.approvedByDeviceId, ch.userId)
          .first<{ revokedAt: string | null }>();
        if (!approverDev || approverDev.revokedAt) {
          await env.DB.batch([
            env.DB.prepare("UPDATE mesh_auth_challenge SET status = 'denied', issuedSessionToken = NULL WHERE id = ?").bind(ch.id),
            ...(ch.issuedDeviceId
              ? [env.DB.prepare('DELETE FROM "session" WHERE id = ?').bind(ch.issuedDeviceId)]
              : []),
          ]);
          return json({ status: true, challengeStatus: 'denied' });
        }
      }
      if (ch.approvedByPasskeyId) {
        const approverPk = await env.DB.prepare(
          'SELECT revokedAt FROM mesh_passkey WHERE id = ? AND userId = ?',
        )
          .bind(ch.approvedByPasskeyId, ch.userId)
          .first<{ revokedAt: string | null }>();
        if (!approverPk || approverPk.revokedAt) {
          await env.DB.batch([
            env.DB.prepare("UPDATE mesh_auth_challenge SET status = 'denied', issuedSessionToken = NULL WHERE id = ?").bind(ch.id),
            ...(ch.issuedDeviceId
              ? [env.DB.prepare('DELETE FROM "session" WHERE id = ?').bind(ch.issuedDeviceId)]
              : []),
          ]);
          return json({ status: true, challengeStatus: 'denied' });
        }
      }

      // Single-use atomic claim: clear `issuedSessionToken` and transition to `consumed`!
      const claimed = await env.DB.prepare(
        `UPDATE mesh_auth_challenge
         SET status = 'consumed', issuedSessionToken = NULL
         WHERE id = ? AND status = 'approved' AND issuedSessionToken IS NOT NULL
         RETURNING id`,
      )
        .bind(ch.id)
        .first();
      if (!claimed) {
        return fail('La autorización ya fue reclamada.', 409, 'ALREADY_CONSUMED');
      }
      return json({
        status: true,
        challengeStatus: 'approved',
        token: ch.issuedSessionToken,
      });
    }

    return json({ status: true, challengeStatus: ch.status });
  }

  /* ── 7. Devices, Passkey Revocation & Session Revocation ── */
  if (path === '/v1/mesh/devices' && method === 'GET') {
    const sess = await getActiveSession();
    if (!sess) return fail('Autenticación requerida.', 401, 'UNAUTHENTICATED');

    const devices = await env.DB.prepare(
      `SELECT id, displayName, platform, trustLevel, keyAlgorithm, lastIpCountry, lastSeenAt, enrolledAt, revokedAt
       FROM mesh_device WHERE userId = ? ORDER BY enrolledAt DESC`,
    )
      .bind(sess.user.id)
      .all();

    const passkeys = await env.DB.prepare(
      `SELECT id, name, coseAlgorithm, backedUp, deviceType, rpId, createdAt, lastUsedAt, revokedAt
       FROM mesh_passkey WHERE userId = ? ORDER BY createdAt DESC`,
    )
      .bind(sess.user.id)
      .all();

    return json({
      status: true,
      devices: devices.results || [],
      passkeys: passkeys.results || [],
    });
  }

  const revokeDevMatch = path.match(/^\/v1\/mesh\/devices\/([A-Za-z0-9_-]+)\/revoke$/);
  if (revokeDevMatch && method === 'POST') {
    const sess = await getActiveSession();
    if (!sess) return fail('Autenticación requerida.', 401, 'UNAUTHENTICATED');
    if (!(await hasRecentStepUp(env.DB, sess.session.id))) {
      return fail('Se requiere reautenticación reciente para revocar dispositivos.', 403, 'STEP_UP_REQUIRED');
    }

    const targetDeviceId = revokeDevMatch[1];
    const now = new Date().toISOString();
    const updated = await env.DB.prepare(
      `UPDATE mesh_device
       SET revokedAt = ?, revokedReason = 'user_revoked'
       WHERE id = ? AND userId = ? AND revokedAt IS NULL
       RETURNING id, displayName`,
    )
      .bind(now, targetDeviceId, sess.user.id)
      .first<{ id: string; displayName: string }>();

    if (!updated) {
      return fail('Dispositivo no encontrado o ya revocado.', 404, 'NOT_FOUND');
    }

    // Atomically terminate:
    // 1. All sessions directly bound to that revoked device (`mesh_device_session.deviceId = targetDeviceId`).
    // 2. Any unclaimed sessions minted by unconsumed challenges approved by `targetDeviceId`.
    // 3. Any unconsumed challenges approved by `targetDeviceId`.
    await env.DB.batch([
      env.DB.prepare(
        `DELETE FROM "session"
         WHERE userId = ? AND id IN (SELECT sessionId FROM mesh_device_session WHERE deviceId = ?)`,
      ).bind(sess.user.id, targetDeviceId),
      env.DB.prepare(
        `DELETE FROM "session"
         WHERE userId = ? AND id IN (
           SELECT issuedDeviceId FROM mesh_auth_challenge
           WHERE userId = ? AND approvedByDeviceId = ? AND status IN ('approving', 'approved') AND issuedDeviceId IS NOT NULL
         )`,
      ).bind(sess.user.id, sess.user.id, targetDeviceId),
      env.DB.prepare(
        `UPDATE mesh_auth_challenge
         SET status = 'denied', issuedSessionToken = NULL, resolvedAt = ?
         WHERE userId = ? AND approvedByDeviceId = ? AND status IN ('pending', 'approving', 'approved')`,
      ).bind(now, sess.user.id, targetDeviceId),
    ]);

    await recordMeshAudit(env.DB, {
      userId: sess.user.id,
      topic: 'device.revoked',
      targetId: targetDeviceId,
      riskLevel: 'high',
      locationHint,
      clientIpRaw: ip,
      metadata: { deviceName: updated.displayName },
    });
    await recordMeshAudit(env.DB, {
      userId: sess.user.id,
      topic: 'security.sessionRevoked',
      targetId: targetDeviceId,
      riskLevel: 'medium',
      locationHint,
      clientIpRaw: ip,
    });

    return json({ status: true, revokedDeviceId: targetDeviceId });
  }

  const revokePkMatch = path.match(/^\/v1\/mesh\/passkeys\/([A-Za-z0-9_-]+)\/revoke$/);
  if (revokePkMatch && method === 'POST') {
    const sess = await getActiveSession();
    if (!sess) return fail('Autenticación requerida.', 401, 'UNAUTHENTICATED');
    if (!(await hasRecentStepUp(env.DB, sess.session.id))) {
      return fail('Se requiere reautenticación reciente para revocar passkeys.', 403, 'STEP_UP_REQUIRED');
    }

    const targetPasskeyId = revokePkMatch[1];
    const now = new Date().toISOString();
    const updatedPk = await env.DB.prepare(
      `UPDATE mesh_passkey
       SET revokedAt = ?
       WHERE id = ? AND userId = ? AND revokedAt IS NULL
       RETURNING id, name`,
    )
      .bind(now, targetPasskeyId, sess.user.id)
      .first<{ id: string; name: string }>();

    if (!updatedPk) {
      return fail('Passkey no encontrada o ya revocada.', 404, 'NOT_FOUND');
    }

    await env.DB.batch([
      env.DB.prepare(
        `DELETE FROM "session"
         WHERE userId = ? AND id != ? AND id IN (
           SELECT sessionId FROM mesh_device_session WHERE authMethod = ?
         )`,
      ).bind(sess.user.id, sess.session.id, `passkey_login:${targetPasskeyId}`),
      env.DB.prepare(
        `DELETE FROM "session"
         WHERE userId = ? AND id IN (
           SELECT issuedDeviceId FROM mesh_auth_challenge
           WHERE userId = ? AND approvedByPasskeyId = ? AND status IN ('approving', 'approved') AND issuedDeviceId IS NOT NULL
         )`,
      ).bind(sess.user.id, sess.user.id, targetPasskeyId),
      env.DB.prepare(
        `UPDATE mesh_auth_challenge
         SET status = 'denied', issuedSessionToken = NULL, resolvedAt = ?
         WHERE userId = ? AND approvedByPasskeyId = ? AND status IN ('pending', 'approving', 'approved')`,
      ).bind(now, sess.user.id, targetPasskeyId),
    ]);

    await recordMeshAudit(env.DB, {
      userId: sess.user.id,
      topic: 'device.revoked',
      targetId: targetPasskeyId,
      riskLevel: 'high',
      locationHint,
      clientIpRaw: ip,
      metadata: { kind: 'passkey', name: updatedPk.name },
    });

    return json({ status: true, revokedPasskeyId: targetPasskeyId });
  }

  const denyChallengeMatch = path.match(/^\/v1\/mesh\/challenges\/([A-Za-z0-9_-]+)\/deny$/);
  if (denyChallengeMatch && method === 'POST') {
    const sess = await getActiveSession();
    if (!sess) return fail('Autenticación requerida.', 401, 'UNAUTHENTICATED');

    const challengeId = denyChallengeMatch[1];
    const now = new Date().toISOString();
    const denied = await env.DB.prepare(
      `UPDATE mesh_auth_challenge
       SET status = 'denied', issuedSessionToken = NULL, resolvedAt = ?
       WHERE id = ? AND userId = ? AND status = 'pending'
       RETURNING id, requestingDeviceLabel, locationHint`,
    )
      .bind(now, challengeId, sess.user.id)
      .first<{ id: string; requestingDeviceLabel: string; locationHint: string }>();

    if (!denied) {
      return fail('La solicitud ya fue resuelta o expiró.', 409, 'CHALLENGE_ALREADY_RESOLVED');
    }

    await recordMeshAudit(env.DB, {
      userId: sess.user.id,
      topic: 'identity.challengeDenied',
      targetId: challengeId,
      riskLevel: 'high',
      locationHint: denied.locationHint || locationHint,
      clientIpRaw: ip,
      metadata: { deniedVia: 'web_portal', deviceLabel: denied.requestingDeviceLabel },
    });

    return json({ status: true, challengeStatus: 'denied' });
  }

  if (path === '/v1/mesh/sessions' && method === 'GET') {
    const sess = await getActiveSession();
    if (!sess) return fail('Autenticación requerida.', 401, 'UNAUTHENTICATED');

    const nowIso = new Date().toISOString();
    const rows = await env.DB.prepare(
      `SELECT
         s.id AS id,
         s.userAgent AS userAgent,
         s.createdAt AS createdAt,
         s.updatedAt AS updatedAt,
         s.expiresAt AS expiresAt,
         mds.authMethod AS authMethod,
         mds.stepUpVerifiedAt AS stepUpVerifiedAt,
         md.id AS deviceId,
         md.displayName AS deviceName,
         md.platform AS devicePlatform
       FROM "session" s
       LEFT JOIN mesh_device_session mds ON mds.sessionId = s.id
       LEFT JOIN mesh_device md ON md.id = mds.deviceId
       WHERE s.userId = ? AND s.expiresAt > ?
       ORDER BY s.updatedAt DESC`,
    )
      .bind(sess.user.id, nowIso)
      .all<{
        id: string;
        userAgent: string | null;
        createdAt: string;
        updatedAt: string;
        expiresAt: string;
        authMethod: string | null;
        stepUpVerifiedAt: string | null;
        deviceId: string | null;
        deviceName: string | null;
        devicePlatform: string | null;
      }>();

    const sessions = (rows.results || []).map((r) => ({
      id: r.id,
      isCurrent: r.id === sess.session.id,
      userAgent: r.userAgent || 'Cliente Moodm / Navegador',
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      expiresAt: r.expiresAt,
      authMethod: r.authMethod || 'password',
      stepUpActive: Boolean(
        r.stepUpVerifiedAt && Date.now() - Date.parse(r.stepUpVerifiedAt) <= STEP_UP_TTL_MS,
      ),
      deviceId: r.deviceId,
      deviceName: r.deviceName,
      devicePlatform: r.devicePlatform,
    }));

    return json({ status: true, sessions });
  }

  const revokeSingleSessMatch = path.match(/^\/v1\/mesh\/sessions\/([A-Za-z0-9_-]+)\/revoke$/);
  if (revokeSingleSessMatch && method === 'POST') {
    const sess = await getActiveSession();
    if (!sess) return fail('Autenticación requerida.', 401, 'UNAUTHENTICATED');
    if (!(await hasRecentStepUp(env.DB, sess.session.id))) {
      return fail('Se requiere reautenticación reciente.', 403, 'STEP_UP_REQUIRED');
    }

    const targetSessionId = revokeSingleSessMatch[1];
    if (targetSessionId === sess.session.id) {
      return fail('Usa "Cerrar sesión" para terminar tu sesión actual.', 400, 'CANNOT_REVOKE_CURRENT');
    }

    const del = await env.DB.prepare('DELETE FROM "session" WHERE id = ? AND userId = ? RETURNING id')
      .bind(targetSessionId, sess.user.id)
      .first<{ id: string }>();

    if (!del) {
      return fail('Sesión no encontrada o ya expirada.', 404, 'NOT_FOUND');
    }

    await recordMeshAudit(env.DB, {
      userId: sess.user.id,
      topic: 'security.sessionRevoked',
      targetId: targetSessionId,
      riskLevel: 'medium',
      locationHint,
      clientIpRaw: ip,
    });

    return json({ status: true, revokedSessionId: targetSessionId });
  }

  if (path === '/v1/mesh/sessions/revoke-others' && method === 'POST') {
    const sess = await getActiveSession();
    if (!sess) return fail('Autenticación requerida.', 401, 'UNAUTHENTICATED');
    if (!(await hasRecentStepUp(env.DB, sess.session.id))) {
      return fail('Se requiere reautenticación reciente.', 403, 'STEP_UP_REQUIRED');
    }

    await env.DB.prepare('DELETE FROM "session" WHERE userId = ? AND id != ?')
      .bind(sess.user.id, sess.session.id)
      .run();

    await recordMeshAudit(env.DB, {
      userId: sess.user.id,
      topic: 'security.sessionRevoked',
      targetId: 'all_other_sessions',
      riskLevel: 'high',
      locationHint,
      clientIpRaw: ip,
    });

    return json({ status: true });
  }

  /* ── 8. 100-Bit Single-Use Recovery Codes (`MESH-XXXX-XXXX-XXXX-XXXX-XXXX`) ── */
  if (path === '/v1/mesh/recovery/codes/status' && method === 'GET') {
    const sess = await getActiveSession();
    if (!sess) return fail('Autenticación requerida.', 401, 'UNAUTHENTICATED');

    const rows = await env.DB.prepare(
      `SELECT id, batchId, codeHint, usedAt, createdAt
       FROM mesh_recovery_code
       WHERE userId = ?
       ORDER BY createdAt DESC, id ASC`,
    )
      .bind(sess.user.id)
      .all<{
        id: string;
        batchId: string;
        codeHint: string;
        usedAt: string | null;
        createdAt: string;
      }>();

    const codes = rows.results || [];
    const unused = codes.filter((c) => !c.usedAt).length;
    return json({
      status: true,
      total: codes.length,
      unused,
      used: codes.length - unused,
      lastGeneratedAt: codes[0]?.createdAt || null,
      codes: codes.map((c) => ({
        id: c.id,
        batchId: c.batchId,
        hint: c.codeHint,
        usedAt: c.usedAt,
        createdAt: c.createdAt,
      })),
    });
  }

  if (path === '/v1/mesh/recovery/codes/generate' && method === 'POST') {
    const sess = await getActiveSession();
    if (!sess) return fail('Autenticación requerida.', 401, 'UNAUTHENTICATED');
    if (!(await hasRecentStepUp(env.DB, sess.session.id))) {
      return fail(
        'Se requiere reautenticación reforzada para regenerar códigos de recuperación.',
        403,
        'STEP_UP_REQUIRED',
      );
    }

    const rl = await checkRateLimit(env.DB, `mesh-rc-gen:${sess.user.id}`, 4, 15 * 60_000);
    if (!rl.allowed) return fail('Demasiadas regeneraciones recientes.', 429, 'RATE_LIMITED');

    const codes = await issueRecoveryCodesBatchIfEmpty(
      env.DB,
      env.BETTER_AUTH_SECRET,
      sess.user.id,
      true,
    );

    await recordMeshAudit(env.DB, {
      userId: sess.user.id,
      topic: 'account.recoveryStarted',
      targetId: 'recovery_codes_regenerated',
      riskLevel: 'high',
      locationHint,
      clientIpRaw: ip,
      metadata: { batchSize: RECOVERY_BATCH_SIZE, entropyBitsPerCode: 100 },
    });

    return json({
      status: true,
      entropyBitsPerCode: 100,
      recoveryCodes: codes,
    });
  }

  if (path === '/v1/mesh/recovery/redeem' && method === 'POST') {
    let body: {
      email?: unknown;
      recoveryCode?: unknown;
      newPassword?: unknown;
      preservePasskeys?: unknown;
    };
    try {
      body = await request.json();
    } catch {
      return fail('JSON inválido.', 400);
    }

    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const rawCode = typeof body.recoveryCode === 'string' ? body.recoveryCode : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
    const preservePasskeys = body.preservePasskeys === true;

    if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
      return fail('Introduce un correo válido.', 400);
    }
    const canonicalCode = normalizeMeshRecoveryCode(rawCode);
    if (!canonicalCode) {
      return fail('Formato de código de recuperación MESH inválido.', 400, 'INVALID_RECOVERY_FORMAT');
    }
    const pwErr = validatePasswordStrength(newPassword, { email });
    if (pwErr) return fail(pwErr, 400, 'WEAK_PASSWORD');

    const emailHash = await sha256Hex(email);
    const [ipRl, acctRl] = await Promise.all([
      checkRateLimit(env.DB, `mesh-redeem:ip:${ip}`, 8, 15 * 60_000),
      checkRateLimit(env.DB, `mesh-redeem:acct:${emailHash}`, 5, 15 * 60_000),
    ]);
    if (!ipRl.allowed || !acctRl.allowed) {
      return fail('Demasiados intentos de recuperación. Espera unos minutos.', 429, 'RATE_LIMITED');
    }

    const uniformFailure = fail('No se pudo verificar el código de recuperación.', 401, 'RECOVERY_DENIED');

    const user = await env.DB.prepare('SELECT id FROM "user" WHERE lower(email) = ?')
      .bind(email)
      .first<{ id: string }>();
    if (!user) return uniformFailure;

    const candidates = await env.DB.prepare(
      'SELECT id, saltHex, codeHash FROM mesh_recovery_code WHERE userId = ? AND usedAt IS NULL',
    )
      .bind(user.id)
      .all<{ id: string; saltHex: string; codeHash: string }>();

    let matchedId: string | null = null;
    for (const row of candidates.results || []) {
      const ok = await verifyMeshRecoveryCodeHash(
        env.BETTER_AUTH_SECRET,
        user.id,
        row.saltHex,
        row.codeHash,
        canonicalCode,
      );
      if (ok && !matchedId) {
        matchedId = row.id;
      }
    }

    if (!matchedId) {
      await recordMeshAudit(env.DB, {
        userId: user.id,
        topic: 'security.suspiciousActivityDetected',
        riskLevel: 'high',
        locationHint,
        clientIpRaw: ip,
        metadata: { reason: 'failed_mesh_recovery_code' },
      });
      return uniformFailure;
    }

    const now = new Date().toISOString();
    const ipHash = (await sha256Hex(`mesh-ip:${ip}`)).slice(0, 24);
    // Single-use atomic claim: strictly ONE concurrent caller can consume `matchedId`!
    const consumed = await env.DB.prepare(
      `UPDATE mesh_recovery_code
       SET usedAt = ?, usedIpHash = ?
       WHERE id = ? AND usedAt IS NULL
       RETURNING id`,
    )
      .bind(now, ipHash, matchedId)
      .first();

    if (!consumed) return uniformFailure;

    // Reset password using Better Auth's native verification + scrypt hasher!
    const tempToken = `mrec_${randomHexId(16)}`;
    const expires = new Date(Date.now() + 5 * 60_000).toISOString();
    await env.DB.prepare(
      'INSERT INTO verification(id, identifier, value, expiresAt, createdAt, updatedAt) VALUES(?,?,?,?,?,?)',
    )
      .bind(`rst_${randomHexId(12)}`, `reset-password:${tempToken}`, user.id, expires, now, now)
      .run();

    try {
      const resetRes = await auth.api.resetPassword({ body: { token: tempToken, newPassword } });
      if (!resetRes?.status) {
        await env.DB.prepare('DELETE FROM verification WHERE identifier = ?')
          .bind(`reset-password:${tempToken}`)
          .run();
        return fail('No se pudo actualizar la contraseña.', 400);
      }
    } catch {
      await env.DB.prepare('DELETE FROM verification WHERE identifier = ?')
        .bind(`reset-password:${tempToken}`)
        .run();
      return fail('No se pudo actualizar la contraseña.', 400);
    }

    // Emergency recovery cleanup (prevents stolen-device reuse AND prevents 2FA lockout deadlock!):
    // 1. Revoke all active sessions.
    // 2. Revoke lost `mesh_device`s (and `mesh_passkey`s unless `preservePasskeys === true`).
    // 3. Cancel all pending/unclaimed challenges & enrollment tickets.
    const cleanupStmts = [
      env.DB.prepare('DELETE FROM "session" WHERE userId = ?').bind(user.id),
      env.DB.prepare(
        "UPDATE mesh_device SET revokedAt = ?, revokedReason = 'account_recovery' WHERE userId = ? AND revokedAt IS NULL",
      ).bind(now, user.id),
      ...(preservePasskeys
        ? []
        : [
            env.DB.prepare(
              'UPDATE mesh_passkey SET revokedAt = ? WHERE userId = ? AND revokedAt IS NULL',
            ).bind(now, user.id),
          ]),
      env.DB.prepare(
        "UPDATE mesh_auth_challenge SET status = 'denied', issuedSessionToken = NULL, resolvedAt = ? WHERE userId = ? AND status IN ('pending', 'approving', 'approved')",
      ).bind(now, user.id),
      env.DB.prepare(
        "UPDATE mesh_enrollment_ticket SET status = 'cancelled' WHERE userId = ? AND status IN ('pending_scan', 'awaiting_confirm')",
      ).bind(user.id),
    ];
    await env.DB.batch(cleanupStmts);

    const [remDev, remPk, remCodes] = await Promise.all([
      env.DB.prepare('SELECT COUNT(*) as cnt FROM mesh_device WHERE userId = ? AND revokedAt IS NULL')
        .bind(user.id)
        .first<{ cnt: number }>(),
      env.DB.prepare('SELECT COUNT(*) as cnt FROM mesh_passkey WHERE userId = ? AND revokedAt IS NULL')
        .bind(user.id)
        .first<{ cnt: number }>(),
      env.DB.prepare('SELECT COUNT(*) as cnt FROM mesh_recovery_code WHERE userId = ? AND usedAt IS NULL')
        .bind(user.id)
        .first<{ cnt: number }>(),
    ]);
    const survivingAuthCount = Number(remDev?.cnt || 0) + Number(remPk?.cnt || 0);
    const keepProtectionEnabled = survivingAuthCount > 0 ? 1 : 0;

    // Unlock `blockNewEnrollments = 0` so the recovered owner can immediately enroll a replacement authenticator,
    // and transition `protectionEnabled` to `0` if zero authenticators remain (avoiding impossible login deadlock).
    await env.DB.prepare(
      `INSERT INTO mesh_security_policy
        (userId, protectionEnabled, blockNewEnrollments, requireStepUpForSensitiveOps, requireNumberMatch, createdAt, updatedAt)
       VALUES (?, ?, 0, 1, 1, ?, ?)
       ON CONFLICT(userId) DO UPDATE SET
         protectionEnabled = ?,
         blockNewEnrollments = 0,
         updatedAt = ?`,
    )
      .bind(user.id, keepProtectionEnabled, now, now, keepProtectionEnabled, now)
      .run();

    // Issue a step-up-verified recovery bootstrap session so the owner can immediately re-enroll & regenerate codes!
    const recoverySession = await createBoundMeshSession(
      env.DB,
      env.BETTER_AUTH_SECRET,
      user.id,
      ip,
      request.headers.get('user-agent') || 'MESH Account Recovery',
      null,
      'mesh_recovery_redeem',
      true,
    );

    await recordMeshAudit(env.DB, {
      userId: user.id,
      topic: 'account.recoveryCompleted',
      targetId: matchedId,
      riskLevel: 'critical',
      locationHint,
      clientIpRaw: ip,
      metadata: {
        method: 'mesh_recovery_code_100bit',
        remainingRecoveryCodes: Number(remCodes?.cnt || 0),
        survivingAuthenticators: survivingAuthCount,
      },
    });
    await recordMeshAudit(env.DB, {
      userId: user.id,
      topic: 'account.passwordChanged',
      riskLevel: 'high',
      locationHint,
      clientIpRaw: ip,
    });

    return json({
      status: true,
      token: recoverySession.signedToken,
      remainingRecoveryCodes: Number(remCodes?.cnt || 0),
      protectionEnabled: keepProtectionEnabled === 1,
      message: 'Acceso recuperado, dispositivos comprometidos revocados y sesiones anteriores cerradas.',
    });
  }

  /* ── 9. Security Policy (`blockNewEnrollments` Panic Lock) & Audit Log ── */
  if (path === '/v1/mesh/policy' && method === 'PUT') {
    const sess = await getActiveSession();
    if (!sess) return fail('Autenticación requerida.', 401, 'UNAUTHENTICATED');
    if (!(await hasRecentStepUp(env.DB, sess.session.id))) {
      return fail('Se requiere reautenticación reciente para cambiar políticas.', 403, 'STEP_UP_REQUIRED');
    }

    let body: {
      blockNewEnrollments?: boolean;
      requireStepUpForSensitiveOps?: boolean;
      requireNumberMatch?: boolean;
    };
    try {
      body = await request.json();
    } catch {
      return fail('JSON inválido.', 400);
    }

    const current = await getOrDefaultPolicy(env.DB, sess.user.id);
    const nextBlock =
      typeof body.blockNewEnrollments === 'boolean'
        ? body.blockNewEnrollments
        : current.blockNewEnrollments;
    const nextStepUp =
      typeof body.requireStepUpForSensitiveOps === 'boolean'
        ? body.requireStepUpForSensitiveOps
        : current.requireStepUpForSensitiveOps;
    // Number matching cannot be disabled while protection is active (anti-push-fatigue baseline).
    const nextMatch = current.protectionEnabled
      ? true
      : typeof body.requireNumberMatch === 'boolean'
        ? body.requireNumberMatch
        : current.requireNumberMatch;
    const now = new Date().toISOString();

    await env.DB.prepare(
      `INSERT INTO mesh_security_policy
        (userId, protectionEnabled, blockNewEnrollments, requireStepUpForSensitiveOps, requireNumberMatch, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(userId) DO UPDATE SET
         blockNewEnrollments = ?,
         requireStepUpForSensitiveOps = ?,
         requireNumberMatch = ?,
         updatedAt = ?`,
    )
      .bind(
        sess.user.id,
        current.protectionEnabled ? 1 : 0,
        nextBlock ? 1 : 0,
        nextStepUp ? 1 : 0,
        nextMatch ? 1 : 0,
        current.createdAt,
        now,
        nextBlock ? 1 : 0,
        nextStepUp ? 1 : 0,
        nextMatch ? 1 : 0,
        now,
      )
      .run();

    const updated = await getOrDefaultPolicy(env.DB, sess.user.id);
    return json({ status: true, policy: updated });
  }

  if (path === '/v1/mesh/audit' && method === 'GET') {
    const sess = await getActiveSession();
    if (!sess) return fail('Autenticación requerida.', 401, 'UNAUTHENTICATED');

    const rows = await env.DB.prepare(
      `SELECT id, topic, actorDeviceId, targetId, riskLevel, locationHint, metadataJson, createdAt
       FROM mesh_audit_log WHERE userId = ? ORDER BY createdAt DESC LIMIT 50`,
    )
      .bind(sess.user.id)
      .all();

    return json({ status: true, events: rows.results || [] });
  }

  return fail('Ruta MESH Identity no encontrada.', 404, 'NOT_FOUND');
}

/**
 * Race-free challenge resolution engine:
 * - Concurrent `approve` + `deny` (or double `approve` / double `deny`) has strictly ONE authoritative winner
 *   enforced via atomic SQLite CAS (`WHERE id = ? AND status = 'pending' ... RETURNING id`).
 * - Approver revocation is verified atomically INSIDE the SQL `WHERE` clause so a device/passkey revoked
 *   in the same millisecond can NEVER win a challenge transition.
 * - No `"session"` row is ever created by a losing concurrent request (`'pending'` -> `'approving'` -> `'approved'`).
 */
async function finalizeChallengeApproval(params: {
  env: MeshEnvironment;
  challengeId: string;
  userId: string;
  matchCode: string;
  decision: 'approve' | 'deny';
  approvedByDeviceId: string | null;
  approvedByPasskeyId: string | null;
  ip: string;
  locationHint: string;
  userAgent: string;
}): Promise<Response> {
  const now = new Date().toISOString();

  if (params.decision === 'deny') {
    const deniedRow = await params.env.DB.prepare(
      `UPDATE mesh_auth_challenge
       SET status = 'denied',
           approvedByDeviceId = ?,
           approvedByPasskeyId = ?,
           resolvedAt = ?
       WHERE id = ? AND userId = ? AND status = 'pending' AND expiresAt > ?
         AND (? IS NULL OR EXISTS (SELECT 1 FROM mesh_device WHERE id = ? AND userId = ? AND revokedAt IS NULL))
         AND (? IS NULL OR EXISTS (SELECT 1 FROM mesh_passkey WHERE id = ? AND userId = ? AND revokedAt IS NULL))
       RETURNING id`,
    )
      .bind(
        params.approvedByDeviceId,
        params.approvedByPasskeyId,
        now,
        params.challengeId,
        params.userId,
        now,
        params.approvedByDeviceId,
        params.approvedByDeviceId,
        params.userId,
        params.approvedByPasskeyId,
        params.approvedByPasskeyId,
        params.userId,
      )
      .first<{ id: string }>();

    if (!deniedRow) {
      return fail('La solicitud ya fue resuelta, expiró o el autenticador fue revocado.', 409, 'ALREADY_RESOLVED');
    }

    await recordMeshAudit(params.env.DB, {
      userId: params.userId,
      topic: 'identity.challengeDenied',
      actorDeviceId: params.approvedByDeviceId,
      targetId: params.challengeId,
      riskLevel: 'high',
      locationHint: params.locationHint,
      clientIpRaw: params.ip,
    });
    return json({ status: true, challengeStatus: 'denied' });
  }

  // Read `matchCodeHash` only; all state mutations below use atomic CAS on `status = 'pending'`!
  const ch = await params.env.DB.prepare(
    'SELECT id, userId, status, matchCodeHash, attempts, maxAttempts, expiresAt FROM mesh_auth_challenge WHERE id = ? AND userId = ?',
  )
    .bind(params.challengeId, params.userId)
    .first<{
      id: string;
      userId: string;
      status: string;
      matchCodeHash: string;
      attempts: number;
      maxAttempts: number;
      expiresAt: string;
    }>();

  if (!ch || ch.status !== 'pending' || Date.parse(ch.expiresAt) <= Date.now()) {
    return fail('La solicitud ya no está pendiente o expiró.', 409, 'ALREADY_RESOLVED');
  }

  if (ch.attempts >= ch.maxAttempts) {
    await params.env.DB.prepare(
      "UPDATE mesh_auth_challenge SET status = 'denied', resolvedAt = ? WHERE id = ? AND status = 'pending'",
    )
      .bind(now, ch.id)
      .run();
    return fail('Se agotaron los intentos para esta solicitud.', 429, 'MAX_ATTEMPTS');
  }

  const codeMatches = await verifyDomainScopedValue(
    params.env.BETTER_AUTH_SECRET,
    `mesh-match:${ch.id}`,
    params.matchCode,
    ch.matchCodeHash,
  );

  if (!codeMatches) {
    // Atomic increment + conditional auto-deny ONLY while `status = 'pending'`.
    const wrongRow = await params.env.DB.prepare(
      `UPDATE mesh_auth_challenge
       SET attempts = attempts + 1,
           status = CASE WHEN attempts + 1 >= maxAttempts THEN 'denied' ELSE 'pending' END,
           resolvedAt = CASE WHEN attempts + 1 >= maxAttempts THEN ? ELSE resolvedAt END
       WHERE id = ? AND userId = ? AND status = 'pending' AND attempts < maxAttempts AND expiresAt > ?
       RETURNING attempts, maxAttempts, status`,
    )
      .bind(now, ch.id, params.userId, now)
      .first<{ attempts: number; maxAttempts: number; status: string }>();

    if (!wrongRow) {
      return fail('La solicitud ya fue resuelta o bloqueada.', 409, 'ALREADY_RESOLVED');
    }

    await recordMeshAudit(params.env.DB, {
      userId: ch.userId,
      topic: 'security.suspiciousActivityDetected',
      actorDeviceId: params.approvedByDeviceId,
      targetId: ch.id,
      riskLevel: wrongRow.status === 'denied' ? 'critical' : 'medium',
      locationHint: params.locationHint,
      clientIpRaw: params.ip,
      metadata: { reason: 'wrong_match_code', attempts: wrongRow.attempts },
    });

    return fail(
      wrongRow.status === 'denied'
        ? 'Código incorrecto: la solicitud fue bloqueada automáticamente por seguridad.'
        : 'El código de coincidencia de 6 dígitos no coincide.',
      401,
      'INVALID_MATCH_CODE',
    );
  }

  // Phase A: Exclusive atomic transition `'pending'` -> `'approving'` (verifying approver is STILL unrevoked!).
  const claimed = await params.env.DB.prepare(
    `UPDATE mesh_auth_challenge
     SET status = 'approving',
         approvedByDeviceId = ?,
         approvedByPasskeyId = ?,
         resolvedAt = ?
     WHERE id = ? AND userId = ? AND status = 'pending' AND attempts < maxAttempts AND expiresAt > ?
       AND (? IS NULL OR EXISTS (SELECT 1 FROM mesh_device WHERE id = ? AND userId = ? AND revokedAt IS NULL))
       AND (? IS NULL OR EXISTS (SELECT 1 FROM mesh_passkey WHERE id = ? AND userId = ? AND revokedAt IS NULL))
     RETURNING id`,
  )
    .bind(
      params.approvedByDeviceId,
      params.approvedByPasskeyId,
      now,
      ch.id,
      params.userId,
      now,
      params.approvedByDeviceId,
      params.approvedByDeviceId,
      params.userId,
      params.approvedByPasskeyId,
      params.approvedByPasskeyId,
      params.userId,
    )
    .first<{ id: string }>();

  if (!claimed) {
    return fail('La solicitud ya fue resuelta, expiró o el autenticador fue revocado.', 409, 'ALREADY_RESOLVED');
  }

  // Phase B: Only the single winning caller creates the session, then commits `'approving'` -> `'approved'`.
  const authMethod = params.approvedByPasskeyId
    ? `mesh_passkey_approved:${params.approvedByPasskeyId}`
    : `mesh_device_approved:${params.approvedByDeviceId}`;

  const issued = await createBoundMeshSession(
    params.env.DB,
    params.env.BETTER_AUTH_SECRET,
    ch.userId,
    params.ip,
    params.userAgent,
    null,
    authMethod,
    true,
  );

  const finalized = await params.env.DB.prepare(
    `UPDATE mesh_auth_challenge
     SET status = 'approved',
         issuedSessionToken = ?,
         issuedDeviceId = ?
     WHERE id = ? AND status = 'approving'
       AND (? IS NULL OR EXISTS (SELECT 1 FROM mesh_device WHERE id = ? AND userId = ? AND revokedAt IS NULL))
       AND (? IS NULL OR EXISTS (SELECT 1 FROM mesh_passkey WHERE id = ? AND userId = ? AND revokedAt IS NULL))
     RETURNING id`,
  )
    .bind(
      issued.signedToken,
      issued.sessionId,
      ch.id,
      params.approvedByDeviceId,
      params.approvedByDeviceId,
      params.userId,
      params.approvedByPasskeyId,
      params.approvedByPasskeyId,
      params.userId,
    )
    .first<{ id: string }>();

  if (!finalized) {
    await params.env.DB.batch([
      params.env.DB.prepare('DELETE FROM "session" WHERE id = ?').bind(issued.sessionId),
      params.env.DB.prepare("UPDATE mesh_auth_challenge SET status = 'denied', issuedSessionToken = NULL WHERE id = ?").bind(ch.id),
    ]);
    return fail('El autenticador fue revocado durante la aprobación.', 401, 'INVALID_DEVICE');
  }

  await recordMeshAudit(params.env.DB, {
    userId: ch.userId,
    topic: 'identity.challengeApproved',
    actorDeviceId: params.approvedByDeviceId,
    targetId: ch.id,
    riskLevel: 'medium',
    locationHint: params.locationHint,
    clientIpRaw: params.ip,
    metadata: {
      approvedVia: params.approvedByPasskeyId ? 'passkey' : 'device_key',
    },
  });

  return json({ status: true, challengeStatus: 'approved' });
}
