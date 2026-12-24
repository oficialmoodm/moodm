import fs from "node:fs";
import path from "node:path";
import type { App, IpcMain, IpcMainInvokeEvent, SafeStorage } from "electron";

export const DEFAULT_NEMOTRON_MODEL = "nvidia/nemotron-3.5-lightning-30b-a3b";
export const DEFAULT_NEMOTRON_BASE_URL = "https://integrate.api.nvidia.com/v1/chat/completions";

export interface NemotronPublicConfig {
  enabled: boolean;
  continuousSync: boolean;
  autoEnhanceLyrics: boolean;
  model: string;
  baseUrl: string;
  hasApiKey: boolean;
  maskedKey: string;
  cachedTracksCount: number;
  lastSyncAt: string | null;
  lastReason: string | null;
}

export interface NemotronSyncTelemetryInput {
  trackKey: string;
  title: string;
  artist: string;
  source?: string;
  audioMode?: "audio" | "smtc";
  durationMs?: number;
  currentOffsetMs: number;
  driftMs: number;
  measuredRate: number;
  autoLatencyMs: number;
  manualLatencyMs: number;
  transportLatencyMs: number;
  sampleLines?: Array<{ timeMs: number; text: string }>;
}

export interface NemotronSyncRecommendation {
  ok: boolean;
  recommendedOffsetDeltaMs: number;
  confidence: number;
  suggestedLineLeadMs?: number;
  reason: string;
  model: string;
  error?: string;
}

export interface NemotronEnhanceLyricsInput {
  trackKey: string;
  title: string;
  artist: string;
  durationMs?: number;
  lines: Array<{ timeMs: number; text: string }>;
  force?: boolean;
}

export interface NemotronEnhancedLinePatch {
  index: number;
  cleanText?: string;
  drop?: boolean;
  tempoFactor?: number;
  section?: "intro" | "verse" | "pre-chorus" | "chorus" | "bridge" | "outro" | "instrumental";
}

export interface NemotronEnhanceLyricsResult {
  ok: boolean;
  cached?: boolean;
  globalOffsetAdjustMs: number;
  confidence: number;
  summary: string;
  patches: NemotronEnhancedLinePatch[];
  model: string;
  error?: string;
}

interface StoredConfig {
  enabled: boolean;
  continuousSync: boolean;
  autoEnhanceLyrics: boolean;
  model: string;
  baseUrl: string;
  apiKeyEncrypted?: string;
  apiKeyPlain?: string;
  lastSyncAt?: string | null;
  lastReason?: string | null;
}

interface LyricsCacheEntry {
  updatedAt: number;
  result: NemotronEnhanceLyricsResult;
}

const MAX_CACHE_ENTRIES = 200;
const REQUEST_TIMEOUT_MS = 22_000;

function maskKey(key: string): string {
  const clean = key.trim();
  if (!clean) return "";
  if (clean.length <= 10) return "••••••";
  return `${clean.slice(0, 6)}••••${clean.slice(-4)}`;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function isAllowedNemotronUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") {
      // Allow local NVIDIA NIM container on localhost/127.0.0.1
      return parsed.protocol === "http:" && (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1");
    }
    return true;
  } catch {
    return false;
  }
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    const parsed = JSON.parse(candidate.slice(start, end + 1));
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function registerNemotronLyricsIpc(deps: {
  ipcMain: IpcMain;
  isTrustedMainSender: (event: IpcMainInvokeEvent) => boolean;
  app: App;
  safeStorage: SafeStorage;
}): void {
  const { ipcMain, isTrustedMainSender, app, safeStorage } = deps;
  const userDataDir = app.getPath("userData");
  const configPath = path.join(userDataDir, "nemotron-lyrics-config.json");
  const cachePath = path.join(userDataDir, "nemotron-lyrics-cache.json");

  let cacheMap: Record<string, LyricsCacheEntry> | null = null;

  function loadStoredConfig(): StoredConfig {
    try {
      if (fs.existsSync(configPath)) {
        const raw = JSON.parse(fs.readFileSync(configPath, "utf8")) as Partial<StoredConfig>;
        return {
          enabled: Boolean(raw.enabled),
          continuousSync: raw.continuousSync !== false,
          autoEnhanceLyrics: raw.autoEnhanceLyrics !== false,
          model: typeof raw.model === "string" && raw.model.trim() ? raw.model.trim() : DEFAULT_NEMOTRON_MODEL,
          baseUrl:
            typeof raw.baseUrl === "string" && isAllowedNemotronUrl(raw.baseUrl.trim())
              ? raw.baseUrl.trim()
              : DEFAULT_NEMOTRON_BASE_URL,
          apiKeyEncrypted: raw.apiKeyEncrypted,
          apiKeyPlain: raw.apiKeyPlain,
          lastSyncAt: raw.lastSyncAt ?? null,
          lastReason: raw.lastReason ?? null,
        };
      }
    } catch {
      // ignore corrupted config and fall back to defaults
    }
    return {
      enabled: false,
      continuousSync: true,
      autoEnhanceLyrics: true,
      model: DEFAULT_NEMOTRON_MODEL,
      baseUrl: DEFAULT_NEMOTRON_BASE_URL,
      lastSyncAt: null,
      lastReason: null,
    };
  }

  function saveStoredConfig(cfg: StoredConfig): void {
    fs.mkdirSync(path.dirname(configPath), { recursive: true });
    fs.writeFileSync(configPath, JSON.stringify(cfg, null, 2), "utf8");
  }

  function resolveApiKey(cfg: StoredConfig): string {
    const envKey = (process.env.NVIDIA_API_KEY || process.env.NEMOTRON_API_KEY || "").trim();
    if (cfg.apiKeyEncrypted) {
      try {
        if (safeStorage.isEncryptionAvailable()) {
          const decrypted = safeStorage.decryptString(Buffer.from(cfg.apiKeyEncrypted, "base64")).trim();
          if (decrypted) return decrypted;
        }
      } catch {
        // fall through
      }
    }
    if (cfg.apiKeyPlain && cfg.apiKeyPlain.trim()) return cfg.apiKeyPlain.trim();
    return envKey;
  }

  function loadCache(): Record<string, LyricsCacheEntry> {
    if (cacheMap) return cacheMap;
    try {
      if (fs.existsSync(cachePath)) {
        const parsed = JSON.parse(fs.readFileSync(cachePath, "utf8"));
        if (parsed && typeof parsed === "object") {
          cacheMap = parsed as Record<string, LyricsCacheEntry>;
          return cacheMap;
        }
      }
    } catch {
      // ignore
    }
    cacheMap = {};
    return cacheMap;
  }

  function saveCache(): void {
    const map = loadCache();
    const keys = Object.keys(map);
    if (keys.length > MAX_CACHE_ENTRIES) {
      keys
        .sort((a, b) => (map[a]?.updatedAt || 0) - (map[b]?.updatedAt || 0))
        .slice(0, keys.length - MAX_CACHE_ENTRIES)
        .forEach((k) => delete map[k]);
    }
    try {
      fs.mkdirSync(path.dirname(cachePath), { recursive: true });
      fs.writeFileSync(cachePath, JSON.stringify(map), "utf8");
    } catch {
      // non-fatal
    }
  }

  function toPublicConfig(cfg: StoredConfig): NemotronPublicConfig {
    const apiKey = resolveApiKey(cfg);
    return {
      enabled: cfg.enabled,
      continuousSync: cfg.continuousSync,
      autoEnhanceLyrics: cfg.autoEnhanceLyrics,
      model: cfg.model,
      baseUrl: cfg.baseUrl,
      hasApiKey: Boolean(apiKey),
      maskedKey: maskKey(apiKey),
      cachedTracksCount: Object.keys(loadCache()).length,
      lastSyncAt: cfg.lastSyncAt ?? null,
      lastReason: cfg.lastReason ?? null,
    };
  }

  async function callNemotronChat(
    cfg: StoredConfig,
    messages: Array<{ role: "system" | "user"; content: string }>,
    maxTokens = 700,
    temperature = 0.15,
  ): Promise<{ ok: boolean; content?: string; error?: string; latencyMs: number }> {
    const apiKey = resolveApiKey(cfg);
    if (!apiKey) {
      return {
        ok: false,
        error: "Falta configurar tu NVIDIA API Key (nvapi-...) para Nemotron 4.",
        latencyMs: 0,
      };
    }
    if (!isAllowedNemotronUrl(cfg.baseUrl)) {
      return { ok: false, error: "URL de endpoint Nemotron no válida.", latencyMs: 0 };
    }

    const started = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const makeRequest = (includeThinkingKwarg: boolean) => {
        const payload: Record<string, unknown> = {
          model: cfg.model || DEFAULT_NEMOTRON_MODEL,
          messages,
          temperature,
          top_p: 0.85,
          max_tokens: maxTokens,
          stream: false,
        };
        if (includeThinkingKwarg) {
          payload.chat_template_kwargs = { enable_thinking: false };
        }
        return fetch(cfg.baseUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
      };

      let response = await makeRequest(true);
      if (response.status === 400 || response.status === 422) {
        const errPreview = await response.text().catch(() => "");
        if (/chat_template_kwargs|enable_thinking|extra_forbidden|unrecognized/i.test(errPreview)) {
          response = await makeRequest(false);
        } else {
          return {
            ok: false,
            error: `Nemotron HTTP ${response.status}: ${errPreview.slice(0, 180) || response.statusText}`,
            latencyMs: Date.now() - started,
          };
        }
      }

      const latencyMs = Date.now() - started;
      if (!response.ok) {
        const errText = await response.text().catch(() => "");
        return {
          ok: false,
          error: `Nemotron HTTP ${response.status}: ${errText.slice(0, 180) || response.statusText}`,
          latencyMs,
        };
      }

      const data = (await response.json()) as {
        choices?: Array<{
          message?: {
            content?: string | null;
            reasoning_content?: string | null;
            reasoning?: string | null;
          };
          text?: string | null;
        }>;
      };
      const choice = data?.choices?.[0];
      const rawContent = choice?.message?.content ?? choice?.text ?? "";
      const rawReasoning = choice?.message?.reasoning_content ?? choice?.message?.reasoning ?? "";
      const cleaned = rawContent.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
      const content = cleaned || rawReasoning.trim();
      if (!content) {
        return { ok: false, error: "Nemotron devolvió una respuesta vacía.", latencyMs };
      }
      return { ok: true, content, latencyMs };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        error: msg.includes("abort") ? "Tiempo de espera agotado conectando con Nemotron 4." : msg,
        latencyMs: Date.now() - started,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  ipcMain.handle("nemotron:get-config", (event) => {
    if (!isTrustedMainSender(event)) return null;
    return toPublicConfig(loadStoredConfig());
  });

  ipcMain.handle(
    "nemotron:save-config",
    (
      event,
      patch: {
        enabled?: boolean;
        continuousSync?: boolean;
        autoEnhanceLyrics?: boolean;
        model?: string;
        baseUrl?: string;
        apiKey?: string;
        clearApiKey?: boolean;
      },
    ) => {
      if (!isTrustedMainSender(event)) return null;
      const cfg = loadStoredConfig();
      if (typeof patch?.enabled === "boolean") cfg.enabled = patch.enabled;
      if (typeof patch?.continuousSync === "boolean") cfg.continuousSync = patch.continuousSync;
      if (typeof patch?.autoEnhanceLyrics === "boolean") cfg.autoEnhanceLyrics = patch.autoEnhanceLyrics;
      if (typeof patch?.model === "string" && patch.model.trim()) {
        cfg.model = patch.model.trim().slice(0, 140);
      }
      if (typeof patch?.baseUrl === "string" && isAllowedNemotronUrl(patch.baseUrl.trim())) {
        cfg.baseUrl = patch.baseUrl.trim();
      }
      if (patch?.clearApiKey) {
        delete cfg.apiKeyEncrypted;
        delete cfg.apiKeyPlain;
      } else if (typeof patch?.apiKey === "string" && patch.apiKey.trim()) {
        const cleanKey = patch.apiKey.trim();
        if (safeStorage.isEncryptionAvailable()) {
          cfg.apiKeyEncrypted = safeStorage.encryptString(cleanKey).toString("base64");
          delete cfg.apiKeyPlain;
        } else {
          cfg.apiKeyPlain = cleanKey;
          delete cfg.apiKeyEncrypted;
        }
      }
      saveStoredConfig(cfg);
      return toPublicConfig(cfg);
    },
  );

  ipcMain.handle("nemotron:test-connection", async (event) => {
    if (!isTrustedMainSender(event)) return { ok: false, error: "Unauthorized" };
    const cfg = loadStoredConfig();
    const res = await callNemotronChat(
      cfg,
      [
        {
          role: "system",
          content: "You are NVIDIA Nemotron 4 connected to Moodm's lyrics synchronization engine. Reply with OK.",
        },
        { role: "user", content: "Ping. Reply with: OK" },
      ],
      64,
      0.0,
    );
    return {
      ok: res.ok,
      latencyMs: res.latencyMs,
      model: cfg.model,
      message: res.ok ? `Conectado a ${cfg.model} (${res.latencyMs} ms)` : res.error || "Error de conexión",
    };
  });

  ipcMain.handle("nemotron:analyze-sync", async (event, input: NemotronSyncTelemetryInput): Promise<NemotronSyncRecommendation> => {
    if (!isTrustedMainSender(event)) {
      return {
        ok: false,
        recommendedOffsetDeltaMs: 0,
        confidence: 0,
        reason: "Unauthorized",
        model: DEFAULT_NEMOTRON_MODEL,
        error: "Unauthorized",
      };
    }

    const cfg = loadStoredConfig();
    if (!cfg.enabled) {
      return {
        ok: false,
        recommendedOffsetDeltaMs: 0,
        confidence: 0,
        reason: "Nemotron 4 desactivado",
        model: cfg.model,
      };
    }

    const sampleText = (input.sampleLines || [])
      .slice(0, 12)
      .map((l) => `[${(l.timeMs / 1000).toFixed(2)}s] ${l.text.slice(0, 90)}`)
      .join("\n");

    const prompt = [
      "Analiza la telemetría en tiempo real del motor de sincronización de letras de Moodm y sugiere un ajuste fino.",
      `Canción: "${input.title}" — ${input.artist}`,
      `Modo: ${input.audioMode || "smtc"} | Fuente: ${input.source || "desconocida"}`,
      `Offset actual del track: ${input.currentOffsetMs} ms`,
      `Drift medido: ${input.driftMs} ms | Rate: ${input.measuredRate.toFixed(3)}x`,
      `Latencias (ms): auto=${input.autoLatencyMs}, manual=${input.manualLatencyMs}, transporte=${input.transportLatencyMs}`,
      sampleText ? `Muestra LRC:\n${sampleText}` : "",
      "Reglas estrictas:",
      "- Si |driftMs| < 45 y el ritmo es estable, devuelve recommendedOffsetDeltaMs = 0.",
      "- recommendedOffsetDeltaMs debe ser un entero entre -600 y 600 (ajuste incremental seguro).",
      "- suggestedLineLeadMs debe estar entre 80 y 240.",
      "- Responde SOLO con un objeto JSON válido: {\"recommendedOffsetDeltaMs\": number, \"confidence\": number (0..1), \"suggestedLineLeadMs\": number, \"reason\": \"explicación corta en español\"}",
    ]
      .filter(Boolean)
      .join("\n");

    const res = await callNemotronChat(
      cfg,
      [
        {
          role: "system",
          content:
            "Eres un ingeniero de sincronización de audio y letras LRC impulsado por NVIDIA Nemotron 4. Responde únicamente JSON estricto sin texto adicional.",
        },
        { role: "user", content: prompt },
      ],
      360,
      0.1,
    );

    if (!res.ok || !res.content) {
      return {
        ok: false,
        recommendedOffsetDeltaMs: 0,
        confidence: 0,
        reason: res.error || "No se pudo consultar Nemotron 4",
        model: cfg.model,
        error: res.error,
      };
    }

    const parsed = extractJsonObject(res.content);
    if (!parsed) {
      return {
        ok: false,
        recommendedOffsetDeltaMs: 0,
        confidence: 0,
        reason: "Respuesta JSON inválida de Nemotron 4",
        model: cfg.model,
        error: "Invalid JSON",
      };
    }

    const delta = Math.round(clamp(Number(parsed.recommendedOffsetDeltaMs) || 0, -600, 600));
    const confidence = clamp(Number(parsed.confidence) || 0, 0, 1);
    const lead = Number.isFinite(Number(parsed.suggestedLineLeadMs))
      ? Math.round(clamp(Number(parsed.suggestedLineLeadMs), 80, 240))
      : undefined;
    const reason =
      typeof parsed.reason === "string" && parsed.reason.trim()
        ? parsed.reason.trim().slice(0, 180)
        : "Sincronización verificada por Nemotron 4.";

    cfg.lastSyncAt = new Date().toISOString();
    cfg.lastReason = reason;
    saveStoredConfig(cfg);

    return {
      ok: true,
      recommendedOffsetDeltaMs: delta,
      confidence,
      suggestedLineLeadMs: lead,
      reason,
      model: cfg.model,
    };
  });

  ipcMain.handle("nemotron:enhance-lyrics", async (event, input: NemotronEnhanceLyricsInput): Promise<NemotronEnhanceLyricsResult> => {
    if (!isTrustedMainSender(event)) {
      return {
        ok: false,
        globalOffsetAdjustMs: 0,
        confidence: 0,
        summary: "Unauthorized",
        patches: [],
        model: DEFAULT_NEMOTRON_MODEL,
        error: "Unauthorized",
      };
    }

    const cfg = loadStoredConfig();
    if (!cfg.enabled || !cfg.autoEnhanceLyrics) {
      return {
        ok: false,
        globalOffsetAdjustMs: 0,
        confidence: 0,
        summary: "Mejora automática desactivada",
        patches: [],
        model: cfg.model,
      };
    }

    const cache = loadCache();
    if (!input.force && input.trackKey && cache[input.trackKey]) {
      return { ...cache[input.trackKey].result, cached: true };
    }

    const limitedLines = (input.lines || []).slice(0, 90);
    if (limitedLines.length < 3) {
      return {
        ok: false,
        globalOffsetAdjustMs: 0,
        confidence: 0,
        summary: "Muy pocas líneas para analizar",
        patches: [],
        model: cfg.model,
      };
    }

    const serializedLines = limitedLines
      .map((l, idx) => `${idx}|${l.timeMs}|${l.text.replace(/\s+/g, " ").trim().slice(0, 110)}`)
      .join("\n");

    const prompt = [
      `Mejora la calidad y sincronización de estas letras LRC para "${input.title}" de ${input.artist}.`,
      "Formato de entrada: index|timeMs|texto",
      serializedLines,
      "Instrucciones:",
      "1. Marca con drop=true SOLO líneas basura de proveedores (créditos de LRC, 'Sync by...', URLs, metadatos rotos).",
      "2. Si una línea tiene etiquetas basura incrustadas tipo '[Chorus]' o caracteres corruptos, devuelve cleanText limpio (NO traduzcas ni cambies la letra real).",
      "3. Ajusta tempoFactor (entre 0.75 y 1.35) solo en versos muy rápidos (rap/doble tempo) o sostenidos largos para mejorar el barrido palabra por palabra.",
      "4. Si detectas un desfase global claro de intro/LRC, sugiere globalOffsetAdjustMs entre -1200 y 1200; si no, pon 0.",
      "5. Devuelve SOLO JSON válido: {\"globalOffsetAdjustMs\": number, \"confidence\": number (0..1), \"summary\": \"resumen breve en español\", \"patches\": [{\"index\": number, \"cleanText\"?: string, \"drop\"?: boolean, \"tempoFactor\"?: number, \"section\"?: \"intro\"|\"verse\"|\"pre-chorus\"|\"chorus\"|\"bridge\"|\"outro\"|\"instrumental\"}]}",
    ].join("\n");

    const res = await callNemotronChat(
      cfg,
      [
        {
          role: "system",
          content:
            "Eres el motor de mejora de letras LRC de Moodm impulsado por NVIDIA Nemotron 4. Responde exclusivamente JSON válido.",
        },
        { role: "user", content: prompt },
      ],
      1100,
      0.1,
    );

    if (!res.ok || !res.content) {
      return {
        ok: false,
        globalOffsetAdjustMs: 0,
        confidence: 0,
        summary: res.error || "No se pudo mejorar la letra con Nemotron 4",
        patches: [],
        model: cfg.model,
        error: res.error,
      };
    }

    const parsed = extractJsonObject(res.content);
    if (!parsed) {
      return {
        ok: false,
        globalOffsetAdjustMs: 0,
        confidence: 0,
        summary: "Respuesta JSON inválida de Nemotron 4",
        patches: [],
        model: cfg.model,
        error: "Invalid JSON",
      };
    }

    const rawPatches = Array.isArray(parsed.patches) ? parsed.patches : [];
    const patches: NemotronEnhancedLinePatch[] = [];
    for (const item of rawPatches) {
      if (!item || typeof item !== "object") continue;
      const obj = item as Record<string, unknown>;
      const index = Number(obj.index);
      if (!Number.isInteger(index) || index < 0 || index >= limitedLines.length) continue;
      const patch: NemotronEnhancedLinePatch = { index };
      if (typeof obj.cleanText === "string" && obj.cleanText.trim()) {
        patch.cleanText = obj.cleanText.trim().slice(0, 180);
      }
      if (obj.drop === true) patch.drop = true;
      if (Number.isFinite(Number(obj.tempoFactor))) {
        patch.tempoFactor = clamp(Number(obj.tempoFactor), 0.75, 1.35);
      }
      if (
        typeof obj.section === "string" &&
        ["intro", "verse", "pre-chorus", "chorus", "bridge", "outro", "instrumental"].includes(obj.section)
      ) {
        patch.section = obj.section as NemotronEnhancedLinePatch["section"];
      }
      if (patch.cleanText || patch.drop || patch.tempoFactor || patch.section) {
        patches.push(patch);
      }
    }

    const result: NemotronEnhanceLyricsResult = {
      ok: true,
      globalOffsetAdjustMs: Math.round(clamp(Number(parsed.globalOffsetAdjustMs) || 0, -1200, 1200)),
      confidence: clamp(Number(parsed.confidence) || 0, 0, 1),
      summary:
        typeof parsed.summary === "string" && parsed.summary.trim()
          ? parsed.summary.trim().slice(0, 180)
          : `Nemotron 4 analizó ${limitedLines.length} líneas (${patches.length} mejoras).`,
      patches,
      model: cfg.model,
    };

    if (input.trackKey) {
      cache[input.trackKey] = { updatedAt: Date.now(), result };
      saveCache();
    }

    cfg.lastSyncAt = new Date().toISOString();
    cfg.lastReason = result.summary;
    saveStoredConfig(cfg);

    return result;
  });

  ipcMain.handle(
    "nemotron:monolith-teach",
    async (
      event,
      input: {
        question: string;
        trackTitle?: string;
        trackArtist?: string;
        lyricSample?: string;
      },
    ): Promise<{ ok: boolean; answer: string; model: string; latencyMs: number; error?: string }> => {
      if (!isTrustedMainSender(event)) {
        return { ok: false, answer: "", model: DEFAULT_NEMOTRON_MODEL, latencyMs: 0, error: "Unauthorized" };
      }
      const cfg = loadStoredConfig();
      const question = String(input?.question || "").trim().slice(0, 1200);
      if (!question) {
        return { ok: false, answer: "", model: cfg.model, latencyMs: 0, error: "Escribe una pregunta para Monolith." };
      }
      const context = [
        input?.trackTitle ? `Canción actual: "${input.trackTitle}" — ${input.trackArtist || "Artista"}` : "",
        input?.lyricSample ? `Fragmento de letra:\n${input.lyricSample.slice(0, 500)}` : "",
      ]
        .filter(Boolean)
        .join("\n");

      const res = await callNemotronChat(
        cfg,
        [
          {
            role: "system",
            content:
              "Eres Monolith × NVIDIA Nemotron, el profesor neuronal integrado en MOOD (Moodm). Enseñas idiomas a través de letras musicales, teoría/producción musical, y arquitectura técnica de Moodm de forma clara, directa y práctica en español.",
          },
          { role: "user", content: context ? `${context}\n\nPregunta:\n${question}` : question },
        ],
        900,
        0.35,
      );

      return {
        ok: res.ok,
        answer: res.content || "",
        model: cfg.model,
        latencyMs: res.latencyMs,
        error: res.error,
      };
    },
  );
}
