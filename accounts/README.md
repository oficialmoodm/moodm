# Cuentas de Moodm

Worker con Better Auth, D1 y tokens Bearer firmados (`requireSignature: true`). Registro, acceso por correo (mínimo 8 caracteres), inicio con Google mediante OAuth 2.0 + PKCE (`moodm://auth`), claves de emergencia cifradas con SHA-256 de un solo uso, restablecimiento temporal por correo, exportación y eliminación de cuenta, proxy de metadatos musicales (`/v1/meta/*`) y funciones sociales.

## Desarrollo local

```sh
npm ci
# Solo la primera vez: genera esquema y secreto local.
node scripts/schema.mjs
npx wrangler d1 migrations apply moodm-accounts-20260924 --local
npm run dev
```

Windows usa por defecto `https://moodm-accounts.societext.workers.dev`. En desarrollo puedes configurar `MOODM_AUTH_URL=http://localhost:8787` mientras ejecutas `npm run dev`. La carpeta `.wrangler` y `.dev.vars` son privadas y están excluidas del control de versiones.

## Publicación en Cloudflare Worker + D1

No incluyas claves ni secretos en `wrangler.jsonc`. Configúralos exclusivamente con `wrangler secret put`:

1. Renovar el acceso de Wrangler con permisos Workers/D1.
2. Verificar/crear la base D1 `moodm-accounts-20260924` y colocar su `database_id` real en `wrangler.jsonc`.
3. Mantener `AUTH_URL` y `WEB_URL` en `wrangler.jsonc` alineados con los dominios que realmente resuelven. El dominio personalizado `auth.moodm.app` requiere DNS antes de usarlo.
4. Configurar secretos en Cloudflare:
   - `npx wrangler secret put BETTER_AUTH_SECRET` (>= 32 caracteres aleatorios)
   - `npx wrangler secret put RESEND_API_KEY`
   - `npx wrangler secret put GOOGLE_CLIENT_ID`
   - `npx wrangler secret put GOOGLE_CLIENT_SECRET`
   - `npx wrangler secret put LASTFM_API_KEY`
   - `npx wrangler secret put ACOUSTID_API_KEY`
5. Aplicar migraciones con `--remote` y desplegar (`npm run deploy`).

La recuperación por correo envía códigos temporales de un solo uso (vigencia de 20 minutos, guardados como HMAC-SHA-256) usando un remitente verificado en `MOODM_FROM_EMAIL`. El Worker consulta el estado del dominio en Resend: hasta que esté verificado, el método se anuncia como no disponible y el servidor nunca devuelve el código en la respuesta. La clave de emergencia sigue disponible como vía alternativa. Los registros DNS públicos de `moodm.app` están en `resend-domain-setup.json`.

## Flujo Google OAuth + PKCE

- El cliente genera un `code_verifier` aleatorio y envía el `code_challenge` a `GET /v1/auth/oauth/google/start?challenge=...&redirect_uri=moodm://auth`.
- En Google Cloud, registra `https://moodm-accounts.societext.workers.dev/v1/auth/oauth/google/callback` como URI de redirección autorizado para el cliente OAuth web.
- Tras verificar el correo en Google (`GET /v1/auth/oauth/google/callback`), el Worker emite un código temporal de 60 segundos de un solo uso y redirige a `moodm://auth?code=...`.
- La app intercambia `{ code, codeVerifier }` en `POST /v1/auth/exchange` para recibir el token Bearer firmado de sesión. Nunca viajan tokens de sesión en la URL.

## Privacidad y derechos de datos

- `GET /v1/auth/export`: exporta en JSON los datos de cuenta y perfil social del usuario autenticado (sin contraseñas ni tokens).
- `DELETE /v1/auth/account`: elimina permanentemente la cuenta y todas sus sesiones y relaciones en cascada (`{ confirm: true }`).

## Pruebas

`npm run check` y `node scripts/test-auth.mjs`: validan rechazo de contraseñas cortas (< 8 caracteres), tokens Bearer firmados (`requireSignature: true`), hashing SHA-256 de claves de emergencia con rotación tras uso, respuestas uniformes antienumeración, intercambio PKCE, CORS estricto, exportación y eliminación de cuenta sobre SQLite efímero.
