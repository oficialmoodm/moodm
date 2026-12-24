import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-static';

const ALLOWED_HOSTS = new Set([
  'is1-ssl.mzstatic.com',
  'is2-ssl.mzstatic.com',
  'is3-ssl.mzstatic.com',
  'is4-ssl.mzstatic.com',
  'is5-ssl.mzstatic.com',
  'i.scdn.co',
  'lh3.googleusercontent.com',
  'images.unsplash.com',
  'i.ytimg.com',
]);

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
]);

const MAX_BYTES = 5 * 1024 * 1024; // 5 MB máximo
const FETCH_TIMEOUT_MS = 8000;

function isAllowedUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;

    const isExactMatch = ALLOWED_HOSTS.has(parsed.hostname);
    const isMzStatic = parsed.hostname.endsWith('.mzstatic.com');
    const isSupabase = parsed.hostname.endsWith('.supabase.co');

    if (!isExactMatch && !isMzStatic && !isSupabase) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  const rawUrl = request.nextUrl.searchParams.get('url');

  if (!rawUrl) {
    return NextResponse.json(
      { error: 'Falta el parámetro "url".' },
      { status: 400 },
    );
  }

  const targetUrl = isAllowedUrl(rawUrl);
  if (!targetUrl) {
    return NextResponse.json(
      { error: 'URL inválida o dominio no permitido.' },
      { status: 403 },
    );
  }

  try {
    const upstream = await fetch(targetUrl.toString(), {
      method: 'GET',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      next: { revalidate: 86400 },
      headers: {
        Accept: 'image/avif,image/webp,image/png,image/jpeg,*/*',
      },
    });

    if (!upstream.ok) {
      return NextResponse.json(
        { error: `El servidor de origen respondió con ${upstream.status}.` },
        { status: 502 },
      );
    }

    const contentType = (upstream.headers.get('content-type') || '')
      .split(';')[0]
      .trim()
      .toLowerCase();

    if (!ALLOWED_MIME_TYPES.has(contentType)) {
      return NextResponse.json(
        { error: 'El recurso solicitado no es una imagen soportada.' },
        { status: 415 },
      );
    }

    const contentLength = Number(upstream.headers.get('content-length') || 0);
    if (contentLength > MAX_BYTES) {
      return NextResponse.json(
        { error: 'La imagen supera el límite permitido de 5 MB.' },
        { status: 413 },
      );
    }

    const buffer = await upstream.arrayBuffer();
    if (buffer.byteLength > MAX_BYTES) {
      return NextResponse.json(
        { error: 'La imagen supera el límite permitido de 5 MB.' },
        { status: 413 },
      );
    }

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Length': String(buffer.byteLength),
        'Cache-Control':
          'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Cross-Origin-Resource-Policy': 'cross-origin',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    const isTimeout =
      error instanceof DOMException && error.name === 'TimeoutError';

    return NextResponse.json(
      { error: isTimeout ? 'Tiempo de espera agotado.' : 'Error al obtener la imagen.' },
      { status: isTimeout ? 504 : 500 },
    );
  }
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Max-Age': '86400',
    },
  });
}
