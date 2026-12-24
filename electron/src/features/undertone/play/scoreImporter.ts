import * as alphaTab from '@coderline/alphatab';
import type { UndertoneAnalysis } from '../types';
import {
  BASS_4_TUNING_MIDI,
  buildChordTones,
  DRUM_PIECE_META,
  getGuitarStringsForChord,
  GUITAR_STANDARD_TUNING_MIDI,
  mapMidiToFretboardPosition,
  midiDrumToPiece,
  midiToNoteName,
  resolveGuitarChordShape,
} from './playInstruments';
import type {
  DrumPieceId,
  ExpectedNote,
  PlayInstrumentId,
  PlayScoreExercise,
  PlayScoreTrackInfo,
} from './playTypes';

const NOTE_STEP_SEMITONE: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

function sanitizeAlphaTexText(s: string): string {
  return String(s || '').replace(/["\r\n]/g, ' ').trim();
}

function durationBeatsToAlphaTexCode(beats: number): number {
  if (beats >= 3.5) return 1;
  if (beats >= 1.75) return 2;
  if (beats >= 0.85) return 4;
  if (beats >= 0.4) return 8;
  return 16;
}

export function generateAlphaTexFromPlayExercise(exercise: Pick<
  PlayScoreExercise,
  'title' | 'artist' | 'bpm' | 'timeSignature' | 'instrument' | 'expectedEvents' | 'tuningMidi'
>): string {
  const bpm = Math.max(40, Math.min(240, Math.round(exercise.bpm || 92)));
  const tsParts = (exercise.timeSignature || '4/4').split('/');
  const tsNum = Math.max(1, Number(tsParts[0]) || 4);
  const tsDen = Math.max(2, Number(tsParts[1]) || 4);
  const beatSec = 60 / bpm;

  const instrumentLine =
    exercise.instrument === 'guitar'
      ? '\\instrument AcousticGuitarSteel\n\\track "Guitarra"\n\\staff{score tabs}'
      : exercise.instrument === 'bass'
        ? '\\instrument ElectricBassFinger\n\\track "Bajo"\n\\staff{score tabs}\n\\tuning E2 A1 D1 G1'
        : exercise.instrument === 'piano'
          ? '\\instrument AcousticGrandPiano\n\\track "Piano"\n\\staff{score}'
          : '\\track "Batería"\n\\staff{score}';

  const byMeasure = new Map<number, ExpectedNote[]>();
  for (const ev of exercise.expectedEvents) {
    const list = byMeasure.get(ev.measure) ?? [];
    list.push(ev);
    byMeasure.set(ev.measure, list);
  }
  const measureNums = Array.from(byMeasure.keys()).sort((a, b) => a - b);
  const measureTokens: string[] = [];

  for (const mNum of measureNums.slice(0, 64)) {
    const events = (byMeasure.get(mNum) ?? []).sort((a, b) => a.startSec - b.startSec);
    if (events.length === 0) {
      measureTokens.push('r.1');
      continue;
    }
    const tokens = events.map((ev) => {
      const durBeats = Math.max(0.25, (ev.endSec - ev.startSec) / Math.max(0.15, beatSec));
      const durCode = durationBeatsToAlphaTexCode(durBeats);
      const chordTag = ev.chordSymbol ? ` "${sanitizeAlphaTexText(ev.chordSymbol)}"` : '';

      if ((exercise.instrument === 'guitar' || exercise.instrument === 'bass') && ev.stringFrets?.length) {
        const stringCount = exercise.instrument === 'bass' ? 4 : 6;
        const sfTokens = ev.stringFrets
          .filter((sf) => sf.string >= 1 && sf.string <= stringCount && sf.fret >= 0)
          .map((sf) => `${sf.fret}.${sf.string}`);
        if (sfTokens.length > 1) {
          return `(${sfTokens.join(' ')}).${durCode}${chordTag}`;
        }
        if (sfTokens.length === 1) {
          return `${sfTokens[0]}.${durCode}${chordTag}`;
        }
      }

      if (exercise.instrument === 'drums') {
        const drumTexNotes = (ev.drumPieces ?? ['snare']).map((piece) => {
          if (piece === 'kick') return 'C3';
          if (piece === 'snare') return 'E3';
          if (piece === 'hihat') return 'F3';
          if (piece === 'tom') return 'G3';
          if (piece === 'crash') return 'A3';
          return 'B3';
        });
        return drumTexNotes.length > 1
          ? `(${drumTexNotes.join(' ')}).${durCode}`
          : `${drumTexNotes[0]}.${durCode}`;
      }

      const uniqueNotes = Array.from(new Set(ev.midiNotes.slice(0, 4))).map((m) => midiToNoteName(m));
      if (uniqueNotes.length === 0) return `r.${durCode}`;
      return uniqueNotes.length > 1
        ? `(${uniqueNotes.join(' ')}).${durCode}${chordTag}`
        : `${uniqueNotes[0]}.${durCode}${chordTag}`;
    });
    measureTokens.push(tokens.join(' '));
  }

  return [
    `\\title "${sanitizeAlphaTexText(exercise.title)}"`,
    `\\artist "${sanitizeAlphaTexText(exercise.artist)}"`,
    `\\tempo ${bpm}`,
    '.',
    `\\ts ${tsNum} ${tsDen}`,
    instrumentLine,
    measureTokens.join(' | ') || 'r.1',
  ].join('\n');
}

function readVarLen(data: Uint8Array, offsetRef: { pos: number }): number {
  let value = 0;
  for (let i = 0; i < 4 && offsetRef.pos < data.length; i++) {
    const byte = data[offsetRef.pos++];
    value = (value << 7) | (byte & 0x7f);
    if ((byte & 0x80) === 0) break;
  }
  return value;
}

function detectInstrumentFromProgram(trackName: string, channel: number, avgMidi: number): PlayInstrumentId {
  if (channel === 9 || /drum|perc|bater/i.test(trackName)) return 'drums';
  if (/bass|bajo/i.test(trackName) || avgMidi < 43) return 'bass';
  if (/guitar|guit|ukulele|clean|dist|acoust/i.test(trackName)) return 'guitar';
  return 'piano';
}

export function parseMidiBytesToPlayScore(
  bytes: Uint8Array,
  instrumentHint: PlayInstrumentId,
  fileName = 'Partitura MIDI',
  preferredTrackIndex?: number,
): PlayScoreExercise {
  if (bytes.length < 14 || String.fromCharCode(...bytes.slice(0, 4)) !== 'MThd') {
    throw new Error('El archivo no tiene cabecera Standard MIDI (MThd) válida.');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const trackCount = view.getUint16(10, false);
  const division = view.getUint16(12, false);
  const ticksPerBeat = (division & 0x8000) === 0 ? Math.max(48, division) : 480;

  let pos = 14;
  let tempoUsPerBeat = 500000; // 120 BPM default
  let tsNum = 4;
  let tsDen = 4;

  interface RawMidiNote {
    trackIndex: number;
    channel: number;
    midi: number;
    velocity: number;
    startTick: number;
    endTick: number;
  }

  const trackMetaList: Array<{ index: number; name: string; channels: Set<number>; notes: RawMidiNote[] }> = [];

  for (let t = 0; t < trackCount && pos + 8 <= bytes.length; t++) {
    const chunkId = String.fromCharCode(...bytes.slice(pos, pos + 4));
    const chunkLen = view.getUint32(pos + 4, false);
    pos += 8;
    const trackEnd = Math.min(bytes.length, pos + chunkLen);
    if (chunkId !== 'MTrk') {
      pos = trackEnd;
      continue;
    }

    const offsetRef = { pos };
    let tick = 0;
    let runningStatus = 0;
    let trackName = `Pista ${t + 1}`;
    const channels = new Set<number>();
    const activeNotes = new Map<string, { startTick: number; velocity: number; channel: number; midi: number }>();
    const finishedNotes: RawMidiNote[] = [];

    while (offsetRef.pos < trackEnd) {
      tick += readVarLen(bytes, offsetRef);
      if (offsetRef.pos >= trackEnd) break;
      let status = bytes[offsetRef.pos];
      if (status < 0x80) {
        status = runningStatus;
      } else {
        offsetRef.pos++;
        if (status < 0xf0) runningStatus = status;
      }

      if (status === 0xff) {
        const metaType = bytes[offsetRef.pos++] ?? 0;
        const metaLen = readVarLen(bytes, offsetRef);
        const metaStart = offsetRef.pos;
        if (metaType === 0x03 && metaLen > 0) {
          trackName = new TextDecoder().decode(bytes.slice(metaStart, metaStart + metaLen)).trim() || trackName;
        } else if (metaType === 0x51 && metaLen === 3 && metaStart + 2 < bytes.length) {
          tempoUsPerBeat =
            (bytes[metaStart] << 16) | (bytes[metaStart + 1] << 8) | bytes[metaStart + 2];
        } else if (metaType === 0x58 && metaLen >= 2 && metaStart + 1 < bytes.length) {
          tsNum = Math.max(1, bytes[metaStart]);
          tsDen = Math.pow(2, bytes[metaStart + 1]);
        }
        offsetRef.pos = Math.min(trackEnd, metaStart + metaLen);
      } else if (status === 0xf0 || status === 0xf7) {
        const syxLen = readVarLen(bytes, offsetRef);
        offsetRef.pos = Math.min(trackEnd, offsetRef.pos + syxLen);
      } else {
        const type = status & 0xf0;
        const ch = status & 0x0f;
        const d1 = bytes[offsetRef.pos++] ?? 0;
        const d2 = type !== 0xc0 && type !== 0xd0 ? bytes[offsetRef.pos++] ?? 0 : 0;

        if (type === 0x90 && d2 > 0) {
          channels.add(ch);
          activeNotes.set(`${ch}:${d1}`, { startTick: tick, velocity: d2 / 127, channel: ch, midi: d1 });
        } else if (type === 0x80 || (type === 0x90 && d2 === 0)) {
          const key = `${ch}:${d1}`;
          const open = activeNotes.get(key);
          if (open) {
            finishedNotes.push({
              trackIndex: t,
              channel: ch,
              midi: d1,
              velocity: open.velocity,
              startTick: open.startTick,
              endTick: Math.max(open.startTick + Math.round(ticksPerBeat / 4), tick),
            });
            activeNotes.delete(key);
          }
        }
      }
    }

    for (const open of activeNotes.values()) {
      finishedNotes.push({
        trackIndex: t,
        channel: open.channel,
        midi: open.midi,
        velocity: open.velocity,
        startTick: open.startTick,
        endTick: open.startTick + ticksPerBeat,
      });
    }

    trackMetaList.push({ index: t, name: trackName, channels, notes: finishedNotes });
    pos = trackEnd;
  }

  const playableTracks = trackMetaList.filter((tr) => tr.notes.length > 0);
  if (playableTracks.length === 0) {
    throw new Error('El archivo MIDI no contiene eventos de nota en sus pistas.');
  }

  const trackInfos: PlayScoreTrackInfo[] = playableTracks.map((tr) => ({
    index: tr.index,
    name: tr.name,
    channel: Array.from(tr.channels)[0] ?? 0,
    isPercussion: tr.channels.has(9),
  }));

  const chosen =
    (preferredTrackIndex !== undefined
      ? playableTracks.find((tr) => tr.index === preferredTrackIndex)
      : playableTracks.find((tr) => {
          const avg = tr.notes.reduce((a, b) => a + b.midi, 0) / tr.notes.length;
          return detectInstrumentFromProgram(tr.name, Array.from(tr.channels)[0] ?? 0, avg) === instrumentHint;
        })) ?? playableTracks[0];

  const bpm = Math.round(60000000 / Math.max(150000, tempoUsPerBeat));
  const secPerTick = tempoUsPerBeat / 1_000_000 / ticksPerBeat;
  const ticksPerMeasure = ticksPerBeat * tsNum * (4 / tsDen);

  const avgMidi = chosen.notes.reduce((a, b) => a + b.midi, 0) / chosen.notes.length;
  const detectedInstr = detectInstrumentFromProgram(
    chosen.name,
    Array.from(chosen.channels)[0] ?? 0,
    avgMidi,
  );
  const instrument = instrumentHint || detectedInstr;

  // Group simultaneously struck MIDI notes (within 25ms) into chord/beat events
  const sortedNotes = [...chosen.notes].sort((a, b) => a.startTick - b.startTick || a.midi - b.midi);
  const grouped: RawMidiNote[][] = [];
  for (const note of sortedNotes) {
    const startSec = note.startTick * secPerTick;
    const lastGroup = grouped[grouped.length - 1];
    if (lastGroup && Math.abs(startSec - lastGroup[0].startTick * secPerTick) <= 0.03) {
      lastGroup.push(note);
    } else {
      grouped.push([note]);
    }
  }

  const tuning = instrument === 'bass' ? BASS_4_TUNING_MIDI : GUITAR_STANDARD_TUNING_MIDI;
  const expectedEvents: ExpectedNote[] = grouped.map((grp, idx) => {
    const first = grp[0];
    const startSec = first.startTick * secPerTick;
    const endSec = Math.max(...grp.map((g) => g.endTick)) * secPerTick;
    const measure = Math.floor(first.startTick / ticksPerMeasure) + 1;
    const beatInMeasure = ((first.startTick % ticksPerMeasure) / ticksPerBeat) + 1;
    const midis = Array.from(new Set(grp.map((g) => g.midi))).sort((a, b) => a - b);

    if (instrument === 'drums' || chosen.channels.has(9)) {
      const pieces = Array.from(new Set(midis.map((m) => midiDrumToPiece(m))));
      return {
        id: `midi-${idx}`,
        startSec: Number(startSec.toFixed(3)),
        endSec: Number(endSec.toFixed(3)),
        measure,
        beat: Number(beatInMeasure.toFixed(2)),
        midiNotes: midis,
        label: pieces.map((p) => DRUM_PIECE_META[p].label).join(' + '),
        drumPieces: pieces,
      };
    }

    const stringFrets =
      instrument === 'guitar' || instrument === 'bass'
        ? midis
            .map((m) => mapMidiToFretboardPosition(m, tuning, 15))
            .filter((sf): sf is { string: number; fret: number } => Boolean(sf))
        : undefined;

    return {
      id: `midi-${idx}`,
      startSec: Number(startSec.toFixed(3)),
      endSec: Number(endSec.toFixed(3)),
      measure,
      beat: Number(beatInMeasure.toFixed(2)),
      midiNotes: midis,
      label: midis.length > 1 ? midis.map(midiToNoteName).join(' ') : midiToNoteName(midis[0]),
      hand: instrument === 'piano' ? (midis[0] < 60 ? 'left' : 'right') : undefined,
      stringFrets,
    };
  });

  const durationSec = Math.max(4, ...expectedEvents.map((e) => e.endSec));
  const measuresCount = Math.max(1, ...expectedEvents.map((e) => e.measure));

  const exercise: PlayScoreExercise = {
    id: `imported-midi-${fileName}`,
    title: fileName.replace(/\.[^.]+$/, ''),
    artist: chosen.name || 'Partitura MIDI',
    subtitle: `${bpm} BPM · ${tsNum}/${tsDen} · Pista: ${chosen.name}`,
    instrument,
    origin: 'score-imported',
    originLabel: 'Partitura MIDI importada',
    bpm,
    timeSignature: `${tsNum}/${tsDen}`,
    keyLabel: 'C / Am',
    tuningMidi: instrument === 'bass' ? BASS_4_TUNING_MIDI : GUITAR_STANDARD_TUNING_MIDI,
    alphaTex: '',
    rawScoreBytes: bytes,
    rawScoreExt: '.mid',
    expectedEvents,
    durationSec: Number(durationSec.toFixed(2)),
    measuresCount,
    tracks: trackInfos,
    selectedTrackIndex: chosen.index,
    disclaimer: 'Notas, compases y tempo extraídos directamente del archivo Standard MIDI.',
  };
  exercise.alphaTex = generateAlphaTexFromPlayExercise(exercise);
  return exercise;
}

export function parseMusicXmlToPlayScore(
  xmlText: string,
  instrumentHint: PlayInstrumentId,
  fileName = 'Partitura MusicXML',
): PlayScoreExercise {
  if (typeof DOMParser === 'undefined') {
    throw new Error('DOMParser no está disponible para analizar MusicXML.');
  }
  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  const parserError = doc.querySelector('parsererror');
  if (parserError) {
    throw new Error('El archivo MusicXML contiene XML inválido.');
  }

  const title =
    doc.querySelector('work > work-title')?.textContent?.trim() ||
    doc.querySelector('movement-title')?.textContent?.trim() ||
    fileName.replace(/\.[^.]+$/, '');
  const artist =
    doc.querySelector('identification > creator[type="composer"]')?.textContent?.trim() ||
    doc.querySelector('identification > creator')?.textContent?.trim() ||
    'Score MusicXML';

  const partEls = Array.from(doc.querySelectorAll('score-part'));
  const tracks: PlayScoreTrackInfo[] = partEls.map((el, idx) => {
    const name = el.querySelector('part-name')?.textContent?.trim() || `Instrumento ${idx + 1}`;
    return {
      index: idx,
      name,
      channel: /drum|perc|bater/i.test(name) ? 9 : idx,
      isPercussion: /drum|perc|bater/i.test(name),
    };
  });

  const parts = Array.from(doc.querySelectorAll('score-partwise > part'));
  const firstPart = parts[0];
  if (!firstPart) {
    throw new Error('El MusicXML no contiene elementos <part>.');
  }

  let divisions = 1;
  let bpm = 100;
  let tsNum = 4;
  let tsDen = 4;
  const tempoEl = doc.querySelector('sound[tempo]');
  if (tempoEl) {
    const parsedTempo = Number(tempoEl.getAttribute('tempo'));
    if (Number.isFinite(parsedTempo) && parsedTempo > 20) bpm = Math.round(parsedTempo);
  } else {
    const perMin = doc.querySelector('metronome > per-minute')?.textContent;
    if (perMin && Number.isFinite(Number(perMin))) bpm = Math.round(Number(perMin));
  }

  const partName = tracks[0]?.name || '';
  const detectedInstr: PlayInstrumentId = tracks[0]?.isPercussion
    ? 'drums'
    : /bass|bajo/i.test(partName)
      ? 'bass'
      : /piano|key|teclado/i.test(partName)
        ? 'piano'
        : instrumentHint || 'guitar';

  const expectedEvents: ExpectedNote[] = [];
  let cursorBeats = 0;
  let activeChord: string | undefined;

  const measures = Array.from(firstPart.querySelectorAll('measure'));
  measures.forEach((mEl, mIdx) => {
    const measureNum = Number(mEl.getAttribute('number')) || mIdx + 1;
    const divEl = mEl.querySelector('attributes > divisions');
    if (divEl && Number(divEl.textContent) > 0) divisions = Number(divEl.textContent);
    const beatsEl = mEl.querySelector('attributes > time > beats');
    const beatTypeEl = mEl.querySelector('attributes > time > beat-type');
    if (beatsEl && Number(beatsEl.textContent) > 0) tsNum = Number(beatsEl.textContent);
    if (beatTypeEl && Number(beatTypeEl.textContent) > 0) tsDen = Number(beatTypeEl.textContent);

    const soundTempo = mEl.querySelector('direction sound[tempo]')?.getAttribute('tempo');
    if (soundTempo && Number(soundTempo) > 20) bpm = Math.round(Number(soundTempo));

    const beatSec = 60 / bpm;
    let measureBeatOffset = 0;
    let lastNoteStartBeat = cursorBeats;
    let lastChordGroup: ExpectedNote | null = null;

    for (const child of Array.from(mEl.children)) {
      if (child.tagName === 'harmony') {
        const rootStep = child.querySelector('root > root-step')?.textContent?.trim();
        const kind = child.querySelector('kind')?.textContent?.trim() || '';
        if (rootStep) {
          activeChord = `${rootStep}${kind.includes('minor') ? 'm' : ''}`;
        }
        continue;
      }
      if (child.tagName !== 'note') continue;

      const isRest = Boolean(child.querySelector('rest'));
      const isChord = Boolean(child.querySelector('chord'));
      const durDiv = Number(child.querySelector('duration')?.textContent || divisions);
      const durBeats = Math.max(0.25, durDiv / Math.max(1, divisions));

      const noteStartBeats = isChord ? lastNoteStartBeat : cursorBeats + measureBeatOffset;
      if (!isChord) {
        lastNoteStartBeat = noteStartBeats;
        measureBeatOffset += durBeats;
      }

      if (isRest) {
        lastChordGroup = null;
        continue;
      }

      const step = child.querySelector('pitch > step')?.textContent?.trim().toUpperCase();
      const alter = Number(child.querySelector('pitch > alter')?.textContent || 0);
      const octave = Number(child.querySelector('pitch > octave')?.textContent || 4);
      const fretText = child.querySelector('notations > technical > fret')?.textContent;
      const stringText = child.querySelector('notations > technical > string')?.textContent;

      let midi = 60;
      if (step && NOTE_STEP_SEMITONE[step] !== undefined) {
        midi = (octave + 1) * 12 + NOTE_STEP_SEMITONE[step] + alter;
      } else if (child.querySelector('unpitched')) {
        const instId = child.querySelector('instrument')?.getAttribute('id') || '';
        midi = /kick|bass/i.test(instId) ? 36 : /hi|hat/i.test(instId) ? 42 : 38;
      }

      const startSec = Number((noteStartBeats * beatSec).toFixed(3));
      const endSec = Number(((noteStartBeats + durBeats) * beatSec).toFixed(3));
      const sf =
        fretText !== null && fretText !== undefined && stringText !== null && stringText !== undefined
          ? { string: Number(stringText), fret: Number(fretText) }
          : detectedInstr === 'guitar' || detectedInstr === 'bass'
            ? mapMidiToFretboardPosition(
                midi,
                detectedInstr === 'bass' ? BASS_4_TUNING_MIDI : GUITAR_STANDARD_TUNING_MIDI,
              ) ?? undefined
            : undefined;

      if (isChord && lastChordGroup) {
        if (!lastChordGroup.midiNotes.includes(midi)) lastChordGroup.midiNotes.push(midi);
        if (sf && lastChordGroup.stringFrets) lastChordGroup.stringFrets.push(sf);
        if (detectedInstr === 'drums') {
          const piece = midiDrumToPiece(midi);
          if (!lastChordGroup.drumPieces) lastChordGroup.drumPieces = [];
          if (!lastChordGroup.drumPieces.includes(piece)) lastChordGroup.drumPieces.push(piece);
        }
        lastChordGroup.label = activeChord || lastChordGroup.midiNotes.map(midiToNoteName).join(' ');
      } else {
        const ev: ExpectedNote = {
          id: `xml-${measureNum}-${expectedEvents.length}`,
          startSec,
          endSec,
          measure: measureNum,
          beat: Number((measureBeatOffset - durBeats + 1).toFixed(2)),
          midiNotes: [midi],
          label: activeChord || midiToNoteName(midi),
          chordSymbol: activeChord,
          hand: detectedInstr === 'piano' ? (midi < 60 ? 'left' : 'right') : undefined,
          stringFrets: sf ? [sf] : undefined,
          drumPieces: detectedInstr === 'drums' ? [midiDrumToPiece(midi)] : undefined,
        };
        expectedEvents.push(ev);
        lastChordGroup = ev;
      }
    }

    cursorBeats += Math.max(tsNum * (4 / tsDen), measureBeatOffset);
  });

  if (expectedEvents.length === 0) {
    throw new Error('No se encontraron notas reproducibles dentro del MusicXML.');
  }

  const durationSec = Math.max(4, ...expectedEvents.map((e) => e.endSec));
  const rawBytes = new TextEncoder().encode(xmlText);
  const exercise: PlayScoreExercise = {
    id: `imported-xml-${title}`,
    title,
    artist,
    subtitle: `${bpm} BPM · ${tsNum}/${tsDen} · MusicXML (${measures.length} compases)`,
    instrument: detectedInstr,
    origin: 'score-imported',
    originLabel: 'Partitura MusicXML importada',
    bpm,
    timeSignature: `${tsNum}/${tsDen}`,
    keyLabel: 'MusicXML',
    tuningMidi: detectedInstr === 'bass' ? BASS_4_TUNING_MIDI : GUITAR_STANDARD_TUNING_MIDI,
    alphaTex: '',
    rawScoreBytes: rawBytes,
    rawScoreExt: '.musicxml',
    expectedEvents,
    durationSec: Number(durationSec.toFixed(2)),
    measuresCount: measures.length,
    tracks: tracks.length ? tracks : [{ index: 0, name: partName || 'Pista 1', channel: 0, isPercussion: detectedInstr === 'drums' }],
    selectedTrackIndex: 0,
    disclaimer: 'Partitura cargada directamente desde MusicXML sin interpolación inventada.',
  };
  exercise.alphaTex = generateAlphaTexFromPlayExercise(exercise);
  return exercise;
}

export function parseScoreBytesToPlayExercise(
  bytes: Uint8Array,
  ext: string,
  instrumentHint: PlayInstrumentId,
  fileName: string,
  preferredTrackIndex?: number,
): PlayScoreExercise {
  const cleanExt = ext.toLowerCase();
  if (cleanExt === '.mid' || cleanExt === '.midi') {
    return parseMidiBytesToPlayScore(bytes, instrumentHint, fileName, preferredTrackIndex);
  }
  if (cleanExt === '.xml' || cleanExt === '.musicxml') {
    const xml = new TextDecoder().decode(bytes);
    return parseMusicXmlToPlayScore(xml, instrumentHint, fileName);
  }
  if (cleanExt === '.tex') {
    const tex = new TextDecoder().decode(bytes);
    const score = alphaTab.importer.ScoreLoader.loadAlphaTex(tex);
    return convertAlphaTabScoreToExercise(score, bytes, cleanExt, instrumentHint, fileName, preferredTrackIndex);
  }

  // .gp, .gp3, .gp4, .gp5, .gpx, .mxl handled by @coderline/alphatab ScoreLoader
  const score = alphaTab.importer.ScoreLoader.loadScoreFromBytes(bytes);
  return convertAlphaTabScoreToExercise(score, bytes, cleanExt, instrumentHint, fileName, preferredTrackIndex);
}

function convertAlphaTabScoreToExercise(
  score: alphaTab.model.Score,
  rawBytes: Uint8Array,
  ext: string,
  instrumentHint: PlayInstrumentId,
  fileName: string,
  preferredTrackIndex?: number,
): PlayScoreExercise {
  const isTrackPercussion = (t: alphaTab.model.Track) =>
    Boolean(t.staves?.some((s: alphaTab.model.Staff) => s.isPercussion) || t.playbackInfo?.primaryChannel === 9);

  const tracks: PlayScoreTrackInfo[] = score.tracks.map((t: alphaTab.model.Track, idx: number) => ({
    index: idx,
    name: t.name || `Pista ${idx + 1}`,
    channel: t.playbackInfo?.primaryChannel ?? 0,
    isPercussion: isTrackPercussion(t),
  }));

  const targetTrack =
    (preferredTrackIndex !== undefined ? score.tracks[preferredTrackIndex] : undefined) ??
    score.tracks.find((t: alphaTab.model.Track) =>
      instrumentHint === 'drums'
        ? isTrackPercussion(t)
        : instrumentHint === 'bass'
          ? /bass|bajo/i.test(t.name)
          : instrumentHint === 'piano'
            ? /piano|key/i.test(t.name)
            : !isTrackPercussion(t),
    ) ??
    score.tracks[0];

  if (!targetTrack) {
    throw new Error('La partitura no contiene pistas legibles.');
  }

  const bpm = Math.max(40, Math.min(240, Math.round(score.tempo || 100)));
  const firstMaster = score.masterBars[0];
  const tsNum = firstMaster?.timeSignatureNumerator || 4;
  const tsDen = firstMaster?.timeSignatureDenominator || 4;
  const isPerc = isTrackPercussion(targetTrack);
  const instr: PlayInstrumentId = isPerc
    ? 'drums'
    : /bass|bajo/i.test(targetTrack.name)
      ? 'bass'
      : /piano|key/i.test(targetTrack.name)
        ? 'piano'
        : instrumentHint;

  // 960 MIDI ticks per quarter note in alphaTab internal model
  const ticksPerQuarter = 960;
  const secPerTick = 60 / bpm / ticksPerQuarter;
  const expectedEvents: ExpectedNote[] = [];

  for (const staff of targetTrack.staves) {
    for (let barIdx = 0; barIdx < staff.bars.length; barIdx++) {
      const bar = staff.bars[barIdx];
      const master = score.masterBars[barIdx];
      const measureStartTick = master?.start ?? barIdx * tsNum * ticksPerQuarter;
      for (const voice of bar.voices) {
        for (const beat of voice.beats) {
          if (beat.isRest || beat.notes.length === 0) continue;
          const startTick = measureStartTick + beat.playbackStart;
          const durTicks = Math.max(120, beat.playbackDuration || 480);
          const startSec = Number((startTick * secPerTick).toFixed(3));
          const endSec = Number(((startTick + durTicks) * secPerTick).toFixed(3));
          const midis: number[] = Array.from(
            new Set<number>(
              beat.notes
                .map((n: alphaTab.model.Note) => n.realValue || (n.octave + 1) * 12 + n.tone)
                .filter((m: number) => Number.isFinite(m) && m > 0),
            ),
          );
          if (midis.length === 0) continue;

          const stringFrets = beat.notes
            .filter((n: alphaTab.model.Note) => n.string > 0 && n.fret >= 0)
            .map((n: alphaTab.model.Note) => ({ string: n.string, fret: n.fret }));
          const chordSym = beat.chord?.name || undefined;

          expectedEvents.push({
            id: `at-${barIdx + 1}-${expectedEvents.length}`,
            startSec,
            endSec,
            measure: barIdx + 1,
            beat: Number(((beat.playbackStart / ticksPerQuarter) + 1).toFixed(2)),
            midiNotes: midis,
            label: chordSym || (midis.length > 1 ? midis.map(midiToNoteName).join(' ') : midiToNoteName(midis[0])),
            chordSymbol: chordSym,
            hand: instr === 'piano' ? (midis[0] < 60 ? 'left' : 'right') : undefined,
            stringFrets: stringFrets.length ? stringFrets : undefined,
            drumPieces: isPerc ? Array.from(new Set(midis.map((m) => midiDrumToPiece(m)))) : undefined,
          });
        }
      }
    }
  }

  expectedEvents.sort((a, b) => a.startSec - b.startSec);
  const durationSec = Math.max(4, ...expectedEvents.map((e) => e.endSec));
  const title = score.title?.trim() || fileName.replace(/\.[^.]+$/, '');
  const artist = score.artist?.trim() || targetTrack.name || 'Partitura importada';

  const exercise: PlayScoreExercise = {
    id: `imported-at-${fileName}`,
    title,
    artist,
    subtitle: `${bpm} BPM · ${tsNum}/${tsDen} · Pista: ${targetTrack.name}`,
    instrument: instr,
    origin: 'score-imported',
    originLabel: `Archivo ${ext.toUpperCase().replace('.', '')} verificado con alphaTab`,
    bpm,
    timeSignature: `${tsNum}/${tsDen}`,
    keyLabel: score.masterBars[0]?.keySignature ? `Armadura ${score.masterBars[0].keySignature}` : 'Score',
    tuningMidi: instr === 'bass' ? BASS_4_TUNING_MIDI : GUITAR_STANDARD_TUNING_MIDI,
    alphaTex: ext === '.tex' ? new TextDecoder().decode(rawBytes) : '',
    rawScoreBytes: rawBytes,
    rawScoreExt: ext,
    expectedEvents,
    durationSec: Number(durationSec.toFixed(2)),
    measuresCount: Math.max(1, score.masterBars.length),
    tracks,
    selectedTrackIndex: targetTrack.index,
    disclaimer: 'Notación, tablaturas y digitaciones renderizadas con @coderline/alphatab desde tu archivo.',
  };

  if (!exercise.alphaTex) {
    exercise.alphaTex = generateAlphaTexFromPlayExercise(exercise);
  }
  return exercise;
}

/**
 * Generates an editable provisional Play guide directly from an analyzed UNDERTONE track.
 * Clearly labeled 'audio-estimated' so the user knows chord/beat timings come from audio analysis.
 */
export function buildPlayExerciseFromUndertone(
  analysis: UndertoneAnalysis,
  instrument: PlayInstrumentId,
): PlayScoreExercise {
  const bpm = Math.max(45, Math.min(210, Math.round(analysis.overrides?.bpm || analysis.rhythm.bpm || 96)));
  const ts = analysis.overrides?.timeSignature || analysis.rhythm.timeSignature || '4/4';
  const [tsNumStr] = ts.split('/');
  const beatsPerMeasure = Math.max(2, Math.min(7, Number(tsNumStr) || 4));
  const beatSec = 60 / bpm;
  const measureSec = beatSec * beatsPerMeasure;

  const chords = analysis.theory.chordsTimeline || [];
  const expectedEvents: ExpectedNote[] = [];

  if (instrument === 'drums') {
    const totalMeasures = Math.max(4, Math.min(24, Math.round((analysis.audio.durationSec || 24) / measureSec)));
    for (let m = 1; m <= totalMeasures; m++) {
      const base = (m - 1) * measureSec;
      const pattern: Array<{ offBeats: number; pieces: DrumPieceId[]; label: string }> = [
        { offBeats: 0, pieces: ['kick', 'hihat'], label: 'Bombo + Hi-Hat' },
        { offBeats: 0.5, pieces: ['hihat'], label: 'Hi-Hat' },
        { offBeats: 1, pieces: ['snare', 'hihat'], label: 'Caja + Hi-Hat' },
        { offBeats: 1.5, pieces: ['hihat'], label: 'Hi-Hat' },
        { offBeats: 2, pieces: ['kick', 'hihat'], label: 'Bombo + Hi-Hat' },
        { offBeats: 2.5, pieces: ['hihat'], label: 'Hi-Hat' },
        { offBeats: 3, pieces: ['snare', 'hihat'], label: 'Caja + Hi-Hat' },
        { offBeats: 3.5, pieces: m % 4 === 0 ? ['tom'] : ['hihat'], label: m % 4 === 0 ? 'Tom Fill' : 'Hi-Hat' },
      ];
      pattern.forEach((step, idx) => {
        if (step.offBeats >= beatsPerMeasure) return;
        const startSec = Number((base + step.offBeats * beatSec).toFixed(3));
        expectedEvents.push({
          id: `ut-drums-${m}-${idx}`,
          startSec,
          endSec: Number((startSec + beatSec * 0.45).toFixed(3)),
          measure: m,
          beat: Number((step.offBeats + 1).toFixed(2)),
          midiNotes: step.pieces.map((p) => DRUM_PIECE_META[p].midi),
          label: step.label,
          drumPieces: step.pieces,
        });
      });
    }
  } else if (chords.length > 0) {
    const limitedChords = chords.slice(0, 32);
    limitedChords.forEach((ch, idx) => {
      const start = Math.max(0, ch.timeSec);
      const end = Math.max(start + beatSec, ch.endSec);
      const measure = Math.floor(start / measureSec) + 1;
      const beat = Number((((start % measureSec) / beatSec) + 1).toFixed(2));

      if (instrument === 'guitar') {
        const shape = resolveGuitarChordShape(ch.chord);
        const midis = getGuitarStringsForChord(shape.frets);
        const stringFrets = shape.frets
          .map((fret, sIdx) => ({ string: 6 - sIdx, fret, finger: shape.fingers[sIdx] ?? undefined }))
          .filter((item) => item.fret >= 0);

        expectedEvents.push({
          id: `ut-guitar-${idx}`,
          startSec: Number(start.toFixed(3)),
          endSec: Number(end.toFixed(3)),
          measure,
          beat,
          midiNotes: midis,
          label: ch.chord,
          chordSymbol: ch.chord,
          stringFrets,
          strumDirection: idx % 2 === 0 ? 'down' : 'up',
        });
      } else if (instrument === 'bass') {
        const tones = buildChordTones(ch.chord, 2);
        const rootMidi = Math.max(28, Math.min(55, tones[0] - 12));
        const fifthMidi = rootMidi + 7 <= 55 ? rootMidi + 7 : rootMidi - 5;
        const sfRoot = mapMidiToFretboardPosition(rootMidi, BASS_4_TUNING_MIDI);
        expectedEvents.push({
          id: `ut-bass-${idx}-1`,
          startSec: Number(start.toFixed(3)),
          endSec: Number(Math.min(end, start + beatSec * 1.8).toFixed(3)),
          measure,
          beat,
          midiNotes: [rootMidi],
          label: `${midiToNoteName(rootMidi)} (${ch.chord})`,
          chordSymbol: ch.chord,
          stringFrets: sfRoot ? [sfRoot] : undefined,
        });
        if (end - start >= beatSec * 2) {
          const sfFifth = mapMidiToFretboardPosition(fifthMidi, BASS_4_TUNING_MIDI);
          expectedEvents.push({
            id: `ut-bass-${idx}-2`,
            startSec: Number((start + beatSec * 2).toFixed(3)),
            endSec: Number(end.toFixed(3)),
            measure,
            beat: Number((beat + 2).toFixed(2)),
            midiNotes: [fifthMidi],
            label: `${midiToNoteName(fifthMidi)} (5ª)`,
            chordSymbol: ch.chord,
            stringFrets: sfFifth ? [sfFifth] : undefined,
          });
        }
      } else {
        // Piano: LH bass root + RH chord triad
        const lhRoot = buildChordTones(ch.chord, 3)[0];
        const rhTriad = buildChordTones(ch.chord, 4);
        expectedEvents.push({
          id: `ut-piano-${idx}`,
          startSec: Number(start.toFixed(3)),
          endSec: Number(end.toFixed(3)),
          measure,
          beat,
          midiNotes: [lhRoot, ...rhTriad],
          label: `${ch.chord} (${midiToNoteName(lhRoot)} + tríada)`,
          chordSymbol: ch.chord,
          hand: 'both',
        });
      }
    });
  }

  const durationSec = Math.max(8, expectedEvents[expectedEvents.length - 1]?.endSec ?? analysis.audio.durationSec ?? 16);
  const measuresCount = Math.max(1, ...expectedEvents.map((e) => e.measure));

  const exercise: PlayScoreExercise = {
    id: `provisional-${analysis.trackKey}-${instrument}`,
    title: `${analysis.title} · Guía provisional`,
    artist: analysis.artist || 'Moodm Audio Engine',
    subtitle: `${bpm} BPM · ${analysis.overrides?.keyLabel || analysis.theory.keyLabel} · Generada desde análisis UNDERTONE`,
    instrument,
    origin: 'audio-estimated',
    originLabel: 'Guía provisional estimada desde audio (editable)',
    bpm,
    timeSignature: ts,
    keyLabel: analysis.overrides?.keyLabel || analysis.theory.keyLabel || 'Am',
    tuningMidi: instrument === 'bass' ? BASS_4_TUNING_MIDI : GUITAR_STANDARD_TUNING_MIDI,
    strumPattern: instrument === 'guitar' ? ['↓', '↓', '↑', '↑', '↓', '↑'] : undefined,
    alphaTex: '',
    expectedEvents,
    durationSec: Number(durationSec.toFixed(2)),
    measuresCount,
    disclaimer:
      'Estimación automática generada desde acordes y beat grid de UNDERTONE. No sustituye a una partitura oficial: puedes practicar con ella o importar MusicXML / Guitar Pro / MIDI.',
  };
  exercise.alphaTex = generateAlphaTexFromPlayExercise(exercise);
  return exercise;
}
