from __future__ import annotations

from typing import Any

import numpy as np

from app.core.music_theory import get_chord_info, note_to_es
from app.engines.chord_engine import detect_single_chord


def evaluate_chord_practice(
    audio: np.ndarray,
    sr: int,
    target_chord: str,
    instrument: str = "guitarra",
) -> dict[str, Any]:
    """Evaluate a user's practice recording against a target chord."""
    target_info = get_chord_info(target_chord)
    expected_notes = target_info["notes"]
    canonical_target = target_info["symbol"]

    detection = detect_single_chord(audio, sr)
    detected_chord = detection["chord"]
    chroma = detection["chroma"]
    detected_notes = detection["notes"]

    # Score expected notes presence in chroma
    expected_scores = [chroma.get(n, 0.0) for n in expected_notes]
    missing_notes = [n for n in expected_notes if chroma.get(n, 0.0) < 0.35]
    extra_notes = [
        n for n in detected_notes if n not in expected_notes and chroma.get(n, 0.0) >= 0.55
    ]

    note_coverage = (len(expected_notes) - len(missing_notes)) / max(1, len(expected_notes))
    chroma_strength = float(np.mean(expected_scores)) if expected_scores else 0.0
    extra_penalty = min(0.30, 0.12 * len(extra_notes))
    exact_bonus = 0.12 if detected_chord == canonical_target else 0.0

    raw_accuracy = (0.55 * note_coverage + 0.45 * chroma_strength + exact_bonus - extra_penalty) * 100.0
    accuracy_pct = round(float(np.clip(raw_accuracy, 0.0, 100.0)), 1)

    if accuracy_pct >= 82.0:
        status = "excelente"
    elif accuracy_pct >= 58.0:
        status = "casi_correcto"
    else:
        status = "necesita_practica"

    # Attack / sustain timing feedback
    duration = len(audio) / float(sr)
    rms_early = float(np.sqrt(np.mean(audio[: max(1, len(audio) // 4)] ** 2)))
    rms_late = float(np.sqrt(np.mean(audio[len(audio) // 2 :] ** 2)))
    if rms_early < 0.02:
        timing_feedback = "El ataque entró un poco tarde; intenta anticipar el cambio medio tiempo antes."
    elif rms_late < rms_early * 0.15 and duration > 0.8:
        timing_feedback = "El acorde se apagó rápido; mantén la presión firme para dejarlo sonar."
    else:
        timing_feedback = "Buen ataque y sustain estable durante el compás."

    # Instrument-specific coaching tip
    if status == "excelente":
        coaching_tip = (
            f"¡Excelente ejecución de {canonical_target}! Todas las notas suenan limpias y equilibradas."
        )
        next_exercise = f"Practica cambios fluidos: {canonical_target} → {target_info['common_progressions'][0].split(' - ')[1]} a 75 BPM."
    elif missing_notes:
        missing_str = ", ".join(f"{n} ({note_to_es(n)})" for n in missing_notes)
        if instrument.lower() in ("guitarra", "guitar", "ukelele", "guitarra eléctrica"):
            coaching_tip = (
                f"El acorde fue casi correcto, pero la(s) nota(s) {missing_str} sonaron débiles o muteadas. "
                f"Arquea un poco más los dedos y presiona justo detrás del traste."
            )
        else:
            coaching_tip = (
                f"Faltó presencia en la(s) nota(s) {missing_str}. "
                f"Toca primero las notas de {canonical_target} arpegiadas ({' - '.join(expected_notes)}) y luego juntas."
            )
        next_exercise = f"Toca cuerda por cuerda / nota por nota el acorde {canonical_target} 5 veces lentas verificando {missing_str}."
    elif extra_notes:
        extra_str = ", ".join(f"{n} ({note_to_es(n)})" for n in extra_notes)
        coaching_tip = (
            f"Se colaron notas ajenas al acorde ({extra_str}), por lo que sonó más parecido a {detected_chord}. "
            f"Revisa qué cuerda o tecla adicional estás rozando."
        )
        next_exercise = f"Repite {canonical_target} 6 veces concentrándote solo en las notas {' - '.join(expected_notes)}."
    else:
        coaching_tip = (
            f"Detecté {detected_chord} en lugar de {canonical_target}. Revisa la digitación y la afinación."
        )
        next_exercise = f"Usa el afinador de Undertone y vuelve a tocar {canonical_target} despacio."

    return {
        "target_chord": canonical_target,
        "detected_chord": detected_chord,
        "accuracy_pct": accuracy_pct,
        "status": status,
        "expected_notes": expected_notes,
        "detected_notes": detected_notes,
        "missing_notes": missing_notes,
        "extra_notes": extra_notes,
        "timing_feedback": timing_feedback,
        "coaching_tip": coaching_tip,
        "next_exercise": next_exercise,
    }
