import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import net from "node:net";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "..");
const DIST_DIR = path.join(PROJECT_ROOT, "dist");
const DIST_ELECTRON_MAIN = path.join(PROJECT_ROOT, "dist-electron", "main.js");
const ELECTRON_EXE = path.join(
  PROJECT_ROOT,
  "node_modules",
  "electron",
  "dist",
  process.platform === "win32" ? "electron.exe" : "electron",
);

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".wasm": "application/wasm",
  ".webp": "image/webp",
};

function parseArgs(argv) {
  const opts = {
    out: null,
    skipElectron: false,
    skipBrowser: false,
    browserPath: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--out" && argv[i + 1]) {
      opts.out = path.resolve(process.cwd(), argv[++i]);
    } else if (a === "--skip-electron") {
      opts.skipElectron = true;
    } else if (a === "--skip-browser") {
      opts.skipBrowser = true;
    } else if (a === "--browser" && argv[i + 1]) {
      opts.browserPath = argv[++i];
    }
  }
  return opts;
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      srv.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function findBrowserExecutable(explicitPath) {
  if (explicitPath && fs.existsSync(explicitPath)) return explicitPath;
  const candidates =
    process.platform === "win32"
      ? [
          "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
          "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
          "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
          "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
        ]
      : ["/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/microsoft-edge"];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function startStaticServer(rootDir, port) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const reqUrl = new URL(req.url || "/", `http://127.0.0.1:${port}`);
        let relPath = decodeURIComponent(reqUrl.pathname);
        if (relPath === "/") relPath = "/index.html";
        let filePath = path.resolve(rootDir, "." + relPath);
        if (!filePath.startsWith(path.resolve(rootDir))) {
          res.writeHead(403);
          res.end("Forbidden");
          return;
        }
        if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
          filePath = path.join(rootDir, "index.html");
        }
        const ext = path.extname(filePath).toLowerCase();
        const contentType = MIME_TYPES[ext] || "application/octet-stream";
        const data = fs.readFileSync(filePath);
        res.writeHead(200, { "Content-Type": contentType, "Cache-Control": "no-store" });
        res.end(data);
      } catch (err) {
        res.writeHead(500);
        res.end(String(err));
      }
    });
    server.on("error", reject);
    server.listen(port, "127.0.0.1", () => resolve(server));
  });
}

async function fetchJson(url, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  let lastErr;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return await res.json();
      lastErr = new Error(`HTTP ${res.status} for ${url}`);
    } catch (err) {
      lastErr = err;
    }
    await sleep(150);
  }
  throw lastErr || new Error(`Timed out waiting for ${url}`);
}

class CdpClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
  }

  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((resolve, reject) => {
      const onOpen = () => {
        cleanup();
        resolve();
      };
      const onErr = (e) => {
        cleanup();
        reject(new Error(`WebSocket connection failed (${this.wsUrl}): ${e?.message || e}`));
      };
      const cleanup = () => {
        this.ws.removeEventListener("open", onOpen);
        this.ws.removeEventListener("error", onErr);
      };
      this.ws.addEventListener("open", onOpen);
      this.ws.addEventListener("error", onErr);
    });

    this.ws.addEventListener("message", (event) => {
      let msg;
      try {
        msg = JSON.parse(typeof event.data === "string" ? event.data : String(event.data));
      } catch {
        return;
      }
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject, timer } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        clearTimeout(timer);
        if (msg.error) {
          reject(new Error(`CDP ${msg.error.code}: ${msg.error.message}`));
        } else {
          resolve(msg.result);
        }
      } else if (msg.method) {
        const handlers = this.listeners.get(msg.method);
        if (handlers) {
          for (const h of handlers) {
            try {
              h(msg.params);
            } catch {}
          }
        }
      }
    });

    this.ws.addEventListener("close", () => {
      for (const [, entry] of this.pending) {
        clearTimeout(entry.timer);
        entry.reject(new Error("CDP WebSocket closed"));
      }
      this.pending.clear();
    });
  }

  on(method, handler) {
    if (!this.listeners.has(method)) this.listeners.set(method, new Set());
    this.listeners.get(method).add(handler);
    return () => this.listeners.get(method)?.delete(handler);
  }

  send(method, params = {}, timeoutMs = 15000) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error(`CDP not connected for ${method}`));
    }
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout (${timeoutMs}ms) calling ${method}`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression, timeoutMs = 20000) {
    const res = await this.send(
      "Runtime.evaluate",
      {
        expression,
        awaitPromise: true,
        returnByValue: true,
      },
      timeoutMs,
    );
    if (res.exceptionDetails) {
      const desc =
        res.exceptionDetails.exception?.description ||
        res.exceptionDetails.text ||
        "Runtime.evaluate exception";
      throw new Error(desc);
    }
    return res.result?.value;
  }

  async close() {
    if (!this.ws) return;
    try {
      this.ws.close();
    } catch {}
  }
}

async function killProcessTree(proc) {
  if (!proc || proc.exitCode !== null) return;
  if (process.platform === "win32") {
    await new Promise((resolve) => {
      const killer = spawn("taskkill", ["/PID", String(proc.pid), "/T", "/F"], {
        stdio: "ignore",
        windowsHide: true,
      });
      killer.on("exit", resolve);
      killer.on("error", resolve);
      setTimeout(resolve, 3000);
    });
  } else {
    try {
      proc.kill("SIGKILL");
    } catch {}
  }
}

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function cleanupDir(dir) {
  if (!dir) return;
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {}
}

function computeFrameStatsExpr(durationMs = 1800, actionJs = "") {
  return `(() => new Promise((resolve) => {
    const deltas = [];
    const longTasks = [];
    let obs = null;
    try {
      obs = new PerformanceObserver((list) => {
        for (const e of list.getEntries()) {
          longTasks.push({ startTime: Math.round(e.startTime), duration: Math.round(e.duration * 100) / 100 });
        }
      });
      obs.observe({ entryTypes: ['longtask'] });
    } catch {}

    let last = performance.now();
    const start = last;
    let rafHandle = 0;

    ${actionJs}

    function tick(now) {
      deltas.push(now - last);
      last = now;
      if (now - start >= ${durationMs}) {
        try { obs && obs.disconnect(); } catch {}
        const valid = deltas.slice(1); // skip first interval before first frame
        const sorted = [...valid].sort((a, b) => a - b);
        const pct = (p) => {
          if (!sorted.length) return 0;
          const idx = Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p));
          return Math.round(sorted[idx] * 100) / 100;
        };
        const avg = valid.length ? Math.round((valid.reduce((s, v) => s + v, 0) / valid.length) * 100) / 100 : 0;
        const max = sorted.length ? Math.round(sorted[sorted.length - 1] * 100) / 100 : 0;
        const droppedOver16_7 = valid.filter((d) => d > 16.7).length;
        const droppedOver20 = valid.filter((d) => d > 20.0).length;
        const droppedOver33_3 = valid.filter((d) => d > 33.3).length;
        const totalLongTaskMs = Math.round(longTasks.reduce((s, t) => s + t.duration, 0) * 100) / 100;
        const maxLongTaskMs = longTasks.length ? Math.max(...longTasks.map((t) => t.duration)) : 0;
        resolve({
          durationMs: Math.round(now - start),
          frameCount: valid.length,
          avgMs: avg,
          p50Ms: pct(0.5),
          p95Ms: pct(0.95),
          maxMs: max,
          droppedOver16_7,
          droppedOver20,
          droppedOver33_3,
          longTaskCount: longTasks.length,
          totalLongTaskMs,
          maxLongTaskMs,
        });
        return;
      }
      rafHandle = requestAnimationFrame(tick);
    }
    rafHandle = requestAnimationFrame(tick);
  }))()`;
}

function measureBackgroundDomExpr(sampleDeltaMs = 600) {
  return `(() => new Promise((resolve) => {
    const selectors = [
      '.moodm-shell',
      '.moodm-content',
      '.moodm-card',
      '.moodm-atmosphere',
      '.moodm-atmosphere-color',
      '.moodm-atmosphere-orb.orb-1',
      '.moodm-atmosphere-orb.orb-2',
      '.moodm-atmosphere-orb.orb-3',
      '.moodm-atmosphere-orb.orb-4',
      '.moodm-rail-avatar',
      '.moodm-immersive-lyrics-shell',
      '.immersive-lyrics-bg',
      '.immersive-lyrics-bg-art',
      '.immersive-bg-orb.orb-1',
      '.immersive-bg-orb.orb-2',
      '.immersive-bg-orb.orb-3',
    ];

    const pickStyle = (el) => {
      if (!el) return null;
      const cs = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      return {
        present: true,
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        display: cs.display,
        visibility: cs.visibility,
        opacity: cs.opacity,
        zIndex: cs.zIndex,
        backgroundColor: cs.backgroundColor,
        backgroundImage: cs.backgroundImage,
        filter: cs.filter,
        backdropFilter: cs.backdropFilter,
        mixBlendMode: cs.mixBlendMode,
        animationName: cs.animationName,
        animationDuration: cs.animationDuration,
        animationPlayState: cs.animationPlayState,
        transform: cs.transform,
        willChange: cs.willChange,
      };
    };

    const t0 = {};
    for (const sel of selectors) {
      const els = Array.from(document.querySelectorAll(sel));
      if (!els.length) {
        t0[sel] = { present: false, count: 0 };
      } else {
        const first = pickStyle(els[0]);
        t0[sel] = { ...first, count: els.length };
      }
    }

    const shellEl = document.querySelector('.moodm-shell');
    const rootStyle = getComputedStyle(document.documentElement);
    const shellStyle = shellEl ? getComputedStyle(shellEl) : null;
    const cssVars = {
      rootMoodPrimary: rootStyle.getPropertyValue('--mood-primary').trim(),
      rootMoodSecondary: rootStyle.getPropertyValue('--mood-secondary').trim(),
      rootMoodAccent: rootStyle.getPropertyValue('--mood-accent').trim(),
      shellMoodPrimary: shellStyle ? shellStyle.getPropertyValue('--mood-primary').trim() : '',
      shellMoodSecondary: shellStyle ? shellStyle.getPropertyValue('--mood-secondary').trim() : '',
      shellMoodAccent: shellStyle ? shellStyle.getPropertyValue('--mood-accent').trim() : '',
    };

    setTimeout(() => {
      const motionDelta = {};
      const motionSelectors = [
        '.moodm-atmosphere-color',
        '.moodm-atmosphere-orb.orb-1',
        '.moodm-atmosphere-orb.orb-2',
        '.moodm-atmosphere-orb.orb-3',
        '.moodm-atmosphere-orb.orb-4',
        '.immersive-lyrics-bg-art',
        '.immersive-bg-orb.orb-1',
        '.immersive-bg-orb.orb-2',
        '.immersive-bg-orb.orb-3',
      ];
      for (const sel of motionSelectors) {
        const el = document.querySelector(sel);
        if (!el) continue;
        const t1Transform = getComputedStyle(el).transform;
        const t0Transform = t0[sel]?.transform ?? null;
        motionDelta[sel] = {
          t0Transform,
          t1Transform,
          transformChanged: t0Transform !== null && t0Transform !== t1Transform,
        };
      }
      resolve({
        pathname: window.location.hash,
        reducedMotionMatch: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        cssVars,
        styles: t0,
        motionDelta,
      });
    }, ${sampleDeltaMs});
  }))()`;
}

function measureRafCallPressureExpr(windowMs = 1500) {
  return `(() => new Promise((resolve) => {
    const origRaf = window.requestAnimationFrame.bind(window);
    let totalCalls = 0;
    let observerTicks = 0;
    window.requestAnimationFrame = function(cb) {
      totalCalls++;
      return origRaf(cb);
    };
    const start = performance.now();
    function ownTick(now) {
      observerTicks++;
      if (now - start >= ${windowMs}) {
        window.requestAnimationFrame = origRaf;
        const elapsedSec = (now - start) / 1000;
        const externalRafCalls = totalCalls;
        resolve({
          windowMs: Math.round(now - start),
          observerTicks,
          totalRafCalls: totalCalls,
          externalRafCalls,
          externalRafCallsPerSec: Math.round((externalRafCalls / elapsedSec) * 100) / 100,
        });
        return;
      }
      origRaf(ownTick);
    }
    origRaf(ownTick);
  }))()`;
}

function detectLiveHostPlaybackExpr() {
  return `(async () => {
    const badgeTexts = Array.from(document.querySelectorAll('.studio-tag-badge'))
      .map((el) => (el.textContent || '').trim())
      .filter(Boolean);
    const hasEnVivoBadge = badgeTexts.some((t) => /^en vivo$/i.test(t));
    const inlineEl = document.querySelector('.moodm-inline-lyrics');
    const inlineText = (inlineEl?.textContent || '').trim();
    const inlineLyricsActive = Boolean(
      inlineEl &&
      inlineText &&
      !/Reproduce una pista para sincronizar/i.test(inlineText)
    );
    const nativeSourceEl = document.querySelector('.moodm-player-dock [title^="Seguimiento en vivo de "]');
    const nativeSourceLabel = nativeSourceEl ? (nativeSourceEl.textContent || '').trim() : null;

    let agentPlayback = null;
    let agentTrackTitle = null;
    let agentSource = null;
    try {
      const fn = window.moodmElectron && window.moodmElectron.moodmAgent;
      if (typeof fn === 'function') {
        const res = await Promise.race([
          fn('status'),
          new Promise((r) => setTimeout(() => r(null), 500)),
        ]);
        const snap = res && typeof res === 'object' ? (res.snapshot || res) : null;
        if (snap && typeof snap === 'object') {
          agentPlayback = typeof snap.Playback === 'string' ? snap.Playback : null;
          const obs = snap.Observed || snap.Current;
          if (obs && typeof obs === 'object') {
            agentTrackTitle = typeof obs.Title === 'string' ? obs.Title : null;
            agentSource = typeof obs.Source === 'string' ? obs.Source : null;
          }
        }
      }
    } catch {}

    const active = Boolean(
      hasEnVivoBadge ||
      agentPlayback === 'Playing' ||
      (inlineLyricsActive && Boolean(nativeSourceLabel))
    );

    return {
      active,
      details: {
        hasEnVivoBadge,
        inlineLyricsActive,
        inlineLyricsSnippet: inlineText ? inlineText.slice(0, 120) : '',
        nativeSourceLabel,
        agentPlayback,
        agentTrackTitle,
        agentSource,
      },
    };
  })()`;
}

async function waitForSelector(cdp, selector, timeoutMs = 12000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const found = await cdp.eval(`Boolean(document.querySelector(${JSON.stringify(selector)}))`);
    if (found) return true;
    await sleep(100);
  }
  return false;
}

async function auditElectron() {
  const result = {
    available: false,
    error: null,
    gpuStatus: null,
    webglRenderer: null,
    targetsOnStartup: [],
    startupRoute: null,
    enteredLocalShell: false,
    liveHostPlaybackActive: false,
    liveHostPlaybackDetails: null,
    idleFrameStats: null,
    rafPressureIdle: null,
    backgroundAudit: null,
    consoleErrors: [],
  };

  if (!fs.existsSync(ELECTRON_EXE)) {
    result.error = `Electron binary not found at ${ELECTRON_EXE}`;
    return result;
  }
  if (!fs.existsSync(DIST_ELECTRON_MAIN)) {
    result.error = `Built electron main not found at ${DIST_ELECTRON_MAIN}`;
    return result;
  }

  result.available = true;
  const port = await getFreePort();
  const tempRoot = makeTempDir("moodm-perf-electron-");
  const userDataDir = path.join(tempRoot, "userData");
  const localAppData = path.join(tempRoot, "LocalAppData");
  const appData = path.join(tempRoot, "AppData");
  const userProfile = path.join(tempRoot, "UserProfile");
  for (const d of [userDataDir, localAppData, appData, userProfile]) {
    fs.mkdirSync(d, { recursive: true });
  }

  const proc = spawn(
    ELECTRON_EXE,
    [
      ".",
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${userDataDir}`,
    ],
    {
      cwd: PROJECT_ROOT,
      env: {
        ...process.env,
        LOCALAPPDATA: localAppData,
        APPDATA: appData,
        USERPROFILE: userProfile,
      },
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: false,
    },
  );

  let stderrBuf = "";
  proc.stderr?.on("data", (d) => {
    stderrBuf += d.toString("utf8").slice(0, 4000);
  });

  try {
    const versionInfo = await fetchJson(`http://127.0.0.1:${port}/json/version`, 20000);
    if (versionInfo?.webSocketDebuggerUrl) {
      const browserCdp = new CdpClient(versionInfo.webSocketDebuggerUrl);
      await browserCdp.connect();
      try {
        const sysInfo = await browserCdp.send("SystemInfo.getInfo", {});
        result.gpuStatus = {
          featureStatus: sysInfo?.gpu?.featureStatus || null,
          driverBugWorkaroundsCount: sysInfo?.gpu?.driverBugWorkarounds?.length ?? 0,
          devices: (sysInfo?.gpu?.devices || []).map((d) => ({
            vendorId: d.vendorId,
            deviceId: d.deviceId,
            vendorString: d.vendorString,
            deviceString: d.deviceString,
          })),
        };
      } catch (err) {
        result.gpuStatus = { error: err.message };
      } finally {
        await browserCdp.close();
      }
    }

    await sleep(2500);
    const targets = await fetchJson(`http://127.0.0.1:${port}/json/list`, 10000);
    result.targetsOnStartup = (targets || []).map((t) => ({
      type: t.type,
      title: t.title,
      url: t.url,
    }));

    const mainTarget =
      targets.find((t) => t.type === "page" && !t.url.includes("#/nova") && !t.url.includes("#/overlay")) ||
      targets.find((t) => t.type === "page");

    if (!mainTarget?.webSocketDebuggerUrl) {
      throw new Error("No Electron page target found on CDP");
    }

    const pageCdp = new CdpClient(mainTarget.webSocketDebuggerUrl);
    await pageCdp.connect();
    await pageCdp.send("Runtime.enable");
    await pageCdp.send("Page.enable");

    pageCdp.on("Runtime.consoleAPICalled", (p) => {
      if (p.type === "error") {
        result.consoleErrors.push(
          (p.args || []).map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 200),
        );
      }
    });

    await sleep(1200);
    result.startupRoute = await pageCdp.eval("window.location.hash || '/'");

    result.webglRenderer = await pageCdp.eval(`(() => {
      try {
        const c = document.createElement('canvas');
        const gl = c.getContext('webgl') || c.getContext('experimental-webgl');
        if (!gl) return { available: false };
        const dbg = gl.getExtension('WEBGL_debug_renderer_info');
        return {
          available: true,
          vendor: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
          renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
        };
      } catch (e) {
        return { available: false, error: String(e) };
      }
    })()`);

    // If on /login, click "Continuar sin cuenta" to enter the main MoodmFrame shell
    const clickedLocal = await pageCdp.eval(`(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const guest = btns.find((b) => /continuar sin cuenta/i.test(b.textContent || ''));
      if (guest) { guest.click(); return true; }
      return false;
    })()`);

    if (clickedLocal) {
      await waitForSelector(pageCdp, ".moodm-shell", 8000);
      await sleep(800);
    }

    result.enteredLocalShell = await pageCdp.eval("Boolean(document.querySelector('.moodm-shell'))");
    const liveBefore = await pageCdp.eval(detectLiveHostPlaybackExpr());
    result.idleFrameStats = await pageCdp.eval(computeFrameStatsExpr(1800));
    result.rafPressureIdle = await pageCdp.eval(measureRafCallPressureExpr(1500));
    const liveAfter = await pageCdp.eval(detectLiveHostPlaybackExpr());
    result.liveHostPlaybackActive = Boolean(liveBefore?.active || liveAfter?.active);
    result.liveHostPlaybackDetails = liveAfter?.details || liveBefore?.details || null;
    result.backgroundAudit = await pageCdp.eval(measureBackgroundDomExpr(600));

    await pageCdp.close();
  } catch (err) {
    result.error = err?.message || String(err);
    if (stderrBuf) result.stderrSnippet = stderrBuf.slice(0, 600);
  } finally {
    await killProcessTree(proc);
    cleanupDir(tempRoot);
  }

  return result;
}

async function auditBrowser(browserPath) {
  const result = {
    available: false,
    browserPath,
    error: null,
    gpuStatus: null,
    webglRenderer: null,
    routes: {},
    scrollHomeStats: null,
    scrollLibraryStats: null,
    backgroundHome: null,
    backgroundLyrics: null,
    reducedMotionHome: null,
    reducedMotionLyrics: null,
    rafPressureHomeIdle: null,
    rafPressureLyricsIdle: null,
    consoleErrors: [],
  };

  if (!browserPath) {
    result.error = "No Chromium/Edge/Chrome executable found.";
    return result;
  }
  if (!fs.existsSync(path.join(DIST_DIR, "index.html"))) {
    result.error = `Built renderer not found at ${DIST_DIR}/index.html. Run 'npm run build' first.`;
    return result;
  }

  result.available = true;
  const httpPort = await getFreePort();
  const cdpPort = await getFreePort();
  const tempRoot = makeTempDir("moodm-perf-browser-");
  const userDataDir = path.join(tempRoot, "profile");
  fs.mkdirSync(userDataDir, { recursive: true });

  const server = await startStaticServer(DIST_DIR, httpPort);
  const proc = spawn(
    browserPath,
    [
      "--headless=new",
      `--remote-debugging-port=${cdpPort}`,
      `--user-data-dir=${userDataDir}`,
      "--window-size=1280,820",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
      "about:blank",
    ],
    {
      cwd: PROJECT_ROOT,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    },
  );

  try {
    const versionInfo = await fetchJson(`http://127.0.0.1:${cdpPort}/json/version`, 15000);
    if (versionInfo?.webSocketDebuggerUrl) {
      const browserCdp = new CdpClient(versionInfo.webSocketDebuggerUrl);
      await browserCdp.connect();
      try {
        const sysInfo = await browserCdp.send("SystemInfo.getInfo", {});
        result.gpuStatus = {
          featureStatus: sysInfo?.gpu?.featureStatus || null,
        };
      } catch (err) {
        result.gpuStatus = { error: err.message };
      } finally {
        await browserCdp.close();
      }
    }

    const targets = await fetchJson(`http://127.0.0.1:${cdpPort}/json/list`, 10000);
    const pageTarget = targets.find((t) => t.type === "page") || targets[0];
    if (!pageTarget?.webSocketDebuggerUrl) {
      throw new Error("No browser page target found");
    }

    const cdp = new CdpClient(pageTarget.webSocketDebuggerUrl);
    await cdp.connect();
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: 1280,
      height: 820,
      deviceScaleFactor: 1,
      mobile: false,
    });

    cdp.on("Runtime.consoleAPICalled", (p) => {
      if (p.type === "error") {
        result.consoleErrors.push(
          (p.args || []).map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 200),
        );
      }
    });

    // Pre-seed isolated sessionStorage & localStorage before app executes
    const seedScript = `(() => {
      try {
        sessionStorage.setItem('moodm:env-warning-skipped', '1');
        localStorage.setItem('moodm_interactive_bg', 'true');
        localStorage.setItem('moodm_auto_cover_palette', 'true');
        const mockTrack = {
          id: 'perf-audit-track-1',
          title: 'Nights (Perf Audit)',
          artist: 'Frank Ocean',
          album: 'Blonde',
          durationMs: 307000,
          coverUrl: './frank-ocean-blonde.png'
        };
        localStorage.setItem('moodm_player_session_v2', JSON.stringify({
          state: {
            queue: [mockTrack],
            currentIndex: 0,
            currentTrack: mockTrack,
            playbackContext: 'Perf Audit',
            playbackContextCover: './frank-ocean-blonde.png',
            playbackMode: null,
            positionMs: 42000,
            durationMs: 307000,
            repeat: 'off',
            shuffle: false,
            volume: 0.8,
            audioQuality: 'high',
            miniPlayerStyle: 'default',
            accentVariant: 'default',
            pauseOnDeviceChange: false,
            autoplaySimilar: false,
            trackDoubleClickBehavior: 'play',
            defaultPlaybackContext: 'resume',
            playbackRate: 1,
            pitchSemitones: 0,
            isPitchLinked: true,
            keepSpeedAcrossTracks: true,
            isReverbEnabled: false,
            reverbLevel: 0.35
          },
          version: 0
        }));
      } catch {}
    })();`;

    await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: seedScript });
    await cdp.send("Page.navigate", { url: `http://127.0.0.1:${httpPort}/#/` });

    const shellReady = await waitForSelector(cdp, ".moodm-shell", 15000);
    if (!shellReady) {
      throw new Error("Timed out waiting for .moodm-shell to mount");
    }
    // Let artworkPalette + initial framer-motion settle
    await sleep(1600);

    result.webglRenderer = await cdp.eval(`(() => {
      try {
        const c = document.createElement('canvas');
        const gl = c.getContext('webgl') || c.getContext('experimental-webgl');
        if (!gl) return { available: false };
        const dbg = gl.getExtension('WEBGL_debug_renderer_info');
        return {
          available: true,
          vendor: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
          renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
        };
      } catch (e) {
        return { available: false, error: String(e) };
      }
    })()`);

    // 1. Home idle & living background audit
    result.routes["/"] = {
      idle: await cdp.eval(computeFrameStatsExpr(1800)),
    };
    result.rafPressureHomeIdle = await cdp.eval(measureRafCallPressureExpr(1500));
    result.backgroundHome = await cdp.eval(measureBackgroundDomExpr(600));

    // 2. Scroll on Home
    result.scrollHomeStats = await cdp.eval(
      computeFrameStatsExpr(
        1500,
        `const sc = document.querySelector('.moodm-content') || document.scrollingElement;
         let step = 0;
         const iv = setInterval(() => {
           step += 1;
           if (sc) sc.scrollTop = (step % 2 === 0 ? 0 : 480);
           if (step >= 12) clearInterval(iv);
         }, 110);`,
      ),
    );

    // 3. Navigate routes and measure transition frame stats
    for (const route of ["/playlists", "/activity", "/library", "/settings"]) {
      const navStats = await cdp.eval(
        computeFrameStatsExpr(
          1500,
          `window.location.hash = '#' + ${JSON.stringify(route)};`,
        ),
      );
      result.routes[route] = { navigation: navStats };
      await sleep(250);
    }

    // Scroll on Library
    result.scrollLibraryStats = await cdp.eval(
      computeFrameStatsExpr(
        1500,
        `window.location.hash = '#/library';
         setTimeout(() => {
           const sc = document.querySelector('.moodm-content') || document.scrollingElement;
           let step = 0;
           const iv = setInterval(() => {
             step += 1;
             if (sc) sc.scrollTop = step * 90;
             if (step >= 10) clearInterval(iv);
           }, 110);
         }, 150);`,
      ),
    );

    // 4. Immersive /lyrics view
    const lyricsNavStats = await cdp.eval(
      computeFrameStatsExpr(1500, `window.location.hash = '#/lyrics';`),
    );
    await waitForSelector(cdp, ".moodm-immersive-lyrics-shell", 8000);
    await sleep(600);
    const lyricsIdleStats = await cdp.eval(computeFrameStatsExpr(1800));
    result.routes["/lyrics"] = {
      navigation: lyricsNavStats,
      idle: lyricsIdleStats,
    };
    result.rafPressureLyricsIdle = await cdp.eval(measureRafCallPressureExpr(1500));
    result.backgroundLyrics = await cdp.eval(measureBackgroundDomExpr(600));

    // 5. Reduced-motion check via CDP Emulation.setEmulatedMedia
    await cdp.send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value: "reduce" }],
    });
    await sleep(250);
    result.reducedMotionLyrics = {
      background: await cdp.eval(measureBackgroundDomExpr(600)),
      frameStats: await cdp.eval(computeFrameStatsExpr(1200)),
    };

    await cdp.eval(`window.location.hash = '#/';`);
    await waitForSelector(cdp, ".moodm-atmosphere", 8000);
    await sleep(250);
    result.reducedMotionHome = {
      background: await cdp.eval(measureBackgroundDomExpr(600)),
      frameStats: await cdp.eval(computeFrameStatsExpr(1200)),
    };

    await cdp.send("Emulation.setEmulatedMedia", { features: [] });
    await cdp.close();
  } catch (err) {
    result.error = err?.message || String(err);
  } finally {
    await killProcessTree(proc);
    try {
      server.close();
    } catch {}
    cleanupDir(tempRoot);
  }

  return result;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const browserPath = findBrowserExecutable(opts.browserPath);

  const report = {
    timestamp: new Date().toISOString(),
    platform: process.platform,
    nodeVersion: process.version,
    electron: opts.skipElectron ? { skipped: true } : await auditElectron(),
    browser: opts.skipBrowser ? { skipped: true } : await auditBrowser(browserPath),
  };

  const json = JSON.stringify(report, null, 2);
  if (opts.out) {
    fs.mkdirSync(path.dirname(opts.out), { recursive: true });
    fs.writeFileSync(opts.out, json, "utf8");
  }
  process.stdout.write(json + "\n");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
