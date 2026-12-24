const enc = new TextEncoder();

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function hmacSha256Hex(secret: string, value: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(value));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function isLocalOrigin(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    return parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  } catch {
    return false;
  }
}

export function getAllowedOrigins(
  authUrl: string,
  webUrl?: string,
  extraOriginsCsv?: string,
): string[] {
  const origins = new Set<string>([
    authUrl.replace(/\/+$/, ''),
    (webUrl || 'https://moodm.app').replace(/\/+$/, ''),
    'https://moodm.app',
    'https://www.moodm.app',
    'https://mesh.moodm.app',
    'https://moodm-accounts.societext.workers.dev',
    'https://moodm-winui-preview-20260924.societext.workers.dev',
    'http://tauri.localhost',
    'https://tauri.localhost',
  ]);
  if (extraOriginsCsv) {
    for (const raw of extraOriginsCsv.split(',')) {
      const trimmed = raw.trim().replace(/\/+$/, '');
      if (trimmed) origins.add(trimmed);
    }
  }
  if (isLocalOrigin(authUrl) || isLocalOrigin(webUrl || '')) {
    origins.add('http://localhost:3000');
    origins.add('http://127.0.0.1:3000');
    origins.add('http://localhost:5173');
    origins.add('http://127.0.0.1:5173');
    origins.add('http://localhost:8081');
    origins.add('http://127.0.0.1:8081');
  }
  return Array.from(origins);
}

export async function sha256Base64Url(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(value));
  return toBase64Url(new Uint8Array(digest));
}

export function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function randomToken(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return toBase64Url(bytes);
}

export function randomHexId(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Constant-time string comparison (accumulates XOR across max length).
 */
export function timingSafeEqual(a: string, b: string): boolean {
  const left = enc.encode(a);
  const right = enc.encode(b);
  const len = Math.max(left.length, right.length);
  let diff = left.length ^ right.length;
  for (let i = 0; i < len; i++) {
    const l = i < left.length ? left[i] : 0;
    const r = i < right.length ? right[i] : 0;
    diff |= l ^ r;
  }
  return diff === 0;
}

/**
 * Signs a raw Better Auth session token using HMAC-SHA-256 encoded as standard Base64,
 * matching Better Auth / better-call signed cookie format (`token.base64Sig`).
 */
export async function signSessionToken(rawToken: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sigBuffer = await crypto.subtle.sign('HMAC', key, enc.encode(rawToken));
  const bytes = new Uint8Array(sigBuffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const sig = btoa(binary);
  return `${rawToken}.${sig}`;
}

export function clientIp(request: Request): string {
  // Never trust client-spoofable `X-Forwarded-For` or `X-Real-IP`; trust only Cloudflare's edge header.
  return (request.headers.get('cf-connecting-ip')?.trim() || 'unknown').slice(0, 64);
}

/**
 * Atomic single-use replay guard backed by D1 `rateLimit(key UNIQUE)`.
 * Returns `true` ONLY for the first caller within `ttlMs`; any concurrent or subsequent replay returns `false`.
 */
export async function consumeSingleUseReplayKey(
  db: D1Database,
  key: string,
  ttlMs: number,
): Promise<boolean> {
  const now = Date.now();
  const row = await db
    .prepare(
      `INSERT INTO rateLimit (id, key, count, lastRequest)
       VALUES (?, ?, 1, ?)
       ON CONFLICT(key) DO UPDATE SET
         count = CASE WHEN (? - rateLimit.lastRequest) >= ? THEN 1 ELSE rateLimit.count + 1 END,
         lastRequest = CASE WHEN (? - rateLimit.lastRequest) >= ? THEN ? ELSE rateLimit.lastRequest END
       RETURNING count`,
    )
    .bind(`rg_${randomHexId(12)}`, key, now, now, ttlMs, now, ttlMs, now)
    .first<{ count: number }>();
  return Number(row?.count || 0) === 1;
}

/**
 * Atomic single-statement fixed-window rate limiter backed by the D1/SQLite `rateLimit` table.
 * Eliminates check-then-act races across concurrent requests.
 */
export async function checkRateLimit(
  db: D1Database,
  key: string,
  maxRequests: number,
  windowMs: number,
): Promise<{ allowed: boolean; retryAfterSec: number }> {
  const now = Date.now();
  const row = await db
    .prepare(
      `INSERT INTO rateLimit (id, key, count, lastRequest)
       VALUES (?, ?, 1, ?)
       ON CONFLICT(key) DO UPDATE SET
         count = CASE WHEN (? - rateLimit.lastRequest) >= ? THEN 1 ELSE rateLimit.count + 1 END,
         lastRequest = CASE WHEN (? - rateLimit.lastRequest) >= ? THEN ? ELSE rateLimit.lastRequest END
       RETURNING count, lastRequest`,
    )
    .bind(`rl_${randomHexId(12)}`, key, now, now, windowMs, now, windowMs, now)
    .first<{ count: number; lastRequest: number }>();

  const count = Number(row?.count || 0);
  const windowStart = Number(row?.lastRequest || now);
  if (count > maxRequests) {
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - windowStart)) / 1000));
    return { allowed: false, retryAfterSec };
  }
  return { allowed: true, retryAfterSec: 0 };
}

export const SECURITY_RESPONSE_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-site',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
};

const TRIVIAL_PASSWORDS = new Set([
  '12345678',
  '123456789',
  '1234567890',
  '87654321',
  '00000000',
  'password',
  'qwertyui',
  'abcdefgh',
  'contraseña',
  'contrasena',
  'moodm123',
]);

/**
 * Validates minimum password length and rejects whitespace-only, repeated-character,
 * trivial dictionary sequences, or passwords matching the account email.
 */
export function validatePasswordStrength(
  password: unknown,
  context?: { email?: string; name?: string },
): string | null {
  if (typeof password !== 'string' || password.length < 8) {
    return 'La contraseña debe tener al menos 8 caracteres.';
  }
  if (password.length > 128) {
    return 'La contraseña no puede superar los 128 caracteres.';
  }
  if (!password.trim()) {
    return 'La contraseña no puede estar compuesta solo por espacios.';
  }
  const normalized = password.trim().toLowerCase();
  if (/^(.)\1+$/.test(password)) {
    return 'Elige una contraseña más segura (no repitas un solo carácter).';
  }
  if (TRIVIAL_PASSWORDS.has(normalized)) {
    return 'Esa contraseña es demasiado común. Elige una combinación más segura.';
  }
  const emailLower = (context?.email || '').trim().toLowerCase();
  if (emailLower) {
    const localPart = emailLower.split('@')[0] || '';
    if (normalized === emailLower || (localPart.length >= 6 && normalized === localPart)) {
      return 'La contraseña no puede coincidir con tu correo electrónico.';
    }
  }
  return null;
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
