import { app, BrowserWindow, desktopCapturer, dialog, ipcMain, session, shell } from "electron";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import crypto from "node:crypto";
import { spawn, execFileSync, type ChildProcess } from "node:child_process";

export type AsrEngineId = "whisper-turbo" | "whisper-small" | "whisper-cpp" | "qwen3-asr";

export interface GeneratedLyricsMeta {
  canonicalKey?: string;
  trackKey: string;
  title: string;
  artist: string;
  engine: AsrEngineId;
  model: string;
  useDemucs: boolean;
  language: string;
  generated: true;
  edited: boolean;
  cloudSynced?: boolean;
  hasCachedAudio: boolean;
  updatedAt: string;
  lrcPath: string;
}

export interface AsrStatusInfo {
  ready: boolean;
  pythonPath: string | null;
  ffmpegPath: string | null;
  whisperCppPath: string | null;
  cudaAvailable: boolean;
  gpuName: string;
  engines: {
    whisperTurbo: boolean;
    whisperSmall: boolean;
    whisperCpp: boolean;
    qwen3Asr: boolean;
  };
  demucsAvailable: boolean;
  storageDir: string;
}

export interface TranscribeRequest {
  trackKey: string;
  title: string;
  artist: string;
  audioBase64?: string;
  audioExt?: string;
  audioFilePath?: string;
  useCachedAudio?: boolean;
  startOffsetSec?: number;
  engine: AsrEngineId;
  useDemucs: boolean;
  language: string;
}

const ASR_PYTHON_SCRIPT = `# -*- coding: utf-8 -*-
import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile

def emit(stage, percent, detail=""):
    print("MOODM_PROGRESS:" + json.dumps({"stage": stage, "percent": percent, "detail": detail}, ensure_ascii=False), flush=True)

def fmt_lrc_ts(sec):
    sec = max(0.0, float(sec))
    m = int(sec // 60)
    s = sec - m * 60
    return f"{m:02d}:{s:05.2f}"

def build_enhanced_lrc(segments, title, artist, engine_label, use_demucs, offset_sec):
    lines = []
    if title:
        lines.append(f"[ti:{title}]")
    if artist:
        lines.append(f"[ar:{artist}]")
    lines.append(f"[re:Moodm Local ASR ({engine_label}, demucs={'on' if use_demucs else 'off'})]")
    lines.append("[by:Generada localmente]")
    lines.append("")
    for seg in segments:
        text = (seg.get("text") or "").strip()
        if not text:
            continue
        start = max(0.0, float(seg.get("start", 0.0)) + offset_sec)
        end = max(start + 0.15, float(seg.get("end", start + 2.0)) + offset_sec)
        words = seg.get("words") or []
        if words:
            parts = []
            for w in words:
                wt = (w.get("word") or w.get("text") or "").strip()
                if not wt:
                    continue
                ws = max(0.0, float(w.get("start", start)) + offset_sec)
                parts.append(f"<{fmt_lrc_ts(ws)}>{wt}")
            if parts:
                lines.append(f"[{fmt_lrc_ts(start)}]" + " ".join(parts) + f" <{fmt_lrc_ts(end)}>")
                continue
        lines.append(f"[{fmt_lrc_ts(start)}]{text}")
    return "\\n".join(lines).strip() + "\\n"

def run_demucs(input_wav, work_dir, device):
    emit("Separando voz con Demucs (htdemucs)...", 24, f"Dispositivo: {device}")
    out_dir = os.path.join(work_dir, "demucs_out")
    os.makedirs(out_dir, exist_ok=True)
    cmd = [
        sys.executable, "-m", "demucs",
        "--two-stems=vocals",
        "-n", "htdemucs",
        "-d", device,
        "-o", out_dir,
        input_wav,
    ]
    proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors="replace")
    if proc.returncode != 0:
        raise RuntimeError("Demucs fallo: " + (proc.stdout or "")[-500:])
    for root, _, files in os.walk(out_dir):
        for fn in files:
            if fn.lower() == "vocals.wav":
                return os.path.join(root, fn)
    raise RuntimeError("Demucs no genero vocals.wav")

def transcribe_faster_whisper(audio_path, model_name, language, has_cuda):
    from faster_whisper import WhisperModel
    device = "cuda" if has_cuda else "cpu"
    compute_type = "int8_float16" if has_cuda else "int8"
    emit(f"Cargando Whisper {model_name}...", 45, f"{device} / {compute_type} (la primera vez descarga el modelo)")
    try:
        model = WhisperModel(model_name, device=device, compute_type=compute_type)
    except Exception:
        device = "cpu"
        compute_type = "int8"
        emit(f"Cargando Whisper {model_name} en CPU...", 48, "Fallback CPU int8")
        model = WhisperModel(model_name, device="cpu", compute_type="int8")

    emit(f"Transcribiendo con Whisper {model_name}...", 62, "Generando marcas palabra por palabra")
    lang_arg = None if (not language or language == "auto") else language
    segments_gen, info = model.transcribe(
        audio_path,
        language=lang_arg,
        beam_size=5,
        vad_filter=True,
        vad_parameters={"min_silence_duration_ms": 400},
        word_timestamps=True,
        condition_on_previous_text=False,
    )
    out = []
    for s in segments_gen:
        words = []
        if getattr(s, "words", None):
            for w in s.words:
                words.append({"word": w.word, "start": float(w.start), "end": float(w.end)})
        out.append({"start": float(s.start), "end": float(s.end), "text": s.text.strip(), "words": words})
    return out, getattr(info, "language", lang_arg or "auto")

def transcribe_qwen3_asr(audio_path, language, has_cuda):
    emit("Cargando Qwen3-ASR...", 48, "Modelo abierto local")
    import torch
    from qwen_asr import Qwen3ASRModel
    dtype = torch.float16 if has_cuda else torch.float32
    device_map = "cuda:0" if has_cuda else "cpu"
    model = Qwen3ASRModel.from_pretrained(
        "Qwen/Qwen3-ASR-1.7B",
        dtype=dtype,
        device_map=device_map,
    )
    emit("Transcribiendo con Qwen3-ASR...", 68, "Procesando audio")
    lang_arg = None if (not language or language == "auto") else language
    res = model.transcribe(audio=audio_path, language=lang_arg, return_time_stamps=True)
    out = []
    items = res if isinstance(res, list) else [res]
    for idx, item in enumerate(items):
        ts = getattr(item, "time_stamps", None) or []
        if ts:
            for seg in ts:
                out.append({
                    "start": float(getattr(seg, "start_time", idx * 3.0)),
                    "end": float(getattr(seg, "end_time", idx * 3.0 + 3.0)),
                    "text": str(getattr(seg, "text", "")).strip(),
                    "words": [],
                })
        else:
            txt = str(getattr(item, "text", "") or "").strip()
            if txt:
                for line_i, ln in enumerate(txt.splitlines()):
                    if ln.strip():
                        out.append({"start": line_i * 3.5, "end": (line_i + 1) * 3.5, "text": ln.strip(), "words": []})
    return out, lang_arg or "auto"

def main():
    p = argparse.ArgumentParser()
    p.add_argument("--input", required=True)
    p.add_argument("--output-json", required=True)
    p.add_argument("--engine", default="whisper-turbo")
    p.add_argument("--demucs", default="0")
    p.add_argument("--language", default="auto")
    p.add_argument("--offset-sec", type=float, default=0.0)
    p.add_argument("--title", default="")
    p.add_argument("--artist", default="")
    args = p.parse_args()

    use_demucs = args.demucs in ("1", "true", "True", "yes")
    has_cuda = False
    try:
        import torch
        has_cuda = bool(torch.cuda.is_available())
    except Exception:
        has_cuda = False

    work_dir = tempfile.mkdtemp(prefix="moodm_asr_")
    try:
        target_audio = args.input
        if use_demucs:
            target_audio = run_demucs(args.input, work_dir, "cuda" if has_cuda else "cpu")

        if args.engine == "whisper-small":
            segments, detected_lang = transcribe_faster_whisper(target_audio, "small", args.language, has_cuda)
            engine_label = "whisper-small"
        elif args.engine == "qwen3-asr":
            segments, detected_lang = transcribe_qwen3_asr(target_audio, args.language, has_cuda)
            engine_label = "qwen3-asr"
        else:
            segments, detected_lang = transcribe_faster_whisper(target_audio, "large-v3-turbo", args.language, has_cuda)
            engine_label = "whisper-large-v3-turbo"

        emit("Generando LRC sincronizado...", 92, f"{len(segments)} versos detectados")
        lrc = build_enhanced_lrc(segments, args.title, args.artist, engine_label, use_demucs, args.offset_sec)
        plain = "\\n".join((s.get("text") or "").strip() for s in segments if (s.get("text") or "").strip())

        with open(args.output_json, "w", encoding="utf-8") as f:
            json.dump({
                "ok": True,
                "lrc": lrc,
                "plainText": plain,
                "segmentsCount": len(segments),
                "detectedLanguage": detected_lang,
                "engineLabel": engine_label,
                "cudaUsed": has_cuda,
            }, f, ensure_ascii=False)
        emit("Listo", 100, f"{len(segments)} versos guardados")
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)

if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        print("MOODM_ERROR:" + str(e), file=sys.stderr, flush=True)
        sys.exit(1)
`;

function getGeneratedDir(): string {
  const dir = path.join(app.getPath("userData"), "generated-lyrics");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getAsrVenvDir(): string {
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), ".local", "share");
  return path.join(localAppData, "Moodm", "asr-venv");
}

function findPythonPath(): string | null {
  const venvDir = getAsrVenvDir();
  const candidates =
    process.platform === "win32"
      ? [path.join(venvDir, "Scripts", "python.exe"), "python"]
      : [path.join(venvDir, "bin", "python"), "python3", "python"];

  for (const cand of candidates) {
    if (cand.includes(path.sep)) {
      if (fs.existsSync(cand)) return cand;
    } else {
      try {
        execFileSync(cand, ["--version"], { stdio: "ignore", timeout: 3000 });
        return cand;
      } catch {
        // continue
      }
    }
  }
  return null;
}

function findExecutable(names: string[], extraPaths: string[] = []): string | null {
  for (const p of extraPaths) {
    if (p && fs.existsSync(p)) return p;
  }
  const probeCmd = process.platform === "win32" ? "where" : "which";
  for (const name of names) {
    try {
      const out = execFileSync(probeCmd, [name], { encoding: "utf8", timeout: 3000 }).trim();
      const first = out.split(/\r?\n/)[0]?.trim();
      if (first && fs.existsSync(first)) return first;
    } catch {
      // continue
    }
  }
  return null;
}

function findFfmpegPath(): string | null {
  const localAppData = process.env.LOCALAPPDATA || "";
  const extra: string[] = [];
  if (process.platform === "win32" && localAppData) {
    const wingetBase = path.join(localAppData, "Microsoft", "WinGet", "Packages");
    if (fs.existsSync(wingetBase)) {
      try {
        for (const entry of fs.readdirSync(wingetBase)) {
          if (entry.toLowerCase().includes("ffmpeg")) {
            const sub = path.join(wingetBase, entry);
            for (const subEntry of fs.readdirSync(sub)) {
              const bin = path.join(sub, subEntry, "bin", "ffmpeg.exe");
              if (fs.existsSync(bin)) extra.push(bin);
            }
          }
        }
      } catch {
        // ignore
      }
    }
  }
  return findExecutable(["ffmpeg"], extra);
}

function findWhisperCppPath(): string | null {
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), ".local", "share");
  const base = path.join(localAppData, "Moodm", "whisper-cpp");
  const extra =
    process.platform === "win32"
      ? [path.join(base, "whisper-cli.exe"), path.join(base, "main.exe")]
      : [path.join(base, "whisper-cli"), path.join(base, "main")];
  return findExecutable(["whisper-cli", "whisper-cpp"], extra);
}

const CLOUD_GENERATED_LYRICS_URL = "https://moodm-accounts.societext.workers.dev/v1/lyrics/generated";

function normalizeLyricPart(input: string): string {
  return String(input || "")
    .split(/\s+[—–]\s+/)[0]
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s*\((?:remaster(?:ed)?|deluxe|bonus|explicit|clean|radio edit|version|feat\.?[^)]*|ft\.?[^)]*)\)/gi, "")
    .replace(/\s*-\s*(?:remaster(?:ed)?|deluxe|single|radio edit|explicit).*$/gi, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function buildCanonicalKey(trackKey: string, title = "", artist = ""): string {
  const t = normalizeLyricPart(title);
  const a = normalizeLyricPart(artist);
  if (t && a) return `${t}::${a}`;
  if (t) return `${t}::unknown`;
  const rk = String(trackKey || "").trim();
  if (rk.includes("\u001f")) {
    const [rt, ra] = rk.split("\u001f");
    const nt = normalizeLyricPart(rt || "");
    const na = normalizeLyricPart(ra || "");
    if (nt && na) return `${nt}::${na}`;
    if (nt) return `${nt}::unknown`;
  }
  return normalizeLyricPart(rk) || "unknown";
}

function hashKey(key: string): string {
  return crypto.createHash("sha1").update(String(key || "unknown").trim().toLowerCase()).digest("hex");
}

function getTrackPaths(trackKey: string, title = "", artist = "") {
  const dir = getGeneratedDir();
  const canonicalKey = buildCanonicalKey(trackKey, title, artist);
  const id = hashKey(canonicalKey);
  return {
    canonicalKey,
    id,
    lrcPath: path.join(dir, `${id}.lrc`),
    metaPath: path.join(dir, `${id}.meta.json`),
    cachedAudioPath: path.join(dir, `${id}.capture.wav`),
    legacyLrcPath: path.join(dir, `${hashKey(trackKey)}.lrc`),
    legacyMetaPath: path.join(dir, `${hashKey(trackKey)}.meta.json`),
    legacyAudioPath: path.join(dir, `${hashKey(trackKey)}.capture.wav`),
  };
}

async function uploadGeneratedLyricsToCloud(payload: {
  trackKey: string;
  title: string;
  artist: string;
  lrc: string;
  engine: AsrEngineId;
  model: string;
  useDemucs: boolean;
  language: string;
  edited: boolean;
}): Promise<boolean> {
  try {
    const res = await fetch(CLOUD_GENERATED_LYRICS_URL, {
      method: "PUT",
      headers: { "Content-Type": "application/json", "User-Agent": "Moodm/15.13.9" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return false;
    const j: any = await res.json().catch(() => null);
    return Boolean(j?.ok);
  } catch {
    return false;
  }
}

async function fetchGeneratedLyricsFromCloud(
  trackKey: string,
  title = "",
  artist = "",
): Promise<{ lrc: string; meta: Partial<GeneratedLyricsMeta> } | null> {
  try {
    const qs = new URLSearchParams();
    if (title) qs.set("title", title);
    if (artist) qs.set("artist", artist);
    if (trackKey) qs.set("key", trackKey);
    const res = await fetch(`${CLOUD_GENERATED_LYRICS_URL}?${qs.toString()}`, {
      method: "GET",
      headers: { "User-Agent": "Moodm/15.13.9" },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return null;
    const j: any = await res.json().catch(() => null);
    if (j?.ok && j?.found && typeof j.lrc === "string" && j.lrc.trim()) {
      return { lrc: j.lrc, meta: j.meta || {} };
    }
    return null;
  } catch {
    return null;
  }
}

async function deleteGeneratedLyricsFromCloud(trackKey: string, title = "", artist = ""): Promise<void> {
  try {
    const qs = new URLSearchParams();
    if (title) qs.set("title", title);
    if (artist) qs.set("artist", artist);
    if (trackKey) qs.set("key", trackKey);
    await fetch(`${CLOUD_GENERATED_LYRICS_URL}?${qs.toString()}`, {
      method: "DELETE",
      headers: { "User-Agent": "Moodm/15.13.9" },
      signal: AbortSignal.timeout(8_000),
    });
  } catch {
    // ignore network failure
  }
}

function ensureRunnerScript(): string {
  const scriptPath = path.join(getGeneratedDir(), "asr_transcribe.py");
  fs.writeFileSync(scriptPath, ASR_PYTHON_SCRIPT, "utf8");
  return scriptPath;
}

let cachedStatus: { ts: number; data: AsrStatusInfo } | null = null;
let activeChild: ChildProcess | null = null;

export async function getAsrStatus(force = false): Promise<AsrStatusInfo> {
  if (!force && cachedStatus && Date.now() - cachedStatus.ts < 15_000) {
    return cachedStatus.data;
  }
  const pythonPath = findPythonPath();
  const ffmpegPath = findFfmpegPath();
  const whisperCppPath = findWhisperCppPath();
  const storageDir = getGeneratedDir();

  let fasterWhisper = false;
  let demucsAvailable = false;
  let qwen3Asr = false;
  let cudaAvailable = false;
  let gpuName = "";

  if (pythonPath) {
    try {
      const probeCode =
        "import importlib.util, json; " +
        "fw=bool(importlib.util.find_spec('faster_whisper')); " +
        "dm=bool(importlib.util.find_spec('demucs')); " +
        "qw=bool(importlib.util.find_spec('qwen_asr')); " +
        "cu=False; gn='';\n" +
        "try:\n import torch; cu=bool(torch.cuda.is_available()); gn=torch.cuda.get_device_name(0) if cu else ''\n" +
        "except Exception: pass\n" +
        "print(json.dumps({'fw':fw,'dm':dm,'qw':qw,'cu':cu,'gn':gn}))";
      const out = execFileSync(pythonPath, ["-c", probeCode], {
        encoding: "utf8",
        timeout: 12_000,
        stdio: ["ignore", "pipe", "ignore"],
      }).trim();
      const parsed = JSON.parse(out.split(/\r?\n/).pop() || "{}");
      fasterWhisper = Boolean(parsed.fw);
      demucsAvailable = Boolean(parsed.dm);
      qwen3Asr = Boolean(parsed.qw);
      cudaAvailable = Boolean(parsed.cu);
      gpuName = String(parsed.gn || "");
    } catch {
      // keep defaults
    }
  }

  const info: AsrStatusInfo = {
    ready: Boolean((fasterWhisper || whisperCppPath || qwen3Asr) && ffmpegPath),
    pythonPath,
    ffmpegPath,
    whisperCppPath,
    cudaAvailable,
    gpuName,
    engines: {
      whisperTurbo: fasterWhisper,
      whisperSmall: fasterWhisper,
      whisperCpp: Boolean(whisperCppPath),
      qwen3Asr,
    },
    demucsAvailable,
    storageDir,
  };
  cachedStatus = { ts: Date.now(), data: info };
  return info;
}

export async function loadGeneratedLyrics(
  trackKey: string,
  title = "",
  artist = "",
): Promise<{ ok: boolean; lrc?: string; meta?: GeneratedLyricsMeta }> {
  if (!trackKey && !title) return { ok: false };
  const paths = getTrackPaths(trackKey, title, artist);
  const localLrcPath = fs.existsSync(paths.lrcPath)
    ? paths.lrcPath
    : fs.existsSync(paths.legacyLrcPath)
      ? paths.legacyLrcPath
      : "";
  const localMetaPath = fs.existsSync(paths.metaPath)
    ? paths.metaPath
    : fs.existsSync(paths.legacyMetaPath)
      ? paths.legacyMetaPath
      : "";
  const hasAudio = fs.existsSync(paths.cachedAudioPath) || fs.existsSync(paths.legacyAudioPath);

  if (localLrcPath) {
    try {
      const lrc = fs.readFileSync(localLrcPath, "utf8");
      let meta: GeneratedLyricsMeta;
      if (localMetaPath) {
        meta = JSON.parse(fs.readFileSync(localMetaPath, "utf8"));
        meta.canonicalKey = paths.canonicalKey;
        meta.hasCachedAudio = hasAudio;
        meta.lrcPath = localLrcPath;
      } else {
        meta = {
          canonicalKey: paths.canonicalKey,
          trackKey,
          title,
          artist,
          engine: "whisper-turbo",
          model: "large-v3-turbo",
          useDemucs: false,
          language: "auto",
          generated: true,
          edited: false,
          cloudSynced: false,
          hasCachedAudio: hasAudio,
          updatedAt: new Date().toISOString(),
          lrcPath: localLrcPath,
        };
      }
      // If not yet synced to cloud, upload quietly in the background
      if (!meta.cloudSynced && lrc.trim()) {
        void uploadGeneratedLyricsToCloud({
          trackKey,
          title: meta.title || title,
          artist: meta.artist || artist,
          lrc,
          engine: meta.engine,
          model: meta.model,
          useDemucs: meta.useDemucs,
          language: meta.language,
          edited: meta.edited,
        }).then((ok) => {
          if (ok) {
            try {
              meta.cloudSynced = true;
              fs.writeFileSync(paths.metaPath, JSON.stringify(meta, null, 2), "utf8");
            } catch {}
          }
        });
      }
      return { ok: true, lrc, meta };
    } catch {
      // fall through to cloud
    }
  }

  // Cloud lookup (shared per exact song so it never needs to be generated again)
  const cloud = await fetchGeneratedLyricsFromCloud(trackKey, title, artist);
  if (cloud) {
    const meta: GeneratedLyricsMeta = {
      canonicalKey: paths.canonicalKey,
      trackKey,
      title: String(cloud.meta.title || title),
      artist: String(cloud.meta.artist || artist),
      engine: (cloud.meta.engine as AsrEngineId) || "whisper-turbo",
      model: String(cloud.meta.model || "whisper-large-v3-turbo"),
      useDemucs: Boolean(cloud.meta.useDemucs),
      language: String(cloud.meta.language || "auto"),
      generated: true,
      edited: Boolean(cloud.meta.edited),
      cloudSynced: true,
      hasCachedAudio: hasAudio,
      updatedAt: String(cloud.meta.updatedAt || new Date().toISOString()),
      lrcPath: paths.lrcPath,
    };
    try {
      fs.writeFileSync(paths.lrcPath, cloud.lrc, "utf8");
      fs.writeFileSync(paths.metaPath, JSON.stringify(meta, null, 2), "utf8");
    } catch {
      // ignore local cache write failure
    }
    return { ok: true, lrc: cloud.lrc, meta };
  }

  return { ok: false };
}

export async function saveGeneratedLyrics(input: {
  trackKey: string;
  title: string;
  artist: string;
  lrc: string;
  engine?: AsrEngineId;
  model?: string;
  useDemucs?: boolean;
  language?: string;
  edited?: boolean;
}): Promise<{ ok: boolean; meta?: GeneratedLyricsMeta; error?: string }> {
  try {
    const paths = getTrackPaths(input.trackKey, input.title, input.artist);
    let prev: Partial<GeneratedLyricsMeta> = {};
    if (fs.existsSync(paths.metaPath)) {
      try {
        prev = JSON.parse(fs.readFileSync(paths.metaPath, "utf8"));
      } catch {
        // ignore
      }
    }
    const engine = input.engine || prev.engine || "whisper-turbo";
    const model = input.model || prev.model || "large-v3-turbo";
    const useDemucs = typeof input.useDemucs === "boolean" ? input.useDemucs : Boolean(prev.useDemucs);
    const language = input.language || prev.language || "auto";
    const edited = typeof input.edited === "boolean" ? input.edited : true;
    const title = input.title || prev.title || "";
    const artist = input.artist || prev.artist || "";

    const cloudOk = await uploadGeneratedLyricsToCloud({
      trackKey: input.trackKey,
      title,
      artist,
      lrc: input.lrc,
      engine,
      model,
      useDemucs,
      language,
      edited,
    });

    const meta: GeneratedLyricsMeta = {
      canonicalKey: paths.canonicalKey,
      trackKey: input.trackKey,
      title,
      artist,
      engine,
      model,
      useDemucs,
      language,
      generated: true,
      edited,
      cloudSynced: cloudOk,
      hasCachedAudio: fs.existsSync(paths.cachedAudioPath),
      updatedAt: new Date().toISOString(),
      lrcPath: paths.lrcPath,
    };
    fs.writeFileSync(paths.lrcPath, input.lrc, "utf8");
    fs.writeFileSync(paths.metaPath, JSON.stringify(meta, null, 2), "utf8");
    return { ok: true, meta };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "No se pudo guardar el LRC." };
  }
}

export async function deleteGeneratedLyrics(trackKey: string, title = "", artist = ""): Promise<{ ok: boolean }> {
  const paths = getTrackPaths(trackKey, title, artist);
  try {
    for (const p of [
      paths.lrcPath,
      paths.metaPath,
      paths.cachedAudioPath,
      paths.legacyLrcPath,
      paths.legacyMetaPath,
      paths.legacyAudioPath,
    ]) {
      if (fs.existsSync(p)) fs.unlinkSync(p);
    }
    await deleteGeneratedLyricsFromCloud(trackKey, title, artist);
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

function convertToWav(ffmpegPath: string, srcPath: string, dstWav: string, stereoForDemucs: boolean): Promise<void> {
  return new Promise((resolve, reject) => {
    const args = stereoForDemucs
      ? ["-y", "-i", srcPath, "-ar", "44100", "-ac", "2", "-c:a", "pcm_s16le", dstWav]
      : ["-y", "-i", srcPath, "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", dstWav];
    const p = spawn(ffmpegPath, args, { windowsHide: true });
    let stderr = "";
    p.stderr?.on("data", (d) => {
      stderr += String(d);
    });
    p.on("error", reject);
    p.on("close", (code) => {
      if (code === 0 && fs.existsSync(dstWav)) resolve();
      else reject(new Error(`ffmpeg fallo (${code}): ${stderr.slice(-300)}`));
    });
  });
}

function formatLrcTs(sec: number): string {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const rem = s - m * 60;
  return `${String(m).padStart(2, "0")}:${rem.toFixed(2).padStart(5, "0")}`;
}

function runWhisperCpp(
  whisperCppPath: string,
  wavPath: string,
  language: string,
  offsetSec: number,
  title: string,
  artist: string,
): Promise<{ lrc: string; segmentsCount: number }> {
  return new Promise((resolve, reject) => {
    const baseDir = path.dirname(whisperCppPath);
    const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), ".local", "share");
    const modelCandidates = [
      path.join(baseDir, "ggml-small.bin"),
      path.join(baseDir, "models", "ggml-small.bin"),
      path.join(localAppData, "Moodm", "whisper-cpp", "ggml-small.bin"),
    ];
    const modelPath = modelCandidates.find((m) => fs.existsSync(m));
    if (!modelPath) {
      reject(new Error("No se encontro el modelo ggml-small.bin junto a whisper-cli. Usa Whisper large-v3-turbo o Whisper small."));
      return;
    }
    const outPrefix = path.join(os.tmpdir(), `moodm-wcpp-${Date.now()}`);
    const args = ["-m", modelPath, "-f", wavPath, "-olrc", "-of", outPrefix];
    if (language && language !== "auto") args.push("-l", language);

    const child = spawn(whisperCppPath, args, { windowsHide: true });
    activeChild = child;
    let errBuf = "";
    child.stderr?.on("data", (d) => {
      errBuf += String(d);
    });
    child.on("error", (err) => {
      activeChild = null;
      reject(err);
    });
    child.on("close", (code) => {
      activeChild = null;
      const outLrc = `${outPrefix}.lrc`;
      if (code !== 0 || !fs.existsSync(outLrc)) {
        reject(new Error(`whisper.cpp fallo (${code}): ${errBuf.slice(-300)}`));
        return;
      }
      const raw = fs.readFileSync(outLrc, "utf8");
      try {
        fs.unlinkSync(outLrc);
      } catch {}
      const lines = raw.split(/\r?\n/);
      const out: string[] = [];
      if (title) out.push(`[ti:${title}]`);
      if (artist) out.push(`[ar:${artist}]`);
      out.push("[re:Moodm Local ASR (whisper.cpp small)]");
      out.push("[by:Generada localmente]");
      out.push("");
      let count = 0;
      for (const ln of lines) {
        const m = ln.match(/^\[(\d+):(\d+(?:\.\d+)?)\](.*)$/);
        if (!m) continue;
        const text = m[3].trim();
        if (!text) continue;
        const sec = parseInt(m[1], 10) * 60 + parseFloat(m[2]) + offsetSec;
        out.push(`[${formatLrcTs(sec)}]${text}`);
        count++;
      }
      resolve({ lrc: out.join("\n") + "\n", segmentsCount: count });
    });
  });
}

export async function transcribeAudioForTrack(
  mainWindow: BrowserWindow | null,
  req: TranscribeRequest,
): Promise<{ ok: boolean; lrc?: string; meta?: GeneratedLyricsMeta; segmentsCount?: number; error?: string }> {
  const sendProgress = (stage: string, percent: number, detail = "") => {
    try {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send("lyrics-asr:progress", { stage, percent, detail });
      }
    } catch {
      // ignore
    }
  };

  try {
    const status = await getAsrStatus(true);
    if (!status.ffmpegPath) {
      return { ok: false, error: "FFmpeg no se encontro en el equipo. Instalalo para procesar el audio." };
    }

    const { cachedAudioPath } = getTrackPaths(req.trackKey, req.title, req.artist);
    const tmpRaw = path.join(os.tmpdir(), `moodm-capture-${Date.now()}.${req.audioExt || "webm"}`);
    let sourceInput = "";

    sendProgress("Preparando audio...", 8, "Convirtiendo captura a WAV");

    if (req.useCachedAudio && fs.existsSync(cachedAudioPath)) {
      sourceInput = cachedAudioPath;
    } else if (req.audioFilePath && fs.existsSync(req.audioFilePath)) {
      await convertToWav(status.ffmpegPath, req.audioFilePath, cachedAudioPath, true);
      sourceInput = cachedAudioPath;
    } else if (req.audioBase64) {
      const buf = Buffer.from(req.audioBase64, "base64");
      if (buf.length < 1024) {
        return { ok: false, error: "La grabacion esta vacia. Asegurate de que la cancion este sonando mientras capturas." };
      }
      fs.writeFileSync(tmpRaw, buf);
      await convertToWav(status.ffmpegPath, tmpRaw, cachedAudioPath, true);
      try {
        fs.unlinkSync(tmpRaw);
      } catch {}
      sourceInput = cachedAudioPath;
    } else {
      return { ok: false, error: "No se recibio ningun audio para transcribir." };
    }

    const offsetSec = Math.max(0, Number(req.startOffsetSec || 0));

    if (req.engine === "whisper-cpp") {
      if (!status.whisperCppPath) {
        return { ok: false, error: "whisper-cli no esta instalado en tu PC. Selecciona Whisper large-v3-turbo o Whisper small." };
      }
      const monoWav = path.join(os.tmpdir(), `moodm-mono-${Date.now()}.wav`);
      await convertToWav(status.ffmpegPath, sourceInput, monoWav, false);
      sendProgress("Transcribiendo con whisper.cpp (small)...", 45, "Procesando localmente");
      const res = await runWhisperCpp(status.whisperCppPath, monoWav, req.language || "auto", offsetSec, req.title, req.artist);
      try {
        fs.unlinkSync(monoWav);
      } catch {}
      const saved = await saveGeneratedLyrics({
        trackKey: req.trackKey,
        title: req.title,
        artist: req.artist,
        lrc: res.lrc,
        engine: "whisper-cpp",
        model: "whisper.cpp-small",
        useDemucs: false,
        language: req.language || "auto",
        edited: false,
      });
      sendProgress("Listo", 100, `${res.segmentsCount} versos generados`);
      return { ok: true, lrc: res.lrc, meta: saved.meta, segmentsCount: res.segmentsCount };
    }

    if (!status.pythonPath) {
      return { ok: false, error: "No se encontro el entorno local Python ASR (%LOCALAPPDATA%\\Moodm\\asr-venv)." };
    }
    if ((req.engine === "whisper-turbo" || req.engine === "whisper-small") && !status.engines.whisperTurbo) {
      return { ok: false, error: "faster-whisper aun se esta instalando o no esta disponible en asr-venv." };
    }
    if (req.engine === "qwen3-asr" && !status.engines.qwen3Asr) {
      return { ok: false, error: "Qwen3-ASR no esta instalado en asr-venv. Usa Whisper large-v3-turbo o instala qwen-asr." };
    }
    if (req.useDemucs && !status.demucsAvailable) {
      return { ok: false, error: "Demucs no esta disponible en asr-venv. Desactiva «Separar voz con Demucs» o reinstala asr-venv." };
    }

    const scriptPath = ensureRunnerScript();
    const outJson = path.join(os.tmpdir(), `moodm-asr-out-${Date.now()}.json`);

    // Add nvidia cuBLAS/cuDNN DLL folders from venv into PATH on Windows so CTranslate2 uses CUDA cleanly
    const env = { ...process.env };
    if (process.platform === "win32") {
      const sitePkgs = path.join(getAsrVenvDir(), "Lib", "site-packages");
      const dllDirs = [
        path.join(sitePkgs, "nvidia", "cublas", "bin"),
        path.join(sitePkgs, "nvidia", "cudnn", "bin"),
        path.join(sitePkgs, "torch", "lib"),
        path.dirname(status.ffmpegPath),
      ].filter((d) => fs.existsSync(d));
      if (dllDirs.length) {
        env.PATH = `${dllDirs.join(";")};${env.PATH || ""}`;
      }
    }

    const pyArgs = [
      scriptPath,
      "--input", sourceInput,
      "--output-json", outJson,
      "--engine", req.engine,
      "--demucs", req.useDemucs ? "1" : "0",
      "--language", req.language || "auto",
      "--offset-sec", String(offsetSec),
      "--title", req.title || "",
      "--artist", req.artist || "",
    ];

    sendProgress("Iniciando motor local...", 15, req.useDemucs ? "Con separacion Demucs" : "Sin separacion Demucs");

    const result = await new Promise<{ ok: boolean; lrc?: string; segmentsCount?: number; detectedLanguage?: string; engineLabel?: string; error?: string }>((resolve) => {
      const child = spawn(status.pythonPath!, pyArgs, { env, windowsHide: true });
      activeChild = child;
      let errText = "";

      child.stdout?.on("data", (chunk) => {
        const lines = String(chunk).split(/\r?\n/);
        for (const ln of lines) {
          if (ln.startsWith("MOODM_PROGRESS:")) {
            try {
              const p = JSON.parse(ln.slice("MOODM_PROGRESS:".length));
              sendProgress(String(p.stage || ""), Number(p.percent || 0), String(p.detail || ""));
            } catch {
              // ignore
            }
          }
        }
      });

      child.stderr?.on("data", (chunk) => {
        errText += String(chunk);
      });

      child.on("error", (err) => {
        activeChild = null;
        resolve({ ok: false, error: err.message });
      });

      child.on("close", (code) => {
        activeChild = null;
        if (code !== 0 || !fs.existsSync(outJson)) {
          const cleanErr = errText.includes("MOODM_ERROR:")
            ? errText.split("MOODM_ERROR:").pop()?.trim()
            : errText.slice(-400).trim();
          resolve({ ok: false, error: cleanErr || `El motor ASR termino con codigo ${code}.` });
          return;
        }
        try {
          const parsed = JSON.parse(fs.readFileSync(outJson, "utf8"));
          try {
            fs.unlinkSync(outJson);
          } catch {}
          resolve(parsed);
        } catch (e) {
          resolve({ ok: false, error: e instanceof Error ? e.message : "Error al leer salida ASR." });
        }
      });
    });

    if (!result.ok || !result.lrc) {
      return { ok: false, error: result.error || "No se pudo transcribir el audio." };
    }

    const saved = await saveGeneratedLyrics({
      trackKey: req.trackKey,
      title: req.title,
      artist: req.artist,
      lrc: result.lrc,
      engine: req.engine,
      model: result.engineLabel || req.engine,
      useDemucs: req.useDemucs,
      language: result.detectedLanguage || req.language || "auto",
      edited: false,
    });

    return {
      ok: true,
      lrc: result.lrc,
      meta: saved.meta,
      segmentsCount: result.segmentsCount || 0,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Error inesperado al generar letra." };
  }
}

export function cancelActiveTranscription(): { ok: boolean } {
  if (activeChild && !activeChild.killed) {
    try {
      activeChild.kill();
    } catch {}
    activeChild = null;
  }
  return { ok: true };
}

export function registerLyricsAsrIpc(getMainWindow: () => BrowserWindow | null): void {
  // Enable silent Windows/Linux system audio loopback capture via getDisplayMedia
  try {
    session.defaultSession.setDisplayMediaRequestHandler(async (_request, callback) => {
      try {
        const sources = await desktopCapturer.getSources({ types: ["screen"] });
        if (sources.length > 0) {
          callback({ video: sources[0], audio: "loopback" });
        } else {
          callback({});
        }
      } catch {
        callback({});
      }
    });
  } catch {
    // ignore if already registered
  }

  const assertMain = (event: Electron.IpcMainInvokeEvent) => {
    const win = getMainWindow();
    if (!win || event.sender.id !== win.webContents.id || event.senderFrame !== win.webContents.mainFrame) {
      throw new Error("Acceso no permitido");
    }
    return win;
  };

  ipcMain.handle("lyrics-asr:status", (event, force?: boolean) => {
    assertMain(event);
    return getAsrStatus(Boolean(force));
  });

  ipcMain.handle("lyrics-asr:load", (event, trackKey: string, title?: string, artist?: string) => {
    assertMain(event);
    return loadGeneratedLyrics(trackKey, title || "", artist || "");
  });

  ipcMain.handle("lyrics-asr:save", (event, payload: Parameters<typeof saveGeneratedLyrics>[0]) => {
    assertMain(event);
    return saveGeneratedLyrics(payload);
  });

  ipcMain.handle("lyrics-asr:delete", (event, trackKey: string, title?: string, artist?: string) => {
    assertMain(event);
    return deleteGeneratedLyrics(trackKey, title || "", artist || "");
  });

  ipcMain.handle("lyrics-asr:pick-audio", async (event) => {
    const win = assertMain(event);
    const res = await dialog.showOpenDialog(win, {
      title: "Seleccionar archivo de audio para generar letra",
      properties: ["openFile"],
      filters: [
        { name: "Audio", extensions: ["mp3", "wav", "flac", "m4a", "ogg", "opus", "aac", "webm"] },
      ],
    });
    if (res.canceled || !res.filePaths[0]) return { ok: false };
    return { ok: true, filePath: res.filePaths[0], fileName: path.basename(res.filePaths[0]) };
  });

  ipcMain.handle("lyrics-asr:open-folder", (event) => {
    assertMain(event);
    const dir = getGeneratedDir();
    void shell.openPath(dir);
    return { ok: true, dir };
  });

  ipcMain.handle("lyrics-asr:transcribe", (event, req: TranscribeRequest) => {
    const win = assertMain(event);
    return transcribeAudioForTrack(win, req);
  });

  ipcMain.handle("lyrics-asr:cancel", (event) => {
    assertMain(event);
    return cancelActiveTranscription();
  });
}
