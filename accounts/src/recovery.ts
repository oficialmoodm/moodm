import { createAuth, type OAuthEnvironment } from './auth.ts';
import {
  createBoundMeshSession,
  createLoginApprovalChallenge,
  deriveLocationHint,
  getOrDefaultPolicy,
  hasRecentStepUp,
  isMeshProtectionActiveForUser,
  verifyTrustedDeviceSignInHeaders,
} from './mesh/index.ts';
import type { MeshEnvironment, MeshPlatform } from './mesh/types.ts';
import {
  SECURITY_RESPONSE_HEADERS,
  checkRateLimit,
  clientIp,
  escapeHtml,
  hmacSha256Hex,
  randomHexId,
  randomToken,
  sha256Base64Url,
  sha256Hex,
  signSessionToken,
  timingSafeEqual,
  validatePasswordStrength,
} from './security-helpers.ts';

export interface RecoveryEnv extends MeshEnvironment {
  DB: D1Database;
  BETTER_AUTH_SECRET: string;
  AUTH_URL: string;
}

const json = (data: unknown, status = 200, extraHeaders?: Record<string, string>) =>
  Response.json(data, { status, headers: extraHeaders });
const fail = (message: string, status = 400, extraHeaders?: Record<string, string>) =>
  json({ message, status: false }, status, extraHeaders);

function generateCode(): string {
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const array = new Uint8Array(6);
  crypto.getRandomValues(array);
  return Array.from(array, (b) => chars[b % chars.length]).join('');
}

function generateRecoveryKey(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const array = new Uint8Array(12);
  crypto.getRandomValues(array);
  const p1 = Array.from(array.slice(0, 4), (b) => chars[b % chars.length]).join('');
  const p2 = Array.from(array.slice(4, 8), (b) => chars[b % chars.length]).join('');
  const p3 = Array.from(array.slice(8, 12), (b) => chars[b % chars.length]).join('');
  return `MOODM-${p1}-${p2}-${p3}`;
}

function hmacPrefix(hex: string): string {
  return `hmac-sha256:${hex}`;
}

async function verifyStoredSecret(
  storedValue: string,
  candidateNormalized: string,
  hmacSecret: string,
): Promise<boolean> {
  if (storedValue.startsWith('hmac-sha256:')) {
    const candidateHash = hmacPrefix(await hmacSha256Hex(hmacSecret, candidateNormalized));
    return timingSafeEqual(storedValue, candidateHash);
  }
  if (storedValue.startsWith('sha256:')) {
    const candidateHash = `sha256:${await sha256Hex(candidateNormalized)}`;
    return timingSafeEqual(storedValue, candidateHash);
  }
  return false;
}

function isAllowedOAuthRedirectUri(raw: string): boolean {
  if (raw === 'moodm://auth') return true;
  try {
    const parsed = new URL(raw);
    return (
      parsed.protocol === 'http:' &&
      parsed.hostname === '127.0.0.1' &&
      parsed.pathname === '/callback'
    );
  } catch {
    return false;
  }
}

async function emailRecoveryReady(env: RecoveryEnv): Promise<boolean> {
  if (!env.RESEND_API_KEY || !env.MOODM_FROM_EMAIL) return false;
  const senderDomain = env.MOODM_FROM_EMAIL.match(/@([A-Za-z0-9.-]+)/)?.[1]?.toLowerCase();
  if (!senderDomain) return false;
  try {
    const response = await fetch('https://api.resend.com/domains', {
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}` },
      signal: AbortSignal.timeout(5000),
    });
    // Sending-only Resend API keys return 401/403 on GET /domains; email sending is still active.
    if (response.status === 401 || response.status === 403) return true;
    if (!response.ok) return false;
    const data = await response.json() as { data?: Array<{ name?: string; status?: string }> };
    return Boolean(data.data?.some((domain) =>
      domain.name?.toLowerCase() === senderDomain && domain.status === 'verified'));
  } catch {
    return Boolean(env.RESEND_API_KEY);
  }
}

async function deliverResendEmail(
  env: RecoveryEnv,
  to: string,
  subject: string,
  html: string,
): Promise<{ ok: boolean; status: number; detail?: string }> {
  const apiKey = env.RESEND_API_KEY;
  const from = env.MOODM_FROM_EMAIL || 'Moodm <no-reply@moodm.app>';
  if (!apiKey) return { ok: false, status: 503, detail: 'RESEND_API_KEY_MISSING' };

  const attempt = async (sender: string) =>
    fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from: sender, to: [to], subject, html }),
    });

  let res = await attempt(from);
  if (res.status === 403 && !from.includes('resend.dev')) {
    res = await attempt('Moodm <onboarding@resend.dev>');
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    return { ok: false, status: res.status, detail: errText };
  }
  return { ok: true, status: res.status };
}

export async function handleRecovery(request: Request, env: RecoveryEnv): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const auth = createAuth(env.DB, env.BETTER_AUTH_SECRET, env.AUTH_URL, env);
  const ip = clientIp(request);

  // 0. GET /v1/auth/providers — advertises only non-secret enabled methods
  if (path === '/v1/auth/providers' && request.method === 'GET') {
    const hasGoogle = Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
    return json({
      providers: hasGoogle ? ['email', 'google'] : ['email'],
      emailResetAvailable: await emailRecoveryReady(env),
    });
  }

  // 1. GET /v1/auth/recovery-key (requires active session)
  if (path === '/v1/auth/recovery-key' && request.method === 'GET') {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) return fail('Inicia sesión para gestionar tu clave de recuperación.', 401);

    const userId = session.user.id;
    const rl = await checkRateLimit(env.DB, `rk-get:${userId}`, 20, 15 * 60_000);
    if (!rl.allowed) return fail('Demasiadas consultas recientes. Espera unos minutos.', 429);

    const existing = await env.DB.prepare('SELECT id, value FROM verification WHERE identifier = ?')
      .bind(`recovery-key:${userId}`)
      .first<{ id: string; value: string }>();

    if (existing?.value) {
      if (existing.value.startsWith('hmac-sha256:') || existing.value.startsWith('sha256:')) {
        return json({
          status: true,
          configured: true,
          recoveryKey: null,
          message: 'Tu clave de emergencia está protegida. Si no la guardaste, puedes regenerarla.',
        });
      }
      // Migrate legacy plaintext entry cleanly on first read.
      const migratedHash = hmacPrefix(await hmacSha256Hex(env.BETTER_AUTH_SECRET, existing.value.toUpperCase()));
      await env.DB.prepare('UPDATE verification SET value = ?, updatedAt = ? WHERE id = ?')
        .bind(migratedHash, new Date().toISOString(), existing.id)
        .run();
      return json({
        status: true,
        configured: true,
        recoveryKey: null,
        message: 'Tu clave de emergencia fue migrada a almacenamiento cifrado.',
      });
    }

    const newKey = generateRecoveryKey();
    const hashed = hmacPrefix(await hmacSha256Hex(env.BETTER_AUTH_SECRET, newKey));
    const now = new Date().toISOString();
    const future = new Date(Date.now() + 1000 * 60 * 60 * 24 * 365).toISOString();
    await env.DB.prepare(
      'INSERT INTO verification(id, identifier, value, expiresAt, createdAt, updatedAt) VALUES(?,?,?,?,?,?)',
    )
      .bind(`rk_${randomHexId()}`, `recovery-key:${userId}`, hashed, future, now, now)
      .run();

    return json({ status: true, configured: true, newlyCreated: true, recoveryKey: newKey });
  }

  // 2. POST /v1/auth/recovery-key/regenerate (requires active session)
  if (path === '/v1/auth/recovery-key/regenerate' && request.method === 'POST') {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user || !session?.session) return fail('Inicia sesión para generar una clave.', 401);

    const userId = session.user.id;
    if (await isMeshProtectionActiveForUser(env, userId)) {
      const policy = await getOrDefaultPolicy(env.DB, userId);
      if (policy.requireStepUpForSensitiveOps && !(await hasRecentStepUp(env.DB, session.session.id))) {
        return json(
          {
            status: false,
            code: 'STEP_UP_REQUIRED',
            message: 'Se requiere reautenticación reciente en MESH para gestionar claves de recuperación.',
          },
          403,
        );
      }
    }
    const rl = await checkRateLimit(env.DB, `rk-regen:${userId}`, 5, 15 * 60_000);
    if (!rl.allowed) return fail('Demasiadas regeneraciones de clave. Espera unos minutos.', 429);

    const newKey = generateRecoveryKey();
    const hashed = hmacPrefix(await hmacSha256Hex(env.BETTER_AUTH_SECRET, newKey));
    const now = new Date().toISOString();
    const future = new Date(Date.now() + 1000 * 60 * 60 * 24 * 365).toISOString();

    await env.DB.prepare('DELETE FROM verification WHERE identifier = ?').bind(`recovery-key:${userId}`).run();
    await env.DB.prepare(
      'INSERT INTO verification(id, identifier, value, expiresAt, createdAt, updatedAt) VALUES(?,?,?,?,?,?)',
    )
      .bind(`rk_${randomHexId()}`, `recovery-key:${userId}`, hashed, future, now, now)
      .run();

    return json({ status: true, configured: true, recoveryKey: newKey, message: 'Nueva clave de emergencia generada.' });
  }

  // 3. POST /v1/auth/resend-recovery-email or /v1/auth/request-reset
  if (
    (path === '/v1/auth/resend-recovery-email' || path === '/v1/auth/request-reset') &&
    request.method === 'POST'
  ) {
    let body: { email?: string };
    try {
      body = await request.json();
    } catch {
      return fail('Datos JSON inválidos.', 400);
    }
    const email = (body.email || '').trim().toLowerCase();
    if (!email || !/^\S+@\S+\.\S+$/.test(email)) return fail('Introduce un correo válido.', 400);

    const emailHash = await sha256Hex(email);
    const ipLimit = await checkRateLimit(env.DB, `email-reset:ip:${ip}`, 10, 15 * 60_000);
    const emailLimit = await checkRateLimit(env.DB, `email-reset:email:${emailHash}`, 4, 15 * 60_000);
    if (!ipLimit.allowed || !emailLimit.allowed) {
      const retry = Math.max(ipLimit.retryAfterSec, emailLimit.retryAfterSec);
      return fail('Demasiadas solicitudes de recuperación. Espera unos minutos.', 429, {
        'Retry-After': String(retry),
      });
    }

    const apiKey = env.RESEND_API_KEY;
    if (!apiKey || !env.MOODM_FROM_EMAIL || !(await emailRecoveryReady(env))) {
      return fail('La recuperación por correo no está disponible en este momento. Usa tu clave de emergencia.', 503);
    }
    const uniformReply = json({
      status: true,
      message: 'Si tu correo está registrado en Moodm, enviamos un código temporal de recuperación.',
    });

    const user = await env.DB.prepare('SELECT id, name, email FROM user WHERE lower(email) = ?')
      .bind(email)
      .first<{ id: string; name: string; email: string }>();

    if (!user) return uniformReply;

    const resetCode = generateCode();
    const hashedCode = hmacPrefix(await hmacSha256Hex(env.BETTER_AUTH_SECRET, `${email}:${resetCode}`));
    const now = new Date().toISOString();
    const expires = new Date(Date.now() + 20 * 60_000).toISOString(); // 20-minute expiration

    await env.DB.prepare('DELETE FROM verification WHERE identifier = ?').bind(`email-reset:${user.id}`).run();
    await env.DB.prepare(
      'INSERT INTO verification(id, identifier, value, expiresAt, createdAt, updatedAt) VALUES(?,?,?,?,?,?)',
    )
      .bind(`erc_${randomHexId()}`, `email-reset:${user.id}`, hashedCode, expires, now, now)
      .run();

    {
      try {
        const delivery = await deliverResendEmail(
          env,
          user.email,
          'Código temporal de recuperación de Moodm',
          `<div style="font-family:Georgia,serif;background:#0d0d0d;color:#e9e5de;padding:32px;border-radius:16px">
            <p style="font-family:monospace;letter-spacing:0.2em;font-size:11px;color:#9e9a91">MOODM ARCHIVE · RECUPERACIÓN TEMPORAL</p>
            <h2 style="margin:8px 0 16px;font-weight:normal">Hola, ${escapeHtml(user.name || 'oyente de Moodm')}</h2>
            <p style="color:#b8b3aa;line-height:1.6">Introduce este código de un solo uso en Moodm para restablecer tu contraseña (válido durante 20 minutos):</p>
            <div style="margin:24px 0;padding:16px 20px;background:#18181a;border:1px solid #383838;border-radius:12px;font-family:monospace;font-size:22px;letter-spacing:0.18em;color:#e9e5de">
              ${escapeHtml(resetCode)}
            </div>
            <p style="font-size:12px;color:#8e8a82">Si no solicitaste este código, ignora este correo y revisa tu cuenta.</p>
          </div>`,
        );
        if (!delivery.ok) throw new Error(delivery.detail || 'Email delivery failed');
      } catch {
        await env.DB.prepare('DELETE FROM verification WHERE identifier = ?').bind(`email-reset:${user.id}`).run();
        return fail('No se pudo enviar el código. Inténtalo de nuevo más tarde o usa tu clave de emergencia.', 503);
      }
      return uniformReply;
    }
  }

  // 3b. POST /v1/auth/send-verification-email — sends 6-char verification code via Resend
  if (path === '/v1/auth/send-verification-email' && request.method === 'POST') {
    const session = await auth.api.getSession({ headers: request.headers }).catch(() => null);
    let body: { email?: string } = {};
    try {
      body = await request.json();
    } catch {}

    const targetEmail = (session?.user?.email || body.email || '').trim().toLowerCase();
    if (!targetEmail || !/^\S+@\S+\.\S+$/.test(targetEmail)) {
      return fail('Introduce un correo electrónico válido.', 400);
    }

    const emailHash = await sha256Hex(targetEmail);
    const ipLimit = await checkRateLimit(env.DB, `email-verify:ip:${ip}`, 10, 15 * 60_000);
    const emailLimit = await checkRateLimit(env.DB, `email-verify:email:${emailHash}`, 5, 15 * 60_000);
    if (!ipLimit.allowed || !emailLimit.allowed) {
      return fail('Demasiados correos de verificación recientes. Espera unos minutos.', 429);
    }

    if (!env.RESEND_API_KEY) {
      return fail('El servicio de correo Resend no está configurado en el servidor.', 503);
    }

    const user = await env.DB.prepare('SELECT id, name, email, emailVerified FROM user WHERE lower(email) = ?')
      .bind(targetEmail)
      .first<{ id: string; name: string; email: string; emailVerified: number }>();

    if (!user) {
      return json({
        status: true,
        message: 'Si tu cuenta existe, enviamos un código de verificación a tu correo.',
      });
    }

    if (user.emailVerified) {
      return json({ status: true, alreadyVerified: true, message: 'Tu correo electrónico ya está verificado.' });
    }

    const verifyCode = generateCode();
    const hashedCode = hmacPrefix(await hmacSha256Hex(env.BETTER_AUTH_SECRET, `verify:${targetEmail}:${verifyCode}`));
    const now = new Date().toISOString();
    const expires = new Date(Date.now() + 20 * 60_000).toISOString();

    await env.DB.prepare('DELETE FROM verification WHERE identifier = ?').bind(`email-verify:${user.id}`).run();
    await env.DB.prepare(
      'INSERT INTO verification(id, identifier, value, expiresAt, createdAt, updatedAt) VALUES(?,?,?,?,?,?)',
    )
      .bind(`evf_${randomHexId()}`, `email-verify:${user.id}`, hashedCode, expires, now, now)
      .run();

    const delivery = await deliverResendEmail(
      env,
      user.email,
      'Verifica tu correo en Moodm',
      `<div style="font-family:Georgia,serif;background:#0d0d0d;color:#e9e5de;padding:32px;border-radius:16px">
        <p style="font-family:monospace;letter-spacing:0.2em;font-size:11px;color:#9e9a91">MOODM ARCHIVE · VERIFICACIÓN DE CORREO</p>
        <h2 style="margin:8px 0 16px;font-weight:normal">Hola, ${escapeHtml(user.name || 'oyente de Moodm')}</h2>
        <p style="color:#b8b3aa;line-height:1.6">Introduce este código de verificación en Moodm para confirmar tu correo electrónico (válido durante 20 minutos):</p>
        <div style="margin:24px 0;padding:16px 20px;background:#18181a;border:1px solid #383838;border-radius:12px;font-family:monospace;font-size:24px;letter-spacing:0.22em;color:#e9e5de">
          ${escapeHtml(verifyCode)}
        </div>
        <p style="font-size:12px;color:#8e8a82">Si no solicitaste verificar tu cuenta, puedes ignorar este mensaje.</p>
      </div>`,
    );

    if (!delivery.ok) {
      await env.DB.prepare('DELETE FROM verification WHERE identifier = ?').bind(`email-verify:${user.id}`).run();
      return fail('No se pudo entregar el correo de verificación en este momento.', 503);
    }

    return json({
      status: true,
      message: `Enviamos un código de verificación a ${user.email}.`,
    });
  }

  // 3c. POST /v1/auth/verify-email-code — validates 6-char code and marks user.emailVerified = 1
  if (path === '/v1/auth/verify-email-code' && request.method === 'POST') {
    const session = await auth.api.getSession({ headers: request.headers }).catch(() => null);
    let body: { email?: string; code?: string };
    try {
      body = await request.json();
    } catch {
      return fail('Datos JSON inválidos.', 400);
    }

    const targetEmail = (session?.user?.email || body.email || '').trim().toLowerCase();
    const rawCode = (body.code || '').trim().toUpperCase();
    if (!targetEmail || !/^\S+@\S+\.\S+$/.test(targetEmail)) {
      return fail('Introduce un correo válido.', 400);
    }
    if (!/^[A-Z0-9]{6}$/.test(rawCode)) {
      return fail('El código de verificación debe tener 6 caracteres.', 400);
    }

    const emailHash = await sha256Hex(targetEmail);
    const ipLimit = await checkRateLimit(env.DB, `verify-code:ip:${ip}`, 12, 15 * 60_000);
    const emailLimit = await checkRateLimit(env.DB, `verify-code:email:${emailHash}`, 6, 15 * 60_000);
    if (!ipLimit.allowed || !emailLimit.allowed) {
      return fail('Demasiados intentos fallidos. Solicita un nuevo código.', 429);
    }

    const user = await env.DB.prepare('SELECT id, email FROM user WHERE lower(email) = ?')
      .bind(targetEmail)
      .first<{ id: string; email: string }>();
    if (!user) return fail('Código inválido o expirado.', 401);

    const row = await env.DB.prepare('SELECT id, value, expiresAt FROM verification WHERE identifier = ?')
      .bind(`email-verify:${user.id}`)
      .first<{ id: string; value: string; expiresAt: string }>();
    if (!row || Date.parse(row.expiresAt) <= Date.now()) {
      return fail('El código expiró. Solicita uno nuevo.', 401);
    }

    const valid = await verifyStoredSecret(row.value, `verify:${targetEmail}:${rawCode}`, env.BETTER_AUTH_SECRET);
    if (!valid) {
      return fail('El código de verificación no coincide.', 401);
    }

    await env.DB.prepare('DELETE FROM verification WHERE id = ?').bind(row.id).run();
    await env.DB.prepare('UPDATE "user" SET emailVerified = 1, updatedAt = ? WHERE id = ?')
      .bind(new Date().toISOString(), user.id)
      .run();

    return json({ status: true, emailVerified: true, message: 'Correo verificado correctamente.' });
  }

  // 4. POST /v1/auth/complete-email-reset or /v1/auth/reset-password
  if (
    (path === '/v1/auth/complete-email-reset' || path === '/v1/auth/reset-password') &&
    request.method === 'POST'
  ) {
    let body: { email?: string; code?: string; resetCode?: string; newPassword?: string };
    try {
      body = await request.json();
    } catch {
      return fail('Datos JSON inválidos.', 400);
    }
    const email = (body.email || '').trim().toLowerCase();
    const rawCode = (body.code || body.resetCode || '').trim().toUpperCase();
    const newPassword = body.newPassword || '';

    if (!email || !/^\S+@\S+\.\S+$/.test(email)) return fail('Introduce un correo válido.', 400);
    if (!/^[A-Z0-9]{6}$/.test(rawCode)) return fail('Código temporal inválido.', 400);
    const pwErr = validatePasswordStrength(newPassword, { email });
    if (pwErr) return fail(pwErr, 400);

    const emailHash = await sha256Hex(email);
    const ipLimit = await checkRateLimit(env.DB, `complete-email-reset:ip:${ip}`, 10, 15 * 60_000);
    const emailLimit = await checkRateLimit(env.DB, `complete-email-reset:email:${emailHash}`, 5, 15 * 60_000);
    if (!ipLimit.allowed || !emailLimit.allowed) {
      if (!emailLimit.allowed) {
        // Burn active reset code so attackers cannot keep probing after window resets or across IPs.
        const lockedUser = await env.DB.prepare('SELECT id FROM user WHERE lower(email) = ?')
          .bind(email)
          .first<{ id: string }>();
        if (lockedUser) {
          await env.DB.prepare('DELETE FROM verification WHERE identifier = ?').bind(`email-reset:${lockedUser.id}`).run();
        }
      }
      return fail('Demasiados intentos fallidos. Solicita un nuevo código en unos minutos.', 429);
    }

    const user = await env.DB.prepare('SELECT id, name, email FROM user WHERE lower(email) = ?')
      .bind(email)
      .first<{ id: string }>();

    const invalidReply = fail('El código no es válido o ha expirado.', 401);
    if (!user) return invalidReply;

    // Security invariant: An email code alone MUST NEVER bypass active MESH Identity protection.
    if (await isMeshProtectionActiveForUser(env, user.id)) {
      return json(
        {
          status: false,
          code: 'MESH_RECOVERY_REQUIRED',
          message:
            'Esta cuenta está protegida con MESH Identity. Utiliza un código de recuperación MESH o aprueba la recuperación desde un dispositivo de confianza.',
        },
        403,
      );
    }

    const row = await env.DB.prepare('SELECT id, value, expiresAt FROM verification WHERE identifier = ?')
      .bind(`email-reset:${user.id}`)
      .first<{ id: string; value: string; expiresAt: string }>();

    if (!row || Date.parse(row.expiresAt) <= Date.now()) {
      return invalidReply;
    }

    const validCode = await verifyStoredSecret(row.value, `${email}:${rawCode}`, env.BETTER_AUTH_SECRET);
    if (!validCode) {
      return invalidReply;
    }

    // Consume code immediately (single-use)
    await env.DB.prepare('DELETE FROM verification WHERE id = ?').bind(row.id).run();

    const tempToken = `rec_${randomHexId()}`;
    const now = new Date().toISOString();
    const expires = new Date(Date.now() + 1000 * 60 * 5).toISOString();
    await env.DB.prepare(
      'INSERT INTO verification(id, identifier, value, expiresAt, createdAt, updatedAt) VALUES(?,?,?,?,?,?)',
    )
      .bind(`rst_${randomHexId()}`, `reset-password:${tempToken}`, user.id, expires, now, now)
      .run();

    try {
      const result = await auth.api.resetPassword({ body: { token: tempToken, newPassword } });
      if (!result?.status) {
        await env.DB.prepare('DELETE FROM verification WHERE identifier = ?').bind(`reset-password:${tempToken}`).run();
        return fail('No se pudo actualizar la contraseña.', 400);
      }
    } catch {
      await env.DB.prepare('DELETE FROM verification WHERE identifier = ?').bind(`reset-password:${tempToken}`).run();
      return fail('No se pudo actualizar la contraseña.', 400);
    }

    await env.DB.prepare('DELETE FROM session WHERE userId = ?').bind(user.id).run();
    return json({ status: true, message: 'Contraseña restablecida correctamente.' });
  }

  // 5. POST /v1/auth/recover-with-key (single-use + hashed + rate-limited + uniform errors)
  if (path === '/v1/auth/recover-with-key' && request.method === 'POST') {
    let body: { email?: string; recoveryKey?: string; newPassword?: string };
    try {
      body = await request.json();
    } catch {
      return fail('Datos JSON inválidos.', 400);
    }
    const email = (body.email || '').trim().toLowerCase();
    const recoveryKey = (body.recoveryKey || '').trim().toUpperCase();
    const newPassword = body.newPassword || '';

    if (!email || !/^\S+@\S+\.\S+$/.test(email)) return fail('Introduce un correo válido.', 400);
    if (!recoveryKey) return fail('Introduce tu clave de recuperación de emergencia.', 400);
    const pwErr = validatePasswordStrength(newPassword, { email });
    if (pwErr) return fail(pwErr, 400);

    const emailHash = await sha256Hex(email);
    const ipLimit = await checkRateLimit(env.DB, `recover-key:ip:${ip}`, 10, 15 * 60_000);
    const emailLimit = await checkRateLimit(env.DB, `recover-key:email:${emailHash}`, 5, 15 * 60_000);
    if (!ipLimit.allowed || !emailLimit.allowed) {
      const retry = Math.max(ipLimit.retryAfterSec, emailLimit.retryAfterSec);
      return fail('Demasiados intentos de recuperación. Espera unos minutos.', 429, {
        'Retry-After': String(retry),
      });
    }

    const uniformError = fail('No pudimos validar los datos de recuperación.', 401);

    const user = await env.DB.prepare('SELECT id, name, email FROM user WHERE lower(email) = ?')
      .bind(email)
      .first<{ id: string; name: string; email: string }>();

    if (!user) return uniformError;

    // Security invariant: Legacy 60-bit emergency keys MUST NEVER downgrade or bypass MESH Identity (100-bit NIST codes)!
    if (await isMeshProtectionActiveForUser(env, user.id)) {
      return json(
        {
          status: false,
          code: 'MESH_RECOVERY_REQUIRED',
          message:
            'Esta cuenta está protegida con MESH Identity. Utiliza un código de recuperación MESH de 100 bits (/v1/mesh/recovery/redeem).',
        },
        403,
      );
    }

    const keyRow = await env.DB.prepare('SELECT id, value, expiresAt FROM verification WHERE identifier = ?')
      .bind(`recovery-key:${user.id}`)
      .first<{ id: string; value: string; expiresAt: string }>();

    if (!keyRow || Date.parse(keyRow.expiresAt) <= Date.now()) {
      return uniformError;
    }

    const valid = await verifyStoredSecret(keyRow.value, recoveryKey, env.BETTER_AUTH_SECRET);
    if (!valid) {
      return uniformError;
    }

    const tempToken = `rec_${randomHexId()}`;
    const now = new Date().toISOString();
    const expires = new Date(Date.now() + 1000 * 60 * 10).toISOString();

    await env.DB.prepare(
      'INSERT INTO verification(id, identifier, value, expiresAt, createdAt, updatedAt) VALUES(?,?,?,?,?,?)',
    )
      .bind(`rst_${randomHexId()}`, `reset-password:${tempToken}`, user.id, expires, now, now)
      .run();

    try {
      const result = await auth.api.resetPassword({
        body: { token: tempToken, newPassword },
      });
      if (!result?.status) {
        await env.DB.prepare('DELETE FROM verification WHERE identifier = ?').bind(`reset-password:${tempToken}`).run();
        return fail('No se pudo restablecer la contraseña.', 400);
      }

      // Revoke existing sessions and rotate single-use emergency key immediately.
      await env.DB.prepare('DELETE FROM session WHERE userId = ?').bind(user.id).run();
      const rotatedKey = generateRecoveryKey();
      const rotatedHash = hmacPrefix(await hmacSha256Hex(env.BETTER_AUTH_SECRET, rotatedKey));
      const future = new Date(Date.now() + 1000 * 60 * 60 * 24 * 365).toISOString();
      await env.DB.prepare('DELETE FROM verification WHERE identifier = ?').bind(`recovery-key:${user.id}`).run();
      await env.DB.prepare(
        'INSERT INTO verification(id, identifier, value, expiresAt, createdAt, updatedAt) VALUES(?,?,?,?,?,?)',
      )
        .bind(`rk_${randomHexId()}`, `recovery-key:${user.id}`, rotatedHash, future, now, now)
        .run();

      return json({
        status: true,
        message: 'Contraseña restablecida exitosamente con tu clave de emergencia.',
        rotatedRecoveryKey: rotatedKey,
      });
    } catch {
      await env.DB.prepare('DELETE FROM verification WHERE identifier = ?').bind(`reset-password:${tempToken}`).run();
      return fail('Error al restablecer la contraseña.', 400);
    }
  }

  // 6. GET /v1/auth/oauth/google/start — initiates Google OAuth 2.0 + PKCE return flow
  if (path === '/v1/auth/oauth/google/start' && request.method === 'GET') {
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
      return fail('El acceso con Google no está configurado en el servidor.', 503);
    }
    const challenge = (url.searchParams.get('challenge') || '').trim();
    const redirectUri = (url.searchParams.get('redirect_uri') || 'moodm://auth').trim();
    if (!/^[A-Za-z0-9_-]{43,128}$/.test(challenge)) {
      return fail('Parámetro PKCE inválido.', 400);
    }
    if (!isAllowedOAuthRedirectUri(redirectUri)) {
      return fail('Dirección de retorno no permitida.', 400);
    }

    const txId = randomToken(24);
    const now = new Date().toISOString();
    const expires = new Date(Date.now() + 10 * 60_000).toISOString();
    await env.DB.prepare(
      'INSERT INTO verification(id, identifier, value, expiresAt, createdAt, updatedAt) VALUES(?,?,?,?,?,?)',
    )
      .bind(`otx_${randomHexId()}`, `oauth-tx:${txId}`, JSON.stringify({ challenge, redirectUri }), expires, now, now)
      .run();

    const callbackUrl = `${env.AUTH_URL.replace(/\/+$/, '')}/v1/auth/oauth/google/callback`;
    const googleAuthUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    googleAuthUrl.searchParams.set('client_id', env.GOOGLE_CLIENT_ID);
    googleAuthUrl.searchParams.set('redirect_uri', callbackUrl);
    googleAuthUrl.searchParams.set('response_type', 'code');
    googleAuthUrl.searchParams.set('scope', 'openid email profile');
    googleAuthUrl.searchParams.set('state', txId);
    googleAuthUrl.searchParams.set('prompt', 'select_account');

    return Response.redirect(googleAuthUrl.toString(), 302);
  }

  // 7. GET /v1/auth/oauth/google/callback — exchanges auth code at Google, mints 60s single-use code for PKCE
  if (path === '/v1/auth/oauth/google/callback' && request.method === 'GET') {
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
      return fail('El acceso con Google no está configurado.', 503);
    }
    const state = (url.searchParams.get('state') || '').trim();
    const googleCode = (url.searchParams.get('code') || '').trim();
    if (!state || !googleCode) {
      return fail('Autenticación cancelada o incompleta.', 400);
    }

    const txRow = await env.DB.prepare(
      'DELETE FROM verification WHERE identifier = ? RETURNING id, value, expiresAt',
    )
      .bind(`oauth-tx:${state}`)
      .first<{ id: string; value: string; expiresAt: string }>();

    if (!txRow || Date.parse(txRow.expiresAt) <= Date.now()) {
      return fail('La sesión de autenticación expiró. Inténtalo de nuevo.', 400);
    }

    let tx: { challenge: string; redirectUri: string };
    try {
      tx = JSON.parse(txRow.value);
    } catch {
      return fail('Estado de autenticación inválido.', 400);
    }

    const callbackUrl = `${env.AUTH_URL.replace(/\/+$/, '')}/v1/auth/oauth/google/callback`;
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: googleCode,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: callbackUrl,
        grant_type: 'authorization_code',
      }).toString(),
    });
    if (!tokenRes.ok) {
      return fail('No se pudo validar el acceso con Google.', 502);
    }
    const tokenJson: any = await tokenRes.json();
    const accessToken = String(tokenJson?.access_token || '');
    if (!accessToken) {
      return fail('Google no devolvió un token válido.', 502);
    }

    const userRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!userRes.ok) {
      return fail('No se pudo consultar el perfil verificado.', 502);
    }
    const profile: any = await userRes.json();
    const email = String(profile?.email || '').trim().toLowerCase();
    const sub = String(profile?.sub || '').trim();
    if (!email || !sub || profile?.email_verified !== true) {
      return fail('Tu cuenta de Google debe tener el correo verificado.', 403);
    }

    const now = new Date().toISOString();
    let user = await env.DB.prepare('SELECT id, name, email, image, emailVerified FROM user WHERE lower(email) = ?')
      .bind(email)
      .first<{ id: string; name: string; email: string; image: string | null; emailVerified: number }>();

    if (!user) {
      const userId = randomHexId(16);
      const displayName = String(profile?.name || email.split('@')[0]).slice(0, 80);
      const picture = typeof profile?.picture === 'string' ? profile.picture : null;
      await env.DB.prepare(
        'INSERT INTO "user"(id, name, email, emailVerified, image, createdAt, updatedAt) VALUES(?,?,?,?,?,?,?)',
      )
        .bind(userId, displayName, email, 1, picture, now, now)
        .run();
      await env.DB.prepare(
        'INSERT INTO "account"(id, accountId, providerId, userId, createdAt, updatedAt) VALUES(?,?,?,?,?,?)',
      )
        .bind(randomHexId(16), sub, 'google', userId, now, now)
        .run();
      user = { id: userId, name: displayName, email, image: picture, emailVerified: 1 };
    } else {
      const existingProvider = await env.DB.prepare(
        'SELECT id, accountId FROM account WHERE userId = ? AND providerId = ?',
      )
        .bind(user.id, 'google')
        .first<{ id: string; accountId: string }>();
      if (existingProvider) {
        if (existingProvider.accountId !== sub) {
          return fail('La cuenta de Google no coincide con el titular vinculado.', 403);
        }
      } else {
        await env.DB.prepare(
          'INSERT INTO "account"(id, accountId, providerId, userId, createdAt, updatedAt) VALUES(?,?,?,?,?,?)',
        )
          .bind(randomHexId(16), sub, 'google', user.id, now, now)
          .run();
      }
      if (!user.emailVerified) {
        await env.DB.prepare('UPDATE "user" SET emailVerified = 1, updatedAt = ? WHERE id = ?')
          .bind(now, user.id)
          .run();
        user.emailVerified = 1;
      }
    }

    const meshProtected = await isMeshProtectionActiveForUser(env, user.id);
    let sessionId: string | undefined;
    let signedSessionToken = '';

    // Security invariant (Requirement #8 & #9): NEVER mint a premature session row in D1
    // during OAuth callback when MESH Identity protection is active for this user!
    if (!meshProtected) {
      sessionId = randomHexId(16);
      const rawSessionToken = randomToken(32);
      const sessionExpires = new Date(Date.now() + 1000 * 60 * 60 * 24 * 7).toISOString();
      await env.DB.prepare(
        'INSERT INTO "session"(id, expiresAt, token, createdAt, updatedAt, ipAddress, userAgent, userId) VALUES(?,?,?,?,?,?,?,?)',
      )
        .bind(
          sessionId,
          sessionExpires,
          rawSessionToken,
          now,
          now,
          ip,
          request.headers.get('user-agent') || 'Moodm Desktop',
          user.id,
        )
        .run();

      signedSessionToken = await signSessionToken(rawSessionToken, env.BETTER_AUTH_SECRET);
    }

    const exchangeCode = randomToken(32);
    const codeHash = await sha256Hex(exchangeCode);
    const codeExpires = new Date(Date.now() + 60_000).toISOString(); // 60 seconds single-use
    await env.DB.prepare(
      'INSERT INTO verification(id, identifier, value, expiresAt, createdAt, updatedAt) VALUES(?,?,?,?,?,?)',
    )
      .bind(
        `ocd_${randomHexId()}`,
        `oauth-code:${codeHash}`,
        JSON.stringify({
          sessionId,
          meshProtected,
          userId: user.id,
          challenge: tx.challenge,
          token: signedSessionToken,
          user: {
            id: user.id,
            name: user.name,
            email: user.email,
            image: user.image,
            emailVerified: Boolean(user.emailVerified),
          },
        }),
        codeExpires,
        now,
        now,
      )
      .run();

    const separator = tx.redirectUri.includes('?') ? '&' : '?';
    const deeplinkUrl = `${tx.redirectUri}${separator}code=${encodeURIComponent(exchangeCode)}`;
    const safeLink = escapeHtml(deeplinkUrl);

    return new Response(
      `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Moodm · Sesión iniciada</title>
<meta http-equiv="refresh" content="0;url=${safeLink}">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0e0e10;color:#ece8e1;font-family:system-ui,sans-serif;text-align:center;padding:24px}.card{max-width:420px;background:#17171a;border:1px solid #2b2b30;border-radius:16px;padding:32px}.btn{display:inline-block;margin-top:16px;padding:12px 20px;border-radius:999px;background:#f0ede6;color:#101010;text-decoration:none;font-weight:600}</style>
</head><body><div class="card"><h2>Listo, ya iniciaste sesión en Moodm</h2><p>Vuelve a la aplicación de escritorio. Si no se abre automáticamente, pulsa el botón.</p><a class="btn" href="${safeLink}">Abrir Moodm</a></div>
<script>window.location.replace(${JSON.stringify(deeplinkUrl)});</script></body></html>`,
      {
        status: 200,
        headers: {
          ...SECURITY_RESPONSE_HEADERS,
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
          'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'",
        },
      },
    );
  }

  // 8. POST /v1/auth/exchange — validates PKCE code_verifier against 60s single-use hashed code
  if (path === '/v1/auth/exchange' && request.method === 'POST') {
    const ipLimit = await checkRateLimit(env.DB, `oauth-exchange:ip:${ip}`, 20, 5 * 60_000);
    if (!ipLimit.allowed) {
      return fail('Demasiados intentos de intercambio.', 429);
    }

    let body: { code?: string; codeVerifier?: string };
    try {
      body = await request.json();
    } catch {
      return fail('Datos JSON inválidos.', 400);
    }
    const code = (body.code || '').trim();
    const verifier = (body.codeVerifier || '').trim();
    if (!code || !/^[A-Za-z0-9_-]{43,128}$/.test(verifier)) {
      return fail('Código o verificador PKCE inválido.', 400);
    }

    const codeHash = await sha256Hex(code);
    // Atomic single-use deletion prevents concurrent PKCE code replay!
    const row = await env.DB.prepare(
      'DELETE FROM verification WHERE identifier = ? RETURNING id, value, expiresAt',
    )
      .bind(`oauth-code:${codeHash}`)
      .first<{ id: string; value: string; expiresAt: string }>();

    if (!row) {
      return fail('Código de sesión inválido o ya utilizado.', 401);
    }

    let stored: {
      sessionId?: string;
      meshProtected?: boolean;
      userId?: string;
      challenge: string;
      token: string;
      user: Record<string, unknown>;
    };
    try {
      stored = JSON.parse(row.value);
    } catch {
      return fail('Datos de intercambio corruptos.', 400);
    }

    const cleanupOrphanSession = async () => {
      if (stored?.sessionId) {
        await env.DB.prepare('DELETE FROM "session" WHERE id = ?').bind(stored.sessionId).run();
      }
    };

    if (Date.parse(row.expiresAt) <= Date.now()) {
      await cleanupOrphanSession();
      return fail('El código temporal ha expirado.', 401);
    }

    const computedChallenge = await sha256Base64Url(verifier);
    if (!timingSafeEqual(computedChallenge, stored.challenge)) {
      await cleanupOrphanSession();
      return fail('Verificación PKCE fallida.', 401);
    }

    const targetUserId = String(stored.userId || stored.user?.id || '');
    const emailLower = String(stored.user?.email || '').trim().toLowerCase();

    // Enforce MESH Identity login policy on OAuth PKCE exchange (Requirement #8 & #9)!
    if (targetUserId && (stored.meshProtected || (await isMeshProtectionActiveForUser(env, targetUserId)))) {
      await cleanupOrphanSession();
      const trustedDeviceId = await verifyTrustedDeviceSignInHeaders(
        request,
        env,
        targetUserId,
        emailLower,
      );
      if (trustedDeviceId) {
        const bound = await createBoundMeshSession(
          env.DB,
          env.BETTER_AUTH_SECRET,
          targetUserId,
          ip,
          request.headers.get('user-agent') || 'Moodm Desktop OAuth',
          trustedDeviceId,
          'trusted_device_oauth',
          false,
        );
        return json(
          { status: true, user: stored.user, token: bound.signedToken },
          200,
          { 'set-auth-token': bound.signedToken },
        );
      }

      const rawPlat = (request.headers.get('X-Mesh-Client-Platform') || 'windows').toLowerCase();
      const platform: MeshPlatform =
        rawPlat === 'ios' ||
        rawPlat === 'android' ||
        rawPlat === 'macos' ||
        rawPlat === 'linux' ||
        rawPlat === 'web'
          ? rawPlat
          : 'windows';
      const deviceLabel =
        request.headers.get('X-Mesh-Device-Label')?.trim() || 'Acceso OAuth (Google)';

      const challenge = await createLoginApprovalChallenge({
        env,
        userId: targetUserId,
        requestingPlatform: platform,
        requestingDeviceLabel: deviceLabel,
        ip,
        locationHint: deriveLocationHint(request),
        kind: 'login_approval',
      });

      return json(
        {
          status: 'mesh_approval_required',
          challengeId: challenge.challengeId,
          matchCode: challenge.matchCode,
          pollingToken: challenge.pollingToken,
          expiresAt: challenge.expiresAt,
        },
        202,
      );
    }

    return json(
      { status: true, user: stored.user, token: stored.token },
      200,
      { 'set-auth-token': stored.token },
    );
  }

  // 9. GET /v1/auth/export — exports user's own non-secret account & social data
  if (path === '/v1/auth/export' && request.method === 'GET') {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) return fail('Inicia sesión para exportar tus datos.', 401);
    const userId = session.user.id;
    const exportRl = await checkRateLimit(env.DB, `export:${userId}`, 5, 15 * 60_000);
    if (!exportRl.allowed) return fail('Espera unos minutos antes de generar otra exportación.', 429);

    const userRow = await env.DB.prepare(
      'SELECT id, name, email, emailVerified, image, createdAt, updatedAt FROM user WHERE id = ?',
    )
      .bind(userId)
      .first();
    const providers = await env.DB.prepare(
      'SELECT providerId, createdAt, updatedAt FROM account WHERE userId = ?',
    )
      .bind(userId)
      .all();
    const activeSessions = await env.DB.prepare(
      'SELECT id, createdAt, expiresAt, userAgent FROM "session" WHERE userId = ?',
    )
      .bind(userId)
      .all();
    const hasRecoveryKey = Boolean(
      await env.DB.prepare('SELECT id FROM verification WHERE identifier = ?').bind(`recovery-key:${userId}`).first(),
    );
    const socialProfile = await env.DB.prepare(
      'SELECT username, display_name, bio, country, visibility, public_snapshot, created_at, updated_at FROM social_profiles WHERE user_id = ?',
    )
      .bind(userId)
      .first();
    const follows = await env.DB.prepare(
      'SELECT follower_id, following_id, created_at FROM social_follows WHERE follower_id = ? OR following_id = ?',
    )
      .bind(userId, userId)
      .all();
    const events = await env.DB.prepare(
      'SELECT id, type, payload, created_at FROM social_events WHERE user_id = ? ORDER BY created_at DESC LIMIT 200',
    )
      .bind(userId)
      .all();

    return json(
      {
        exportedAt: new Date().toISOString(),
        account: userRow,
        security: {
          recoveryKeyConfigured: hasRecoveryKey,
          activeSessionCount: activeSessions.results.length,
          activeSessions: activeSessions.results,
        },
        providers: providers.results,
        socialProfile: socialProfile || null,
        follows: follows.results,
        events: events.results,
      },
      200,
      { 'Content-Disposition': 'attachment; filename="moodm-account-export.json"' },
    );
  }

  // 10. DELETE /v1/auth/account — permanently deletes authenticated account and related data
  if (path === '/v1/auth/account' && request.method === 'DELETE') {
    const deleteRl = await checkRateLimit(env.DB, `delete-acct:ip:${ip}`, 5, 15 * 60_000);
    if (!deleteRl.allowed) return fail('Demasiados intentos recientes. Espera unos minutos.', 429);

    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user || !session?.session) return fail('Inicia sesión para eliminar tu cuenta.', 401);

    if (await isMeshProtectionActiveForUser(env, session.user.id)) {
      const policy = await getOrDefaultPolicy(env.DB, session.user.id);
      if (policy.requireStepUpForSensitiveOps && !(await hasRecentStepUp(env.DB, session.session.id))) {
        return json(
          {
            status: false,
            code: 'STEP_UP_REQUIRED',
            message: 'Se requiere reautenticación reciente en MESH para eliminar permanentemente tu cuenta.',
          },
          403,
        );
      }
    }

    let body: { confirm?: boolean } = {};
    try {
      body = await request.json();
    } catch {
      body = {};
    }
    if (body?.confirm !== true) {
      return fail('Confirma explícitamente la eliminación de tu cuenta.', 400);
    }

    const userId = session.user.id;
    await env.DB.prepare('DELETE FROM verification WHERE identifier = ? OR identifier = ?')
      .bind(`recovery-key:${userId}`, `email-reset:${userId}`)
      .run();
    await env.DB.prepare('DELETE FROM session WHERE userId = ?').bind(userId).run();
    await env.DB.prepare('DELETE FROM user WHERE id = ?').bind(userId).run();

    return json({ status: true, deleted: true, message: 'Tu cuenta ha sido eliminada de nuestros servidores.' });
  }

  return fail('Ruta de recuperación no encontrada.', 404);
}
