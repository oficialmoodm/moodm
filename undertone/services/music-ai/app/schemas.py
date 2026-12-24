from typing import Any, Literal
from pydantic import BaseModel, Field


class PitchResponse(BaseModel):
    frequency_hz: float | None = Field(None, description="Frecuencia fundamental detectada en Hz")
    note: str | None = Field(None, description="Nota con octava, p. ej. A4")
    note_es: str | None = Field(None, description="Nombre en español, p. ej. La4")
    cents_off: float | None = Field(None, description="Desviación en cents (-50 a +50)")
    in_tune: bool = False
    confidence: float = Field(0.0, ge=0.0, le=1.0)
    engine: str = "yin-dsp"


class ChordEvent(BaseModel):
    start: float
    end: float
    chord: str
    confidence: float = Field(ge=0.0, le=1.0)


class ChordDetectionResponse(BaseModel):
    chord: str
    confidence: float = Field(ge=0.0, le=1.0)
    notes: list[str]
    notes_es: list[str]
    chroma: dict[str, float]
    alternatives: list[dict[str, Any]] = Field(default_factory=list)


class InstrumentScore(BaseModel):
    name: str
    name_es: str
    confidence: float = Field(ge=0.0, le=1.0)
    active_ratio: float = Field(ge=0.0, le=1.0)


class SongSection(BaseModel):
    start: float
    end: float
    label: str
    instruments: list[str]
    chords: list[str]


class SongAnalysisResponse(BaseModel):
    filename: str
    duration_sec: float
    sample_rate: int
    bpm: float
    time_signature: str
    key: str
    key_es: str
    key_confidence: float
    main_progression: list[str]
    chords_timeline: list[ChordEvent]
    instruments: list[InstrumentScore]
    sections: list[SongSection]
    waveform_peaks: list[float]
    engines_used: list[str]
    summary_es: str


class PracticeEvaluationResponse(BaseModel):
    target_chord: str
    detected_chord: str
    accuracy_pct: float = Field(ge=0.0, le=100.0)
    status: Literal["excelente", "casi_correcto", "necesita_practica"]
    expected_notes: list[str]
    detected_notes: list[str]
    missing_notes: list[str]
    extra_notes: list[str]
    timing_feedback: str
    coaching_tip: str
    next_exercise: str


class TutorMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class TutorChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=3000)
    instrument: str = "guitarra"
    level: Literal["principiante", "intermedio", "avanzado"] = "principiante"
    context: dict[str, Any] | None = Field(
        default=None,
        description="Contexto opcional (último análisis de canción o evaluación de práctica)",
    )
    history: list[TutorMessage] = Field(default_factory=list)


class TutorChatResponse(BaseModel):
    reply: str
    provider: str
    suggested_exercises: list[str] = Field(default_factory=list)
    related_chords: list[str] = Field(default_factory=list)


class ChordInfoResponse(BaseModel):
    symbol: str
    root: str
    quality: str
    quality_es: str
    notes: list[str]
    notes_es: list[str]
    intervals: list[str]
    mood: str
    inversions: list[list[str]]
    guitar_voicings: list[dict[str, Any]]
    piano_notes: list[str]
    common_progressions: list[str]
