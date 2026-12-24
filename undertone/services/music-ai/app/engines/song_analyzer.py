from __future__ import annotations

from typing import Any

import numpy as np

from app.core.audio_io import compute_waveform_peaks
from app.engines.chord_engine import detect_chord_timeline, extract_main_progression
from app.engines.instrument_engine import detect_instruments
from app.engines.rhythm_key_engine import estimate_bpm, estimate_key


def analyze_song(audio: np.ndarray, sr: int, filename: str = "song.wav") -> dict[str, Any]:
    """Full Undertone song analysis pipeline: BPM, key, chords timeline, instruments, sections & summary."""
    duration_sec = round(len(audio) / float(sr), 2)

    bpm, time_signature = estimate_bpm(audio, sr)
    # Adaptive window: roughly 2 beats per chord window, clamped between 1.0s and 2.5s
    chord_window = max(1.0, min(2.5, (60.0 / max(bpm, 60.0)) * 2.0))
    chords_timeline, chroma = detect_chord_timeline(audio, sr, window_sec=chord_window)
    key_en, key_es, key_conf = estimate_key(chroma)
    main_progression = extract_main_progression(chords_timeline, max_len=4)
    instruments, inst_engine = detect_instruments(audio, sr)
    waveform_peaks = compute_waveform_peaks(audio, num_bars=84)

    sections = _segment_song(audio, sr, duration_sec, chords_timeline, instruments)

    inst_names = ", ".join(i["name_es"] for i in instruments[:4]) or "instrumentos acústicos"
    prog_str = " → ".join(main_progression) if main_progression else "sin progresión clara"
    summary_es = (
        f"Canción en {key_es} a {bpm:.0f} BPM ({time_signature}). "
        f"Progresión principal detectada: {prog_str}. "
        f"Instrumentos principales: {inst_names}."
    )

    return {
        "filename": filename,
        "duration_sec": duration_sec,
        "sample_rate": sr,
        "bpm": bpm,
        "time_signature": time_signature,
        "key": key_en,
        "key_es": key_es,
        "key_confidence": key_conf,
        "main_progression": main_progression,
        "chords_timeline": chords_timeline,
        "instruments": instruments,
        "sections": sections,
        "waveform_peaks": waveform_peaks,
        "engines_used": [
            "stft-chroma-chords",
            "onset-autocorr-bpm",
            "krumhansl-key",
            inst_engine,
        ],
        "summary_es": summary_es,
    }


def _segment_song(
    audio: np.ndarray,
    sr: int,
    duration: float,
    chords_timeline: list[dict[str, Any]],
    instruments: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Build musical sections (Intro, Verso, Coro, Outro) using energy dynamics and chord events."""
    if duration <= 0.5:
        return []

    num_sections = 2 if duration < 16 else (3 if duration < 35 else 4)
    labels_by_count = {
        2: ["Intro / Verso", "Coro"],
        3: ["Intro", "Verso", "Coro"],
        4: ["Intro", "Verso", "Coro", "Outro"],
    }
    labels = labels_by_count[num_sections]
    step = duration / num_sections

    # Compute RMS per section to determine which instruments are prominent
    all_inst_es = [i["name_es"] for i in instruments]
    sec_rms = []
    for idx in range(num_sections):
        s_i = int(idx * step * sr)
        e_i = int(min(duration, (idx + 1) * step) * sr)
        seg = audio[s_i:e_i]
        sec_rms.append(float(np.sqrt(np.mean(seg * seg))) if seg.size else 0.0)
    max_rms = max(sec_rms) or 1.0

    sections: list[dict[str, Any]] = []
    for idx, label in enumerate(labels):
        t0 = round(idx * step, 2)
        t1 = round(min(duration, (idx + 1) * step), 2)
        sec_chords = []
        for ev in chords_timeline:
            if ev["end"] > t0 and ev["start"] < t1:
                if not sec_chords or sec_chords[-1] != ev["chord"]:
                    sec_chords.append(ev["chord"])

        energy_ratio = sec_rms[idx] / max_rms
        if energy_ratio < 0.72 and len(all_inst_es) > 2:
            sec_inst = all_inst_es[:2]
        else:
            sec_inst = all_inst_es[:4]

        sections.append(
            {
                "start": t0,
                "end": t1,
                "label": label,
                "instruments": sec_inst,
                "chords": sec_chords[:6],
            }
        )

    return sections
