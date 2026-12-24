from __future__ import annotations

import numpy as np

from app.config import settings
from app.core.music_theory import freq_to_note_info


def detect_pitch(audio: np.ndarray, sr: int) -> dict:
    """Detect monophonic fundamental frequency using YIN (or optional CREPE)."""
    if audio.size < 512 or float(np.sqrt(np.mean(audio * audio))) < 0.005:
        return {
            "frequency_hz": None,
            "note": None,
            "note_es": None,
            "cents_off": None,
            "in_tune": False,
            "confidence": 0.0,
            "engine": "yin-dsp",
        }

    # Optional CREPE adapter when enabled and installed
    if settings.enable_crepe_pitch:
        try:
            import crepe  # type: ignore

            _, freqs, confs, _ = crepe.predict(audio, sr, step_size=20, viterbi=True, verbose=0)
            best_idx = int(np.argmax(confs))
            freq = float(freqs[best_idx])
            conf = float(confs[best_idx])
            if conf > 0.4 and 55.0 <= freq <= 2000.0:
                note_en, note_es, cents, _ = freq_to_note_info(freq)
                return {
                    "frequency_hz": round(freq, 2),
                    "note": note_en,
                    "note_es": note_es,
                    "cents_off": cents,
                    "in_tune": abs(cents) <= 10.0,
                    "confidence": round(min(1.0, conf), 3),
                    "engine": "crepe",
                }
        except Exception:
            pass

    # Fast YIN algorithm on the loudest stable window
    freq, conf = _yin_pitch(audio, sr, fmin=65.0, fmax=1400.0)
    if freq is None or conf < 0.35:
        return {
            "frequency_hz": None,
            "note": None,
            "note_es": None,
            "cents_off": None,
            "in_tune": False,
            "confidence": round(conf, 3),
            "engine": "yin-dsp",
        }

    note_en, note_es, cents, _ = freq_to_note_info(freq)
    return {
        "frequency_hz": round(freq, 2),
        "note": note_en,
        "note_es": note_es,
        "cents_off": cents,
        "in_tune": abs(cents) <= 10.0,
        "confidence": round(min(1.0, conf), 3),
        "engine": "yin-dsp",
    }


def _yin_pitch(
    audio: np.ndarray,
    sr: int,
    fmin: float = 65.0,
    fmax: float = 1400.0,
    threshold: float = 0.15,
) -> tuple[float | None, float]:
    frame_size = min(4096, len(audio))
    # Pick the frame with highest RMS energy
    if len(audio) > frame_size:
        hop = frame_size // 2
        best_start = 0
        best_rms = -1.0
        for start in range(0, len(audio) - frame_size + 1, hop):
            seg = audio[start : start + frame_size]
            rms = float(np.mean(seg * seg))
            if rms > best_rms:
                best_rms = rms
                best_start = start
        frame = audio[best_start : best_start + frame_size].astype(np.float64)
    else:
        frame = audio.astype(np.float64)

    frame = frame - np.mean(frame)
    n = len(frame)
    tau_min = max(2, int(sr / fmax))
    tau_max = min(n // 2, int(sr / fmin))
    if tau_max <= tau_min:
        return None, 0.0

    # FFT-accelerated difference function d(tau)
    fft_size = 1 << (2 * n - 1).bit_length()
    f_sig = np.fft.rfft(frame, n=fft_size)
    acf = np.fft.irfft(f_sig * np.conj(f_sig), n=fft_size)[:tau_max]
    energy = np.cumsum(frame * frame)
    total_energy = energy[-1]

    d = np.zeros(tau_max, dtype=np.float64)
    for tau in range(1, tau_max):
        e1 = energy[n - tau - 1]
        e2 = total_energy - energy[tau - 1]
        d[tau] = e1 + e2 - 2.0 * acf[tau]

    # Cumulative mean normalized difference function (CMNDF)
    cmndf = np.ones(tau_max, dtype=np.float64)
    running_sum = 0.0
    for tau in range(1, tau_max):
        running_sum += d[tau]
        cmndf[tau] = d[tau] * tau / running_sum if running_sum > 1e-12 else 1.0

    # Absolute threshold search
    tau_est = None
    for tau in range(tau_min, tau_max - 1):
        if cmndf[tau] < threshold:
            while tau + 1 < tau_max and cmndf[tau + 1] < cmndf[tau]:
                tau += 1
            tau_est = tau
            break

    if tau_est is None:
        tau_est = int(tau_min + np.argmin(cmndf[tau_min:tau_max]))

    min_val = float(cmndf[tau_est])
    confidence = max(0.0, min(1.0, 1.0 - min_val))

    # Parabolic interpolation around tau_est for sub-sample accuracy
    if 1 <= tau_est < tau_max - 1:
        y0, y1, y2 = cmndf[tau_est - 1], cmndf[tau_est], cmndf[tau_est + 1]
        denom = y0 - 2.0 * y1 + y2
        if abs(denom) > 1e-12:
            tau_refined = tau_est + 0.5 * (y0 - y2) / denom
        else:
            tau_refined = float(tau_est)
    else:
        tau_refined = float(tau_est)

    freq = float(sr / tau_refined) if tau_refined > 0 else None
    return freq, confidence
