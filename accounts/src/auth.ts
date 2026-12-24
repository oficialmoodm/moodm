import { betterAuth } from 'better-auth';
import { bearer } from 'better-auth/plugins';
import { getAllowedOrigins } from './security-helpers.ts';

export type OAuthEnvironment = Partial<
  Record<
    | 'SPOTIFY_CLIENT_ID'
    | 'SPOTIFY_CLIENT_SECRET'
    | 'GOOGLE_CLIENT_ID'
    | 'GOOGLE_CLIENT_SECRET'
    | 'MICROSOFT_CLIENT_ID'
    | 'MICROSOFT_CLIENT_SECRET'
    | 'RESEND_API_KEY'
    | 'MOODM_FROM_EMAIL'
    | 'LASTFM_API_KEY'
    | 'ACOUSTID_API_KEY'
    | 'WEB_URL'
    | 'CORS_ALLOWED_ORIGINS'
    | 'REQUIRE_EMAIL_VERIFICATION',
    string
  >
>;

export function configuredProviders(env: OAuthEnvironment) {
  const socialEntries = (['spotify', 'google', 'microsoft'] as const).flatMap((provider) => {
    const id = env[`${provider.toUpperCase()}_CLIENT_ID` as keyof OAuthEnvironment];
    const secret = env[`${provider.toUpperCase()}_CLIENT_SECRET` as keyof OAuthEnvironment];
    return id && secret ? [[provider, { clientId: id, clientSecret: secret }]] : [];
  });
  return Object.fromEntries(socialEntries);
}

export function configuredIntegrations(env: OAuthEnvironment) {
  return {
    google: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    spotify: Boolean(env.SPOTIFY_CLIENT_ID && env.SPOTIFY_CLIENT_SECRET),
    microsoft: Boolean(env.MICROSOFT_CLIENT_ID && env.MICROSOFT_CLIENT_SECRET),
    emailService: Boolean(env.RESEND_API_KEY),
  };
}

async function sendTransactionalEmail(
  oauth: OAuthEnvironment,
  to: string,
  subject: string,
  html: string,
): Promise<void> {
  const apiKey = oauth.RESEND_API_KEY;
  const from = oauth.MOODM_FROM_EMAIL || 'Moodm <no-reply@moodm.app>';
  if (!apiKey) throw new Error('El servicio de correo no está configurado en el servidor.');

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [to], subject, html }),
  });
  if (!response.ok) {
    throw new Error('No se pudo entregar el correo en este momento.');
  }
}

export function createAuth(database: any, secret: string, baseURL: string, oauth: OAuthEnvironment = {}) {
  if (!secret || secret.length < 32) {
    throw new Error('An authentication secret of at least 32 characters is required.');
  }
  const emailConfigured = Boolean(oauth.RESEND_API_KEY && oauth.MOODM_FROM_EMAIL);

  return betterAuth({
    appName: 'Moodm',
    database,
    secret,
    baseURL,
    socialProviders: configuredProviders(oauth),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      ...(oauth.REQUIRE_EMAIL_VERIFICATION === 'true' ? { requireEmailVerification: true } : {}),
      sendResetPassword: async ({ user, url }) => {
        await sendTransactionalEmail(
          oauth,
          user.email,
          'Restablece tu contraseña de Moodm',
          `<div style="font-family:Arial,sans-serif;line-height:1.6"><h2>Restablece tu contraseña de Moodm</h2><p>Recibimos una solicitud para cambiar la contraseña de tu cuenta.</p><p><a href="${url}" style="display:inline-block;padding:12px 18px;background:#1e293b;color:#fff;border-radius:8px;text-decoration:none">Continuar</a></p><p>Si no solicitaste este cambio, puedes ignorar este correo.</p></div>`,
        );
      },
    },
    ...(emailConfigured
      ? {
          emailVerification: {
            sendOnSignUp: true,
            autoSignInAfterVerification: true,
            sendVerificationEmail: async ({ user, url }: { user: { email: string }; url: string }) => {
              await sendTransactionalEmail(
                oauth,
                user.email,
                'Verifica tu correo de Moodm',
                `<div style="font-family:Arial,sans-serif;line-height:1.6"><h2>Confirma tu dirección en Moodm</h2><p>Haz clic en el botón para verificar tu cuenta:</p><p><a href="${url}" style="display:inline-block;padding:12px 18px;background:#1e293b;color:#fff;border-radius:8px;text-decoration:none">Verificar correo</a></p><p>Si no creaste esta cuenta, puedes ignorar este mensaje.</p></div>`,
              );
            },
          },
        }
      : {}),
    session: { expiresIn: 60 * 60 * 24 * 7, updateAge: 60 * 60 * 24 },
    rateLimit: { enabled: true, storage: 'database', window: 60, max: 40 },
    trustedOrigins: [
      ...getAllowedOrigins(baseURL, oauth.WEB_URL, oauth.CORS_ALLOWED_ORIGINS),
      'moodm://',
    ],
    plugins: [bearer({ requireSignature: true })],
    advanced: {
      ipAddress: { ipAddressHeaders: ['cf-connecting-ip'] },
      defaultCookieAttributes: { httpOnly: true, sameSite: 'lax', secure: baseURL.startsWith('https:') },
    },
  });
}
