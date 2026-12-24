from __future__ import annotations

import io
import numpy as np
from fastapi.testclient import TestClient
from scipy.io import wavfile

from app.core.audio_io import synthesize_chord_wav, synthesize_demo_song_wav
from app.main import app

client = TestClient(app)


def _make_sine_wav(freq: float = 440.0, duration: float = 1.0, sr: int = 22050) -> bytes:
    t = np.linspace(0.0, duration, int(sr * duration), endpoint=False, dtype=np.float32)
    sig = 0.8 * np.sin(2.0 * np.pi * freq * t)
    pcm = (sig * 32767.0).astype(np.int16)
    buf = io.BytesIO()
    wavfile.write(buf, sr, pcm)
    return buf.getvalue()


def test_health_endpoint():
    res = client.get("/api/v1/health")
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "ok"
    assert data["service"] == "undertone-music-ai"
    assert data["open_source"] is True


def test_chord_theory_am7():
    res = client.get("/api/v1/theory/chord/Am7")
    assert res.status_code == 200
    data = res.json()
    assert data["symbol"] == "Am7"
    assert data["notes"] == ["A", "C", "E", "G"]
    assert data["notes_es"] == ["La", "Do", "Mi", "Sol"]


def test_pitch_detection_a4_440hz():
    wav = _make_sine_wav(440.0, duration=1.0)
    res = client.post(
        "/api/v1/detect-pitch",
        files={"file": ("a4.wav", wav, "audio/wav")},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["note"] == "A4"
    assert data["note_es"] == "La4"
    assert data["in_tune"] is True
    assert abs(data["frequency_hz"] - 440.0) < 3.0


def test_detect_single_chord_am7():
    wav = synthesize_chord_wav(["A", "C", "E", "G"], duration_sec=1.8)
    res = client.post(
        "/api/v1/detect-chord",
        files={"file": ("am7.wav", wav, "audio/wav")},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["chord"] in ("Am7", "Am", "C")
    assert "A" in data["notes"]
    assert "C" in data["notes"]
    assert "E" in data["notes"]


def test_practice_evaluation_correct_chord():
    wav = synthesize_chord_wav(["A", "C", "E", "G"], duration_sec=1.8)
    res = client.post(
        "/api/v1/practice/evaluate",
        files={"file": ("am7.wav", wav, "audio/wav")},
        data={"target_chord": "Am7", "instrument": "guitarra"},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["target_chord"] == "Am7"
    assert data["accuracy_pct"] >= 70.0
    assert data["coaching_tip"]


def test_full_song_analysis_demo():
    wav = synthesize_demo_song_wav(bpm=92.0)
    res = client.post(
        "/api/v1/analyze",
        files={"file": ("demo.wav", wav, "audio/wav")},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["duration_sec"] > 15.0
    assert 65.0 <= data["bpm"] <= 175.0
    assert len(data["chords_timeline"]) >= 3
    assert len(data["instruments"]) >= 2
    assert len(data["sections"]) >= 2
    assert len(data["waveform_peaks"]) == 84


def test_tutor_chat_am7():
    res = client.post(
        "/api/v1/tutor/chat",
        json={
            "message": "¿Qué notas tiene Am7 y cómo lo practico?",
            "instrument": "guitarra",
            "level": "principiante",
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert "Am7" in data["reply"]
    assert len(data["suggested_exercises"]) >= 1
