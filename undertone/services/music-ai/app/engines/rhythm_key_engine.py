from __future__ import annotations

import numpy as np
from scipy.signal import stft

from app.core.music_theory import (
    MAJOR_KEY_PROFILE,
    MINOR_KEY_PROFILE,
    NOTE_NAMES,
    key_to_es,
)


def estimate_bpm(audio: np.ndarray, sr: int) -> tuple[float, str]:
    """Estimate song BPM via spectral-flux onset envelope + autocorrelation."""
    if audio.size < sr:
        return 100.0, "4/4"

    hop = 512
    n_fft = 2048
    _, _, zxx = stft(audio, fs=sr, nperseg=n_fft, noverlap=n_fft - hop, window="hann")
    mag = np.abs(zxx)
    # Spectral flux (positive differences)
    flux = np.maximum(0.0, np.diff(mag, axis=1)).sum(axis=0)
    if flux.size < 16 or float(np.max(flux)) < 1e-6:
        return 100.0, "4/4"

    flux = flux - np.mean(flux)
    env_sr = sr / float(hop)

    # Autocorrelation of onset envelope
    n = len(flux)
    fft_n = 1 << (2 * n - 1).bit_length()
    f_flux = np.fft.rfft(flux, n=fft_n)
    ac = np.fft.irfft(f_flux * np.conj(f_flux), n=fft_n)[:n]

    min_bpm, max_bpm = 65.0, 175.0
    min_lag = max(1, int(round(60.0 * env_sr / max_bpm)))
    max_lag = min(n - 1, int(round(60.0 * env_sr / min_bpm)))
    if max_lag <= min_lag:
        return 100.0, "4/4"

    # Mild perceptual prior centered around 105 BPM to avoid double/half-time octave errors
    lags = np.arange(min_lag, max_lag + 1)
    bpms = 60.0 * env_sr / lags
    prior = np.exp(-0.5 * ((np.log2(bpms / 105.0)) / 0.65) ** 2)
    weighted_ac = ac[min_lag : max_lag + 1] * prior

    best_idx = int(np.argmax(weighted_ac))
    best_bpm = float(bpms[best_idx])

    return round(best_bpm, 1), "4/4"


def estimate_key(chroma: np.ndarray) -> tuple[str, str, float]:
    """Estimate musical key (e.g. 'A minor' / 'La Menor') using Krumhansl-Schmuckler."""
    if chroma.size == 0:
        return "C major", "Do Mayor", 0.0

    global_chroma = np.mean(chroma, axis=1)
    if float(np.linalg.norm(global_chroma)) < 1e-6:
        return "C major", "Do Mayor", 0.0

    maj_prof = np.array(MAJOR_KEY_PROFILE, dtype=np.float64)
    min_prof = np.array(MINOR_KEY_PROFILE, dtype=np.float64)

    best_key = "C major"
    best_corr = -1.0

    for i, root in enumerate(NOTE_NAMES):
        rot_maj = np.roll(maj_prof, i)
        rot_min = np.roll(min_prof, i)

        c_maj = float(np.corrcoef(global_chroma, rot_maj)[0, 1])
        c_min = float(np.corrcoef(global_chroma, rot_min)[0, 1])

        if c_maj > best_corr:
            best_corr = c_maj
            best_key = f"{root} major"
        if c_min > best_corr:
            best_corr = c_min
            best_key = f"{root} minor"

    conf = round(max(0.0, min(1.0, (best_corr + 1.0) / 2.0)), 3)
    return best_key, key_to_es(best_key), conf
