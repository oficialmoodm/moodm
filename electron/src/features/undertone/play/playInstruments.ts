import type {
  DrumPieceId,
  ExpectedNote,
  PlayGuitarChordShape,
  PlayInstrumentId,
  PlayMilestone,
  PlayScoreExercise,
  PlaySessionSummary,
} from './playTypes';

const NOTE_NAMES_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export function midiToNoteName(midi: number): string {
  const rounded = Math.round(midi);
  const pc = ((rounded % 12) + 12) % 12;
  const octave = Math.floor(rounded / 12) - 1;
  return `${NOTE_NAMES_SHARP[pc]}${octave}`;
}

export function noteNameToMidi(name: string): number | null {
  const m = String(name || '')
    .trim()
    .match(/^([A-Ga-g])([#b]?)(-?\d)$/);
  if (!m) return null;
  const baseMap: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  let pc = baseMap[m[1].toUpperCase()];
  if (m[2] === '#') pc += 1;
  if (m[2] === 'b') pc -= 1;
  const octave = Number(m[3]);
  return (octave + 1) * 12 + pc;
}

export const GUITAR_STANDARD_TUNING_MIDI = [40, 45, 50, 55, 59, 64]; // E2 A2 D3 G3 B3 E4 (strings 6..1)
export const BASS_4_TUNING_MIDI = [28, 33, 38, 43]; // E1 A1 D2 G2
export const BASS_5_TUNING_MIDI = [23, 28, 33, 38, 43]; // B0 E1 A1 D2 G2
export const BASS_6_TUNING_MIDI = [23, 28, 33, 38, 43, 48]; // B0 E1 A1 D2 G2 C3

export function getBassTuningMidi(stringsCount: 4 | 5 | 6): number[] {
  if (stringsCount === 5) return BASS_5_TUNING_MIDI;
  if (stringsCount === 6) return BASS_6_TUNING_MIDI;
  return BASS_4_TUNING_MIDI;
}

export function getGuitarStringsForChord(frets: number[], tuning = GUITAR_STANDARD_TUNING_MIDI): number[] {
  const midis: number[] = [];
  for (let i = 0; i < Math.min(frets.length, tuning.length); i++) {
    if (frets[i] >= 0) {
      midis.push(tuning[i] + frets[i]);
    }
  }
  return midis;
}

export const GUITAR_CHORD_SHAPES: Record<string, PlayGuitarChordShape> = {
  Am: {
    symbol: 'Am',
    displayName: 'La menor',
    rootMidi: 45,
    frets: [-1, 0, 2, 2, 1, 0],
    fingers: [null, 0, 2, 3, 1, 0],
    barres: [],
    baseFret: 1,
    intervalNotes: [
      { midi: 45, label: 'A2', role: 'Tónica' },
      { midi: 52, label: 'E3', role: 'Quinta' },
      { midi: 57, label: 'A3', role: 'Octava' },
      { midi: 60, label: 'C4', role: '3ª menor' },
      { midi: 64, label: 'E4', role: 'Quinta' },
    ],
  },
  F: {
    symbol: 'F',
    displayName: 'Fa mayor (cejilla 1)',
    rootMidi: 41,
    frets: [1, 3, 3, 2, 1, 1],
    fingers: [1, 3, 4, 2, 1, 1],
    barres: [{ fret: 1, fromString: 6, toString: 1 }],
    baseFret: 1,
    intervalNotes: [
      { midi: 41, label: 'F2', role: 'Tónica' },
      { midi: 48, label: 'C3', role: 'Quinta' },
      { midi: 53, label: 'F3', role: 'Octava' },
      { midi: 57, label: 'A3', role: '3ª mayor' },
      { midi: 60, label: 'C4', role: 'Quinta' },
      { midi: 65, label: 'F4', role: 'Octava' },
    ],
  },
  Fmaj7: {
    symbol: 'Fmaj7',
    displayName: 'Fa mayor 7 (abierto)',
    rootMidi: 53,
    frets: [-1, -1, 3, 2, 1, 0],
    fingers: [null, null, 3, 2, 1, 0],
    barres: [],
    baseFret: 1,
    intervalNotes: [
      { midi: 53, label: 'F3', role: 'Tónica' },
      { midi: 57, label: 'A3', role: '3ª mayor' },
      { midi: 60, label: 'C4', role: 'Quinta' },
      { midi: 64, label: 'E4', role: '7ª mayor' },
    ],
  },
  C: {
    symbol: 'C',
    displayName: 'Do mayor',
    rootMidi: 48,
    frets: [-1, 3, 2, 0, 1, 0],
    fingers: [null, 3, 2, 0, 1, 0],
    barres: [],
    baseFret: 1,
    intervalNotes: [
      { midi: 48, label: 'C3', role: 'Tónica' },
      { midi: 52, label: 'E3', role: '3ª mayor' },
      { midi: 55, label: 'G3', role: 'Quinta' },
      { midi: 60, label: 'C4', role: 'Octava' },
      { midi: 64, label: 'E4', role: '3ª mayor' },
    ],
  },
  G: {
    symbol: 'G',
    displayName: 'Sol mayor',
    rootMidi: 43,
    frets: [3, 2, 0, 0, 0, 3],
    fingers: [2, 1, 0, 0, 0, 3],
    barres: [],
    baseFret: 1,
    intervalNotes: [
      { midi: 43, label: 'G2', role: 'Tónica' },
      { midi: 47, label: 'B2', role: '3ª mayor' },
      { midi: 50, label: 'D3', role: 'Quinta' },
      { midi: 55, label: 'G3', role: 'Octava' },
      { midi: 59, label: 'B3', role: '3ª mayor' },
      { midi: 67, label: 'G4', role: 'Octava' },
    ],
  },
  Dm: {
    symbol: 'Dm',
    displayName: 'Re menor',
    rootMidi: 50,
    frets: [-1, -1, 0, 2, 3, 1],
    fingers: [null, null, 0, 2, 3, 1],
    barres: [],
    baseFret: 1,
    intervalNotes: [
      { midi: 50, label: 'D3', role: 'Tónica' },
      { midi: 57, label: 'A3', role: 'Quinta' },
      { midi: 62, label: 'D4', role: 'Octava' },
      { midi: 65, label: 'F4', role: '3ª menor' },
    ],
  },
  Em: {
    symbol: 'Em',
    displayName: 'Mi menor',
    rootMidi: 40,
    frets: [0, 2, 2, 0, 0, 0],
    fingers: [0, 2, 3, 0, 0, 0],
    barres: [],
    baseFret: 1,
    intervalNotes: [
      { midi: 40, label: 'E2', role: 'Tónica' },
      { midi: 47, label: 'B2', role: 'Quinta' },
      { midi: 52, label: 'E3', role: 'Octava' },
      { midi: 55, label: 'G3', role: '3ª menor' },
      { midi: 59, label: 'B3', role: 'Quinta' },
      { midi: 64, label: 'E4', role: 'Octava' },
    ],
  },
  E: {
    symbol: 'E',
    displayName: 'Mi mayor',
    rootMidi: 40,
    frets: [0, 2, 2, 1, 0, 0],
    fingers: [0, 2, 3, 1, 0, 0],
    barres: [],
    baseFret: 1,
    intervalNotes: [
      { midi: 40, label: 'E2', role: 'Tónica' },
      { midi: 47, label: 'B2', role: 'Quinta' },
      { midi: 52, label: 'E3', role: 'Octava' },
      { midi: 56, label: 'G#3', role: '3ª mayor' },
      { midi: 59, label: 'B3', role: 'Quinta' },
      { midi: 64, label: 'E4', role: 'Octava' },
    ],
  },
  A: {
    symbol: 'A',
    displayName: 'La mayor',
    rootMidi: 45,
    frets: [-1, 0, 2, 2, 2, 0],
    fingers: [null, 0, 1, 2, 3, 0],
    barres: [],
    baseFret: 1,
    intervalNotes: [
      { midi: 45, label: 'A2', role: 'Tónica' },
      { midi: 52, label: 'E3', role: 'Quinta' },
      { midi: 57, label: 'A3', role: 'Octava' },
      { midi: 61, label: 'C#4', role: '3ª mayor' },
      { midi: 64, label: 'E4', role: 'Quinta' },
    ],
  },
  D: {
    symbol: 'D',
    displayName: 'Re mayor',
    rootMidi: 50,
    frets: [-1, -1, 0, 2, 3, 2],
    fingers: [null, null, 0, 1, 3, 2],
    barres: [],
    baseFret: 1,
    intervalNotes: [
      { midi: 50, label: 'D3', role: 'Tónica' },
      { midi: 57, label: 'A3', role: 'Quinta' },
      { midi: 62, label: 'D4', role: 'Octava' },
      { midi: 66, label: 'F#4', role: '3ª mayor' },
    ],
  },
  G7: {
    symbol: 'G7',
    displayName: 'Sol 7',
    rootMidi: 43,
    frets: [3, 2, 0, 0, 0, 1],
    fingers: [3, 2, 0, 0, 0, 1],
    barres: [],
    baseFret: 1,
    intervalNotes: [
      { midi: 43, label: 'G2', role: 'Tónica' },
      { midi: 47, label: 'B2', role: '3ª mayor' },
      { midi: 50, label: 'D3', role: 'Quinta' },
      { midi: 55, label: 'G3', role: 'Octava' },
      { midi: 59, label: 'B3', role: '3ª mayor' },
      { midi: 65, label: 'F4', role: '7ª menor' },
    ],
  },
  Bm: {
    symbol: 'Bm',
    displayName: 'Si menor (cejilla 2)',
    rootMidi: 47,
    frets: [-1, 2, 4, 4, 3, 2],
    fingers: [null, 1, 3, 4, 2, 1],
    barres: [{ fret: 2, fromString: 5, toString: 1 }],
    baseFret: 2,
    intervalNotes: [
      { midi: 47, label: 'B2', role: 'Tónica' },
      { midi: 54, label: 'F#3', role: 'Quinta' },
      { midi: 59, label: 'B3', role: 'Octava' },
      { midi: 62, label: 'D4', role: '3ª menor' },
    ],
  },
  'F#m': {
    symbol: 'F#m',
    displayName: 'Fa# menor (cejilla 2)',
    rootMidi: 42,
    frets: [2, 4, 4, 2, 2, 2],
    fingers: [1, 3, 4, 1, 1, 1],
    barres: [{ fret: 2, fromString: 6, toString: 1 }],
    baseFret: 2,
    intervalNotes: [
      { midi: 42, label: 'F#2', role: 'Tónica' },
      { midi: 49, label: 'C#3', role: 'Quinta' },
      { midi: 54, label: 'F#3', role: 'Octava' },
      { midi: 57, label: 'A3', role: '3ª menor' },
    ],
  },
};

export function normalizeChordSymbol(raw: string): string {
  const clean = String(raw || '').trim().split('/')[0];
  return clean
    .replace(/min/i, 'm')
    .replace(/maj7/i, 'maj7')
    .replace(/M7$/, 'maj7');
}

export function resolveGuitarChordShape(symbol: string): PlayGuitarChordShape {
  const clean = normalizeChordSymbol(symbol);
  if (GUITAR_CHORD_SHAPES[clean]) return GUITAR_CHORD_SHAPES[clean];
  // Basic enharmonic alias map
  const aliases: Record<string, string> = {
    Bbm: 'Bm',
    Gb: 'F',
    'G#m': 'Am',
    Abm: 'Am',
    Db: 'C',
    Eb: 'D',
    Am7: 'Am',
    Em7: 'Em',
    Dm7: 'Dm',
    Cmaj7: 'C',
  };
  if (aliases[clean] && GUITAR_CHORD_SHAPES[aliases[clean]]) {
    return GUITAR_CHORD_SHAPES[aliases[clean]];
  }
  const rootMatch = clean.match(/^([A-G][#b]?)(.*)$/);
  const rootName = rootMatch ? rootMatch[1] : 'A';
  const quality = rootMatch ? rootMatch[2] : 'm';
  const fallbackRoot = `${rootName}${quality.startsWith('m') && !quality.startsWith('maj') ? 'm' : ''}`;
  if (GUITAR_CHORD_SHAPES[fallbackRoot]) return GUITAR_CHORD_SHAPES[fallbackRoot];
  // Construct playable triad dynamically if unknown
  const rootMidi = noteNameToMidi(`${rootName}3`) ?? 57;
  const third = quality.startsWith('m') && !quality.startsWith('maj') ? 3 : 4;
  return {
    symbol: clean || 'Am',
    displayName: clean || 'Acorde',
    rootMidi,
    frets: [-1, 0, 2, 2, 1, 0],
    fingers: [null, 0, 2, 3, 1, 0],
    barres: [],
    baseFret: 1,
    intervalNotes: [
      { midi: rootMidi, label: midiToNoteName(rootMidi), role: 'Tónica' },
      { midi: rootMidi + third, label: midiToNoteName(rootMidi + third), role: third === 3 ? '3ª menor' : '3ª mayor' },
      { midi: rootMidi + 7, label: midiToNoteName(rootMidi + 7), role: 'Quinta' },
    ],
  };
}

export function mapMidiToFretboardPosition(
  midi: number,
  tuningMidi: number[] = GUITAR_STANDARD_TUNING_MIDI,
  maxFret = 15,
): { string: number; fret: number } | null {
  let best: { string: number; fret: number; score: number } | null = null;
  const stringsCount = tuningMidi.length;
  for (let i = 0; i < stringsCount; i++) {
    const openMidi = tuningMidi[i];
    const fret = Math.round(midi - openMidi);
    if (fret >= 0 && fret <= maxFret) {
      // String number follows guitar/bass convention: 1 = highest pitch string, N = lowest pitch string
      const stringNum = stringsCount - i;
      const score = fret + (i === 0 ? 1 : 0);
      if (!best || score < best.score) {
        best = { string: stringNum, fret, score };
      }
    }
  }
  return best ? { string: best.string, fret: best.fret } : null;
}

export const GM_DRUM_MAP: Record<number, { piece: DrumPieceId; label: string }> = {
  35: { piece: 'kick', label: 'Bombo Acústico' },
  36: { piece: 'kick', label: 'Bombo' },
  37: { piece: 'snare', label: 'Aro de Caja' },
  38: { piece: 'snare', label: 'Caja' },
  39: { piece: 'snare', label: 'Palma / Caja' },
  40: { piece: 'snare', label: 'Caja Eléctrica' },
  41: { piece: 'tom', label: 'Tom Base' },
  42: { piece: 'hihat', label: 'Hi-Hat Cerrado' },
  43: { piece: 'tom', label: 'Tom Piso' },
  44: { piece: 'hihat', label: 'Hi-Hat Pedal' },
  45: { piece: 'tom', label: 'Tom Medio' },
  46: { piece: 'hihat', label: 'Hi-Hat Abierto' },
  47: { piece: 'tom', label: 'Tom Medio-Agudo' },
  48: { piece: 'tom', label: 'Tom Agudo' },
  49: { piece: 'crash', label: 'Crash 1' },
  50: { piece: 'tom', label: 'Tom Alto' },
  51: { piece: 'ride', label: 'Ride' },
  52: { piece: 'crash', label: 'China Crash' },
  53: { piece: 'ride', label: 'Campana Ride' },
  55: { piece: 'crash', label: 'Splash' },
  57: { piece: 'crash', label: 'Crash 2' },
  59: { piece: 'ride', label: 'Ride 2' },
};

export const DRUM_PIECE_META: Record<
  DrumPieceId,
  { id: DrumPieceId; label: string; midi: number; freqHintHz: string; shortcut: string }
> = {
  kick: { id: 'kick', label: 'Bombo', midi: 36, freqHintHz: '50-110 Hz', shortcut: 'Z' },
  snare: { id: 'snare', label: 'Caja', midi: 38, freqHintHz: '180-450 Hz', shortcut: 'X' },
  hihat: { id: 'hihat', label: 'Hi-Hat', midi: 42, freqHintHz: '5-12 kHz', shortcut: 'C' },
  tom: { id: 'tom', label: 'Toms', midi: 45, freqHintHz: '110-220 Hz', shortcut: 'V' },
  crash: { id: 'crash', label: 'Crash', midi: 49, freqHintHz: '4-14 kHz', shortcut: 'B' },
  ride: { id: 'ride', label: 'Ride', midi: 51, freqHintHz: '3-10 kHz', shortcut: 'N' },
};

export function midiDrumToPiece(midi: number): DrumPieceId {
  return GM_DRUM_MAP[midi]?.piece ?? 'snare';
}

export function buildChordTones(chordSymbol: string, octave = 4): number[] {
  const clean = normalizeChordSymbol(chordSymbol);
  const m = clean.match(/^([A-G][#b]?)(.*)$/);
  if (!m) return [57, 60, 64];
  const rootMidi = noteNameToMidi(`${m[1]}${octave}`) ?? 60;
  const suffix = m[2] || '';
  if (suffix.startsWith('dim')) return [rootMidi, rootMidi + 3, rootMidi + 6];
  if (suffix.startsWith('aug')) return [rootMidi, rootMidi + 4, rootMidi + 8];
  if (suffix.startsWith('m') && !suffix.startsWith('maj')) {
    const intervals = [0, 3, 7];
    if (suffix.includes('7')) intervals.push(10);
    return intervals.map((i) => rootMidi + i);
  }
  const intervals = [0, 4, 7];
  if (suffix.includes('maj7')) intervals.push(11);
  else if (suffix.includes('7')) intervals.push(10);
  return intervals.map((i) => rootMidi + i);
}

function buildGuitarDemoExercise(): PlayScoreExercise {
  const bpm = 92;
  const beatSec = 60 / bpm;
  const strumPattern: Array<'down' | 'up'> = ['down', 'down', 'up', 'up', 'down', 'up'];
  const chords = ['Am', 'F', 'C', 'G'];
  const expectedEvents: ExpectedNote[] = [];

  // 4-measure loop repeated twice (8 measures total) so practice & DTW have real musical span
  for (let rep = 0; rep < 2; rep++) {
    chords.forEach((chordSymbol, cIdx) => {
      const measure = rep * 4 + cIdx + 1;
      const shape = resolveGuitarChordShape(chordSymbol);
      const midis = getGuitarStringsForChord(shape.frets);
      const stringFrets = shape.frets
        .map((fret, idx) => ({ string: 6 - idx, fret, finger: shape.fingers[idx] ?? undefined }))
        .filter((item) => item.fret >= 0);

      // Beat subdivisions inside 4/4 for ↓ ↓ ↑ ↑ ↓ ↑ (beats 1, 2, 2.5, 3.5, 4, 4.5 -> simplified 1, 2, 2.5, 3, 3.5, 4.5 -> classic rock/folk strum)
      const beatOffsets = [0, 1, 1.5, 2.5, 3, 3.5];
      beatOffsets.forEach((beatOffset, sIdx) => {
        const startSec = ((measure - 1) * 4 + beatOffset) * beatSec;
        const durationBeats = sIdx === 0 ? 1 : sIdx === 2 || sIdx === 4 || sIdx === 5 ? 0.5 : 1;
        expectedEvents.push({
          id: `demo-guitar-${measure}-${sIdx}`,
          startSec: Number(startSec.toFixed(3)),
          endSec: Number((startSec + durationBeats * beatSec * 0.92).toFixed(3)),
          measure,
          beat: Number((beatOffset + 1).toFixed(2)),
          midiNotes: midis,
          label: chordSymbol,
          chordSymbol,
          stringFrets,
          strumDirection: strumPattern[sIdx],
          technique: sIdx === 0 ? 'Ataque en tiempo 1' : undefined,
        });
      });
    });
  }

  const alphaTex = [
    '\\title "Guitarra acústica · Ejercicio de demostración"',
    '\\artist "MOODM / UNDERTONE Play"',
    '\\tempo 92',
    '.',
    '\\ts 4 4',
    '\\instrument AcousticGuitarSteel',
    '\\track "Guitarra Acústica"',
    '\\staff{score tabs}',
    '(0.5 2.4 2.3 1.2 0.1).4 "Am" (0.5 2.4 2.3 1.2 0.1).8 (0.5 2.4 2.3 1.2 0.1).8 (0.5 2.4 2.3 1.2 0.1).8 (0.5 2.4 2.3 1.2 0.1).8 |',
    '(1.6 3.5 3.4 2.3 1.2 1.1).4 "F" (1.6 3.5 3.4 2.3 1.2 1.1).8 (1.6 3.5 3.4 2.3 1.2 1.1).8 (1.6 3.5 3.4 2.3 1.2 1.1).8 (1.6 3.5 3.4 2.3 1.2 1.1).8 |',
    '(3.5 2.4 0.3 1.2 0.1).4 "C" (3.5 2.4 0.3 1.2 0.1).8 (3.5 2.4 0.3 1.2 0.1).8 (3.5 2.4 0.3 1.2 0.1).8 (3.5 2.4 0.3 1.2 0.1).8 |',
    '(3.6 2.5 0.4 0.3 0.2 3.1).4 "G" (3.6 2.5 0.4 0.3 0.2 3.1).8 (3.6 2.5 0.4 0.3 0.2 3.1).8 (3.6 2.5 0.4 0.3 0.2 3.1).8 (3.6 2.5 0.4 0.3 0.2 3.1).8 |',
    '(0.5 2.4 2.3 1.2 0.1).4 "Am" (0.5 2.4 2.3 1.2 0.1).8 (0.5 2.4 2.3 1.2 0.1).8 (0.5 2.4 2.3 1.2 0.1).8 (0.5 2.4 2.3 1.2 0.1).8 |',
    '(1.6 3.5 3.4 2.3 1.2 1.1).4 "F" (1.6 3.5 3.4 2.3 1.2 1.1).8 (1.6 3.5 3.4 2.3 1.2 1.1).8 (1.6 3.5 3.4 2.3 1.2 1.1).8 (1.6 3.5 3.4 2.3 1.2 1.1).8 |',
    '(3.5 2.4 0.3 1.2 0.1).4 "C" (3.5 2.4 0.3 1.2 0.1).8 (3.5 2.4 0.3 1.2 0.1).8 (3.5 2.4 0.3 1.2 0.1).8 (3.5 2.4 0.3 1.2 0.1).8 |',
    '(3.6 2.5 0.4 0.3 0.2 3.1).4 "G" (3.6 2.5 0.4 0.3 0.2 3.1).8 (3.6 2.5 0.4 0.3 0.2 3.1).8 (3.6 2.5 0.4 0.3 0.2 3.1).8 (3.6 2.5 0.4 0.3 0.2 3.1).8',
  ].join('\n');

  return {
    id: 'demo-guitar-am-f-c-g',
    title: 'Guitarra acústica · Ejercicio de demostración',
    artist: 'UNDERTONE Play',
    subtitle: 'Progresión Am → F → C → G · Patrón ↓ ↓ ↑ ↑ ↓ ↑',
    instrument: 'guitar',
    origin: 'demo-conceptual',
    originLabel: 'Demo conceptual (no procede de audio real)',
    bpm,
    timeSignature: '4/4',
    keyLabel: 'Am',
    tuningMidi: GUITAR_STANDARD_TUNING_MIDI,
    strumPattern: ['↓', '↓', '↑', '↑', '↓', '↑'],
    alphaTex,
    expectedEvents,
    durationSec: Number((32 * beatSec).toFixed(3)),
    measuresCount: 8,
    disclaimer:
      'Interfaz y ejercicio conceptual de demostración: al activar Micrófono, MIDI o Simular toma, UNDERTONE Play evalúa tu interpretación real en tiempo real.',
  };
}

function buildPianoDemoExercise(): PlayScoreExercise {
  const bpm = 92;
  const beatSec = 60 / bpm;
  const chords = ['Am', 'F', 'C', 'G'];
  const melodyOffsets: number[][] = [
    [69, 72, 76, 72], // Am arpeggio RH
    [65, 69, 72, 69], // F
    [64, 67, 72, 67], // C
    [67, 71, 74, 71], // G
  ];
  const expectedEvents: ExpectedNote[] = [];

  for (let rep = 0; rep < 2; rep++) {
    chords.forEach((chordSymbol, cIdx) => {
      const measure = rep * 4 + cIdx + 1;
      const bassRoot = buildChordTones(chordSymbol, 3)[0];
      const rhTriad = buildChordTones(chordSymbol, 4);
      // Beat 1: both hands (LH bass root + RH triad)
      const t0 = (measure - 1) * 4 * beatSec;
      expectedEvents.push({
        id: `demo-piano-${measure}-0`,
        startSec: Number(t0.toFixed(3)),
        endSec: Number((t0 + beatSec * 0.92).toFixed(3)),
        measure,
        beat: 1,
        midiNotes: [bassRoot, ...rhTriad],
        label: `${chordSymbol} (Mano Izq. + Der.)`,
        chordSymbol,
        hand: 'both',
      });
      // Beats 2, 3, 4: right-hand arpeggio
      for (let b = 1; b < 4; b++) {
        const midi = melodyOffsets[cIdx][b];
        const t = ((measure - 1) * 4 + b) * beatSec;
        expectedEvents.push({
          id: `demo-piano-${measure}-${b}`,
          startSec: Number(t.toFixed(3)),
          endSec: Number((t + beatSec * 0.88).toFixed(3)),
          measure,
          beat: b + 1,
          midiNotes: [midi],
          label: midiToNoteName(midi),
          chordSymbol,
          hand: 'right',
        });
      }
    });
  }

  const alphaTex = [
    '\\title "Piano · Cadencia Am - F - C - G"',
    '\\artist "UNDERTONE Play"',
    '\\tempo 92',
    '.',
    '\\ts 4 4',
    '\\instrument AcousticGrandPiano',
    '\\track "Piano"',
    '\\staff{score}',
    '(A3 C4 E4).4 "Am" C5.4 E5.4 C5.4 | (F3 A3 C4).4 "F" A4.4 C5.4 A4.4 | (C4 E4 G4).4 "C" G4.4 C5.4 G4.4 | (G3 B3 D4).4 "G" B4.4 D5.4 B4.4 |',
    '(A3 C4 E4).4 "Am" C5.4 E5.4 C5.4 | (F3 A3 C4).4 "F" A4.4 C5.4 A4.4 | (C4 E4 G4).4 "C" G4.4 C5.4 G4.4 | (G3 B3 D4).4 "G" B4.4 D5.4 B4.4',
  ].join('\n');

  return {
    id: 'demo-piano-am-f-c-g',
    title: 'Piano · Cadencia Am → F → C → G',
    artist: 'UNDERTONE Play',
    subtitle: 'Mano izquierda (fundamentales) + Mano derecha (acordes y arpegios)',
    instrument: 'piano',
    origin: 'demo-conceptual',
    originLabel: 'Demo conceptual (no procede de audio real)',
    bpm,
    timeSignature: '4/4',
    keyLabel: 'Am',
    tuningMidi: [],
    alphaTex,
    expectedEvents,
    durationSec: Number((32 * beatSec).toFixed(3)),
    measuresCount: 8,
    disclaimer:
      'Ejercicio interactivo para teclado MIDI USB o micrófono: las notas azules corresponden a mano izquierda y las crema a mano derecha.',
  };
}

function buildBassDemoExercise(): PlayScoreExercise {
  const bpm = 92;
  const beatSec = 60 / bpm;
  const bassLines = [
    { chord: 'Am', midis: [33, 33, 40, 45] }, // A1 A1 E2 A2
    { chord: 'F', midis: [29, 29, 36, 41] }, // F1 F1 C2 F2
    { chord: 'C', midis: [36, 36, 43, 36] }, // C2 C2 G2 C2
    { chord: 'G', midis: [31, 31, 38, 43] }, // G1 G1 D2 G2
  ];
  const expectedEvents: ExpectedNote[] = [];

  for (let rep = 0; rep < 2; rep++) {
    bassLines.forEach((line, idx) => {
      const measure = rep * 4 + idx + 1;
      line.midis.forEach((midi, b) => {
        const startSec = ((measure - 1) * 4 + b) * beatSec;
        const pos = mapMidiToFretboardPosition(midi, BASS_4_TUNING_MIDI, 15);
        expectedEvents.push({
          id: `demo-bass-${measure}-${b}`,
          startSec: Number(startSec.toFixed(3)),
          endSec: Number((startSec + beatSec * 0.88).toFixed(3)),
          measure,
          beat: b + 1,
          midiNotes: [midi],
          label: `${midiToNoteName(midi)} (${line.chord})`,
          chordSymbol: line.chord,
          stringFrets: pos ? [pos] : undefined,
          technique: b === 2 ? 'Quinta / Groove' : undefined,
        });
      });
    });
  }

  const alphaTex = [
    '\\title "Bajo eléctrico · Groove de fundamentales"',
    '\\artist "UNDERTONE Play"',
    '\\tempo 92',
    '.',
    '\\ts 4 4',
    '\\instrument ElectricBassFinger',
    '\\track "Bajo 4 cuerdas"',
    '\\staff{score tabs}',
    '\\tuning E2 A1 D1 G1',
    '0.3.4 "Am" 0.3.4 2.2.4 2.1.4 | 1.4.4 "F" 1.4.4 3.3.4 3.2.4 | 3.3.4 "C" 3.3.4 5.2.4 3.3.4 | 3.4.4 "G" 3.4.4 5.3.4 5.2.4 |',
    '0.3.4 "Am" 0.3.4 2.2.4 2.1.4 | 1.4.4 "F" 1.4.4 3.3.4 3.2.4 | 3.3.4 "C" 3.3.4 5.2.4 3.3.4 | 3.4.4 "G" 3.4.4 5.3.4 5.2.4',
  ].join('\n');

  return {
    id: 'demo-bass-groove',
    title: 'Bajo · Groove de tónicas y quintas',
    artist: 'UNDERTONE Play',
    subtitle: '4 cuerdas (E-A-D-G) · Seguimiento de graves e interfaz recomendada',
    instrument: 'bass',
    origin: 'demo-conceptual',
    originLabel: 'Demo conceptual (no procede de audio real)',
    bpm,
    timeSignature: '4/4',
    keyLabel: 'Am',
    tuningMidi: BASS_4_TUNING_MIDI,
    alphaTex,
    expectedEvents,
    durationSec: Number((32 * beatSec).toFixed(3)),
    measuresCount: 8,
    disclaimer:
      'En frecuencias bajas (<110 Hz), una interfaz de audio USB mejora el aislamiento frente a micrófono ambiental.',
  };
}

function buildDrumsDemoExercise(): PlayScoreExercise {
  const bpm = 92;
  const beatSec = 60 / bpm;
  const expectedEvents: ExpectedNote[] = [];

  for (let measure = 1; measure <= 8; measure++) {
    // Standard 4/4 groove with crash on measure 1 & 5
    const hits: Array<{ beatOffset: number; pieces: DrumPieceId[]; label: string }> = [
      { beatOffset: 0, pieces: [measure === 1 || measure === 5 ? 'crash' : 'hihat', 'kick'], label: 'Bombo + Hi-Hat' },
      { beatOffset: 0.5, pieces: ['hihat'], label: 'Hi-Hat' },
      { beatOffset: 1, pieces: ['hihat', 'snare'], label: 'Caja + Hi-Hat' },
      { beatOffset: 1.5, pieces: ['hihat'], label: 'Hi-Hat' },
      { beatOffset: 2, pieces: ['hihat', 'kick'], label: 'Bombo + Hi-Hat' },
      { beatOffset: 2.5, pieces: ['hihat'], label: 'Hi-Hat' },
      { beatOffset: 3, pieces: ['hihat', 'snare'], label: measure === 4 ? 'Caja + Fill' : 'Caja + Hi-Hat' },
      { beatOffset: 3.5, pieces: measure === 4 || measure === 8 ? ['tom'] : ['hihat'], label: measure === 4 || measure === 8 ? 'Tom' : 'Hi-Hat' },
    ];
    hits.forEach((h, idx) => {
      const startSec = ((measure - 1) * 4 + h.beatOffset) * beatSec;
      expectedEvents.push({
        id: `demo-drums-${measure}-${idx}`,
        startSec: Number(startSec.toFixed(3)),
        endSec: Number((startSec + 0.45 * beatSec).toFixed(3)),
        measure,
        beat: Number((h.beatOffset + 1).toFixed(2)),
        midiNotes: h.pieces.map((p) => DRUM_PIECE_META[p].midi),
        label: h.label,
        drumPieces: h.pieces,
      });
    });
  }

  const alphaTex = [
    '\\title "Batería · Base rítmica 4/4 (92 BPM)"',
    '\\artist "UNDERTONE Play"',
    '\\tempo 92',
    '.',
    '\\ts 4 4',
    '\\track "Batería"',
    '\\staff{score}',
    'C3.8 F3.8 (C3 E3).8 F3.8 C3.8 F3.8 (C3 E3).8 F3.8 | C3.8 F3.8 (C3 E3).8 F3.8 C3.8 F3.8 (C3 E3).8 G3.8 |',
    'C3.8 F3.8 (C3 E3).8 F3.8 C3.8 F3.8 (C3 E3).8 F3.8 | C3.8 F3.8 (C3 E3).8 F3.8 C3.8 F3.8 (C3 E3).8 A3.8',
  ].join('\n');

  return {
    id: 'demo-drums-groove',
    title: 'Batería · Base 4/4 con Bombo, Caja y Hi-Hat',
    artist: 'UNDERTONE Play',
    subtitle: 'Evaluación por ataques y subdivisión temporal (MIDI canal 10 o pads)',
    instrument: 'drums',
    origin: 'demo-conceptual',
    originLabel: 'Demo conceptual (no procede de audio real)',
    bpm,
    timeSignature: '4/4',
    keyLabel: 'Percusión',
    tuningMidi: [],
    alphaTex,
    expectedEvents,
    durationSec: Number((32 * beatSec).toFixed(3)),
    measuresCount: 8,
    disclaimer:
      'Para distinguir todas las piezas de batería con precisión, conecta un kit MIDI electrónico (canal 10). Con micrófono se evalúa pulso, caja/bombo aproximados y ataques.',
  };
}

export function createDemoPlayExercise(instrument: PlayInstrumentId): PlayScoreExercise {
  switch (instrument) {
    case 'piano':
      return buildPianoDemoExercise();
    case 'bass':
      return buildBassDemoExercise();
    case 'drums':
      return buildDrumsDemoExercise();
    case 'guitar':
    default:
      return buildGuitarDemoExercise();
  }
}

export function evaluatePlayMilestones(sessions: PlaySessionSummary[]): PlayMilestone[] {
  const list = Array.isArray(sessions) ? sessions : [];
  const guitarBest = Math.max(0, ...list.filter((s) => s.instrument === 'guitar').map((s) => s.scorePct));
  const pianoBest = Math.max(0, ...list.filter((s) => s.instrument === 'piano').map((s) => s.scorePct));
  const slowSessions = list.filter((s) => s.tempoScale < 0.99).length;
  const cleanSessions = list.filter((s) => s.scorePct >= 85).length;

  return [
    {
      id: 'play-first-session',
      title: 'Primera toma registrada',
      description: 'Completa una sesión de práctica evaluada en UNDERTONE Play.',
      unlocked: list.length >= 1,
      progressText: `${Math.min(1, list.length)}/1 sesión`,
    },
    {
      id: 'play-guitar-80',
      title: 'Pulso firme en Guitarra',
      description: 'Alcanza al menos 80% de precisión global con guitarra.',
      unlocked: guitarBest >= 80,
      progressText: `Mejor: ${Math.round(guitarBest)}%`,
    },
    {
      id: 'play-piano-80',
      title: 'Lectura polifónica en Piano',
      description: 'Alcanza al menos 80% de precisión tocando en teclado o piano.',
      unlocked: pianoBest >= 80,
      progressText: `Mejor: ${Math.round(pianoBest)}%`,
    },
    {
      id: 'play-slow-mastery',
      title: 'Estudio consciente (Slow Practice)',
      description: 'Practica al menos 2 sesiones reduciendo el tempo para pulir transiciones.',
      unlocked: slowSessions >= 2,
      progressText: `${Math.min(2, slowSessions)}/2 sesiones lentas`,
    },
    {
      id: 'play-studio-precision',
      title: 'Precisión de estudio (≥85%)',
      description: 'Supera el 85% de precisión rítmica y tonal en 3 sesiones guardadas.',
      unlocked: cleanSessions >= 3,
      progressText: `${Math.min(3, cleanSessions)}/3 tomas`,
    },
  ];
}
