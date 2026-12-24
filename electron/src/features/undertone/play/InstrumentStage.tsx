import React from 'react';
import {
  DRUM_PIECE_META,
  getBassTuningMidi,
  midiToNoteName,
  resolveGuitarChordShape,
} from './playInstruments';
import type {
  DrumPieceId,
  ExpectedNote,
  NoteEvaluationStatus,
  PlayGuitarChordShape,
  PlayInstrumentId,
} from './playTypes';

interface InstrumentStageProps {
  instrument: PlayInstrumentId;
  activeEvent: ExpectedNote | null;
  nextEvent: ExpectedNote | null;
  detectedMidis: number[];
  detectedDrumPiece?: DrumPieceId;
  lastStatus?: NoteEvaluationStatus;
  bassStringsCount: 4 | 5 | 6;
  onChangeBassStringsCount: (n: 4 | 5 | 6) => void;
  strumPattern?: string[];
  activeStrumIdx?: number;
  rhythmOnly: boolean;
  onInteractivePlayNote: (midi: number, drumPiece?: DrumPieceId) => void;
}

const ChordDiagramSvg: React.FC<{
  shape: PlayGuitarChordShape;
  tag?: string;
  isCurrent?: boolean;
}> = ({ shape, tag, isCurrent }) => {
  const stringXs = [18, 32, 46, 60, 74, 88];
  const fretYs = [26, 42, 58, 74, 90];

  return (
    <div className={`ut-play-chord-card ${isCurrent ? 'is-current' : ''}`}>
      <div className="ut-play-chord-head">
        <span className="ut-play-chord-symbol">{shape.symbol}</span>
        {tag && <span className={`ut-play-tag ${isCurrent ? 'is-current' : ''}`}>{tag}</span>}
      </div>
      <div className="ut-muted" style={{ fontSize: 10.5, marginBottom: 4 }}>
        {shape.displayName}
      </div>
      <svg viewBox="0 0 106 106" width="106" height="106" className="ut-play-chord-svg">
        {/* Nut / Top line */}
        <line
          x1={18}
          y1={18}
          x2={88}
          y2={18}
          stroke="#F0EDE6"
          strokeWidth={shape.baseFret === 1 ? 3 : 1.2}
        />
        {/* 5 Fret wires */}
        {[34, 50, 66, 82, 98].map((y, idx) => (
          <line key={idx} x1={18} y1={y} x2={88} y2={y} stroke="#383735" strokeWidth={1} />
        ))}
        {/* 6 Strings */}
        {stringXs.map((x, idx) => (
          <line key={idx} x1={x} y1={18} x2={x} y2={98} stroke="#59564E" strokeWidth={1} />
        ))}
        {/* Barres */}
        {shape.barres.map((b, idx) => {
          const fromIdx = 6 - b.fromString;
          const toIdx = 6 - b.toString;
          const x1 = stringXs[Math.min(fromIdx, toIdx)];
          const x2 = stringXs[Math.max(fromIdx, toIdx)];
          const relFret = b.fret - shape.baseFret;
          const y = fretYs[Math.max(0, Math.min(4, relFret))];
          return (
            <rect
              key={idx}
              x={x1 - 5}
              y={y - 5}
              width={x2 - x1 + 10}
              height={10}
              rx={5}
              fill={isCurrent ? '#C9A25B' : '#A9A59B'}
            />
          );
        })}
        {/* Open/Mute + Finger dots */}
        {shape.frets.map((fret, idx) => {
          const x = stringXs[idx];
          if (fret < 0) {
            return (
              <text key={idx} x={x} y={13} textAnchor="middle" fill="#A9A59B" fontSize="9">
                ×
              </text>
            );
          }
          if (fret === 0) {
            return (
              <circle
                key={idx}
                cx={x}
                cy={10}
                r={3.5}
                fill="none"
                stroke="#F0EDE6"
                strokeWidth={1.2}
              />
            );
          }
          const relFret = fret - shape.baseFret;
          if (relFret < 0 || relFret > 4) return null;
          const y = fretYs[relFret];
          const finger = shape.fingers[idx];
          return (
            <g key={idx}>
              <circle cx={x} cy={y} r={6} fill={isCurrent ? '#F0EDE6' : '#A9A59B'} />
              {finger && finger > 0 && (
                <text
                  x={x}
                  y={y + 3}
                  textAnchor="middle"
                  fill="#101010"
                  fontSize="8"
                  fontWeight="700"
                >
                  {finger}
                </text>
              )}
            </g>
          );
        })}
        {shape.baseFret > 1 && (
          <text x={8} y={29} fill="#A9A59B" fontSize="8">
            {shape.baseFret}fr
          </text>
        )}
      </svg>
    </div>
  );
};

const FretboardView: React.FC<{
  tuningMidi: number[];
  activeEvent: ExpectedNote | null;
  detectedMidis: number[];
  lastStatus?: NoteEvaluationStatus;
  onClickNote: (midi: number) => void;
}> = ({ tuningMidi, activeEvent, detectedMidis, lastStatus, onClickNote }) => {
  const fretCount = 12;
  const stringsCount = tuningMidi.length;
  const expectedSet = new Set(activeEvent?.midiNotes ?? []);
  const detectedSet = new Set(detectedMidis);
  const sfMap = new Map<string, number>();
  activeEvent?.stringFrets?.forEach((sf) => {
    sfMap.set(`${sf.string}:${sf.fret}`, sf.finger ?? 0);
  });

  // Render from highest pitch string at top (string 1) down to lowest pitch string (string N)
  const stringRows = Array.from({ length: stringsCount }, (_, rIdx) => {
    const tuningIdx = stringsCount - 1 - rIdx;
    const stringNumber = rIdx + 1;
    const openMidi = tuningMidi[tuningIdx];
    return { stringNumber, openMidi, label: midiToNoteName(openMidi) };
  });

  return (
    <div className="ut-play-fretboard" role="region" aria-label="Diapasón interactivo">
      <div className="ut-play-fret-header">
        <span className="ut-play-string-lbl">Cda</span>
        {Array.from({ length: fretCount + 1 }, (_, f) => (
          <span key={f} className="ut-play-fret-num">
            {f === 0 ? '0' : f}
          </span>
        ))}
      </div>
      {stringRows.map((row) => (
        <div key={row.stringNumber} className="ut-play-fret-row">
          <span className="ut-play-string-lbl">{row.label}</span>
          {Array.from({ length: fretCount + 1 }, (_, fret) => {
            const midi = row.openMidi + fret;
            const isExplicitSf = sfMap.has(`${row.stringNumber}:${fret}`);
            const isExpected =
              isExplicitSf || (sfMap.size === 0 && expectedSet.has(midi));
            const isDetected = detectedSet.has(midi);
            let cls = 'ut-play-fret-cell';
            if (isDetected && isExpected) cls += ' is-hit';
            else if (isDetected)
              cls += lastStatus === 'wrong_pitch' ? ' is-wrong' : ' is-detected';
            else if (isExpected) cls += ' is-expected';

            return (
              <button
                key={fret}
                type="button"
                className={cls}
                onClick={() => onClickNote(midi)}
                title={`${midiToNoteName(midi)} · Traste ${fret}`}
              >
                {(isExpected || isDetected) && (
                  <span className="ut-play-fret-dot">
                    {sfMap.get(`${row.stringNumber}:${fret}`) || fret}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
};

const PianoStage: React.FC<{
  activeEvent: ExpectedNote | null;
  detectedMidis: number[];
  lastStatus?: NoteEvaluationStatus;
  onClickNote: (midi: number) => void;
}> = ({ activeEvent, detectedMidis, lastStatus, onClickNote }) => {
  // 2.5 octaves from C3 (48) to G5 (79) covers Left Hand roots & Right Hand chords/melodies
  const startMidi = 48;
  const endMidi = 79;
  const expectedSet = new Set(activeEvent?.midiNotes ?? []);
  const detectedSet = new Set(detectedMidis);

  const isBlack = (midi: number) => [1, 3, 6, 8, 10].includes(((midi % 12) + 12) % 12);
  const keys = Array.from({ length: endMidi - startMidi + 1 }, (_, idx) => startMidi + idx);

  return (
    <div className="ut-play-piano-wrap">
      <div className="ut-play-piano-legend">
        <span>
          <i className="ut-dot-lh" /> Mano Izquierda (&lt; C4)
        </span>
        <span>
          <i className="ut-dot-rh" /> Mano Derecha (≥ C4)
        </span>
        <span>
          <i className="ut-dot-hit" /> Detectada / Correcta
        </span>
      </div>
      <div className="ut-play-piano-keys" role="region" aria-label="Teclado virtual interactivo">
        {keys.map((midi) => {
          const black = isBlack(midi);
          const expected = expectedSet.has(midi);
          const detected = detectedSet.has(midi);
          const handCls = expected ? (midi < 60 ? 'is-lh' : 'is-rh') : '';
          const hitCls =
            detected && expected
              ? 'is-hit'
              : detected
                ? lastStatus === 'wrong_pitch'
                  ? 'is-wrong'
                  : 'is-detected'
                : '';

          return (
            <button
              key={midi}
              type="button"
              className={`ut-play-piano-key ${black ? 'is-black' : 'is-white'} ${handCls} ${hitCls}`}
              onClick={() => onClickNote(midi)}
              title={midiToNoteName(midi)}
            >
              <span className="ut-play-piano-note-lbl">
                {midi % 12 === 0 || expected || detected ? midiToNoteName(midi) : ''}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

const DrumKitStage: React.FC<{
  activeEvent: ExpectedNote | null;
  detectedDrumPiece?: DrumPieceId;
  lastStatus?: NoteEvaluationStatus;
  onTriggerPad: (midi: number, piece: DrumPieceId) => void;
}> = ({ activeEvent, detectedDrumPiece, lastStatus, onTriggerPad }) => {
  const pieces: DrumPieceId[] = ['kick', 'snare', 'hihat', 'tom', 'crash', 'ride'];
  const expectedPieces = new Set(activeEvent?.drumPieces ?? []);

  return (
    <div className="ut-play-drums-grid" role="region" aria-label="Pads de batería interactivos">
      {pieces.map((pieceId) => {
        const meta = DRUM_PIECE_META[pieceId];
        const expected = expectedPieces.has(pieceId);
        const hit = detectedDrumPiece === pieceId;
        const cls = [
          'ut-play-drum-pad',
          expected ? 'is-expected' : '',
          hit && expected ? 'is-hit' : hit ? (lastStatus === 'wrong_pitch' ? 'is-wrong' : 'is-hit') : '',
        ]
          .filter(Boolean)
          .join(' ');

        return (
          <button
            key={pieceId}
            type="button"
            className={cls}
            onClick={() => onTriggerPad(meta.midi, pieceId)}
          >
            <div className="ut-play-drum-top">
              <span className="ut-play-drum-key">{meta.shortcut}</span>
              <span className="ut-muted" style={{ fontSize: 10 }}>
                MIDI {meta.midi}
              </span>
            </div>
            <strong>{meta.label}</strong>
            <span className="ut-muted" style={{ fontSize: 11 }}>
              {meta.freqHintHz}
            </span>
          </button>
        );
      })}
    </div>
  );
};

export const InstrumentStage: React.FC<InstrumentStageProps> = ({
  instrument,
  activeEvent,
  nextEvent,
  detectedMidis,
  detectedDrumPiece,
  lastStatus,
  bassStringsCount,
  onChangeBassStringsCount,
  strumPattern,
  activeStrumIdx = 0,
  rhythmOnly,
  onInteractivePlayNote,
}) => {
  if (instrument === 'guitar') {
    const currentSymbol = activeEvent?.chordSymbol || 'Am';
    const nextSymbol = nextEvent?.chordSymbol || 'F';
    const currentShape = resolveGuitarChordShape(currentSymbol);
    const nextShape = resolveGuitarChordShape(nextSymbol);

    return (
      <div className="ut-play-stage">
        <div className="ut-play-guitar-top">
          <div className="ut-play-chord-strip">
            <ChordDiagramSvg shape={currentShape} tag="ACTUAL" isCurrent />
            <ChordDiagramSvg shape={nextShape} tag="SIG." />
            <div className="ut-play-strum-box">
              <div className="ut-section-label">PATRÓN DE RASGUEO</div>
              <div className="ut-play-strum-arrows">
                {(strumPattern || ['↓', '↓', '↑', '↑', '↓', '↑']).map((arrow, idx) => (
                  <span
                    key={idx}
                    className={`ut-play-strum-arrow ${idx === activeStrumIdx % (strumPattern?.length || 6) ? 'is-active' : ''}`}
                  >
                    {arrow}
                  </span>
                ))}
              </div>
              <div className="ut-muted" style={{ fontSize: 11, marginTop: 6 }}>
                {rhythmOnly
                  ? 'Solo ritmo activo: prioriza el pulso sin penalizar dirección ↑/↓.'
                  : 'La dirección ↑/↓ es orientativa; el tono e inicio se miden en tiempo real.'}
              </div>
              <div className="ut-play-interval-pills">
                {currentShape.intervalNotes.slice(0, 4).map((item, idx) => (
                  <span key={idx} className="ut-badge">
                    {item.label} · {item.role}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
        <FretboardView
          tuningMidi={[40, 45, 50, 55, 59, 64]}
          activeEvent={activeEvent}
          detectedMidis={detectedMidis}
          lastStatus={lastStatus}
          onClickNote={(midi) => onInteractivePlayNote(midi)}
        />
      </div>
    );
  }

  if (instrument === 'bass') {
    const tuningMidi = getBassTuningMidi(bassStringsCount);
    return (
      <div className="ut-play-stage">
        <div className="ut-play-subbar">
          <div>
            <strong>Bajo de {bassStringsCount} cuerdas</strong>
            <span className="ut-muted" style={{ fontSize: 11.5, marginLeft: 8 }}>
              Objetivo actual: {activeEvent?.label || 'Tónica'}
            </span>
          </div>
          <div className="ut-segmented">
            {([4, 5, 6] as const).map((cnt) => (
              <button
                key={cnt}
                type="button"
                className={bassStringsCount === cnt ? 'is-active' : ''}
                onClick={() => onChangeBassStringsCount(cnt)}
              >
                {cnt} cuerdas
              </button>
            ))}
          </div>
        </div>
        <FretboardView
          tuningMidi={tuningMidi}
          activeEvent={activeEvent}
          detectedMidis={detectedMidis}
          lastStatus={lastStatus}
          onClickNote={(midi) => onInteractivePlayNote(midi)}
        />
      </div>
    );
  }

  if (instrument === 'piano') {
    return (
      <div className="ut-play-stage">
        <PianoStage
          activeEvent={activeEvent}
          detectedMidis={detectedMidis}
          lastStatus={lastStatus}
          onClickNote={(midi) => onInteractivePlayNote(midi)}
        />
      </div>
    );
  }

  return (
    <div className="ut-play-stage">
      <DrumKitStage
        activeEvent={activeEvent}
        detectedDrumPiece={detectedDrumPiece}
        lastStatus={lastStatus}
        onTriggerPad={(midi, piece) => onInteractivePlayNote(midi, piece)}
      />
    </div>
  );
};
