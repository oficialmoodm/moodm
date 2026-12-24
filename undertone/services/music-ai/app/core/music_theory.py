from __future__ import annotations

import math
import re
from typing import Any

NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
NOTE_NAMES_ES = ["Do", "Do#", "Re", "Re#", "Mi", "Fa", "Fa#", "Sol", "Sol#", "La", "La#", "Si"]

ENHARMONIC_MAP = {
    "DB": "C#",
    "EB": "D#",
    "GB": "F#",
    "AB": "G#",
    "BB": "A#",
    "CB": "B",
    "FB": "E",
    "E#": "F",
    "B#": "C",
    "DO": "C",
    "DO#": "C#",
    "REB": "C#",
    "RE": "D",
    "RE#": "D#",
    "MIB": "D#",
    "MI": "E",
    "FA": "F",
    "FA#": "F#",
    "SOLB": "F#",
    "SOL": "G",
    "SOL#": "G#",
    "LAB": "G#",
    "LA": "A",
    "LA#": "A#",
    "SIB": "A#",
    "SI": "B",
}

CHORD_QUALITIES: dict[str, dict[str, Any]] = {
    "": {
        "name": "major",
        "name_es": "Mayor",
        "intervals": [0, 4, 7],
        "interval_names": ["1", "3", "5"],
        "mood": "Brillante, estable y alegre.",
    },
    "m": {
        "name": "minor",
        "name_es": "Menor",
        "intervals": [0, 3, 7],
        "interval_names": ["1", "b3", "5"],
        "mood": "Melancólico, introspectivo y emotivo.",
    },
    "7": {
        "name": "dominant7",
        "name_es": "Séptima dominante",
        "intervals": [0, 4, 7, 10],
        "interval_names": ["1", "3", "5", "b7"],
        "mood": "Tenso y con impulso armónico hacia la tónica; clásico en blues y jazz.",
    },
    "m7": {
        "name": "minor7",
        "name_es": "Menor con séptima menor",
        "intervals": [0, 3, 7, 10],
        "interval_names": ["1", "b3", "5", "b7"],
        "mood": "Suave, elegante, cálido y sofisticado; esencial en soul, pop, jazz y R&B.",
    },
    "maj7": {
        "name": "major7",
        "name_es": "Mayor con séptima mayor",
        "intervals": [0, 4, 7, 11],
        "interval_names": ["1", "3", "5", "7"],
        "mood": "Soñador, nostálgico y luminoso.",
    },
    "dim": {
        "name": "diminished",
        "name_es": "Disminuido",
        "intervals": [0, 3, 6],
        "interval_names": ["1", "b3", "b5"],
        "mood": "Dramático, inestable y misterioso.",
    },
    "aug": {
        "name": "augmented",
        "name_es": "Aumentado",
        "intervals": [0, 4, 8],
        "interval_names": ["1", "3", "#5"],
        "mood": "Abierto, suspendido y enigmático.",
    },
    "sus2": {
        "name": "sus2",
        "name_es": "Suspendido 2",
        "intervals": [0, 2, 7],
        "interval_names": ["1", "2", "5"],
        "mood": "Aéreo, moderno y abierto sin definir mayor ni menor.",
    },
    "sus4": {
        "name": "sus4",
        "name_es": "Suspendido 4",
        "intervals": [0, 5, 7],
        "interval_names": ["1", "4", "5"],
        "mood": "Expectante; pide resolver hacia un acorde mayor o menor.",
    },
    "add9": {
        "name": "add9",
        "name_es": "Mayor con novena añadida",
        "intervals": [0, 2, 4, 7],
        "interval_names": ["1", "2(9)", "3", "5"],
        "mood": "Fresco, cinematográfico y pop acústico.",
    },
}

# Popular guitar voicings: frets from 6th string (E2) to 1st string (E4), -1 = muted
GUITAR_VOICINGS: dict[str, list[dict[str, Any]]] = {
    "Am7": [
        {"name": "Posición abierta", "frets": [-1, 0, 2, 0, 1, 0], "fingers": [0, 0, 2, 0, 1, 0], "base_fret": 1},
        {"name": "Cejilla traste 5", "frets": [5, 7, 5, 5, 5, 5], "fingers": [1, 3, 1, 1, 1, 1], "base_fret": 5},
    ],
    "Am": [
        {"name": "Posición abierta", "frets": [-1, 0, 2, 2, 1, 0], "fingers": [0, 0, 2, 3, 1, 0], "base_fret": 1},
        {"name": "Cejilla traste 5", "frets": [5, 7, 7, 5, 5, 5], "fingers": [1, 3, 4, 1, 1, 1], "base_fret": 5},
    ],
    "C": [
        {"name": "Posición abierta", "frets": [-1, 3, 2, 0, 1, 0], "fingers": [0, 3, 2, 0, 1, 0], "base_fret": 1},
        {"name": "Cejilla traste 3", "frets": [-1, 3, 5, 5, 5, 3], "fingers": [0, 1, 2, 3, 4, 1], "base_fret": 3},
    ],
    "G": [
        {"name": "Posición abierta", "frets": [3, 2, 0, 0, 0, 3], "fingers": [2, 1, 0, 0, 0, 3], "base_fret": 1},
        {"name": "Cejilla traste 3", "frets": [3, 5, 5, 4, 3, 3], "fingers": [1, 3, 4, 2, 1, 1], "base_fret": 3},
    ],
    "F": [
        {"name": "Cejilla traste 1", "frets": [1, 3, 3, 2, 1, 1], "fingers": [1, 3, 4, 2, 1, 1], "base_fret": 1},
        {"name": "Versión fácil (4 cuerdas)", "frets": [-1, -1, 3, 2, 1, 1], "fingers": [0, 0, 3, 2, 1, 1], "base_fret": 1},
    ],
    "Fmaj7": [
        {"name": "Posición abierta", "frets": [-1, -1, 3, 2, 1, 0], "fingers": [0, 0, 3, 2, 1, 0], "base_fret": 1},
    ],
    "Dm": [
        {"name": "Posición abierta", "frets": [-1, -1, 0, 2, 3, 1], "fingers": [0, 0, 0, 2, 3, 1], "base_fret": 1},
    ],
    "Dm7": [
        {"name": "Posición abierta", "frets": [-1, -1, 0, 2, 1, 1], "fingers": [0, 0, 0, 2, 1, 1], "base_fret": 1},
    ],
    "Em": [
        {"name": "Posición abierta", "frets": [0, 2, 2, 0, 0, 0], "fingers": [0, 2, 3, 0, 0, 0], "base_fret": 1},
    ],
    "Em7": [
        {"name": "Posición abierta", "frets": [0, 2, 0, 0, 0, 0], "fingers": [0, 2, 0, 0, 0, 0], "base_fret": 1},
    ],
    "E": [
        {"name": "Posición abierta", "frets": [0, 2, 2, 1, 0, 0], "fingers": [0, 2, 3, 1, 0, 0], "base_fret": 1},
    ],
    "E7": [
        {"name": "Posición abierta", "frets": [0, 2, 0, 1, 0, 0], "fingers": [0, 2, 0, 1, 0, 0], "base_fret": 1},
    ],
    "D": [
        {"name": "Posición abierta", "frets": [-1, -1, 0, 2, 3, 2], "fingers": [0, 0, 0, 1, 3, 2], "base_fret": 1},
    ],
    "A": [
        {"name": "Posición abierta", "frets": [-1, 0, 2, 2, 2, 0], "fingers": [0, 0, 1, 2, 3, 0], "base_fret": 1},
    ],
    "G7": [
        {"name": "Posición abierta", "frets": [3, 2, 0, 0, 0, 1], "fingers": [3, 2, 0, 0, 0, 1], "base_fret": 1},
    ],
    "Cmaj7": [
        {"name": "Posición abierta", "frets": [-1, 3, 2, 0, 0, 0], "fingers": [0, 3, 2, 0, 0, 0], "base_fret": 1},
    ],
}

# Krumhansl-Schmuckler key profiles (C major / C minor)
MAJOR_KEY_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]
MINOR_KEY_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]


def normalize_root(raw_root: str) -> str:
    cleaned = raw_root.strip().upper().replace("♯", "#").replace("♭", "B")
    if cleaned in NOTE_NAMES:
        return cleaned
    if cleaned in ENHARMONIC_MAP:
        return ENHARMONIC_MAP[cleaned]
    raise ValueError(f"Nota raíz no reconocida: {raw_root}")


def parse_chord_symbol(symbol: str) -> tuple[str, str]:
    """Parse a chord symbol like 'Am7', 'F#maj7', 'Bb', 'Gsus4' into (root, quality)."""
    text = symbol.strip()
    if not text:
        raise ValueError("Símbolo de acorde vacío")

    match = re.match(r"^([A-Ga-g][#b♯♭]?)(.*)$", text)
    if not match:
        raise ValueError(f"Formato de acorde inválido: {symbol}")

    root = normalize_root(match.group(1))
    raw_q = match.group(2).strip().lower()

    alias_map = {
        "": "",
        "maj": "",
        "M": "",
        "min": "m",
        "-": "m",
        "m": "m",
        "min7": "m7",
        "-7": "m7",
        "m7": "m7",
        "maj7": "maj7",
        "M7": "maj7",
        "Δ7": "maj7",
        "7": "7",
        "dom7": "7",
        "dim": "dim",
        "o": "dim",
        "aug": "aug",
        "+": "aug",
        "sus2": "sus2",
        "sus4": "sus4",
        "sus": "sus4",
        "add9": "add9",
    }
    quality = alias_map.get(raw_q)
    if quality is None:
        # Handle case-sensitive M7
        if match.group(2).strip() == "M7":
            quality = "maj7"
        else:
            quality = ""
    return root, quality


def note_to_es(note_name: str) -> str:
    """Convert 'A' or 'A4' to 'La' or 'La4'."""
    match = re.match(r"^([A-G]#?)(-?\d+)?$", note_name)
    if not match:
        return note_name
    pitch_class = match.group(1)
    octave = match.group(2) or ""
    idx = NOTE_NAMES.index(pitch_class)
    return f"{NOTE_NAMES_ES[idx]}{octave}"


def freq_to_note_info(freq_hz: float) -> tuple[str, str, float, int]:
    """Convert frequency in Hz to (note_en, note_es, cents_off, midi_note)."""
    if freq_hz <= 0:
        raise ValueError("La frecuencia debe ser positiva")
    midi_float = 69.0 + 12.0 * math.log2(freq_hz / 440.0)
    midi_nearest = int(round(midi_float))
    cents_off = round((midi_float - midi_nearest) * 100.0, 1)
    pitch_class = NOTE_NAMES[midi_nearest % 12]
    octave = (midi_nearest // 12) - 1
    note_en = f"{pitch_class}{octave}"
    note_es = f"{NOTE_NAMES_ES[midi_nearest % 12]}{octave}"
    return note_en, note_es, cents_off, midi_nearest


def note_to_freq(note_name: str, octave: int = 4) -> float:
    idx = NOTE_NAMES.index(normalize_root(note_name))
    midi = (octave + 1) * 12 + idx
    return 440.0 * (2.0 ** ((midi - 69) / 12.0))


def get_chord_info(symbol: str) -> dict[str, Any]:
    root, quality = parse_chord_symbol(symbol)
    q_data = CHORD_QUALITIES[quality]
    root_idx = NOTE_NAMES.index(root)
    notes = [NOTE_NAMES[(root_idx + iv) % 12] for iv in q_data["intervals"]]
    notes_es = [note_to_es(n) for n in notes]

    inversions = [notes[i:] + notes[:i] for i in range(1, len(notes))]
    canonical = f"{root}{quality}"

    # Piano notes starting around octave 4
    piano_notes: list[str] = []
    base_oct = 4 if root_idx < 7 else 3
    for iv in q_data["intervals"]:
        midi_offset = root_idx + iv
        oct_num = base_oct + (midi_offset // 12)
        piano_notes.append(f"{NOTE_NAMES[midi_offset % 12]}{oct_num}")

    # Common progressions containing this chord
    if quality in ("m", "m7"):
        rel_maj = NOTE_NAMES[(root_idx + 3) % 12]
        subdom = NOTE_NAMES[(root_idx + 5) % 12]
        dom = NOTE_NAMES[(root_idx + 10) % 12]
        progressions = [
            f"{canonical} - {subdom} - {rel_maj} - {dom}",
            f"{canonical} - {dom} - {subdom} - {NOTE_NAMES[(root_idx + 7) % 12]}m",
            f"{rel_maj} - {dom} - {canonical} - {subdom}",
        ]
    else:
        four = NOTE_NAMES[(root_idx + 5) % 12]
        five = NOTE_NAMES[(root_idx + 7) % 12]
        six = NOTE_NAMES[(root_idx + 9) % 12]
        progressions = [
            f"{canonical} - {five} - {six}m - {four}",
            f"{canonical} - {four} - {five} - {canonical}",
            f"{six}m7 - {four} - {canonical} - {five}",
        ]

    return {
        "symbol": canonical,
        "root": root,
        "quality": q_data["name"],
        "quality_es": q_data["name_es"],
        "notes": notes,
        "notes_es": notes_es,
        "intervals": q_data["interval_names"],
        "mood": q_data["mood"],
        "inversions": inversions,
        "guitar_voicings": GUITAR_VOICINGS.get(
            canonical,
            [{"name": "Voicing estándar", "frets": [], "fingers": [], "base_fret": 1}],
        ),
        "piano_notes": piano_notes,
        "common_progressions": progressions,
    }


def build_chord_templates() -> dict[str, list[float]]:
    """Build normalized 12-bin chroma templates for major, minor, 7, m7, maj7, sus2, sus4, dim."""
    templates: dict[str, list[float]] = {}
    template_qualities = ["", "m", "7", "m7", "maj7", "sus2", "sus4", "dim"]
    for root_idx, root in enumerate(NOTE_NAMES):
        for q in template_qualities:
            intervals = CHORD_QUALITIES[q]["intervals"]
            vec = [0.0] * 12
            for pos, iv in enumerate(intervals):
                # Emphasize root and 3rd slightly for cleaner recognition
                weight = 1.25 if pos == 0 else (1.05 if pos == 1 else 0.9)
                vec[(root_idx + iv) % 12] = weight
            norm = math.sqrt(sum(v * v for v in vec)) or 1.0
            templates[f"{root}{q}"] = [v / norm for v in vec]
    return templates


def key_to_es(key_en: str) -> str:
    parts = key_en.split()
    if len(parts) != 2:
        return key_en
    root_es = note_to_es(parts[0])
    mode_es = "Mayor" if parts[1].lower() == "major" else "Menor"
    return f"{root_es} {mode_es}"
