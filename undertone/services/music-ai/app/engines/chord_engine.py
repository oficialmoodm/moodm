from __future__ import annotations

import math
from typing import Any

import numpy as np
from scipy.signal import stft

from app.core.music_theory import NOTE_NAMES, build_chord_templates, get_chord_info, note_to_es

_TEMPLATES = build_chord_templates()
_TEMPLATE_NAMES = list(_TEMPLATES.keys())
_TEMPLATE_MATRIX = np.array([_TEMPLATES[k] for k in _TEMPLATE_NAMES], dtype=np.float32)


def extract_chroma_frames(
    audio: np.ndarray,
    sr: int,
    n_fft: int = 4096,
    hop_length: int = 2048,
) -> tuple[np.ndarray, np.ndarray]:
    """Compute a 12-bin chromagram (shape: [12, n_frames]) and frame timestamps."""
    if audio.size < n_fft:
        audio = np.pad(audio, (0, n_fft - audio.size))

    freqs, times, zxx = stft(
        audio,
        fs=sr,
        nperseg=n_fft,
        noverlap=n_fft - hop_length,
        window="hann",
    )
    mag = np.abs(zxx) ** 1.5  # Power compression improves harmonic clarity

    # Map FFT bins in musical range (65 Hz .. 2100 Hz) to 12 pitch classes
    chroma = np.zeros((12, mag.shape[1]), dtype=np.float32)
    valid = (freqs >= 65.0) & (freqs <= 2100.0)
    valid_freqs = freqs[valid]
    valid_mag = mag[valid]

    midi_float = 69.0 + 12.0 * np.log2(valid_freqs / 440.0)
    pitch_classes = np.round(midi_float).astype(int) % 12
    # Weight down extreme high harmonics slightly
    weights = np.where(valid_freqs <= 900.0, 1.0, 0.7).astype(np.float32)

    for pc in range(12):
        mask = pitch_classes == pc
        if np.any(mask):
            chroma[pc] = np.sum(valid_mag[mask] * weights[mask, None], axis=0)

    # Normalize each frame
    norms = np.linalg.norm(chroma, axis=0, keepdims=True) + 1e-8
    chroma = chroma / norms
    return chroma, times


def match_chord_from_chroma(chroma_vec: np.ndarray) -> tuple[str, float, list[dict[str, Any]]]:
    """Match a single 12-bin chroma vector to the best chord template."""
    norm = float(np.linalg.norm(chroma_vec))
    if norm < 1e-6:
        return "N", 0.0, []
    vec = (chroma_vec / norm).astype(np.float32)
    scores = _TEMPLATE_MATRIX @ vec

    # Slight parsimony bonus for triads unless 7th/extension note is clearly present
    adjusted = scores.copy()
    for i, name in enumerate(_TEMPLATE_NAMES):
        if len(name) <= 2 or (len(name) == 3 and "#" in name and name.endswith("m")):
            adjusted[i] += 0.015

    order = np.argsort(adjusted)[::-1]
    best_idx = int(order[0])
    best_chord = _TEMPLATE_NAMES[best_idx]
    best_score = float(np.clip(scores[best_idx], 0.0, 1.0))

    alternatives = []
    for idx in order[1:4]:
        alternatives.append(
            {
                "chord": _TEMPLATE_NAMES[int(idx)],
                "confidence": round(float(np.clip(scores[int(idx)], 0.0, 1.0)), 3),
            }
        )

    return best_chord, round(best_score, 3), alternatives


def detect_single_chord(audio: np.ndarray, sr: int) -> dict[str, Any]:
    """Detect the dominant chord in a short practice recording."""
    chroma, _ = extract_chroma_frames(audio, sr)
    mean_chroma = np.mean(chroma, axis=1)
    chord, conf, alternatives = match_chord_from_chroma(mean_chroma)

    # Identify active pitch classes above threshold
    max_val = float(np.max(mean_chroma)) if mean_chroma.size else 1.0
    rel = mean_chroma / (max_val + 1e-8)
    detected_notes = [NOTE_NAMES[i] for i in range(12) if rel[i] >= 0.42]
    detected_notes_es = [note_to_es(n) for n in detected_notes]

    chroma_dict = {NOTE_NAMES[i]: round(float(rel[i]), 3) for i in range(12)}

    return {
        "chord": chord,
        "confidence": conf,
        "notes": detected_notes,
        "notes_es": detected_notes_es,
        "chroma": chroma_dict,
        "alternatives": alternatives,
    }


def detect_chord_timeline(
    audio: np.ndarray,
    sr: int,
    window_sec: float = 1.5,
) -> tuple[list[dict[str, Any]], np.ndarray]:
    """Detect a smoothed timeline of chords across a full song."""
    chroma, times = extract_chroma_frames(audio, sr)
    duration = len(audio) / float(sr)
    if duration <= 0.1 or chroma.shape[1] == 0:
        return [], chroma

    raw_events: list[dict[str, Any]] = []
    t = 0.0
    step = max(0.5, window_sec)
    while t < duration - 0.15:
        t_end = min(duration, t + step)
        mask = (times >= t) & (times < t_end)
        if not np.any(mask):
            idx = int(np.argmin(np.abs(times - t)))
            seg_chroma = chroma[:, idx]
        else:
            seg_chroma = np.mean(chroma[:, mask], axis=1)

        chord, conf, _ = match_chord_from_chroma(seg_chroma)
        if conf < 0.45:
            chord = "N"
        raw_events.append(
            {
                "start": round(t, 2),
                "end": round(t_end, 2),
                "chord": chord,
                "confidence": conf,
            }
        )
        t = t_end

    # Merge adjacent identical chords
    merged: list[dict[str, Any]] = []
    for ev in raw_events:
        if ev["chord"] == "N":
            continue
        if merged and merged[-1]["chord"] == ev["chord"]:
            prev = merged[-1]
            prev["end"] = ev["end"]
            prev["confidence"] = round((prev["confidence"] + ev["confidence"]) / 2.0, 3)
        else:
            merged.append(ev)

    return merged, chroma


def extract_main_progression(timeline: list[dict[str, Any]], max_len: int = 4) -> list[str]:
    """Extract the most representative chord progression (typically 4 chords)."""
    chords = [ev["chord"] for ev in timeline if ev["chord"] != "N"]
    if not chords:
        return []
    # Deduplicate consecutive while preserving order
    seq: list[str] = []
    for c in chords:
        if not seq or seq[-1] != c:
            seq.append(c)

    if len(seq) <= max_len:
        return seq

    # Look for most frequent 4-gram progression
    counts: dict[tuple[str, ...], int] = {}
    for i in range(len(seq) - max_len + 1):
        gram = tuple(seq[i : i + max_len])
        if len(set(gram)) >= 2:
            counts[gram] = counts.get(gram, 0) + 1

    if counts:
        best = max(counts.items(), key=lambda kv: kv[1])[0]
        return list(best)

    return seq[:max_len]
