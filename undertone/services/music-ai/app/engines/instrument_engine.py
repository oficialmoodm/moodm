from __future__ import annotations

from typing import Any

import numpy as np
from scipy.ndimage import median_filter
from scipy.signal import stft

from app.config import settings

_WAV2VEC_PIPELINE = None

INSTRUMENT_ES_MAP = {
    "Vocals": "Voz",
    "Acoustic Guitar": "Guitarra acústica",
    "Electric Guitar": "Guitarra eléctrica",
    "Piano": "Piano",
    "Bass": "Bajo",
    "Drums": "Batería",
    "Violin": "Violín",
    "Saxophone": "Saxofón",
    "Flute": "Flauta",
    "Ukulele": "Ukelele",
}


def detect_instruments(audio: np.ndarray, sr: int) -> tuple[list[dict[str, Any]], str]:
    """Detect active instruments using optional Wav2Vec2 classifier or fast spectral-HPSS profiling."""
    if settings.enable_wav2vec_instruments:
        ml_res = _try_wav2vec_instruments(audio, sr)
        if ml_res:
            return ml_res, "wav2vec2-hf"

    return _spectral_instrument_profile(audio, sr), "spectral-hpss-dsp"


def _try_wav2vec_instruments(audio: np.ndarray, sr: int) -> list[dict[str, Any]] | None:
    global _WAV2VEC_PIPELINE
    try:
        from scipy.signal import resample_poly
        from transformers import pipeline  # type: ignore
        import math

        if _WAV2VEC_PIPELINE is None:
            _WAV2VEC_PIPELINE = pipeline(
                "audio-classification",
                model="Bhaveen/Musical-Instrument-Classification",
            )
        target = 16000
        if sr != target:
            g = math.gcd(sr, target)
            audio_16k = resample_poly(audio, target // g, sr // g).astype(np.float32)
        else:
            audio_16k = audio
        clip = audio_16k[: target * 6]
        preds = _WAV2VEC_PIPELINE({"array": clip, "sampling_rate": target}, top_k=5)
        out = []
        for p in preds:
            label = p["label"]
            score = float(p["score"])
            if score >= 0.12:
                out.append(
                    {
                        "name": label,
                        "name_es": INSTRUMENT_ES_MAP.get(label, label),
                        "confidence": round(score, 3),
                        "active_ratio": round(min(1.0, score * 1.1), 3),
                    }
                )
        return out or None
    except Exception:
        return None


def _spectral_instrument_profile(audio: np.ndarray, sr: int) -> list[dict[str, Any]]:
    """Fast harmonic/percussive & multi-band acoustic instrument estimator (CPU-ready)."""
    if audio.size < 2048:
        return []

    n_fft = 2048
    hop = 512
    freqs, _, zxx = stft(audio, fs=sr, nperseg=n_fft, noverlap=n_fft - hop, window="hann")
    mag = np.abs(zxx)
    total_energy = float(np.sum(mag)) + 1e-8

    # Harmonic-Percussive Separation (HPSS) via median filtering
    harm = median_filter(mag, size=(1, 17))
    perc = median_filter(mag, size=(17, 1))
    mask_h = harm / (harm + perc + 1e-8)
    mask_p = perc / (harm + perc + 1e-8)

    harm_mag = mag * mask_h
    perc_mag = mag * mask_p

    # Band ratios
    sub_bass = (freqs >= 35) & (freqs < 160)
    low_mid = (freqs >= 160) & (freqs < 600)
    mid_harm = (freqs >= 250) & (freqs < 2400)
    vocal_band = (freqs >= 300) & (freqs < 3400)
    high_perc = (freqs >= 3000) & (freqs < 9500)

    bass_ratio = float(np.sum(harm_mag[sub_bass])) / total_energy
    drum_ratio = (
        float(np.sum(perc_mag[sub_bass])) * 1.4 + float(np.sum(perc_mag[high_perc])) * 1.8
    ) / total_energy
    guitar_ratio = float(np.sum(harm_mag[low_mid | mid_harm])) / total_energy
    piano_ratio = float(np.sum(harm_mag[mid_harm])) / total_energy

    # Spectral flatness & temporal modulation help separate vocals vs pad/piano
    vocal_energy = float(np.sum(harm_mag[vocal_band])) / total_energy
    frame_flux = np.mean(np.abs(np.diff(np.sum(harm_mag[vocal_band], axis=0)))) / (
        np.mean(np.sum(harm_mag[vocal_band], axis=0)) + 1e-8
    )

    # Frame-level activity ratios
    frame_tot = np.sum(mag, axis=0) + 1e-8
    bass_act = float(np.mean((np.sum(harm_mag[sub_bass], axis=0) / frame_tot) > 0.08))
    drum_act = float(np.mean((np.sum(perc_mag, axis=0) / frame_tot) > 0.22))
    guitar_act = float(np.mean((np.sum(harm_mag[mid_harm], axis=0) / frame_tot) > 0.25))

    candidates = [
        (
            "Acoustic Guitar",
            "Guitarra acústica",
            min(0.96, 0.35 + guitar_ratio * 1.15),
            min(1.0, max(0.25, guitar_act)),
        ),
        (
            "Piano",
            "Piano",
            min(0.94, 0.28 + piano_ratio * 1.05),
            min(1.0, max(0.2, guitar_act * 0.9)),
        ),
        (
            "Bass",
            "Bajo",
            min(0.95, 0.15 + bass_ratio * 3.8),
            min(1.0, max(0.15, bass_act)),
        ),
        (
            "Drums",
            "Batería",
            min(0.95, 0.12 + drum_ratio * 3.2),
            min(1.0, max(0.1, drum_act)),
        ),
        (
            "Vocals",
            "Voz",
            min(0.93, 0.15 + vocal_energy * 0.8 + min(0.25, float(frame_flux) * 0.6)),
            min(1.0, max(0.15, guitar_act * 0.75)),
        ),
    ]

    results = [
        {
            "name": name,
            "name_es": name_es,
            "confidence": round(max(0.05, conf), 3),
            "active_ratio": round(act, 3),
        }
        for name, name_es, conf, act in candidates
        if conf >= 0.32
    ]
    results.sort(key=lambda x: x["confidence"], reverse=True)
    return results
