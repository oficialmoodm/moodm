import { createAuth } from './auth.ts';
import { social } from './social.ts';
import { handleRecovery } from './recovery.ts';
import { handleMeta } from './meta.ts';
import { handleGeneratedLyrics } from './generatedLyrics.ts';
import { recordMeshAudit } from './mesh/audit.ts';
import {
  createLoginApprovalChallenge,
  deriveLocationHint,
  getOrDefaultPolicy,
  handleMeshIdentity,
  handleWellKnownMeshAssociation,
  hasRecentStepUp,
  isMeshFeatureEnabled,
  isMeshProtectionActiveForUser,
  purgeAndRejectIfRevokedDeviceSession,
  verifyTrustedDeviceSignInHeaders,
  verifyUserPasswordWithoutSession,
} from './mesh/index.ts';
import type { MeshEnvironment, MeshPlatform } from './mesh/types.ts';
import {
  SECURITY_RESPONSE_HEADERS,
  checkRateLimit,
  clientIp,
  getAllowedOrigins,
  sha256Hex,
  validatePasswordStrength,
} from './security-helpers.ts';

type Env = MeshEnvironment;

const SENSITIVE_BETTER_AUTH_PATHS = new Set([
  '/api/auth/change-password',
  '/api/auth/change-email',
  '/api/auth/delete-user',
  '/api/auth/delete-user/callback',
  '/api/auth/link-social',
  '/api/auth/unlink-account',
]);

function extractEmittedRawSessionToken(response: Response, jsonBody: { token?: unknown } | null): string | null {
  if (typeof jsonBody?.token === 'string' && jsonBody.token.trim()) {
    const raw = decodeURIComponent(jsonBody.token.trim()).split('.')[0]?.trim();
    if (raw) return raw;
  }
  const authHeader = response.headers.get('set-auth-token');
  if (authHeader) {
    const raw = decodeURIComponent(authHeader.trim()).split('.')[0]?.trim();
    if (raw) return raw;
  }
  const setCookie = response.headers.get('set-cookie') || '';
  const match = setCookie.match(/(?:^|;\s*|,\s*)(?:__Secure-)?better-auth\.session_token=([^;,\s]+)/i);
  if (match?.[1]) {
    const raw = decodeURIComponent(match[1]).split('.')[0]?.trim();
    if (raw) return raw;
  }
  return null;
}

async function isAccountFailLocked(
  db: D1Database,
  emailHash: string,
  maxFailures: number,
  windowMs: number,
): Promise<{ locked: boolean; retryAfterSec: number }> {
  const row = await db
    .prepare('SELECT count, lastRequest FROM rateLimit WHERE key = ?')
    .bind(`signin:fail:acct:${emailHash}`)
    .first<{ count: number; lastRequest: number }>();
  if (!row) return { locked: false, retryAfterSec: 0 };
  const elapsed = Date.now() - Number(row.lastRequest || 0);
  if (elapsed >= windowMs) return { locked: false, retryAfterSec: 0 };
  if (Number(row.count || 0) >= maxFailures) {
    return {
      locked: true,
      retryAfterSec: Math.max(1, Math.ceil((windowMs - elapsed) / 1000)),
    };
  }
  return { locked: false, retryAfterSec: 0 };
}

function resolveRequestingPlatform(request: Request): MeshPlatform {
  const rawPlat = (request.headers.get('X-Mesh-Client-Platform') || 'windows').toLowerCase();
  if (
    rawPlat === 'ios' ||
    rawPlat === 'android' ||
    rawPlat === 'macos' ||
    rawPlat === 'linux' ||
    rawPlat === 'web'
  ) {
    return rawPlat;
  }
  return 'windows';
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');
    const allowed = new Set(getAllowedOrigins(env.AUTH_URL, env.WEB_URL, env.CORS_ALLOWED_ORIGINS));
    if (origin && !allowed.has(origin)) {
      return Response.json(
        { message: 'Origen no permitido.' },
        { status: 403, headers: SECURITY_RESPONSE_HEADERS },
      );
    }
    const cors: Record<string, string> = {
      ...SECURITY_RESPONSE_HEADERS,
      'Access-Control-Allow-Headers':
        'Content-Type,Authorization,X-Requested-With,X-Mesh-Device-Id,X-Mesh-Device-Timestamp,X-Mesh-Device-Signature,X-Mesh-Device-Nonce,X-Mesh-Account-Email,X-Mesh-Client-Platform,X-Mesh-Device-Label',
      'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
      'Access-Control-Expose-Headers': 'set-auth-token',
      Vary: 'Origin',
      'Cache-Control': 'no-store',
    };
    if (origin) {
      cors['Access-Control-Allow-Origin'] = origin;
    }

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    if (url.pathname === '/health') {
      return Response.json({ ok: true }, { headers: cors });
    }

    const wellKnown = handleWellKnownMeshAssociation(request, env, cors);
    if (wellKnown) return wellKnown;

    if (!env.BETTER_AUTH_SECRET) {
      return Response.json(
        { message: 'El servicio de cuentas está pendiente de configuración.' },
        { status: 503, headers: cors },
      );
    }

    const reqHeaders = new Headers(request.headers);
    const fallbackOrigin = url.hostname.includes('workers.dev') ? url.origin : env.AUTH_URL;
    if (!reqHeaders.get('Origin')) {
      reqHeaders.set('Origin', fallbackOrigin);
    }
    const safeRequest = new Request(request, { headers: reqHeaders });

    // Worker-wide defense-in-depth: immediately purge & reject any session bound to a revoked device or passkey!
    if (await purgeAndRejectIfRevokedDeviceSession(safeRequest, env)) {
      return Response.json(
        {
          status: false,
          code: 'DEVICE_REVOKED',
          message: 'La sesión pertenece a un dispositivo o credencial revocada.',
        },
        { status: 401, headers: cors },
      );
    }

    if (url.pathname.startsWith('/v1/mesh/')) {
      try {
        const response = await handleMeshIdentity(safeRequest, env);
        const headers = new Headers(response.headers);
        Object.entries(cors).forEach(([k, v]) => headers.set(k, v));
        return new Response(response.body, { status: response.status, headers });
      } catch {
        return Response.json(
          { status: false, code: 'MESH_INTERNAL_ERROR', message: 'No se pudo procesar la operación de seguridad MESH.' },
          { status: 500, headers: cors },
        );
      }
    }

    if (url.pathname === '/v1/lyrics/generated') {
      return handleGeneratedLyrics(safeRequest, env, cors);
    }

    if (url.pathname.startsWith('/v1/meta/')) {
      try {
        const response = await handleMeta(safeRequest, env);
        const headers = new Headers(response.headers);
        Object.entries(cors).forEach(([k, v]) => headers.set(k, v));
        return new Response(response.body, { status: response.status, headers });
      } catch {
        return Response.json(
          { message: 'No se pudieron consultar los metadatos.', track: null },
          { status: 500, headers: cors },
        );
      }
    }

    if (url.pathname.startsWith('/v1/auth/')) {
      try {
        const response = await handleRecovery(safeRequest, env);
        const headers = new Headers(response.headers);
        Object.entries(cors).forEach(([k, v]) => headers.set(k, v));
        return new Response(response.body, { status: response.status, headers });
      } catch {
        return Response.json(
          { message: 'No se pudo procesar la solicitud de recuperación.', status: false },
          { status: 500, headers: cors },
        );
      }
    }

    if (
      url.pathname.startsWith('/v1/social/') ||
      url.pathname.startsWith('/v1/releases/') ||
      url.pathname === '/v1/official/posts'
    ) {
      try {
        const response = await social(safeRequest, env);
        const headers = new Headers(response.headers);
        Object.entries(cors).forEach(([k, v]) => headers.set(k, v));
        return new Response(response.body, { status: response.status, headers });
      } catch {
        return Response.json(
          { message: 'No se pudo completar la solicitud social.' },
          { status: 500, headers: cors },
        );
      }
    }

    // Intercept ALL Better Auth password-reset aliases (`request-password-reset`, `forget-password`, `reset-password`, `reset-password/:token`)
    // so NO built-in reset endpoint can ever bypass `handleRecovery` (`MESH_RECOVERY_REQUIRED`).
    const normalizedAuthPath = url.pathname.replace(/\/+$/, '');
    if (
      normalizedAuthPath === '/api/auth/request-password-reset' ||
      normalizedAuthPath === '/api/auth/forget-password' ||
      normalizedAuthPath === '/api/auth/reset-password' ||
      normalizedAuthPath.startsWith('/api/auth/reset-password/')
    ) {
      if (normalizedAuthPath.startsWith('/api/auth/reset-password/')) {
        return Response.json(
          {
            status: false,
            code: 'DIRECT_TOKEN_RESET_DISABLED',
            message: 'Utiliza el flujo oficial de recuperación verificada de Moodm.',
          },
          { status: 403, headers: cors },
        );
      }
      try {
        const targetPath =
          normalizedAuthPath === '/api/auth/reset-password'
            ? '/v1/auth/reset-password'
            : '/v1/auth/request-reset';
        const redirected = new Request(new URL(targetPath, request.url).href, safeRequest);
        const response = await handleRecovery(redirected, env);
        const headers = new Headers(response.headers);
        Object.entries(cors).forEach(([k, v]) => headers.set(k, v));
        return new Response(response.body, { status: response.status, headers });
      } catch {
        return Response.json(
          { message: 'No se pudo procesar la solicitud de recuperación.', status: false },
          { status: 500, headers: cors },
        );
      }
    }

    if (!url.pathname.startsWith('/api/auth/')) {
      return Response.json({ message: 'No encontrado.' }, { status: 404, headers: cors });
    }

    const effectiveBaseUrl = (url.hostname.includes('workers.dev') ? url.origin : (env.AUTH_URL || url.origin)).replace(/\/+$/, '');
    const authInst = createAuth(env.DB, env.BETTER_AUTH_SECRET, effectiveBaseUrl, env);
    const ip = clientIp(safeRequest);
    let parsedSignInEmail = '';
    let parsedSignInEmailHash = '';
    let parsedSignInPassword = '';

    // Enforce MESH Step-Up Reauthentication on sensitive Better Auth account mutations!
    if (isMeshFeatureEnabled(env) && SENSITIVE_BETTER_AUTH_PATHS.has(normalizedAuthPath)) {
      const sess = await authInst.api.getSession({ headers: safeRequest.headers });
      if (sess?.user && sess?.session && (await isMeshProtectionActiveForUser(env, sess.user.id))) {
        const policy = await getOrDefaultPolicy(env.DB, sess.user.id);
        if (policy.requireStepUpForSensitiveOps && !(await hasRecentStepUp(env.DB, sess.session.id))) {
          return Response.json(
            {
              status: false,
              code: 'STEP_UP_REQUIRED',
              message: 'Se requiere reautenticación reciente en MESH para realizar esta operación sensible.',
            },
            { status: 403, headers: cors },
          );
        }
      }
    }

    // Strict brute-force, IP-independent botnet lockout, and password policy enforcement before Better Auth handler.
    if (request.method === 'POST') {
      if (normalizedAuthPath === '/api/auth/sign-in/email') {
        const ipRl = await checkRateLimit(env.DB, `signin:ip:${ip}`, 20, 15 * 60_000);
        if (!ipRl.allowed) {
          return Response.json(
            { message: 'Demasiados intentos de inicio de sesión. Espera unos minutos.' },
            { status: 429, headers: { ...cors, 'Retry-After': String(ipRl.retryAfterSec) } },
          );
        }
        try {
          const cloned = (await safeRequest.clone().json()) as { email?: unknown; password?: unknown };
          parsedSignInEmail = typeof cloned?.email === 'string' ? cloned.email.trim().toLowerCase() : '';
          parsedSignInPassword = typeof cloned?.password === 'string' ? cloned.password : '';
          if (parsedSignInEmail) {
            parsedSignInEmailHash = await sha256Hex(parsedSignInEmail);
            const targetRl = await checkRateLimit(
              env.DB,
              `signin:acct:${parsedSignInEmailHash}:${ip}`,
              8,
              15 * 60_000,
            );
            if (!targetRl.allowed) {
              return Response.json(
                { message: 'Demasiados intentos para esta cuenta. Espera unos minutos.' },
                { status: 429, headers: { ...cors, 'Retry-After': String(targetRl.retryAfterSec) } },
              );
            }
            // Global IP-independent failed-login lockout blocks distributed botnet IP rotation!
            const globalLock = await isAccountFailLocked(env.DB, parsedSignInEmailHash, 12, 15 * 60_000);
            if (globalLock.locked) {
              return Response.json(
                {
                  message: 'Cuenta protegida temporalmente tras demasiados intentos fallidos. Espera unos minutos o inicia sesión con passkey.',
                  code: 'ACCOUNT_TEMP_LOCKED',
                },
                { status: 429, headers: { ...cors, 'Retry-After': String(globalLock.retryAfterSec) } },
              );
            }
          }
        } catch {
          // Malformed JSON is rejected downstream.
        }

        // Pre-execution MESH gate (Requirement #8): verify password directly WITHOUT calling `authInst.handler`
        // so ZERO premature `"session"` rows are ever inserted in D1 before MESH approval completes!
        if (isMeshFeatureEnabled(env) && parsedSignInEmail) {
          const targetUser = await env.DB.prepare(
            'SELECT id, email FROM "user" WHERE lower(email) = ?',
          )
            .bind(parsedSignInEmail)
            .first<{ id: string; email: string }>();

          if (targetUser && (await isMeshProtectionActiveForUser(env, targetUser.id))) {
            const passwordOk = parsedSignInPassword
              ? await verifyUserPasswordWithoutSession(authInst, env.DB, targetUser.id, parsedSignInPassword)
              : false;

            if (!passwordOk) {
              if (parsedSignInEmailHash) {
                await checkRateLimit(env.DB, `signin:fail:acct:${parsedSignInEmailHash}`, 12, 15 * 60_000);
              }
              return Response.json(
                { code: 'INVALID_EMAIL_OR_PASSWORD', message: 'Invalid email or password' },
                { status: 401, headers: cors },
              );
            }

            const trustedDeviceId = await verifyTrustedDeviceSignInHeaders(
              request,
              env,
              targetUser.id,
              targetUser.email.toLowerCase(),
            );

            if (!trustedDeviceId) {
              const platform = resolveRequestingPlatform(request);
              const deviceLabel =
                request.headers.get('X-Mesh-Device-Label')?.trim() || 'Nuevo equipo detectado';
              const locationHint = deriveLocationHint(request);

              const challenge = await createLoginApprovalChallenge({
                env,
                userId: targetUser.id,
                requestingPlatform: platform,
                requestingDeviceLabel: deviceLabel,
                ip,
                locationHint,
                kind: 'login_approval',
              });

              return Response.json(
                {
                  status: 'mesh_approval_required',
                  challengeId: challenge.challengeId,
                  matchCode: challenge.matchCode,
                  pollingToken: challenge.pollingToken,
                  expiresAt: challenge.expiresAt,
                },
                { status: 202, headers: cors },
              );
            }

            // Trusted device signature verified -> let Better Auth mint session and bind `mesh_device_session`.
            const response = await authInst.handler(safeRequest);
            if (response.ok) {
              const bodyData = (await response.clone().json().catch(() => null)) as { token?: string } | null;
              const rawToken = extractEmittedRawSessionToken(response, bodyData);
              if (rawToken) {
                const sessRow = await env.DB.prepare('SELECT id FROM "session" WHERE token = ?')
                  .bind(rawToken)
                  .first<{ id: string }>();
                if (sessRow) {
                  const now = new Date().toISOString();
                  await env.DB.prepare(
                    `INSERT INTO mesh_device_session (sessionId, userId, deviceId, authMethod, stepUpVerifiedAt, createdAt)
                     VALUES (?, ?, ?, 'trusted_device_login', NULL, ?)
                     ON CONFLICT(sessionId) DO UPDATE SET deviceId = ?`,
                  )
                    .bind(sessRow.id, targetUser.id, trustedDeviceId, now, trustedDeviceId)
                    .run();
                }
              }
            }
            const outHeaders = new Headers(response.headers);
            Object.entries(cors).forEach(([k, v]) => outHeaders.set(k, v));
            return new Response(response.body, { status: response.status, headers: outHeaders });
          }
        }
      } else if (normalizedAuthPath === '/api/auth/sign-up/email') {
        const signUpRl = await checkRateLimit(env.DB, `signup:ip:${ip}`, 10, 15 * 60_000);
        if (!signUpRl.allowed) {
          return Response.json(
            { message: 'Demasiados registros recientes desde esta conexión. Espera unos minutos.' },
            { status: 429, headers: { ...cors, 'Retry-After': String(signUpRl.retryAfterSec) } },
          );
        }
        try {
          const cloned = (await safeRequest.clone().json()) as { password?: unknown; email?: unknown; name?: unknown };
          const pwErr = validatePasswordStrength(cloned?.password, {
            email: typeof cloned?.email === 'string' ? cloned.email : undefined,
            name: typeof cloned?.name === 'string' ? cloned.name : undefined,
          });
          if (pwErr) {
            return Response.json({ message: pwErr, code: 'WEAK_PASSWORD' }, { status: 400, headers: cors });
          }
        } catch {
          // Malformed JSON is rejected downstream.
        }
      } else if (normalizedAuthPath === '/api/auth/change-password') {
        const changeRl = await checkRateLimit(env.DB, `changepw:ip:${ip}`, 10, 15 * 60_000);
        if (!changeRl.allowed) {
          return Response.json(
            { message: 'Demasiados cambios de contraseña recientes. Espera unos minutos.' },
            { status: 429, headers: { ...cors, 'Retry-After': String(changeRl.retryAfterSec) } },
          );
        }
        try {
          const cloned = (await safeRequest.clone().json()) as { newPassword?: unknown };
          const pwErr = validatePasswordStrength(cloned?.newPassword);
          if (pwErr) {
            return Response.json({ message: pwErr, code: 'WEAK_PASSWORD' }, { status: 400, headers: cors });
          }
        } catch {
          // Malformed JSON is rejected downstream.
        }
      }
    }

    try {
      const response = await authInst.handler(safeRequest);

      // Track global IP-independent failed sign-ins for non-MESH accounts too.
      if (
        normalizedAuthPath === '/api/auth/sign-in/email' &&
        !response.ok &&
        response.status === 401 &&
        parsedSignInEmailHash
      ) {
        await checkRateLimit(env.DB, `signin:fail:acct:${parsedSignInEmailHash}`, 12, 15 * 60_000);
      }

      // Audit password changes on MESH-enabled accounts.
      if (
        isMeshFeatureEnabled(env) &&
        normalizedAuthPath === '/api/auth/change-password' &&
        response.ok
      ) {
        const sess = await authInst.api.getSession({ headers: safeRequest.headers });
        if (sess?.user) {
          await recordMeshAudit(env.DB, {
            userId: sess.user.id,
            topic: 'account.passwordChanged',
            riskLevel: 'high',
            locationHint: deriveLocationHint(request),
            clientIpRaw: ip,
          });
        }
      }

      // Universal Session-Emission Firewall (Requirement #8 & #9):
      // Intercepts ANY Better Auth route (`/api/auth/callback/:id`, `/api/auth/verify-email`, etc.)
      // attempting to emit an unbound session for a user with active MESH protection!
      if (
        isMeshFeatureEnabled(env) &&
        normalizedAuthPath !== '/api/auth/get-session' &&
        normalizedAuthPath !== '/api/auth/sign-out'
      ) {
        const bodyData =
          response.headers.get('content-type')?.includes('application/json')
            ? ((await response.clone().json().catch(() => null)) as { token?: unknown } | null)
            : null;
        const emittedRawToken = extractEmittedRawSessionToken(response, bodyData);

        if (emittedRawToken) {
          const sessCheck = await env.DB.prepare(
            `SELECT s.id AS sessionId,
                    s.userId AS userId,
                    u.email AS email,
                    mds.sessionId AS boundSessionId
             FROM "session" s
             JOIN "user" u ON u.id = s.userId
             LEFT JOIN mesh_device_session mds ON mds.sessionId = s.id
             WHERE s.token = ?`,
          )
            .bind(emittedRawToken)
            .first<{
              sessionId: string;
              userId: string;
              email: string;
              boundSessionId: string | null;
            }>();

          if (
            sessCheck &&
            !sessCheck.boundSessionId &&
            (await isMeshProtectionActiveForUser(env, sessCheck.userId))
          ) {
            const trustedDeviceId = await verifyTrustedDeviceSignInHeaders(
              request,
              env,
              sessCheck.userId,
              sessCheck.email.toLowerCase(),
            );

            if (trustedDeviceId) {
              const now = new Date().toISOString();
              await env.DB.prepare(
                `INSERT INTO mesh_device_session (sessionId, userId, deviceId, authMethod, stepUpVerifiedAt, createdAt)
                 VALUES (?, ?, ?, 'trusted_device_auth', NULL, ?)
                 ON CONFLICT(sessionId) DO UPDATE SET deviceId = ?`,
              )
                .bind(sessCheck.sessionId, sessCheck.userId, trustedDeviceId, now, trustedDeviceId)
                .run();
            } else {
              // Revoke unapproved session BEFORE any cookie/token leaves the Worker!
              await env.DB.prepare('DELETE FROM "session" WHERE id = ?')
                .bind(sessCheck.sessionId)
                .run();

              const challenge = await createLoginApprovalChallenge({
                env,
                userId: sessCheck.userId,
                requestingPlatform: resolveRequestingPlatform(request),
                requestingDeviceLabel:
                  request.headers.get('X-Mesh-Device-Label')?.trim() || 'Inicio alternativo detectado',
                ip,
                locationHint: deriveLocationHint(request),
                kind: 'login_approval',
              });

              return Response.json(
                {
                  status: 'mesh_approval_required',
                  challengeId: challenge.challengeId,
                  matchCode: challenge.matchCode,
                  pollingToken: challenge.pollingToken,
                  expiresAt: challenge.expiresAt,
                },
                { status: 202, headers: cors },
              );
            }
          }
        }
      }

      const headers = new Headers(response.headers);
      Object.entries(cors).forEach(([k, v]) => headers.set(k, v));
      return new Response(response.body, { status: response.status, headers });
    } catch {
      return Response.json({ message: 'No se pudo completar la solicitud.' }, { status: 500, headers: cors });
    }
  },
};
