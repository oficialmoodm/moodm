import { app } from "electron";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { DatabaseSync } from "node:sqlite";
import { fetchLastFmTrackInfo } from "./external-apis.js";

const execFileAsync = promisify(execFile);

const ALLOWED_AUDIO_EXTS = new Set([
  ".mp3",
  ".wav",
  ".flac",
  ".m4a",
  ".aac",
  ".ogg",
  ".opus",
  ".webm",
  ".aiff",
  ".aif",
  ".wma",
]);

const MB_USER_AGENT = "Moodm/14.5.0-UNDERTONE (soporte@moodm.app)";
let lastMbRequestAt = 0;

export interface UndertoneCreditsResult {
  found: boolean;
  mbid?: string;
  title?: string;
  releaseTitle?: string;
  releaseDate?: string;
  label?: string;
  producers: Array<{ name: string; role: string }>;
  composers: Array<{ name: string; role: string }>;
  engineers: Array<{ name: string; role: string }>;
  performers: Array<{ name: string; role: string }>;
  genres: string[];
  tags: string[];
  source: "musicbrainz" | "musicbrainz+lastfm" | "lastfm" | "unavailable";
  note?: string;
}

function getDbPath(): string {
  const userData = app.getPath("userData");
  fs.mkdirSync(userData, { recursive: true });
  return path.join(userData, "moodm-undertone.db");
}

function openUndertoneDb(): DatabaseSync {
  const db = new DatabaseSync(getDbPath());
  db.exec(`
    CREATE TABLE IF NOT EXISTS undertone_analyses (
      track_key TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      artist TEXT NOT NULL,
      album TEXT NOT NULL DEFAULT '',
      duration_sec REAL NOT NULL DEFAULT 0,
      bpm REAL NOT NULL DEFAULT 0,
      key_label TEXT NOT NULL DEFAULT '',
      energy_pct REAL NOT NULL DEFAULT 0,
      analysis_json TEXT NOT NULL,
      overrides_json TEXT NOT NULL DEFAULT '{}',
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS undertone_credits_cache (
      query_key TEXT PRIMARY KEY,
      payload_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS undertone_corrections (
      track_key TEXT PRIMARY KEY,
      bpm REAL,
      key_label TEXT,
      meter TEXT,
      tuning_hz REAL,
      chord_edits_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS undertone_notes (
      id TEXT PRIMARY KEY,
      track_key TEXT NOT NULL,
      time_sec REAL NOT NULL DEFAULT 0,
      end_sec REAL,
      category TEXT NOT NULL DEFAULT 'general',
      text TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS undertone_snapshots (
      id TEXT PRIMARY KEY,
      track_key TEXT NOT NULL,
      name TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS undertone_practice_presets (
      id TEXT PRIMARY KEY,
      track_key TEXT NOT NULL,
      name TEXT NOT NULL,
      config_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS undertone_play_sessions (
      id TEXT PRIMARY KEY,
      track_key TEXT NOT NULL,
      title TEXT NOT NULL,
      instrument TEXT NOT NULL,
      mode TEXT NOT NULL,
      input_source TEXT NOT NULL,
      score_pct REAL NOT NULL DEFAULT 0,
      pitch_accuracy_pct REAL NOT NULL DEFAULT 0,
      rhythm_accuracy_pct REAL NOT NULL DEFAULT 0,
      early_count INTEGER NOT NULL DEFAULT 0,
      late_count INTEGER NOT NULL DEFAULT 0,
      wrong_pitch_count INTEGER NOT NULL DEFAULT 0,
      missing_count INTEGER NOT NULL DEFAULT 0,
      uncertain_count INTEGER NOT NULL DEFAULT 0,
      duration_practiced_sec REAL NOT NULL DEFAULT 0,
      tempo_scale REAL NOT NULL DEFAULT 1,
      problem_measures_json TEXT NOT NULL DEFAULT '[]',
      notes_feedback_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS undertone_play_calibration (
      device_key TEXT PRIMARY KEY,
      input_source TEXT NOT NULL,
      noise_floor_db REAL NOT NULL DEFAULT -52,
      latency_ms REAL NOT NULL DEFAULT 25,
      reference_hz REAL NOT NULL DEFAULT 440,
      updated_at TEXT NOT NULL
    );
  `);
  return db;
}

export function undertoneGetAnalysis(trackKey: string): {
  analysis: Record<string, unknown> | null;
  overrides: Record<string, unknown> | null;
  corrections?: Record<string, unknown> | null;
  notes?: Array<Record<string, unknown>>;
  snapshots?: Array<Record<string, unknown>>;
  practicePresets?: Array<Record<string, unknown>>;
  updatedAt?: string;
} {
  const cleanKey = trackKey.trim();
  if (!cleanKey) return { analysis: null, overrides: null };
  let db: DatabaseSync | null = null;
  try {
    db = openUndertoneDb();
    const row = db
      .prepare(
        "SELECT analysis_json, overrides_json, updated_at FROM undertone_analyses WHERE track_key = ?",
      )
      .get(cleanKey) as
      | { analysis_json: string; overrides_json: string; updated_at: string }
      | undefined;

    const corrRow = db
      .prepare(
        "SELECT bpm, key_label, meter, tuning_hz, chord_edits_json, updated_at FROM undertone_corrections WHERE track_key = ?",
      )
      .get(cleanKey) as
      | {
          bpm: number | null;
          key_label: string | null;
          meter: string | null;
          tuning_hz: number | null;
          chord_edits_json: string;
          updated_at: string;
        }
      | undefined;

    const notesRows = db
      .prepare(
        "SELECT id, track_key, time_sec, end_sec, category, text, created_at FROM undertone_notes WHERE track_key = ? ORDER BY time_sec ASC",
      )
      .all(cleanKey) as Array<{
      id: string;
      track_key: string;
      time_sec: number;
      end_sec: number | null;
      category: string;
      text: string;
      created_at: string;
    }>;

    const snapRows = db
      .prepare(
        "SELECT id, track_key, name, payload_json, created_at FROM undertone_snapshots WHERE track_key = ? ORDER BY created_at DESC",
      )
      .all(cleanKey) as Array<{
      id: string;
      track_key: string;
      name: string;
      payload_json: string;
      created_at: string;
    }>;

    const practiceRows = db
      .prepare(
        "SELECT id, track_key, name, config_json, created_at FROM undertone_practice_presets WHERE track_key = ? ORDER BY created_at DESC",
      )
      .all(cleanKey) as Array<{
      id: string;
      track_key: string;
      name: string;
      config_json: string;
      created_at: string;
    }>;

    const corrections = corrRow
      ? {
          trackKey: cleanKey,
          bpm: corrRow.bpm ?? undefined,
          keyLabel: corrRow.key_label ?? undefined,
          meter: corrRow.meter ?? undefined,
          tuningHz: corrRow.tuning_hz ?? undefined,
          chordEdits: corrRow.chord_edits_json ? JSON.parse(corrRow.chord_edits_json) : [],
          updatedAt: corrRow.updated_at,
        }
      : null;

    const notes = notesRows.map((n) => ({
      id: n.id,
      trackKey: n.track_key,
      timeSec: n.time_sec,
      endSec: n.end_sec ?? undefined,
      category: n.category,
      text: n.text,
      createdAt: n.created_at,
    }));

    const snapshots = snapRows.map((s) => ({
      id: s.id,
      trackKey: s.track_key,
      name: s.name,
      ...(s.payload_json ? JSON.parse(s.payload_json) : {}),
      createdAt: s.created_at,
    }));

    const practicePresets = practiceRows.map((p) => ({
      id: p.id,
      trackKey: p.track_key,
      name: p.name,
      ...(p.config_json ? JSON.parse(p.config_json) : {}),
      createdAt: p.created_at,
    }));

    if (!row) {
      return {
        analysis: null,
        overrides: null,
        corrections,
        notes,
        snapshots,
        practicePresets,
      };
    }

    return {
      analysis: JSON.parse(row.analysis_json),
      overrides: row.overrides_json ? JSON.parse(row.overrides_json) : null,
      corrections,
      notes,
      snapshots,
      practicePresets,
      updatedAt: row.updated_at,
    };
  } catch (err) {
    console.warn("[undertone-service] getAnalysis error:", err);
    return { analysis: null, overrides: null };
  } finally {
    try {
      db?.close();
    } catch {}
  }
}

export function undertoneSaveAnalysis(input: {
  trackKey: string;
  title: string;
  artist: string;
  album?: string;
  durationSec?: number;
  bpm?: number;
  keyLabel?: string;
  energyPct?: number;
  analysis: Record<string, unknown>;
  overrides?: Record<string, unknown> | null;
}): { ok: boolean } {
  const key = String(input.trackKey || "").trim();
  if (!key) return { ok: false };
  let db: DatabaseSync | null = null;
  try {
    db = openUndertoneDb();
    const existing = db
      .prepare("SELECT overrides_json FROM undertone_analyses WHERE track_key = ?")
      .get(key) as { overrides_json?: string } | undefined;
    const overridesJson =
      input.overrides !== undefined
        ? JSON.stringify(input.overrides || {})
        : existing?.overrides_json || "{}";
    const now = new Date().toISOString();
    db.prepare(
      `
      INSERT INTO undertone_analyses (
        track_key, title, artist, album, duration_sec, bpm, key_label, energy_pct, analysis_json, overrides_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(track_key) DO UPDATE SET
        title = excluded.title,
        artist = excluded.artist,
        album = excluded.album,
        duration_sec = excluded.duration_sec,
        bpm = excluded.bpm,
        key_label = excluded.key_label,
        energy_pct = excluded.energy_pct,
        analysis_json = excluded.analysis_json,
        overrides_json = excluded.overrides_json,
        updated_at = excluded.updated_at
    `,
    ).run(
      key,
      String(input.title || "Sin título"),
      String(input.artist || "Artista desconocido"),
      String(input.album || ""),
      Number(input.durationSec || 0),
      Number(input.bpm || 0),
      String(input.keyLabel || ""),
      Number(input.energyPct || 0),
      JSON.stringify(input.analysis || {}),
      overridesJson,
      now,
    );
    return { ok: true };
  } catch (err) {
    console.warn("[undertone-service] saveAnalysis error:", err);
    return { ok: false };
  } finally {
    try {
      db?.close();
    } catch {}
  }
}

export function undertoneSaveOverrides(
  trackKey: string,
  overrides: Record<string, unknown>,
): { ok: boolean } {
  const key = String(trackKey || "").trim();
  if (!key) return { ok: false };
  let db: DatabaseSync | null = null;
  try {
    db = openUndertoneDb();
    const res = db
      .prepare(
        "UPDATE undertone_analyses SET overrides_json = ?, updated_at = ? WHERE track_key = ?",
      )
      .run(JSON.stringify(overrides || {}), new Date().toISOString(), key);
    return { ok: Number(res.changes) > 0 };
  } catch (err) {
    console.warn("[undertone-service] saveOverrides error:", err);
    return { ok: false };
  } finally {
    try {
      db?.close();
    } catch {}
  }
}

export function undertoneListAnalyses(): Array<{
  trackKey: string;
  title: string;
  artist: string;
  album: string;
  durationSec: number;
  bpm: number;
  keyLabel: string;
  energyPct: number;
  updatedAt: string;
}> {
  let db: DatabaseSync | null = null;
  try {
    db = openUndertoneDb();
    const rows = db
      .prepare(
        `
      SELECT track_key, title, artist, album, duration_sec, bpm, key_label, energy_pct, updated_at
      FROM undertone_analyses
      ORDER BY updated_at DESC
      LIMIT 40
    `,
      )
      .all() as Array<{
      track_key: string;
      title: string;
      artist: string;
      album: string;
      duration_sec: number;
      bpm: number;
      key_label: string;
      energy_pct: number;
      updated_at: string;
    }>;
    return rows.map((r) => ({
      trackKey: r.track_key,
      title: r.title,
      artist: r.artist,
      album: r.album,
      durationSec: r.duration_sec,
      bpm: r.bpm,
      keyLabel: r.key_label,
      energyPct: r.energy_pct,
      updatedAt: r.updated_at,
    }));
  } catch {
    return [];
  } finally {
    try {
      db?.close();
    } catch {}
  }
}

export function undertoneSaveCorrections(input: {
  trackKey: string;
  bpm?: number;
  keyLabel?: string;
  meter?: string;
  tuningHz?: number;
  chordEdits?: Array<Record<string, unknown>>;
}): { ok: boolean } {
  const key = String(input?.trackKey || "").trim();
  if (!key) return { ok: false };
  let db: DatabaseSync | null = null;
  try {
    db = openUndertoneDb();
    db.prepare(
      `
      INSERT INTO undertone_corrections (track_key, bpm, key_label, meter, tuning_hz, chord_edits_json, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(track_key) DO UPDATE SET
        bpm = excluded.bpm,
        key_label = excluded.key_label,
        meter = excluded.meter,
        tuning_hz = excluded.tuning_hz,
        chord_edits_json = excluded.chord_edits_json,
        updated_at = excluded.updated_at
    `,
    ).run(
      key,
      typeof input.bpm === "number" ? input.bpm : null,
      input.keyLabel ?? null,
      input.meter ?? null,
      typeof input.tuningHz === "number" ? input.tuningHz : null,
      JSON.stringify(Array.isArray(input.chordEdits) ? input.chordEdits : []),
      new Date().toISOString(),
    );
    return { ok: true };
  } catch (err) {
    console.warn("[undertone-service] saveCorrections error:", err);
    return { ok: false };
  } finally {
    try {
      db?.close();
    } catch {}
  }
}

export function undertoneSaveNote(input: {
  id: string;
  trackKey: string;
  timeSec: number;
  endSec?: number;
  category?: string;
  text: string;
}): { ok: boolean } {
  const key = String(input?.trackKey || "").trim();
  const id = String(input?.id || "").trim();
  if (!key || !id || !String(input?.text || "").trim()) return { ok: false };
  let db: DatabaseSync | null = null;
  try {
    db = openUndertoneDb();
    db.prepare(
      `
      INSERT INTO undertone_notes (id, track_key, time_sec, end_sec, category, text, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        time_sec = excluded.time_sec,
        end_sec = excluded.end_sec,
        category = excluded.category,
        text = excluded.text
    `,
    ).run(
      id,
      key,
      Number(input.timeSec || 0),
      typeof input.endSec === "number" ? input.endSec : null,
      String(input.category || "general"),
      String(input.text).trim(),
      new Date().toISOString(),
    );
    return { ok: true };
  } catch (err) {
    console.warn("[undertone-service] saveNote error:", err);
    return { ok: false };
  } finally {
    try {
      db?.close();
    } catch {}
  }
}

export function undertoneDeleteNote(id: string): { ok: boolean } {
  if (!String(id || "").trim()) return { ok: false };
  let db: DatabaseSync | null = null;
  try {
    db = openUndertoneDb();
    db.prepare("DELETE FROM undertone_notes WHERE id = ?").run(String(id).trim());
    return { ok: true };
  } catch {
    return { ok: false };
  } finally {
    try {
      db?.close();
    } catch {}
  }
}

export function undertoneSaveSnapshot(input: {
  id: string;
  trackKey: string;
  name: string;
  abOriginal: boolean;
  stems: Record<string, unknown>;
}): { ok: boolean } {
  const key = String(input?.trackKey || "").trim();
  const id = String(input?.id || "").trim();
  if (!key || !id) return { ok: false };
  let db: DatabaseSync | null = null;
  try {
    db = openUndertoneDb();
    db.prepare(
      `
      INSERT INTO undertone_snapshots (id, track_key, name, payload_json, created_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        payload_json = excluded.payload_json
    `,
    ).run(
      id,
      key,
      String(input.name || "Snapshot"),
      JSON.stringify({ abOriginal: Boolean(input.abOriginal), stems: input.stems || {} }),
      new Date().toISOString(),
    );
    return { ok: true };
  } catch (err) {
    console.warn("[undertone-service] saveSnapshot error:", err);
    return { ok: false };
  } finally {
    try {
      db?.close();
    } catch {}
  }
}

export function undertoneDeleteSnapshot(id: string): { ok: boolean } {
  if (!String(id || "").trim()) return { ok: false };
  let db: DatabaseSync | null = null;
  try {
    db = openUndertoneDb();
    db.prepare("DELETE FROM undertone_snapshots WHERE id = ?").run(String(id).trim());
    return { ok: true };
  } catch {
    return { ok: false };
  } finally {
    try {
      db?.close();
    } catch {}
  }
}

export function undertoneSavePracticePreset(input: {
  id: string;
  trackKey: string;
  name: string;
  config: Record<string, unknown>;
}): { ok: boolean } {
  const key = String(input?.trackKey || "").trim();
  const id = String(input?.id || "").trim();
  if (!key || !id) return { ok: false };
  let db: DatabaseSync | null = null;
  try {
    db = openUndertoneDb();
    db.prepare(
      `
      INSERT INTO undertone_practice_presets (id, track_key, name, config_json, created_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        config_json = excluded.config_json
    `,
    ).run(
      id,
      key,
      String(input.name || "Ejercicio"),
      JSON.stringify(input.config || {}),
      new Date().toISOString(),
    );
    return { ok: true };
  } catch (err) {
    console.warn("[undertone-service] savePracticePreset error:", err);
    return { ok: false };
  } finally {
    try {
      db?.close();
    } catch {}
  }
}

export function undertoneDeletePracticePreset(id: string): { ok: boolean } {
  if (!String(id || "").trim()) return { ok: false };
  let db: DatabaseSync | null = null;
  try {
    db = openUndertoneDb();
    db.prepare("DELETE FROM undertone_practice_presets WHERE id = ?").run(String(id).trim());
    return { ok: true };
  } catch {
    return { ok: false };
  } finally {
    try {
      db?.close();
    } catch {}
  }
}

const ALLOWED_SCORE_EXTS = new Set([
  ".musicxml",
  ".xml",
  ".mxl",
  ".gp",
  ".gp3",
  ".gp4",
  ".gp5",
  ".gpx",
  ".gp7",
  ".mid",
  ".midi",
  ".tex",
]);

export function undertonePlaySaveSession(input: {
  id: string;
  trackKey: string;
  title: string;
  instrument: string;
  mode: string;
  inputSource: string;
  scorePct: number;
  pitchAccuracyPct: number;
  rhythmAccuracyPct: number;
  earlyCount: number;
  lateCount: number;
  wrongPitchCount: number;
  missingCount: number;
  uncertainCount: number;
  durationPracticedSec: number;
  tempoScale: number;
  problemMeasures: unknown[];
  notesFeedback?: unknown[];
  createdAt?: string;
}): { ok: boolean } {
  const id = String(input?.id || "").trim();
  const trackKey = String(input?.trackKey || "").trim();
  if (!id || !trackKey) return { ok: false };
  let db: DatabaseSync | null = null;
  try {
    db = openUndertoneDb();
    db.prepare(
      `
      INSERT INTO undertone_play_sessions (
        id, track_key, title, instrument, mode, input_source,
        score_pct, pitch_accuracy_pct, rhythm_accuracy_pct,
        early_count, late_count, wrong_pitch_count, missing_count, uncertain_count,
        duration_practiced_sec, tempo_scale, problem_measures_json, notes_feedback_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        score_pct = excluded.score_pct,
        pitch_accuracy_pct = excluded.pitch_accuracy_pct,
        rhythm_accuracy_pct = excluded.rhythm_accuracy_pct,
        early_count = excluded.early_count,
        late_count = excluded.late_count,
        wrong_pitch_count = excluded.wrong_pitch_count,
        missing_count = excluded.missing_count,
        uncertain_count = excluded.uncertain_count,
        duration_practiced_sec = excluded.duration_practiced_sec,
        problem_measures_json = excluded.problem_measures_json,
        notes_feedback_json = excluded.notes_feedback_json
    `,
    ).run(
      id,
      trackKey,
      String(input.title || "Sesión UNDERTONE Play"),
      String(input.instrument || "guitar"),
      String(input.mode || "practice"),
      String(input.inputSource || "microphone"),
      Number(input.scorePct || 0),
      Number(input.pitchAccuracyPct || 0),
      Number(input.rhythmAccuracyPct || 0),
      Math.round(Number(input.earlyCount || 0)),
      Math.round(Number(input.lateCount || 0)),
      Math.round(Number(input.wrongPitchCount || 0)),
      Math.round(Number(input.missingCount || 0)),
      Math.round(Number(input.uncertainCount || 0)),
      Number(input.durationPracticedSec || 0),
      Number(input.tempoScale || 1),
      JSON.stringify(Array.isArray(input.problemMeasures) ? input.problemMeasures.slice(0, 48) : []),
      JSON.stringify(Array.isArray(input.notesFeedback) ? input.notesFeedback.slice(0, 120) : []),
      String(input.createdAt || new Date().toISOString()),
    );
    return { ok: true };
  } catch (err) {
    console.warn("[undertone-service] playSaveSession error:", err);
    return { ok: false };
  } finally {
    try {
      db?.close();
    } catch {}
  }
}

export function undertonePlayListSessions(trackKey?: string): Array<{
  id: string;
  trackKey: string;
  title: string;
  instrument: string;
  mode: string;
  inputSource: string;
  scorePct: number;
  pitchAccuracyPct: number;
  rhythmAccuracyPct: number;
  earlyCount: number;
  lateCount: number;
  wrongPitchCount: number;
  missingCount: number;
  uncertainCount: number;
  durationPracticedSec: number;
  tempoScale: number;
  problemMeasures: unknown[];
  createdAt: string;
}> {
  let db: DatabaseSync | null = null;
  try {
    db = openUndertoneDb();
    const clean = String(trackKey || "").trim();
    const rows = (
      clean
        ? db
            .prepare(
              "SELECT * FROM undertone_play_sessions WHERE track_key = ? ORDER BY created_at DESC LIMIT 60",
            )
            .all(clean)
        : db.prepare("SELECT * FROM undertone_play_sessions ORDER BY created_at DESC LIMIT 100").all()
    ) as Array<Record<string, any>>;

    return rows.map((r) => ({
      id: r.id,
      trackKey: r.track_key,
      title: r.title,
      instrument: r.instrument,
      mode: r.mode,
      inputSource: r.input_source,
      scorePct: r.score_pct,
      pitchAccuracyPct: r.pitch_accuracy_pct,
      rhythmAccuracyPct: r.rhythm_accuracy_pct,
      earlyCount: r.early_count,
      lateCount: r.late_count,
      wrongPitchCount: r.wrong_pitch_count,
      missingCount: r.missing_count,
      uncertainCount: r.uncertain_count,
      durationPracticedSec: r.duration_practiced_sec,
      tempoScale: r.tempo_scale,
      problemMeasures: r.problem_measures_json ? JSON.parse(r.problem_measures_json) : [],
      createdAt: r.created_at,
    }));
  } catch (err) {
    console.warn("[undertone-service] playListSessions error:", err);
    return [];
  } finally {
    try {
      db?.close();
    } catch {}
  }
}

export function undertonePlaySaveCalibration(input: {
  deviceKey: string;
  inputSource: string;
  noiseFloorDb: number;
  latencyMs: number;
  referenceHz: number;
}): { ok: boolean } {
  const deviceKey = String(input?.deviceKey || "default").trim();
  if (!deviceKey) return { ok: false };
  let db: DatabaseSync | null = null;
  try {
    db = openUndertoneDb();
    db.prepare(
      `
      INSERT INTO undertone_play_calibration (device_key, input_source, noise_floor_db, latency_ms, reference_hz, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(device_key) DO UPDATE SET
        input_source = excluded.input_source,
        noise_floor_db = excluded.noise_floor_db,
        latency_ms = excluded.latency_ms,
        reference_hz = excluded.reference_hz,
        updated_at = excluded.updated_at
    `,
    ).run(
      deviceKey,
      String(input.inputSource || "microphone"),
      Number(input.noiseFloorDb ?? -52),
      Number(input.latencyMs ?? 25),
      Number(input.referenceHz ?? 440),
      new Date().toISOString(),
    );
    return { ok: true };
  } catch (err) {
    console.warn("[undertone-service] playSaveCalibration error:", err);
    return { ok: false };
  } finally {
    try {
      db?.close();
    } catch {}
  }
}

export function undertonePlayGetCalibration(deviceKey = "default"): {
  deviceKey: string;
  inputSource: string;
  noiseFloorDb: number;
  latencyMs: number;
  referenceHz: number;
  updatedAt?: string;
} {
  let db: DatabaseSync | null = null;
  try {
    db = openUndertoneDb();
    const row = db
      .prepare(
        "SELECT device_key, input_source, noise_floor_db, latency_ms, reference_hz, updated_at FROM undertone_play_calibration WHERE device_key = ?",
      )
      .get(String(deviceKey || "default")) as Record<string, any> | undefined;
    if (!row) {
      return {
        deviceKey: String(deviceKey || "default"),
        inputSource: "microphone",
        noiseFloorDb: -52,
        latencyMs: 25,
        referenceHz: 440,
      };
    }
    return {
      deviceKey: row.device_key,
      inputSource: row.input_source,
      noiseFloorDb: row.noise_floor_db,
      latencyMs: row.latency_ms,
      referenceHz: row.reference_hz,
      updatedAt: row.updated_at,
    };
  } catch {
    return {
      deviceKey: String(deviceKey || "default"),
      inputSource: "microphone",
      noiseFloorDb: -52,
      latencyMs: 25,
      referenceHz: 440,
    };
  } finally {
    try {
      db?.close();
    } catch {}
  }
}

export function undertonePlayReadScoreFile(filePath: string): {
  ok: boolean;
  fileName?: string;
  ext?: string;
  base64?: string;
  sizeBytes?: number;
  error?: string;
} {
  const target = String(filePath || "").trim();
  if (!target || !fs.existsSync(target)) {
    return { ok: false, error: "Archivo de partitura/tablatura no encontrado." };
  }
  const ext = path.extname(target).toLowerCase();
  if (!ALLOWED_SCORE_EXTS.has(ext)) {
    return {
      ok: false,
      error: "Formato no compatible. Usa MusicXML (.musicxml, .xml, .mxl), Guitar Pro (.gp, .gp3-.gp7, .gpx), AlphaTex (.tex) o MIDI (.mid).",
    };
  }
  const stat = fs.statSync(target);
  if (stat.size <= 0 || stat.size > 25 * 1024 * 1024) {
    return { ok: false, error: "La partitura supera 25 MB o está vacía." };
  }
  try {
    const buf = fs.readFileSync(target);
    return {
      ok: true,
      fileName: path.basename(target),
      ext,
      base64: buf.toString("base64"),
      sizeBytes: buf.length,
    };
  } catch (err: any) {
    return { ok: false, error: err?.message || "No se pudo leer la partitura." };
  }
}

async function mbFetch(url: string): Promise<any | null> {
  const waitMs = Math.max(0, 1050 - (Date.now() - lastMbRequestAt));
  if (waitMs > 0) {
    await new Promise((r) => setTimeout(r, waitMs));
  }
  lastMbRequestAt = Date.now();
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": MB_USER_AGENT,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function dedupeCredits(list: Array<{ name: string; role: string }>) {
  const map = new Map<string, { name: string; role: string }>();
  for (const item of list) {
    const name = item.name.trim();
    if (!name) continue;
    const key = name.toLowerCase();
    const existing = map.get(key);
    if (!existing) {
      map.set(key, { name, role: item.role });
    } else if (item.role && !existing.role.toLowerCase().includes(item.role.toLowerCase())) {
      existing.role = `${existing.role}, ${item.role}`;
    }
  }
  return Array.from(map.values());
}

export async function undertoneFetchCredits(
  title: string,
  artist: string,
  album?: string,
): Promise<UndertoneCreditsResult> {
  const cleanTitle = String(title || "").trim();
  const cleanArtist = String(artist || "").trim();
  const cleanAlbum = String(album || "").trim();
  if (!cleanTitle || !cleanArtist) {
    return {
      found: false,
      producers: [],
      composers: [],
      engineers: [],
      performers: [],
      genres: [],
      tags: [],
      source: "unavailable",
    };
  }

  const queryKey = `${cleanArtist.toLowerCase()}::${cleanTitle.toLowerCase()}`;
  let db: DatabaseSync | null = null;
  try {
    db = openUndertoneDb();
    const cached = db
      .prepare("SELECT payload_json, updated_at FROM undertone_credits_cache WHERE query_key = ?")
      .get(queryKey) as { payload_json: string; updated_at: string } | undefined;
    if (cached) {
      const ageMs = Date.now() - Date.parse(cached.updated_at);
      if (Number.isFinite(ageMs) && ageMs < 7 * 24 * 60 * 60 * 1000) {
        return JSON.parse(cached.payload_json) as UndertoneCreditsResult;
      }
    }
  } catch {} finally {
    try {
      db?.close();
    } catch {}
  }

  const producers: Array<{ name: string; role: string }> = [];
  const composers: Array<{ name: string; role: string }> = [];
  const engineers: Array<{ name: string; role: string }> = [];
  const performers: Array<{ name: string; role: string }> = [];
  const genres = new Set<string>();
  const tags = new Set<string>();

  let mbid: string | undefined;
  let releaseTitle = cleanAlbum;
  let releaseDate = "";
  let label = "";

  const sanitizedTitle = cleanTitle.replace(/"/g, "");
  const sanitizedArtist = cleanArtist.replace(/"/g, "");
  const searchQuery = `recording:"${sanitizedTitle}" AND artist:"${sanitizedArtist}"`;
  const searchJson = await mbFetch(
    `https://musicbrainz.org/ws/2/recording/?query=${encodeURIComponent(searchQuery)}&limit=3&fmt=json`,
  );

  const recordingHit = Array.isArray(searchJson?.recordings) ? searchJson.recordings[0] : null;
  if (recordingHit?.id) {
    mbid = String(recordingHit.id);
    const firstRel = Array.isArray(recordingHit.releases) ? recordingHit.releases[0] : null;
    if (firstRel?.title && !releaseTitle) releaseTitle = String(firstRel.title);
    if (firstRel?.date) releaseDate = String(firstRel.date);

    const detailJson = await mbFetch(
      `https://musicbrainz.org/ws/2/recording/${encodeURIComponent(mbid)}?inc=artist-credits+releases+work-rels+artist-rels+tags+genres&fmt=json`,
    );

    const collectRelations = (rels: any[]) => {
      for (const rel of rels) {
        const artistName = rel?.artist?.name ? String(rel.artist.name) : "";
        if (!artistName) continue;
        const type = String(rel.type || "").toLowerCase();
        const attrs = Array.isArray(rel.attributes) ? rel.attributes.join(", ") : "";
        const roleLabel = attrs ? `${rel.type} (${attrs})` : String(rel.type || "Colaborador");

        if (type.includes("producer")) {
          producers.push({ name: artistName, role: roleLabel });
        } else if (
          type.includes("composer") ||
          type.includes("writer") ||
          type.includes("lyricist") ||
          type.includes("arranger")
        ) {
          composers.push({ name: artistName, role: roleLabel });
        } else if (
          type.includes("engineer") ||
          type.includes("mix") ||
          type.includes("master") ||
          type.includes("programming") ||
          type.includes("recording")
        ) {
          engineers.push({ name: artistName, role: roleLabel });
        } else {
          performers.push({ name: artistName, role: roleLabel });
        }
      }
    };

    if (detailJson) {
      if (Array.isArray(detailJson.relations)) {
        collectRelations(detailJson.relations);
        // Inspect linked Work relations for composer/lyricist credits when present
        const workRel = detailJson.relations.find((r: any) => r["target-type"] === "work" && r.work?.id);
        if (workRel?.work?.id) {
          const workJson = await mbFetch(
            `https://musicbrainz.org/ws/2/work/${encodeURIComponent(workRel.work.id)}?inc=artist-rels+tags&fmt=json`,
          );
          if (Array.isArray(workJson?.relations)) {
            collectRelations(workJson.relations);
          }
        }
      }
      if (Array.isArray(detailJson.genres)) {
        for (const g of detailJson.genres) if (g?.name) genres.add(String(g.name));
      }
      if (Array.isArray(detailJson.tags)) {
        for (const t of detailJson.tags) if (t?.name) tags.add(String(t.name));
      }
      if (Array.isArray(detailJson.releases) && detailJson.releases[0]) {
        const rel = detailJson.releases[0];
        if (rel.title) releaseTitle = String(rel.title);
        if (rel.date) releaseDate = String(rel.date);
        const li = Array.isArray(rel["label-info"]) ? rel["label-info"][0] : null;
        if (li?.label?.name) label = String(li.label.name);
      }
    }
  }

  const lfm = await fetchLastFmTrackInfo(cleanTitle, cleanArtist).catch(() => null);
  if (lfm?.tags?.length) {
    for (const tag of lfm.tags) tags.add(tag);
  }
  if (lfm?.album && !releaseTitle) {
    releaseTitle = lfm.album;
  }

  const hasMb = Boolean(mbid);
  const hasLfm = Boolean(lfm);
  const result: UndertoneCreditsResult = {
    found: hasMb || hasLfm,
    mbid,
    title: cleanTitle,
    releaseTitle: releaseTitle || undefined,
    releaseDate: releaseDate || undefined,
    label: label || undefined,
    producers: dedupeCredits(producers),
    composers: dedupeCredits(composers),
    engineers: dedupeCredits(engineers),
    performers: dedupeCredits(performers),
    genres: Array.from(genres).slice(0, 8),
    tags: Array.from(tags).slice(0, 10),
    source: hasMb && hasLfm ? "musicbrainz+lastfm" : hasMb ? "musicbrainz" : hasLfm ? "lastfm" : "unavailable",
    note: hasMb
      ? "Créditos públicos recuperados desde MusicBrainz y enriquecidos con Last.fm."
      : hasLfm
        ? "Etiquetas públicas de Last.fm; MusicBrainz no tiene ficha detallada publicada para esta pista."
        : "No se encontraron créditos publicados en MusicBrainz o sin conexión.",
  };

  let saveDb: DatabaseSync | null = null;
  try {
    saveDb = openUndertoneDb();
    saveDb
      .prepare(
        `
      INSERT INTO undertone_credits_cache (query_key, payload_json, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(query_key) DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at
    `,
      )
      .run(queryKey, JSON.stringify(result), new Date().toISOString());
  } catch {} finally {
    try {
      saveDb?.close();
    } catch {}
  }

  return result;
}

export async function undertoneReadLocalAudio(filePath: string): Promise<{
  ok: boolean;
  fileName?: string;
  format?: string;
  mimeType?: string;
  base64?: string;
  sizeBytes?: number;
  error?: string;
}> {
  const target = String(filePath || "").trim();
  if (!target || !fs.existsSync(target)) {
    return { ok: false, error: "Archivo de audio no encontrado." };
  }
  const ext = path.extname(target).toLowerCase();
  if (!ALLOWED_AUDIO_EXTS.has(ext)) {
    return { ok: false, error: "Formato de audio no compatible." };
  }

  const stat = fs.statSync(target);
  if (stat.size <= 0 || stat.size > 160 * 1024 * 1024) {
    return { ok: false, error: "El archivo supera el límite de 160 MB o está vacío." };
  }

  const nativeBrowserPlayable = new Set([".mp3", ".wav", ".m4a", ".aac", ".ogg", ".opus", ".webm", ".flac"]);
  if (nativeBrowserPlayable.has(ext)) {
    try {
      const buf = fs.readFileSync(target);
      const mimeMap: Record<string, string> = {
        ".mp3": "audio/mpeg",
        ".wav": "audio/wav",
        ".flac": "audio/flac",
        ".m4a": "audio/mp4",
        ".aac": "audio/aac",
        ".ogg": "audio/ogg",
        ".opus": "audio/opus",
        ".webm": "audio/webm",
      };
      return {
        ok: true,
        fileName: path.basename(target),
        format: ext.replace(".", "").toUpperCase(),
        mimeType: mimeMap[ext] || "audio/wav",
        base64: buf.toString("base64"),
        sizeBytes: buf.length,
      };
    } catch (err: any) {
      return { ok: false, error: err?.message || "No se pudo leer el archivo." };
    }
  }

  // Fallback transcoding via local FFmpeg when present (.wma / .aiff)
  const tmpOut = path.join(os.tmpdir(), `moodm-undertone-${Date.now()}.wav`);
  try {
    await execFileAsync(
      "ffmpeg",
      ["-y", "-i", target, "-vn", "-ac", "2", "-ar", "44100", "-f", "wav", tmpOut],
      { timeout: 30000, windowsHide: true },
    );
    const wav = fs.readFileSync(tmpOut);
    return {
      ok: true,
      fileName: path.basename(target),
      format: ext.replace(".", "").toUpperCase(),
      mimeType: "audio/wav",
      base64: wav.toString("base64"),
      sizeBytes: wav.length,
    };
  } catch {
    return { ok: false, error: "FFmpeg no disponible o no pudo decodificar este formato." };
  } finally {
    try {
      if (fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut);
    } catch {}
  }
}
