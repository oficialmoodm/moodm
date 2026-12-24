interface StaticAssetsBinding {
  fetch(request: Request): Promise<Response>;
}

interface Env {
  ASSETS: StaticAssetsBinding;
}

const LEGACY_SPLIT_INSTALLER_PATH = "/downloads/Moodm-v15.2.8-Windows.exe";
const LEGACY_SPLIT_INSTALLER_NAME = "Moodm-v15.2.8-Windows.exe";
const LEGACY_SPLIT_INSTALLER_BYTES = 422572562;
const LEGACY_SPLIT_INSTALLER_PARTS = 21;
const LEGACY_SPLIT_INSTALLER_PART_PREFIX = "/downloads/manual/crhistmas-15.2.8/Moodm-v15.2.8-Windows.exe.part";

const KNOWN_EXE_SIZES: Record<string, number> = {
  "Moodm-v15.13.9-Windows.exe": 1860096,
  "Moodm-v15.13.7-Windows.exe": 1859584,
  "Moodm-v15.13.2-Windows.exe": 1859584,
  "Moodm-v15.13.1-Windows.exe": 1859584,
  "Moodm-v15.13.0-Windows.exe": 1859584,
  "Moodm-v15.12.0-Windows.exe": 1859584,
  "Moodm-v15.11.0-Windows.exe": 1859584,
  "Moodm-v15.10.0-Windows.exe": 1859584,
  "Moodm-v15.9.0-Windows.exe": 1859584,
  "Moodm-v15.8.0-Windows.exe": 1859584,
  "Moodm-v15.7.0-Windows.exe": 1859584,
  "Moodm-v15.6.0-Windows.exe": 1859584,
  "Moodm-v15.5.0-Windows.exe": 1859584,
  "Moodm-v15.4.0-Windows.exe": 1859584,
  "Moodm-v15.3.0-Windows.exe": 1859584,
  "Moodm-Setup.exe": 1860096,
};

interface SplitDownloadSpec {
  filename: string;
  bytes: number;
  parts: number;
  partPrefix: string;
  contentType: string;
}

const SPLIT_DOWNLOADS: Record<string, SplitDownloadSpec> = {
  [LEGACY_SPLIT_INSTALLER_PATH]: {
    filename: LEGACY_SPLIT_INSTALLER_NAME,
    bytes: LEGACY_SPLIT_INSTALLER_BYTES,
    parts: LEGACY_SPLIT_INSTALLER_PARTS,
    partPrefix: LEGACY_SPLIT_INSTALLER_PART_PREFIX,
    contentType: "application/vnd.microsoft.portable-executable",
  },
  "/downloads/moodm_15.13.9_amd64.deb": {
    filename: "moodm_15.13.9_amd64.deb",
    bytes: 159275854,
    parts: 8,
    partPrefix: "/downloads/linux/moodm_15.13.9_amd64.deb.part",
    contentType: "application/vnd.debian.binary-package",
  },
  "/downloads/Moodm-v15.13.9-Linux-x64.tar.gz": {
    filename: "Moodm-v15.13.9-Linux-x64.tar.gz",
    bytes: 159198078,
    parts: 8,
    partPrefix: "/downloads/linux/Moodm-v15.13.9-Linux-x64.tar.gz.part",
    contentType: "application/gzip",
  },
};

const WEB_CSP =
  "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: https:; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self' https://auth.moodm.app https://*.moodm.app https://itunes.apple.com; media-src 'self' https:; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self' https://auth.moodm.app";

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // 1. Multi-part streamed downloads (Linux .deb, Linux .tar.gz, and legacy 15.2.8 installer)
    const splitSpec = SPLIT_DOWNLOADS[url.pathname];
    if (splitSpec) {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
      }

      const headers = new Headers({
        "Cache-Control": "public, max-age=3600",
        "Content-Disposition": `attachment; filename="${splitSpec.filename}"`,
        "Content-Length": String(splitSpec.bytes),
        "Content-Type": splitSpec.contentType,
        "X-Content-Type-Options": "nosniff",
      });

      if (request.method === "HEAD") {
        return new Response(null, { status: 200, headers });
      }

      const body = new ReadableStream<Uint8Array>({
        async start(controller) {
          try {
            for (let part = 1; part <= splitSpec.parts; part += 1) {
              const partRequest = new Request(new URL(`${splitSpec.partPrefix}${part}`, url.origin));
              const response = await env.ASSETS.fetch(partRequest);
              if (!response.ok || !response.body) {
                throw new Error(`Segment ${part} is unavailable.`);
              }

              const reader = response.body.getReader();
              try {
                while (true) {
                  const result = await reader.read();
                  if (result.done) break;
                  controller.enqueue(result.value);
                }
              } finally {
                reader.releaseLock();
              }
            }
            controller.close();
          } catch (error) {
            controller.error(error);
          }
        },
      });

      return new Response(body, { headers });
    }

    // 2. All direct Windows .exe installers under /downloads/: guarantee Content-Length & Content-Disposition
    const exeMatch = url.pathname.match(/^\/downloads\/([A-Za-z0-9._-]+\.exe)$/i);
    if (exeMatch) {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
      }
      const exeName = exeMatch[1];
      const knownSize = KNOWN_EXE_SIZES[exeName];

      if (request.method === "HEAD" && typeof knownSize === "number") {
        const headers = new Headers({
          "Cache-Control": "public, max-age=3600",
          "Content-Disposition": `attachment; filename="${exeName}"`,
          "Content-Length": String(knownSize),
          "Content-Type": "application/vnd.microsoft.portable-executable",
          "X-Content-Type-Options": "nosniff",
        });
        return new Response(null, { status: 200, headers });
      }

      const assetGetReq = new Request(url.toString(), { method: "GET", headers: request.headers });
      const assetRes = await env.ASSETS.fetch(assetGetReq);
      if (!assetRes.ok) {
        return assetRes;
      }

      const bytes = await assetRes.arrayBuffer();
      const headers = new Headers(assetRes.headers);
      headers.set("Cache-Control", "public, max-age=3600");
      headers.set("Content-Disposition", `attachment; filename="${exeName}"`);
      headers.set("Content-Length", String(bytes.byteLength));
      headers.set("Content-Type", "application/vnd.microsoft.portable-executable");
      headers.set("X-Content-Type-Options", "nosniff");

      if (request.method === "HEAD") {
        return new Response(null, { status: 200, headers });
      }
      return new Response(bytes, { status: 200, headers });
    }

    // 3. Default static assets with consistent CSP allowing Google Fonts CSS & WOFF2
    const res = await env.ASSETS.fetch(request);
    const contentType = res.headers.get("content-type") || "";
    if (contentType.includes("text/html")) {
      const headers = new Headers(res.headers);
      headers.set("Content-Security-Policy", WEB_CSP);
      return new Response(res.body, {
        status: res.status,
        statusText: res.statusText,
        headers,
      });
    }
    return res;
  },
};
