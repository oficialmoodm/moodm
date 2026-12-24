import { createAuth, type OAuthEnvironment } from './auth.ts';
import { checkRateLimit, clientIp } from './security-helpers.ts';

export interface SocialEnv extends OAuthEnvironment { DB: D1Database; BETTER_AUTH_SECRET: string; AUTH_URL: string }
type ProfileRow = { user_id: string; username: string; display_name: string; bio: string; country: string | null; visibility: string; public_snapshot: string };
const json = (data: unknown, status = 200) => Response.json(data, { status });
const fail = (message: string, status: number) => json({ message }, status);
const parse = async (request: Request): Promise<Record<string, unknown>> => {
  const body = await request.json();
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Invalid body');
  return body as Record<string, unknown>;
};
const text = (value: unknown, max: number) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const snapshotFields = ['listeningMinutes','tracks','artists','albums','topArtists','topAlbums','topTracks','topGenres','favorites','achievements'] as const;
function cleanSnapshot(raw: unknown): Record<string, number | string[]> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const source = raw as Record<string, unknown>;
  const result: Record<string, number | string[]> = {};
  for (const field of snapshotFields) {
    const value = source[field];
    if (['listeningMinutes','tracks','artists','albums'].includes(field) && typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value < 100_000_000) result[field] = value;
    if (Array.isArray(value) && value.length <= 20 && value.every(item => typeof item === 'string' && item.length <= 120)) result[field] = value;
  }
  return result;
}
async function blocked(db: D1Database, a: string, b: string) {
  return !!await db.prepare('SELECT 1 FROM social_blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?) LIMIT 1').bind(a,b,b,a).first();
}
async function following(db: D1Database, a: string, b: string) {
  return !!await db.prepare('SELECT 1 FROM social_follows WHERE follower_id=? AND following_id=?').bind(a,b).first();
}
async function profile(db: D1Database, userId: string) {
  return await db.prepare('SELECT * FROM social_profiles WHERE user_id=?').bind(userId).first<ProfileRow>();
}
async function visible(db: D1Database, subject: ProfileRow, viewer: string | null) {
  if (viewer === subject.user_id) return true;
  if (viewer && await blocked(db, subject.user_id, viewer)) return false;
  if (subject.visibility === 'private') return false;
  if (subject.visibility === 'public') return true;
  return !!viewer && await following(db, viewer, subject.user_id);
}
function publicProfile(row: ProfileRow, own: boolean) {
  return { username: row.username, displayName: row.display_name, bio: row.bio, country: row.country,
    visibility: row.visibility, snapshot: JSON.parse(row.public_snapshot), own };
}

// Usernames: any letters (any language, accents, ñ, emoji…), numbers and symbols are allowed.
// Only blocked: empty names, whitespace, control chars and the few characters that break @handles or URLs.
// The single real restriction is availability: a name already taken by another account cannot be reused.
const USERNAME_MAX = 30;
const USERNAME_FORBIDDEN = /[\s\/\\?#%@<>"'`\u0000-\u001F\u007F]/u;
export function normalizeUsername(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/^@+/, '').normalize('NFC').toLowerCase();
}
export function usernameFormatError(username: string): string | null {
  if (!username) return 'Escribe un nombre de usuario.';
  if ([...username].length > USERNAME_MAX) return `El nombre de usuario admite hasta ${USERNAME_MAX} caracteres.`;
  if (USERNAME_FORBIDDEN.test(username)) return 'El nombre de usuario no puede contener espacios ni los caracteres / \\ ? # % @ < > " \' `.';
  return null;
}
async function usernameOwner(db: D1Database, username: string) {
  const row = await db.prepare('SELECT user_id FROM social_profiles WHERE username=? COLLATE NOCASE LIMIT 1').bind(username).first<{ user_id: string }>();
  return row?.user_id ?? null;
}

export async function social(request: Request, env: SocialEnv): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const auth = createAuth(env.DB, env.BETTER_AUTH_SECRET, env.AUTH_URL, env);
  const session = await auth.api.getSession({ headers: request.headers });
  const viewer = session?.user.id ?? null;
  if (path === '/v1/social/me' && request.method === 'GET') {
    if (!viewer) return fail('Inicia sesión.', 401);
    const row = await profile(env.DB, viewer);
    return json(row ? publicProfile(row, true) : null);
  }
  if (path === '/v1/social/username-available' && request.method === 'GET') {
    const limit = await checkRateLimit(env.DB, `social:username:${clientIp(request)}`, 30, 60_000);
    if (!limit.allowed) return fail('Demasiadas consultas de nombre de usuario.', 429);
    const username = normalizeUsername(url.searchParams.get('u'));
    const formatError = usernameFormatError(username);
    if (formatError) return json({ username, available: false, reason: formatError });
    const owner = await usernameOwner(env.DB, username);
    const available = !owner || (!!viewer && owner === viewer);
    return json({ username, available, reason: available ? null : `@${username} ya está ocupado por otra cuenta.` });
  }
  if (path === '/v1/social/me' && request.method === 'PUT') {
    if (!viewer) return fail('Inicia sesión.', 401);
    let input: Record<string, unknown>; try { input = await parse(request); } catch { return fail('Datos inválidos.', 400); }
    const username = normalizeUsername(input.username);
    const displayName = text(input.displayName, 80) || username;
    const visibility = input.visibility;
    const formatError = usernameFormatError(username);
    if (formatError) return fail(formatError, 400);
    if (!['private','followers','public'].includes(String(visibility))) return fail('Visibilidad inválida.', 400);
    const owner = await usernameOwner(env.DB, username);
    if (owner && owner !== viewer) return fail(`@${username} ya está ocupado por otra cuenta. Elige otro nombre.`, 409);
    const bio = text(input.bio, 160);
    const country = text(input.country, 60) || null;
    // Only a manually submitted, allowlisted snapshot is stored. Listening sessions and locations have no route here.
    const snapshot = cleanSnapshot(input.snapshot);
    try {
      await env.DB.prepare(`INSERT INTO social_profiles(user_id,username,display_name,bio,country,visibility,public_snapshot)
        VALUES(?,?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET username=excluded.username,display_name=excluded.display_name,
        bio=excluded.bio,country=excluded.country,visibility=excluded.visibility,public_snapshot=excluded.public_snapshot,updated_at=CURRENT_TIMESTAMP`)
        .bind(viewer,username,displayName,bio,country,visibility,JSON.stringify(snapshot)).run();
    } catch { return fail(`@${username} ya está ocupado por otra cuenta. Elige otro nombre.`, 409); }
    return json(publicProfile((await profile(env.DB, viewer))!, true));
  }
  if (path === '/v1/social/people' && request.method === 'GET') {
    const term = text(url.searchParams.get('q'), 40).toLowerCase();
    if (term.length < 2) return json([]);
    const people = await env.DB.prepare(`SELECT p.username,p.display_name AS displayName,p.bio FROM social_profiles p
      WHERE p.visibility='public' AND (p.username LIKE ? OR p.display_name LIKE ?)
      AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.blocker_id=? AND b.blocked_id=p.user_id) OR (b.blocker_id=p.user_id AND b.blocked_id=?))
      ORDER BY p.username LIMIT 20`).bind('%'+term+'%','%'+term+'%',viewer ?? '',viewer ?? '').all();
    return json(people.results);
  }
  const match = path.match(/^\/v1\/social\/users\/([^/]{1,200})(?:\/(follow|followers|following|block|report))?$/i);
  if (match) {
    let requested: string; try { requested = normalizeUsername(decodeURIComponent(match[1])); } catch { return fail('Perfil no encontrado.', 404); }
    const target = await env.DB.prepare('SELECT * FROM social_profiles WHERE username=? COLLATE NOCASE').bind(requested).first<ProfileRow>();
    if (!target) return fail('Perfil no encontrado.', 404);
    const action = match[2];
    if (!action && request.method === 'GET') {
      if (!await visible(env.DB,target,viewer)) return fail('Perfil privado o no disponible.', 403);
      const followers = await env.DB.prepare('SELECT count(*) AS total FROM social_follows WHERE following_id=?').bind(target.user_id).first<{total:number}>();
      const followingCount = await env.DB.prepare('SELECT count(*) AS total FROM social_follows WHERE follower_id=?').bind(target.user_id).first<{total:number}>();
      return json({ ...publicProfile(target, viewer === target.user_id), followers:followers?.total ?? 0, following:followingCount?.total ?? 0, isFollowing: !!viewer && await following(env.DB,viewer,target.user_id) });
    }
    if (!viewer) return fail('Inicia sesión.', 401);
    if (action === 'follow' && (request.method === 'POST' || request.method === 'DELETE')) {
      if (viewer === target.user_id || await blocked(env.DB,viewer,target.user_id) || target.visibility === 'private') return fail('No puedes seguir este perfil.', 403);
      if (request.method === 'POST') await env.DB.prepare('INSERT OR IGNORE INTO social_follows(follower_id,following_id) VALUES(?,?)').bind(viewer,target.user_id).run();
      else await env.DB.prepare('DELETE FROM social_follows WHERE follower_id=? AND following_id=?').bind(viewer,target.user_id).run();
      return json({ following: request.method === 'POST' });
    }
    if (action === 'block' && (request.method === 'POST' || request.method === 'DELETE')) {
      if (viewer === target.user_id) return fail('No puedes bloquear tu perfil.', 400);
      if (request.method === 'POST') {
        await env.DB.batch([
          env.DB.prepare('INSERT OR IGNORE INTO social_blocks(blocker_id,blocked_id) VALUES(?,?)').bind(viewer,target.user_id),
          env.DB.prepare('DELETE FROM social_follows WHERE (follower_id=? AND following_id=?) OR (follower_id=? AND following_id=?)').bind(viewer,target.user_id,target.user_id,viewer)
        ]);
      } else await env.DB.prepare('DELETE FROM social_blocks WHERE blocker_id=? AND blocked_id=?').bind(viewer,target.user_id).run();
      return json({ blocked: request.method === 'POST' });
    }
    if (action === 'report' && request.method === 'POST') {
      if (viewer === target.user_id) return fail('No puedes reportar tu perfil.', 400);
      const reportLimit = await checkRateLimit(env.DB, `social:report:${viewer}`, 5, 15 * 60_000);
      if (!reportLimit.allowed) return fail('Has enviado demasiados reportes recientes. Espera unos minutos.', 429);
      let input: Record<string, unknown>; try { input = await parse(request); } catch { return fail('Datos inválidos.', 400); }
      if (!['impersonation','offensive','spam','other'].includes(String(input.reason))) return fail('Motivo inválido.', 400);
      await env.DB.prepare('INSERT INTO social_reports(id,reporter_id,reported_id,reason) VALUES(?,?,?,?)').bind(crypto.randomUUID(),viewer,target.user_id,input.reason).run();
      return json({ reported: true });
    }
    if ((action === 'followers' || action === 'following') && request.method === 'GET') {
      if (!await visible(env.DB,target,viewer)) return fail('Lista privada.', 403);
      const result = action === 'followers'
        ? await env.DB.prepare(
            "SELECT p.username,p.display_name AS displayName FROM social_follows f JOIN social_profiles p ON p.user_id=f.follower_id WHERE f.following_id=? AND p.visibility<>'private' AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.blocker_id=? AND b.blocked_id=p.user_id) OR (b.blocker_id=p.user_id AND b.blocked_id=?)) ORDER BY f.created_at DESC LIMIT 50",
          ).bind(target.user_id, viewer ?? '', viewer ?? '').all()
        : await env.DB.prepare(
            "SELECT p.username,p.display_name AS displayName FROM social_follows f JOIN social_profiles p ON p.user_id=f.following_id WHERE f.follower_id=? AND p.visibility<>'private' AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.blocker_id=? AND b.blocked_id=p.user_id) OR (b.blocker_id=p.user_id AND b.blocked_id=?)) ORDER BY f.created_at DESC LIMIT 50",
          ).bind(target.user_id, viewer ?? '', viewer ?? '').all();
      return json(result.results);
    }
  }
  if (path === '/v1/releases/latest' && request.method === 'GET') {
    const release = await env.DB.prepare('SELECT version,title,description,changes_json,published_at,download_url,minimum_version,mandatory FROM app_releases WHERE is_published=1 ORDER BY published_at DESC LIMIT 1').first();
    return json(release);
  }
  const releaseVersion = path.match(/^\/v1\/releases\/([0-9]+\.[0-9]+\.[0-9]+)$/);
  if (releaseVersion && request.method === 'GET') {
    const release = await env.DB.prepare('SELECT version,title,description,changes_json,published_at,download_url,minimum_version,mandatory FROM app_releases WHERE version=? AND is_published=1').bind(releaseVersion[1]).first();
    return release ? json(release) : fail('Versión no encontrada.',404);
  }
  if (path === '/v1/official/posts' && request.method === 'GET') {
    const posts = await env.DB.prepare('SELECT id,type,title,body,release_version,published_at FROM official_posts ORDER BY published_at DESC LIMIT 50').all();
    return json(posts.results);
  }
  if (path === '/v1/social/events' && request.method === 'POST') {
    if (!viewer) return fail('Inicia sesión.', 401);
    const owner = await profile(env.DB,viewer);
    if (!owner || owner.visibility === 'private') return fail('Configura primero tu perfil visible.', 403);
    let input: Record<string, unknown>; try { input = await parse(request); } catch { return fail('Datos inválidos.', 400); }
    const type = String(input.type);
    if (!['favorite','achievement','discovery','monthly_summary'].includes(type)) return fail('Tipo de evento inválido.', 400);
    const payload = input.payload;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return fail('Contenido inválido.', 400);
    const source = payload as Record<string, unknown>;
    const safe = { title: text(source.title, 120), detail: text(source.detail, 160) };
    if (!safe.title) return fail('El evento necesita un título.', 400);
    const id = crypto.randomUUID();
    await env.DB.prepare('INSERT INTO social_events(id,user_id,type,payload) VALUES(?,?,?,?)').bind(id,viewer,type,JSON.stringify(safe)).run();
    return json({ id, type, payload:safe },201);
  }
  if (path === '/v1/social/feed' && request.method === 'GET') {
    const official = await env.DB.prepare('SELECT id,type,title,body,release_version,published_at FROM official_posts ORDER BY published_at DESC LIMIT 20').all();
    if (!viewer) return json({ people: [], official: official.results });
    const rows = await env.DB.prepare(`SELECT e.id,e.type,e.payload,e.created_at,p.username,p.display_name AS displayName,
      (SELECT count(*) FROM social_reactions r WHERE r.event_id=e.id) AS likes,
      EXISTS(SELECT 1 FROM social_reactions mine WHERE mine.event_id=e.id AND mine.user_id=?) AS liked
      FROM social_events e JOIN social_profiles p ON p.user_id=e.user_id
      WHERE (e.user_id=? OR EXISTS(SELECT 1 FROM social_follows f WHERE f.follower_id=? AND f.following_id=e.user_id))
      AND p.visibility<>'private'
      AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.blocker_id=? AND b.blocked_id=e.user_id) OR (b.blocker_id=e.user_id AND b.blocked_id=?))
      ORDER BY e.created_at DESC LIMIT 50`).bind(viewer,viewer,viewer,viewer,viewer).all();
    return json({ people: rows.results.map(row => ({...row,payload:JSON.parse(String(row.payload))})), official:official.results });
  }
  const reaction = path.match(/^\/v1\/social\/events\/([a-f0-9-]{36})\/like$/i);
  if (reaction && (request.method === 'POST' || request.method === 'DELETE')) {
    if (!viewer) return fail('Inicia sesión.', 401);
    const event = await env.DB.prepare('SELECT p.* FROM social_events e JOIN social_profiles p ON p.user_id=e.user_id WHERE e.id=?').bind(reaction[1]).first<ProfileRow>();
    if (!event || !await visible(env.DB,event,viewer)) return fail('Evento no disponible.', 404);
    if (request.method === 'POST') await env.DB.prepare('INSERT OR IGNORE INTO social_reactions(event_id,user_id) VALUES(?,?)').bind(reaction[1],viewer).run();
    else await env.DB.prepare('DELETE FROM social_reactions WHERE event_id=? AND user_id=?').bind(reaction[1],viewer).run();
    return json({ liked:request.method === 'POST' });
  }
  return fail('No encontrado.', 404);
}
