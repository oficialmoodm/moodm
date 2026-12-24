import { useState } from 'react';
import type {
  UndertoneAnalysis,
  UndertoneChordCorrection,
  UndertoneChordEvent,
  UndertoneCorrectionsRecord,
  UndertoneExplanationTopic,
} from '../types';
import { COMMON_KEYS, NOTE_NAMES } from '../musicTheory';

interface HarmonyModuleProps {
  analysis: UndertoneAnalysis;
  currentTimeSec: number;
  effKey: string;
  corrections: UndertoneCorrectionsRecord | null;
  onJumpToTime: (sec: number) => void;
  onInspect: (topic: UndertoneExplanationTopic) => void;
  onSaveChordCorrection: (edit: UndertoneChordCorrection | null, targetChord?: UndertoneChordEvent) => void;
  onSaveKeyCorrection: (keyLabel: string, tuningHz?: number) => void;
}

const fmtSec = (sec: number) =>
  `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

export function HarmonyModule({
  analysis,
  currentTimeSec,
  effKey,
  corrections,
  onJumpToTime,
  onInspect,
  onSaveChordCorrection,
  onSaveKeyCorrection,
}: HarmonyModuleProps) {
  const chords = analysis.theory.chordsTimeline;
  const activeChord =
    chords.find((c) => currentTimeSec >= c.timeSec && currentTimeSec < c.endSec) || chords[0];

  const [editingChord, setEditingChord] = useState<UndertoneChordEvent | null>(null);
  const [draftChord, setDraftChord] = useState('');
  const [draftInversion, setDraftInversion] = useState('');
  const [tuningHz, setTuningHz] = useState<number>(corrections?.tuningHz ?? 440);

  const pianoNotes = analysis.pianoRoll || [];
  const duration = Math.max(1, analysis.audio.durationSec);

  const beginEdit = (ch: UndertoneChordEvent) => {
    setEditingChord(ch);
    setDraftChord(ch.chord);
    setDraftInversion(ch.inversion || ch.bassNote);
  };

  return (
    <div className="ut-module-pane">
      {/* 1. Harmonic Explorer & Scale Bar */}
      <div className="ut-surface">
        <div className="ut-surface-header">
          <div>
            <div className="ut-section-label">02 / Harmony — Explorador Armónico</div>
            <h2 className="ut-serif" style={{ margin: '4px 0 0', fontSize: 22, fontWeight: 400 }}>
              {effKey} · Camelot {analysis.theory.camelot}
            </h2>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
            <label style={{ fontSize: 11.5, color: 'var(--ut-stone)' }}>Tonalidad:</label>
            <select
              aria-label="Corregir tonalidad"
              className="ut-select"
              value={effKey}
              onChange={(e) => onSaveKeyCorrection(e.target.value, tuningHz)}
            >
              {COMMON_KEYS.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
            <label style={{ fontSize: 11.5, color: 'var(--ut-stone)' }}>Afinación (Hz):</label>
            <input
              type="number"
              min={415}
              max={466}
              value={tuningHz}
              onChange={(e) => {
                const next = Number(e.target.value) || 440;
                setTuningHz(next);
                onSaveKeyCorrection(effKey, next);
              }}
              className="ut-input ut-mono"
              style={{ width: 68 }}
            />
          </div>
        </div>

        {/* Scale Pitch Classes */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
          {NOTE_NAMES.map((note, idx) => {
            const inScale = analysis.theory.scaleNotes.includes(note);
            const chromaEnergy = Math.round((analysis.spectrogram.chromagramTotals[idx] ?? 0) * 100);
            return (
              <div
                key={note}
                style={{
                  flex: '1 1 56px',
                  background: inScale ? '#252422' : 'var(--ut-obsidian)',
                  border: `1px solid ${inScale ? 'var(--ut-stone)' : 'var(--ut-slate)'}`,
                  borderRadius: 6,
                  padding: '6px 8px',
                  textAlign: 'center',
                }}
              >
                <div className="ut-mono" style={{ fontSize: 13, fontWeight: 700, color: inScale ? 'var(--ut-paper)' : 'var(--ut-stone)' }}>
                  {note}
                </div>
                <div className="ut-mono" style={{ fontSize: 10, color: 'var(--ut-stone)' }}>
                  {chromaEnergy}%
                </div>
              </div>
            );
          })}
        </div>

        {/* Synchronized & Editable Chord Timeline */}
        <div className="ut-section-label" style={{ marginBottom: 8 }}>
          Acordes sincronizados (clic para saltar · doble clic o botón para corregir)
        </div>
        <div className="ut-chord-rail">
          {chords.map((ch, idx) => {
            const isCurrent = activeChord?.timeSec === ch.timeSec && activeChord?.chord === ch.chord;
            return (
              <div key={`${ch.timeSec}-${idx}`} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <button
                  type="button"
                  onClick={() => {
                    onJumpToTime(ch.timeSec);
                    onInspect({ kind: 'chord', chord: ch });
                  }}
                  onDoubleClick={() => beginEdit(ch)}
                  className={`ut-chord-cell ${isCurrent ? 'is-current' : ''}`}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 6 }}>
                    <strong>{ch.chord}</strong>
                    {ch.correctedByUser && (
                      <span className="ut-tag user_corrected" style={{ fontSize: 9 }}>
                        Editado
                      </span>
                    )}
                  </div>
                  <span>{ch.romanNumeral} · Bajo {ch.bassNote}</span>
                  <span className="ut-mono">{fmtSec(ch.timeSec)}–{fmtSec(ch.endSec)}</span>
                </button>
                <button
                  type="button"
                  className="ut-btn"
                  style={{ fontSize: 10.5, padding: '3px 7px', justifyContent: 'center' }}
                  onClick={() => beginEdit(ch)}
                >
                  Editar acorde
                </button>
              </div>
            );
          })}
        </div>

        {/* Non-destructive Chord Editor Drawer/Bar */}
        {editingChord && (
          <div
            style={{
              marginTop: 14,
              background: 'var(--ut-obsidian)',
              border: '1px solid var(--ut-paper)',
              borderRadius: 8,
              padding: 12,
              display: 'flex',
              flexWrap: 'wrap',
              gap: 10,
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div style={{ fontSize: 12 }}>
              <strong>Editor no destructivo de acorde</strong> [{fmtSec(editingChord.timeSec)} – {fmtSec(editingChord.endSec)}]
              <div style={{ color: 'var(--ut-stone)', fontSize: 11, marginTop: 2 }}>
                Predicción algorítmica original conservada: <span className="ut-mono">{editingChord.originalChord || editingChord.chord}</span>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <input
                type="text"
                aria-label="Acorde corregido"
                placeholder="Ej. Fmaj7/A"
                value={draftChord}
                onChange={(e) => setDraftChord(e.target.value)}
                className="ut-input ut-mono"
                style={{ width: 110 }}
              />
              <input
                type="text"
                aria-label="Inversión o bajo"
                placeholder="Bajo (ej. A)"
                value={draftInversion}
                onChange={(e) => setDraftInversion(e.target.value)}
                className="ut-input ut-mono"
                style={{ width: 78 }}
              />
              <button
                type="button"
                className="ut-btn is-active"
                onClick={() => {
                  if (!draftChord.trim()) return;
                  onSaveChordCorrection({
                    timeSec: editingChord.timeSec,
                    endSec: editingChord.endSec,
                    originalChord: editingChord.originalChord || editingChord.chord,
                    correctedChord: draftChord.trim(),
                    inversion: draftInversion.trim() || undefined,
                    updatedAt: new Date().toISOString(),
                  });
                  setEditingChord(null);
                }}
              >
                Guardar corrección
              </button>
              {editingChord.correctedByUser && (
                <button
                  type="button"
                  className="ut-btn"
                  onClick={() => {
                    onSaveChordCorrection(null, editingChord);
                    setEditingChord(null);
                  }}
                >
                  Restaurar original
                </button>
              )}
              <button type="button" className="ut-btn" onClick={() => setEditingChord(null)}>
                Cerrar
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 2. Piano Roll & Progression Comparator */}
      <div className="ut-surface">
        <div className="ut-surface-header">
          <div>
            <div className="ut-section-label">Piano Roll Cromático Detectado</div>
            <span style={{ fontSize: 12, color: 'var(--ut-stone)' }}>
              Notas fundamentales y triadas proyectadas en la línea temporal ({pianoNotes.length} eventos)
            </span>
          </div>
          <span className="ut-tag">Progresión: {analysis.theory.topProgression.join(' → ')}</span>
        </div>

        <div
          style={{
            position: 'relative',
            background: 'var(--ut-obsidian)',
            border: '1px solid var(--ut-slate)',
            borderRadius: 8,
            height: 168,
            overflow: 'hidden',
          }}
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const rel = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
            onJumpToTime(rel * duration);
          }}
        >
          {/* Pitch class lanes */}
          {Array.from({ length: 12 }, (_, idx) => {
            const pc = 11 - idx;
            return (
              <div
                key={pc}
                style={{
                  position: 'absolute',
                  top: `${(idx / 12) * 100}%`,
                  left: 0,
                  right: 0,
                  height: `${100 / 12}%`,
                  borderBottom: '1px solid #1C1C1B',
                  display: 'flex',
                  alignItems: 'center',
                  paddingLeft: 6,
                  fontSize: 9.5,
                  color: 'var(--ut-stone)',
                  fontFamily: 'monospace',
                }}
              >
                {NOTE_NAMES[pc]}
              </div>
            );
          })}

          {pianoNotes.map((n, idx) => {
            const leftPct = (n.startSec / duration) * 100;
            const widthPct = Math.max(1.2, ((n.endSec - n.startSec) / duration) * 100);
            const row = 11 - n.pitchClass;
            const active = currentTimeSec >= n.startSec && currentTimeSec <= n.endSec;
            return (
              <div
                key={`pr-${idx}`}
                title={`${n.noteName} (${fmtSec(n.startSec)}–${fmtSec(n.endSec)})`}
                style={{
                  position: 'absolute',
                  left: `${leftPct}%`,
                  width: `${widthPct}%`,
                  top: `${(row / 12) * 100 + 1}%`,
                  height: `${Math.max(4, 100 / 12 - 2)}%`,
                  background: active ? 'var(--ut-paper)' : '#5A5852',
                  borderRadius: 3,
                }}
              />
            );
          })}

          {/* Playhead */}
          <div
            style={{
              position: 'absolute',
              left: `${Math.min(100, (currentTimeSec / duration) * 100)}%`,
              top: 0,
              bottom: 0,
              width: 1.5,
              background: 'var(--ut-ochre)',
            }}
          />
        </div>
      </div>
    </div>
  );
}
