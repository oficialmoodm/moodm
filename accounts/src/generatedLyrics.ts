import type { MeshEnvironment } from './mesh/types.ts';

let tableEnsured = false;

export function normalizeLyricPart(input: string): string {
  return String(input || '')
    .split(/\s+[—–]\s+/)[0]
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s*\((?:remaster(?:ed)?|deluxe|bonus|explicit|clean|radio edit|version|feat\.?[^)]*|ft\.?[^)]*)\)/gi, '')
    .replace(/\s*-\s*(?:remaster(?:ed)?|deluxe|single|radio edit|explicit).*$/gi, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildCanonicalLyricsKey(title: string, artist: string, rawKey?: string): string {
  const t = normalizeLyricPart(title);
  const a = normalizeLyricPart(artist);
  if (t && a) return `${t}::${a}`;
  if (t) return `${t}::unknown`;
  const rk = String(rawKey || '').trim().toLowerCase();
  if (rk.includes('\u001f')) {
    const [rt, ra] = rk.split('\u001f');
    const nt = normalizeLyricPart(rt || '');
    const na = normalizeLyricPart(ra || '');
    if (nt && na) return `${nt}::${na}`;
    if (nt) return `${nt}::unknown`;
  }
  return normalizeLyricPart(rk) || 'unknown';
}

async function ensureTable(db: D1Database): Promise<void> {
  if (tableEnsured) return;
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS generated_lyrics (
        canonical_key TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        artist TEXT NOT NULL,
        lrc TEXT NOT NULL,
        engine TEXT NOT NULL DEFAULT 'whisper-turbo',
        model TEXT NOT NULL DEFAULT 'whisper-large-v3-turbo',
        use_demucs INTEGER NOT NULL DEFAULT 0,
        language TEXT NOT NULL DEFAULT 'auto',
        edited INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      )`,
    )
    .run();
  tableEnsured = true;
}

export async function handleGeneratedLyrics(
  request: Request,
  env: MeshEnvironment,
  cors: Record<string, string>,
): Promise<Response> {
  try {
    await ensureTable(env.DB);
    const url = new URL(request.url);

    if (request.method === 'GET') {
      const title = url.searchParams.get('title') || '';
      const artist = url.searchParams.get('artist') || '';
      const rawKey = url.searchParams.get('key') || '';
      const canonicalKey = buildCanonicalLyricsKey(title, artist, rawKey);
      if (!canonicalKey || canonicalKey === 'unknown') {
        return Response.json({ ok: true, found: false }, { headers: cors });
      }

      const row = await env.DB
        .prepare(
          `SELECT canonical_key, title, artist, lrc, engine, model, use_demucs, language, edited, updated_at
           FROM generated_lyrics WHERE canonical_key = ? LIMIT 1`,
        )
        .bind(canonicalKey)
        .first<{
          canonical_key: string;
          title: string;
          artist: string;
          lrc: string;
          engine: string;
          model: string;
          use_demucs: number;
          language: string;
          edited: number;
          updated_at: string;
        }>();

      if (!row) {
        return Response.json({ ok: true, found: false, canonicalKey }, { headers: cors });
      }

      return Response.json(
        {
          ok: true,
          found: true,
          lrc: row.lrc,
          meta: {
            canonicalKey: row.canonical_key,
            trackKey: rawKey || row.canonical_key,
            title: row.title,
            artist: row.artist,
            engine: row.engine,
            model: row.model,
            useDemucs: Boolean(row.use_demucs),
            language: row.language,
            generated: true,
            edited: Boolean(row.edited),
            cloudSynced: true,
            updatedAt: row.updated_at,
          },
        },
        { headers: cors },
      );
    }

    if (request.method === 'PUT' || request.method === 'POST') {
      const body = (await request.json().catch(() => null)) as {
        trackKey?: string;
        title?: string;
        artist?: string;
        lrc?: string;
        engine?: string;
        model?: string;
        useDemucs?: boolean;
        language?: string;
        edited?: boolean;
      } | null;

      if (!body || typeof body.lrc !== 'string' || !body.lrc.trim()) {
        return Response.json({ ok: false, message: 'LRC vacío.' }, { status: 400, headers: cors });
      }
      if (body.lrc.length > 220_000) {
        return Response.json({ ok: false, message: 'LRC demasiado grande.' }, { status: 413, headers: cors });
      }

      const title = String(body.title || '').trim().slice(0, 200);
      const artist = String(body.artist || '').trim().slice(0, 200);
      const canonicalKey = buildCanonicalLyricsKey(title, artist, body.trackKey);
      if (!canonicalKey || canonicalKey === 'unknown') {
        return Response.json({ ok: false, message: 'Falta título o artista de la canción.' }, { status: 400, headers: cors });
      }

      const engine = String(body.engine || 'whisper-turbo').slice(0, 48);
      const model = String(body.model || engine).slice(0, 80);
      const useDemucs = body.useDemucs ? 1 : 0;
      const language = String(body.language || 'auto').slice(0, 16);
      const edited = body.edited ? 1 : 0;
      const updatedAt = new Date().toISOString();

      await env.DB
        .prepare(
          `INSERT INTO generated_lyrics
            (canonical_key, title, artist, lrc, engine, model, use_demucs, language, edited, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(canonical_key) DO UPDATE SET
            title = excluded.title,
            artist = excluded.artist,
            lrc = excluded.lrc,
            engine = excluded.engine,
            model = excluded.model,
            use_demucs = excluded.use_demucs,
            language = excluded.language,
            edited = excluded.edited,
            updated_at = excluded.updated_at`,
        )
        .bind(canonicalKey, title, artist, body.lrc, engine, model, useDemucs, language, edited, updatedAt)
        .run();

      return Response.json(
        {
          ok: true,
          meta: {
            canonicalKey,
            trackKey: body.trackKey || canonicalKey,
            title,
            artist,
            engine,
            model,
            useDemucs: Boolean(useDemucs),
            language,
            generated: true,
            edited: Boolean(edited),
            cloudSynced: true,
            updatedAt,
          },
        },
        { headers: cors },
      );
    }

    if (request.method === 'DELETE') {
      const title = url.searchParams.get('title') || '';
      const artist = url.searchParams.get('artist') || '';
      const rawKey = url.searchParams.get('key') || '';
      const canonicalKey = buildCanonicalLyricsKey(title, artist, rawKey);
      if (canonicalKey && canonicalKey !== 'unknown') {
        await env.DB.prepare('DELETE FROM generated_lyrics WHERE canonical_key = ?').bind(canonicalKey).run();
      }
      return Response.json({ ok: true, canonicalKey }, { headers: cors });
    }

    return Response.json({ ok: false, message: 'Método no permitido.' }, { status: 405, headers: cors });
  } catch (err) {
    return Response.json(
      { ok: false, message: err instanceof Error ? err.message : 'Error interno en generated_lyrics.' },
      { status: 500, headers: cors },
    );
  }
}
