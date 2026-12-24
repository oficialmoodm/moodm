import http from 'node:http';

const upstreamBase = 'https://moodm-accounts.societext.workers.dev';
const allowedOrigins = new Set([
  'http://127.0.0.1:3001',
  'http://localhost:3001',
]);
const port = Number(process.env.MESH_PROXY_PORT || 8787);
const maxBodyBytes = 1024 * 1024;

const server = http.createServer(async (request, response) => {
  const origin = request.headers.origin;
  if (origin && !allowedOrigins.has(origin)) {
    response.writeHead(403, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ message: 'Origen local no permitido.' }));
    return;
  }

  const corsHeaders = origin ? {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization,Content-Type,X-Mesh-Client-Platform,X-Mesh-Device-Label',
    'Access-Control-Expose-Headers': 'Set-Auth-Token',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  } : {};

  if (request.method === 'OPTIONS') {
    response.writeHead(204, corsHeaders);
    response.end();
    return;
  }

  const path = request.url || '/';
  if (!path.startsWith('/') || path.startsWith('//')) {
    response.writeHead(400, corsHeaders);
    response.end('Invalid path');
    return;
  }

  try {
    const chunks = [];
    let byteCount = 0;
    for await (const chunk of request) {
      byteCount += chunk.length;
      if (byteCount > maxBodyBytes) {
        response.writeHead(413, corsHeaders);
        response.end(JSON.stringify({ message: 'La solicitud supera el límite local.' }));
        return;
      }
      chunks.push(chunk);
    }

    const headers = new Headers();
    for (const [name, value] of Object.entries(request.headers)) {
      if (!value || ['host', 'origin', 'connection', 'content-length', 'accept-encoding'].includes(name.toLowerCase())) continue;
      headers.set(name, Array.isArray(value) ? value.join(', ') : value);
    }

    const upstream = await fetch(new URL(path, upstreamBase), {
      method: request.method,
      headers,
      body: ['GET', 'HEAD'].includes(request.method || '') ? undefined : Buffer.concat(chunks),
      redirect: 'manual',
    });

    const responseHeaders = { ...corsHeaders };
    upstream.headers.forEach((value, name) => {
      if (!['connection', 'content-length', 'content-encoding', 'transfer-encoding'].includes(name.toLowerCase())) {
        responseHeaders[name] = value;
      }
    });
    response.writeHead(upstream.status, responseHeaders);
    response.end(Buffer.from(await upstream.arrayBuffer()));
  } catch (error) {
    response.writeHead(502, { 'Content-Type': 'application/json', ...corsHeaders });
    response.end(JSON.stringify({ message: 'No se pudo conectar con el servicio de cuentas de Moodm.' }));
    console.error('MESH auth proxy error:', error instanceof Error ? error.message : 'unknown');
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`MESH local auth proxy → ${upstreamBase} · http://127.0.0.1:${port}`);
});
