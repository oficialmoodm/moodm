from __future__ import annotations

import io
import math
import shutil
import subprocess
import tempfile
from pathlib import Path

import numpy as np
from scipy.io import wavfile
from scipy.signal import resample_poly

from app.core.music_theory import note_to_freq


def load_audio_bytes(data: bytes, filename: str = "audio.wav", target_sr: int = 22050) -> tuple[np.ndarray, int]:
    """Decode audio bytes (WAV, MP3, OGG, WebM, M4A, FLAC) into mono float32 [-1, 1]."""
    ext = Path(filename).suffix.lower() or ".wav"

    # Fast path for WAV files
    if ext == ".wav":
        try:
            sr, samples = wavfile.read(io.BytesIO(data))
            audio = _to_mono_float32(samples)
            if sr != target_sr:
                audio = _resample(audio, sr, target_sr)
            return _normalize(audio), target_sr
        except Exception:
            pass

    # Universal path via ffmpeg
    ffmpeg_bin = shutil.which("ffmpeg")
    if not ffmpeg_bin:
        raise RuntimeError(
            "No se pudo decodificar el archivo. Para formatos distintos a WAV PCM instala ffmpeg."
        )

    with tempfile.NamedTemporaryFile(suffix=ext, delete=True) as tmp_in:
        tmp_in.write(data)
        tmp_in.flush()
        cmd = [
            ffmpeg_bin,
            "-y",
            "-i",
            tmp_in.name,
            "-ac",
            "1",
            "-ar",
            str(target_sr),
            "-f",
            "f32le",
            "-loglevel",
            "error",
            "pipe:1",
        ]
        proc = subprocess.run(cmd, capture_output=True, check=False)
        if proc.returncode != 0 or not proc.stdout:
            err = proc.stderr.decode("utf-8", errors="ignore").strip()
            raise RuntimeError(f"Error al decodificar audio con ffmpeg: {err or 'formato inválido'}")

        audio = np.frombuffer(proc.stdout, dtype=np.float32).copy()
        return _normalize(audio), target_sr


def _to_mono_float32(samples: np.ndarray) -> np.ndarray:
    if samples.ndim > 1:
        samples = samples.mean(axis=1)
    if np.issubdtype(samples.dtype, np.integer):
        max_val = float(np.iinfo(samples.dtype).max)
        audio = samples.astype(np.float32) / max_val
    else:
        audio = samples.astype(np.float32)
    return audio


def _resample(audio: np.ndarray, orig_sr: int, target_sr: int) -> np.ndarray:
    gcd = math.gcd(orig_sr, target_sr)
    up = target_sr // gcd
    down = orig_sr // gcd
    return resample_poly(audio, up, down).astype(np.float32)


def _normalize(audio: np.ndarray) -> np.ndarray:
    if audio.size == 0:
        return audio
    peak = float(np.max(np.abs(audio)))
    if peak > 1e-6:
        audio = audio / max(peak, 1.0)
    return audio.astype(np.float32)


def compute_waveform_peaks(audio: np.ndarray, num_bars: int = 80) -> list[float]:
    """Compute normalized amplitude peaks for frontend waveform rendering."""
    if audio.size == 0:
        return [0.0] * num_bars
    chunk = max(1, len(audio) // num_bars)
    peaks = []
    for i in range(num_bars):
        seg = audio[i * chunk : (i + 1) * chunk]
        val = float(np.sqrt(np.mean(seg * seg))) if seg.size else 0.0
        peaks.append(val)
    max_p = max(peaks) or 1.0
    return [round(min(1.0, p / max_p), 3) for p in peaks]


def synthesize_chord_wav(
    notes: list[str],
    duration_sec: float = 2.0,
    sr: int = 22050,
    octave: int = 4,
) -> bytes:
    """Synthesize a rich harmonic chord WAV (useful for tests & demo)."""
    t = np.linspace(0.0, duration_sec, int(sr * duration_sec), endpoint=False, dtype=np.float32)
    sig = np.zeros_like(t)
    for idx, n in enumerate(notes):
        oct_use = octave - 1 if idx == 0 else octave
        f = note_to_freq(n, oct_use)
        # Fundamental + warm overtones
        env = np.exp(-1.1 * t) * np.minimum(1.0, t / 0.02)
        sig += (
            0.55 * np.sin(2 * np.pi * f * t)
            + 0.25 * np.sin(2 * np.pi * 2 * f * t)
            + 0.12 * np.sin(2 * np.pi * 3 * f * t)
        ) * env

    sig = sig / (np.max(np.abs(sig)) + 1e-6) * 0.85
    pcm = (sig * 32767.0).astype(np.int16)
    buf = io.BytesIO()
    wavfile.write(buf, sr, pcm)
    return buf.getvalue()


def synthesize_demo_song_wav(sr: int = 22050, bpm: float = 92.0) -> bytes:
    """Generate a realistic 16-beat musical progression (Am7 - Fmaj7 - C - G) with bass, guitar/piano chords, and drums."""
    beat_sec = 60.0 / bpm
    progression = [
        ("Am7", ["A", "C", "E", "G"], "A"),
        ("Fmaj7", ["F", "A", "C", "E"], "F"),
        ("C", ["C", "E", "G"], "C"),
        ("G", ["G", "B", "D"], "G"),
    ]
    beats_per_chord = 4
    total_beats = len(progression) * beats_per_chord * 2  # 2 cycles (~20.8s)
    total_sec = total_beats * beat_sec
    n_samples = int(sr * total_sec)
    mix = np.zeros(n_samples, dtype=np.float32)

    rng = np.random.default_rng(42)

    for cycle in range(2):
        for chord_idx, (_, notes, bass_note) in enumerate(progression):
            start_beat = (cycle * len(progression) + chord_idx) * beats_per_chord
            start_s = int(start_beat * beat_sec * sr)
            chord_len = int(beats_per_chord * beat_sec * sr)
            end_s = min(n_samples, start_s + chord_len)
            t = np.arange(end_s - start_s, dtype=np.float32) / sr

            # Warm piano/guitar pad
            pad = np.zeros_like(t)
            for n in notes:
                f = note_to_freq(n, 4)
                env = np.exp(-0.7 * t) * np.minimum(1.0, t / 0.015)
                pad += (
                    0.5 * np.sin(2 * np.pi * f * t)
                    + 0.22 * np.sin(2 * np.pi * 2 * f * t)
                    + 0.08 * np.sin(2 * np.pi * 3 * f * t)
                ) * env
            mix[start_s:end_s] += pad * 0.28

            # Bass guitar on beats 1 and 3
            bass_f = note_to_freq(bass_note, 2)
            for sub_b in (0, 2):
                b_start = start_s + int(sub_b * beat_sec * sr)
                b_len = int(1.5 * beat_sec * sr)
                b_end = min(n_samples, b_start + b_len)
                bt = np.arange(b_end - b_start, dtype=np.float32) / sr
                b_env = np.exp(-2.2 * bt) * np.minimum(1.0, bt / 0.01)
                mix[b_start:b_end] += (
                    0.7 * np.sin(2 * np.pi * bass_f * bt)
                    + 0.2 * np.sin(2 * np.pi * 2 * bass_f * bt)
                ) * b_env * 0.42

            # Drums (enters stronger on cycle 2 like a chorus)
            drum_gain = 0.22 if cycle == 0 else 0.48
            for b in range(beats_per_chord):
                d_start = start_s + int(b * beat_sec * sr)
                # Kick on beats 0, 2
                if b in (0, 2):
                    k_len = min(int(0.18 * sr), n_samples - d_start)
                    kt = np.arange(k_len, dtype=np.float32) / sr
                    k_freq = 120.0 * np.exp(-22.0 * kt) + 45.0
                    k_phase = 2 * np.pi * np.cumsum(k_freq) / sr
                    mix[d_start : d_start + k_len] += np.sin(k_phase) * np.exp(-16.0 * kt) * drum_gain
                # Snare on beats 1, 3
                else:
                    s_len = min(int(0.14 * sr), n_samples - d_start)
                    st = np.arange(s_len, dtype=np.float32) / sr
                    noise = rng.standard_normal(s_len).astype(np.float32)
                    mix[d_start : d_start + s_len] += (
                        noise * np.exp(-24.0 * st) * 0.55 + np.sin(2 * np.pi * 190 * st) * np.exp(-20 * st) * 0.3
                    ) * drum_gain

    mix = mix / (np.max(np.abs(mix)) + 1e-6) * 0.9
    pcm = (mix * 32767.0).astype(np.int16)
    buf = io.BytesIO()
    wavfile.write(buf, sr, pcm)
    return buf.getvalue()
