from __future__ import annotations

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.responses import Response

from app.config import settings
from app.core.audio_io import load_audio_bytes, synthesize_demo_song_wav
from app.core.music_theory import get_chord_info
from app.engines.chord_engine import detect_single_chord
from app.engines.pitch_engine import detect_pitch
from app.engines.practice_engine import evaluate_chord_practice
from app.engines.song_analyzer import analyze_song
from app.engines.tutor_engine import chat_with_tutor, get_tutor_status
from app.schemas import (
    ChordDetectionResponse,
    ChordInfoResponse,
    PitchResponse,
    PracticeEvaluationResponse,
    SongAnalysisResponse,
    TutorChatRequest,
    TutorChatResponse,
)

router = APIRouter(prefix="/api/v1", tags=["Undertone Music AI"])


async def _read_upload_audio(file: UploadFile):
    data = await file.read()
    max_bytes = settings.max_audio_mb * 1024 * 1024
    if not data:
        raise HTTPException(status_code=400, detail="El archivo de audio está vacío.")
    if len(data) > max_bytes:
        raise HTTPException(
            status_code=413,
            detail=f"El archivo excede el límite de {settings.max_audio_mb} MB.",
        )
    try:
        return load_audio_bytes(data, filename=file.filename or "audio.wav", target_sr=settings.target_sr)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/health")
async def health():
    tutor_info = await get_tutor_status()
    return {
        "status": "ok",
        "service": "undertone-music-ai",
        "open_source": True,
        "tutor_provider": tutor_info["provider"],
        "tutor": tutor_info,
        "ml_adapters": {
            "demucs": settings.enable_demucs,
            "wav2vec_instruments": settings.enable_wav2vec_instruments,
            "crepe_pitch": settings.enable_crepe_pitch,
            "basic_pitch": settings.enable_basic_pitch,
        },
    }


@router.post("/analyze", response_model=SongAnalysisResponse)
async def analyze_song_endpoint(file: UploadFile = File(...)):
    """Analiza una canción completa: BPM, tonalidad, acordes, instrumentos y secciones."""
    audio, sr = await _read_upload_audio(file)
    return analyze_song(audio, sr, filename=file.filename or "song.wav")


@router.post("/analyze/demo", response_model=SongAnalysisResponse)
async def analyze_demo_song_endpoint():
    """Genera una canción demo realista (Am7-Fmaj7-C-G a 92 BPM) y ejecuta el pipeline completo de IA."""
    wav_bytes = synthesize_demo_song_wav(sr=settings.target_sr, bpm=92.0)
    audio, sr = load_audio_bytes(wav_bytes, filename="undertone_demo_92bpm.wav", target_sr=settings.target_sr)
    return analyze_song(audio, sr, filename="undertone_demo_92bpm.wav")


@router.get("/demo/sample-audio")
async def get_demo_sample_audio():
    """Devuelve el WAV de la canción demo para reproducir en el frontend."""
    wav_bytes = synthesize_demo_song_wav(sr=settings.target_sr, bpm=92.0)
    return Response(content=wav_bytes, media_type="audio/wav")


@router.post("/detect-pitch", response_model=PitchResponse)
async def detect_pitch_endpoint(file: UploadFile = File(...)):
    """Afinador IA monofónico: detecta frecuencia, nota y desviación en cents."""
    audio, sr = await _read_upload_audio(file)
    return detect_pitch(audio, sr)


@router.post("/detect-chord", response_model=ChordDetectionResponse)
async def detect_chord_endpoint(file: UploadFile = File(...)):
    """Detecta el acorde dominante en una grabación corta de práctica."""
    audio, sr = await _read_upload_audio(file)
    return detect_single_chord(audio, sr)


@router.post("/practice/evaluate", response_model=PracticeEvaluationResponse)
async def evaluate_practice_endpoint(
    file: UploadFile = File(...),
    target_chord: str = Form("Am7"),
    instrument: str = Form("guitarra"),
):
    """Evalúa la ejecución del usuario contra un acorde objetivo y entrega coaching técnico."""
    audio, sr = await _read_upload_audio(file)
    try:
        return evaluate_chord_practice(audio, sr, target_chord=target_chord, instrument=instrument)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/tutor/chat", response_model=TutorChatResponse)
async def tutor_chat_endpoint(payload: TutorChatRequest):
    """Tutor Musical IA 100% código abierto (Ollama / HuggingFace / vLLM / fallback musical)."""
    history = [{"role": m.role, "content": m.content} for m in payload.history]
    return await chat_with_tutor(
        message=payload.message,
        instrument=payload.instrument,
        level=payload.level,
        context=payload.context,
        history=history,
    )


@router.get("/theory/chord/{symbol}", response_model=ChordInfoResponse)
async def chord_theory_endpoint(symbol: str):
    """Devuelve teoría completa, notas, inversiones y digitaciones de cualquier acorde."""
    try:
        return get_chord_info(symbol)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
