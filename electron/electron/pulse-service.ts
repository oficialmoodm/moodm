import { app } from "electron";
import path from "node:path";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";

export interface PulseSettings {
  enabled: boolean;
  publicPortrait: boolean;
  ollamaModel: string;
}

export interface PulseJournalRow {
  id: string;
  createdAt: string;
  declaredMood: string;
  note: string;
  musicSummary: string;
}

export interface PulseTrackCacheEntry {
  trackKey: string;
  scores: Record<string, number>;
  confidence: number;
  sourceMethod: string;
  reasons: string[];
  updatedAt: string;
}

let activePulseScope = "owner";

export function setPulseAccountScope(scopeId?: string | null): void {
  const clean = (scopeId || "").trim().replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64);
  activePulseScope = clean || "owner";
}

function getPulseDbPath(): string {
  const userData = app.getPath("userData");
  fs.mkdirSync(userData, { recursive: true });
  const file =
    activePulseScope === "owner" ? "moodm-pulse.db" : `moodm-pulse-${activePulseScope}.db`;
  return path.join(userData, file);
}

function openPulseDb(): DatabaseSync {
  const db = new DatabaseSync(getPulseDbPath());
  db.exec(`
    CREATE TABLE IF NOT EXISTS pulse_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS pulse_track_cache (
      track_key TEXT PRIMARY KEY,
      scores_json TEXT NOT NULL,
      confidence REAL NOT NULL DEFAULT 60,
      source_method TEXT NOT NULL DEFAULT 'metadata',
      reasons_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS pulse_journal (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL,
      declared_mood TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      music_summary TEXT NOT NULL DEFAULT ''
    );
  `);
  return db;
}

const DEFAULT_SETTINGS: PulseSettings = {
  enabled: false,
  publicPortrait: false,
  ollamaModel: "llama3.2",
};

export function pulseGetState(): {
  settings: PulseSettings;
  journal: PulseJournalRow[];
  cachedTrackCount: number;
} {
  let db: DatabaseSync | null = null;
  try {
    db = openPulseDb();
    const settingRows = db
      .prepare("SELECT key, value FROM pulse_settings")
      .all() as Array<{ key: string; value: string }>;
    const settings: PulseSettings = { ...DEFAULT_SETTINGS };
    for (const r of settingRows) {
      if (r.key === "enabled") settings.enabled = r.value === "true";
      if (r.key === "publicPortrait") settings.publicPortrait = r.value === "true";
      if (r.key === "ollamaModel" && r.value.trim()) settings.ollamaModel = r.value.trim();
    }

    const journalRows = db
      .prepare(
        "SELECT id, created_at, declared_mood, note, music_summary FROM pulse_journal ORDER BY created_at DESC LIMIT 60",
      )
      .all() as Array<{
      id: string;
      created_at: string;
      declared_mood: string;
      note: string;
      music_summary: string;
    }>;

    const countRow = db
      .prepare("SELECT COUNT(*) as c FROM pulse_track_cache")
      .get() as { c: number } | undefined;

    return {
      settings,
      journal: journalRows.map((j) => ({
        id: j.id,
        createdAt: j.created_at,
        declaredMood: j.declared_mood,
        note: j.note,
        musicSummary: j.music_summary,
      })),
      cachedTrackCount: Number(countRow?.c || 0),
    };
  } catch (err) {
    console.warn("[pulse-service] getState error:", err);
    return { settings: { ...DEFAULT_SETTINGS }, journal: [], cachedTrackCount: 0 };
  } finally {
    try {
      db?.close();
    } catch {}
  }
}

export function pulseSetSettings(partial: Partial<PulseSettings>): PulseSettings {
  let db: DatabaseSync | null = null;
  try {
    const current = pulseGetState().settings;
    const next: PulseSettings = {
      enabled: typeof partial.enabled === "boolean" ? partial.enabled : current.enabled,
      publicPortrait:
        typeof partial.publicPortrait === "boolean"
          ? partial.publicPortrait
          : current.publicPortrait,
      ollamaModel:
        typeof partial.ollamaModel === "string" && partial.ollamaModel.trim()
          ? partial.ollamaModel.trim()
          : current.ollamaModel,
    };
    db = openPulseDb();
    const stmt = db.prepare(
      "INSERT INTO pulse_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    );
    stmt.run("enabled", String(next.enabled));
    stmt.run("publicPortrait", String(next.publicPortrait));
    stmt.run("ollamaModel", next.ollamaModel);
    return next;
  } catch (err) {
    console.warn("[pulse-service] setSettings error:", err);
    return { ...DEFAULT_SETTINGS };
  } finally {
    try {
      db?.close();
    } catch {}
  }
}

export function pulseSaveTrackScores(
  input: PulseTrackCacheEntry | PulseTrackCacheEntry[],
): { ok: boolean } {
  const entries = (Array.isArray(input) ? input : [input]).filter(
    (e) => e && String(e.trackKey || "").trim(),
  );
  if (!entries.length) return { ok: false };
  let db: DatabaseSync | null = null;
  try {
    db = openPulseDb();
    const stmt = db.prepare(
      `INSERT INTO pulse_track_cache (track_key, scores_json, confidence, source_method, reasons_json, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(track_key) DO UPDATE SET
         scores_json = excluded.scores_json,
         confidence = excluded.confidence,
         source_method = excluded.source_method,
         reasons_json = excluded.reasons_json,
         updated_at = excluded.updated_at`,
    );
    const now = new Date().toISOString();
    for (const entry of entries) {
      stmt.run(
        String(entry.trackKey).trim(),
        JSON.stringify(entry.scores || {}),
        Number(entry.confidence || 60),
        String(entry.sourceMethod || "metadata"),
        JSON.stringify(entry.reasons || []),
        now,
      );
    }
    // Keep on-disk track classification cache bounded cleanly to the 5,000 most recent entries.
    db.exec(
      "DELETE FROM pulse_track_cache WHERE track_key NOT IN (SELECT track_key FROM pulse_track_cache ORDER BY updated_at DESC LIMIT 5000);",
    );
    return { ok: true };
  } catch {
    return { ok: false };
  } finally {
    try {
      db?.close();
    } catch {}
  }
}

export function pulseAddJournalEntry(input: {
  declaredMood: string;
  note: string;
  musicSummary: string;
}): PulseJournalRow | null {
  const mood = String(input.declaredMood || "").trim();
  if (!mood) return null;
  const row: PulseJournalRow = {
    id: `pj-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
    declaredMood: mood,
    note: String(input.note || "").trim().slice(0, 600),
    musicSummary: String(input.musicSummary || "").trim().slice(0, 400),
  };
  let db: DatabaseSync | null = null;
  try {
    db = openPulseDb();
    db.prepare(
      "INSERT INTO pulse_journal (id, created_at, declared_mood, note, music_summary) VALUES (?, ?, ?, ?, ?)",
    ).run(row.id, row.createdAt, row.declaredMood, row.note, row.musicSummary);
    return row;
  } catch {
    return null;
  } finally {
    try {
      db?.close();
    } catch {}
  }
}

export function pulseDeleteJournalEntry(id: string): { ok: boolean } {
  let db: DatabaseSync | null = null;
  try {
    db = openPulseDb();
    const res = db.prepare("DELETE FROM pulse_journal WHERE id = ?").run(String(id || ""));
    return { ok: Number(res.changes) > 0 };
  } catch {
    return { ok: false };
  } finally {
    try {
      db?.close();
    } catch {}
  }
}

/**
 * Deletes only Moodm Pulse's emotional cache & journal WITHOUT touching moodm.db listening history.
 */
export function pulseClearHistory(): { ok: boolean } {
  let db: DatabaseSync | null = null;
  try {
    db = openPulseDb();
    db.exec("DELETE FROM pulse_track_cache; DELETE FROM pulse_journal;");
    return { ok: true };
  } catch {
    return { ok: false };
  } finally {
    try {
      db?.close();
    } catch {}
  }
}

/**
 * Optional local Ollama summary describing musical character neutrally (never diagnosing the listener).
 */
export async function pulseGenerateOllamaInsight(summaryPayload: {
  periodLabel: string;
  topMoods?: Array<{ label: string; pct: number }>;
  summaryText?: string;
  nightRatioPct?: number;
  totalHours?: number;
  model?: string;
}): Promise<{
  ok: boolean;
  source: "ollama" | "local";
  model?: string;
  fallbackReason?: "offline" | "timeout" | "model_missing" | "error";
  text: string;
}> {
  const topMoods = Array.isArray(summaryPayload.topMoods) ? summaryPayload.topMoods : [];
  const totalHours = typeof summaryPayload.totalHours === "number" && Number.isFinite(summaryPayload.totalHours)
    ? summaryPayload.totalHours
    : 0;
  const nightRatioPct = typeof summaryPayload.nightRatioPct === "number" && Number.isFinite(summaryPayload.nightRatioPct)
    ? summaryPayload.nightRatioPct
    : 0;
  const tops = topMoods.length
    ? topMoods
        .slice(0, 3)
        .map((m) => `${m.label} (${m.pct}%)`)
        .join(", ")
    : String(summaryPayload.summaryText || "").trim();
  const fallback = tops
    ? topMoods.length
      ? `Durante ${summaryPayload.periodLabel}, la música con carácter ${topMoods[0]?.label?.toLowerCase() || "neutro"} lideró tus reproducciones (${totalHours.toFixed(1)} h ponderadas). Estos patrones describen el sonido de tu música, no tu estado personal.`
      : `Resumen local (${summaryPayload.periodLabel}): ${tops}. Estos patrones describen el carácter sonoro de tu música, no tu estado personal.`
    : "Aún no hay suficientes reproducciones activas para resumir patrones musicales.";

  const rawModel = (summaryPayload.model || "llama3.2").trim();
  const model = /^[a-zA-Z0-9._:/-]{1,64}$/.test(rawModel) ? rawModel : "llama3.2";

  // Check Ollama daemon health and model availability before waiting on generation
  const tagsController = new AbortController();
  const tagsTimer = setTimeout(() => tagsController.abort(), 2500);
  try {
    const tagsRes = await fetch("http://127.0.0.1:11434/api/tags", {
      method: "GET",
      signal: tagsController.signal,
    });
    if (!tagsRes.ok) {
      return { ok: true, source: "local", model, fallbackReason: "offline", text: fallback };
    }
    const tagsData = (await tagsRes.json().catch(() => null)) as { models?: Array<{ name?: string }> } | null;
    if (Array.isArray(tagsData?.models)) {
      const want = model.toLowerCase();
      const wantBase = want.split(":")[0];
      const hasModel = tagsData.models.some((m) => {
        const name = String(m?.name || "").toLowerCase();
        return name === want || name.split(":")[0] === wantBase;
      });
      if (!hasModel) {
        return { ok: true, source: "local", model, fallbackReason: "model_missing", text: fallback };
      }
    }
  } catch {
    return { ok: true, source: "local", model, fallbackReason: "offline", text: fallback };
  } finally {
    clearTimeout(tagsTimer);
  }

  const prompt = [
    "Eres Moodm Pulse. Resume en exactamente 2 oraciones claras en español el patrón del carácter emocional DE LA MÚSICA escuchada.",
    "REGLA ESTRICTA: Describe únicamente las características musicales (melancolía, euforia, calma, tensión, alegría, enfoque). NUNCA diagnostiques ni afirmes cómo se siente psicológicamente la persona.",
    `Periodo: ${summaryPayload.periodLabel}. Horas escuchadas: ${totalHours.toFixed(1)}.`,
    `Distribución normalizada: ${tops || "sin datos"}. Porcentaje nocturno: ${nightRatioPct}%.`,
  ].join("\n");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25_000);
  try {
    const res = await fetch("http://127.0.0.1:11434/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model, prompt, stream: false }),
      signal: controller.signal,
    });
    if (!res.ok) {
      return { ok: true, source: "local", model, fallbackReason: res.status === 404 ? "model_missing" : "error", text: fallback };
    }
    const data = (await res.json()) as { response?: string };
    const text = String(data?.response || "").trim();
    return text
      ? { ok: true, source: "ollama", model, text }
      : { ok: true, source: "local", model, fallbackReason: "error", text: fallback };
  } catch (err: unknown) {
    const isAbort = Boolean(err && typeof err === "object" && "name" in err && (err as { name?: string }).name === "AbortError");
    return { ok: true, source: "local", model, fallbackReason: isAbort ? "timeout" : "error", text: fallback };
  } finally {
    clearTimeout(timer);
  }
}
