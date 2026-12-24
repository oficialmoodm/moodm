import { useMemo, useState } from 'react';
import {
  analyzeFragmentIntelligence,
  buildAnalysisMarkdownReport,
  buildCsvExport,
  buildJsonV2Export,
  buildMidiBinary,
  compareAnalyses,
  findMomentsByQuery,
} from '../musicTheory';
import type {
  UndertoneAnalysis,
  UndertoneSavedSummary,
  UndertoneSessionNote,
} from '../types';

interface IntelligenceModuleProps {
  analysis: UndertoneAnalysis;
  currentTimeSec: number;
  fragStartSec: number;
  fragEndSec: number;
  onChangeFragRange: (startSec: number, endSec: number) => void;
  notes: UndertoneSessionNote[];
  onSaveNote: (input: {
    timeSec: number;
    endSec?: number;
    category: UndertoneSessionNote['category'];
    text: string;
  }) => void;
  onDeleteNote: (id: string) => void;
  savedList: UndertoneSavedSummary[];
  compareAnalysis: UndertoneAnalysis | null;
  compareTrackKey: string;
  onSelectCompareTrack: (trackKey: string) => void;
  onJumpToTime: (sec: number, loopRange?: { startSec: number; endSec: number }) => void;
}

const fmtSec = (sec: number) =>
  `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

const QUICK_QUERIES = [
  'Batería se detiene',
  'Solo voz',
  'Entrada de bajo',
  'Clímax',
  'Cambios de acorde',
  'Transientes',
];

function triggerDownload(filename: string, content: BlobPart, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function IntelligenceModule({
  analysis,
  currentTimeSec,
  fragStartSec,
  fragEndSec,
  onChangeFragRange,
  notes,
  onSaveNote,
  onDeleteNote,
  savedList,
  compareAnalysis,
  compareTrackKey,
  onSelectCompareTrack,
  onJumpToTime,
}: IntelligenceModuleProps) {
  const [momentQuery, setMomentQuery] = useState('Solo voz');
  const [fragmentQuestion, setFragmentQuestion] = useState('');
  const [noteCategory, setNoteCategory] = useState<UndertoneSessionNote['category']>('harmony');
  const [noteText, setNoteText] = useState('');

  const momentMatches = useMemo(
    () => findMomentsByQuery(analysis, momentQuery),
    [analysis, momentQuery],
  );

  const intelligence = useMemo(
    () => analyzeFragmentIntelligence(analysis, fragStartSec, fragEndSec, fragmentQuestion),
    [analysis, fragStartSec, fragEndSec, fragmentQuestion],
  );

  const refCompare = useMemo(
    () => (compareAnalysis ? compareAnalyses(analysis, compareAnalysis) : null),
    [analysis, compareAnalysis],
  );

  const safeSlug = analysis.title.replace(/[^\w\d-]+/g, '_').slice(0, 48) || 'undertone';

  const activeSeg = analysis.structure.find(
    (s) => currentTimeSec >= s.startSec && currentTimeSec <= s.endSec,
  );

  const categoryTagClass = (cat: string) => {
    if (cat === 'MEDIDO') return 'measured';
    if (cat === 'DOCUMENTADO') return 'documented';
    if (cat === 'INTERPRETADO') return 'is-ochre';
    return 'estimated';
  };

  return (
    <div className="ut-module-pane">
      {/* 1. Moment Finder */}
      <div className="ut-surface">
        <div className="ut-surface-header">
          <div>
            <div className="ut-section-label">06 / Intelligence — Buscador de Momentos</div>
            <h2 className="ut-serif" style={{ margin: '4px 0 0', fontSize: 22, fontWeight: 400 }}>
              Moment Finder & Lectura Contextual por Fragmento
            </h2>
          </div>
          <span className="ut-tag estimated">Basado en señal + estructura</span>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
          <input
            type="text"
            className="ut-input"
            value={momentQuery}
            onChange={(e) => setMomentQuery(e.target.value)}
            placeholder="Buscar momentos: ej. 'Batería se detiene', 'Solo voz', 'Clímax', 'Am'..."
            aria-label="Buscar momento musical"
            style={{ flex: 1, minWidth: 240 }}
          />
          <button type="button" className="ut-btn" onClick={() => setMomentQuery('')}>
            Limpiar
          </button>
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
          {QUICK_QUERIES.map((q) => (
            <button
              key={q}
              type="button"
              className={`ut-btn ${momentQuery.toLowerCase() === q.toLowerCase() ? 'is-active' : ''}`}
              style={{ padding: '4px 9px', fontSize: 11.5 }}
              onClick={() => setMomentQuery(q)}
            >
              {q}
            </button>
          ))}
        </div>

        {momentMatches.length === 0 ? (
          <div style={{ fontSize: 12.5, color: 'var(--ut-stone)', padding: '6px 0' }}>
            Sin coincidencias para esa consulta en la pista actual. Prueba con secciones, instrumentos o acordes.
          </div>
        ) : (
          <div className="ut-list">
            {momentMatches.map((m) => (
              <div key={m.id} className="ut-row">
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <strong>{m.title}</strong>
                    <span className="ut-mono" style={{ fontSize: 11.5, color: 'var(--ut-stone)' }}>
                      {fmtSec(m.timeSec)} – {fmtSec(m.endSec)}
                    </span>
                    <span className={`ut-tag ${m.source}`}>{m.score}%</span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--ut-stone)', marginTop: 2 }}>{m.reason}</div>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="ut-btn"
                    onClick={() => {
                      onChangeFragRange(m.timeSec, m.endSec);
                      onJumpToTime(m.timeSec);
                    }}
                  >
                    Ir
                  </button>
                  <button
                    type="button"
                    className="ut-btn"
                    onClick={() => {
                      onChangeFragRange(m.timeSec, m.endSec);
                      onJumpToTime(m.timeSec, { startSec: m.timeSec, endSec: m.endSec });
                    }}
                  >
                    Loop
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 2. Contextual AI Scoped Strictly to Fragment */}
      <div className="ut-surface">
        <div className="ut-surface-header">
          <div>
            <div className="ut-section-label">Inteligencia Contextual · {intelligence.headline}</div>
            <div style={{ fontSize: 12, color: 'var(--ut-stone)', marginTop: 2 }}>
              Distingue explícitamente datos medidos, estimación MIR, registro documental y lectura musical.
            </div>
          </div>
          {activeSeg && (
            <button
              type="button"
              className="ut-btn"
              onClick={() => onChangeFragRange(activeSeg.startSec, activeSeg.endSec)}
            >
              Usar sección actual ({activeSeg.label})
            </button>
          )}
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
          <label style={{ fontSize: 12, color: 'var(--ut-stone)' }}>
            Inicio (s)
            <input
              type="number"
              className="ut-input ut-mono"
              min={0}
              max={Math.round(analysis.audio.durationSec)}
              value={Math.round(fragStartSec)}
              onChange={(e) => onChangeFragRange(Number(e.target.value) || 0, Math.max(Number(e.target.value) + 2, fragEndSec))}
              style={{ width: 72, marginLeft: 6 }}
            />
          </label>
          <label style={{ fontSize: 12, color: 'var(--ut-stone)' }}>
            Fin (s)
            <input
              type="number"
              className="ut-input ut-mono"
              min={1}
              max={Math.round(analysis.audio.durationSec)}
              value={Math.round(fragEndSec)}
              onChange={(e) => onChangeFragRange(fragStartSec, Math.max(fragStartSec + 1, Number(e.target.value) || fragStartSec + 8))}
              style={{ width: 72, marginLeft: 6 }}
            />
          </label>
          <input
            type="text"
            className="ut-input"
            value={fragmentQuestion}
            onChange={(e) => setFragmentQuestion(e.target.value)}
            placeholder="Pregunta sobre este tramo (ej. práctica, mezcla y dinámica, armonía)..."
            style={{ flex: 1, minWidth: 220 }}
          />
        </div>

        <div className="ut-list">
          {intelligence.items.map((item) => (
            <div key={item.label} className="ut-row" style={{ alignItems: 'flex-start', flexDirection: 'column', gap: 4 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span className={`ut-tag ${categoryTagClass(item.category)}`}>{item.category}</span>
                <strong>{item.label}</strong>
              </div>
              <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.5, color: 'var(--ut-stone)' }}>{item.detail}</p>
            </div>
          ))}
        </div>
      </div>

      {/* 3. Session Notes + Export & Compare */}
      <div className="ut-two-col">
        <div className="ut-surface">
          <div className="ut-surface-header">
            <div className="ut-section-label">Notas de Estudio por Marca Temporal</div>
            <span className="ut-mono" style={{ fontSize: 11.5, color: 'var(--ut-stone)' }}>
              Posición: {fmtSec(currentTimeSec)}
            </span>
          </div>

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
            <select
              className="ut-select"
              value={noteCategory}
              onChange={(e) => setNoteCategory(e.target.value as UndertoneSessionNote['category'])}
              aria-label="Categoría de nota"
            >
              <option value="harmony">Armonía</option>
              <option value="mix">Mezcla</option>
              <option value="structure">Estructura</option>
              <option value="practice">Práctica</option>
              <option value="general">General</option>
            </select>
            <input
              type="text"
              className="ut-input"
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder={`Añadir nota en ${fmtSec(currentTimeSec)}...`}
              style={{ flex: 1, minWidth: 160 }}
            />
            <button
              type="button"
              className="ut-btn is-active"
              disabled={!noteText.trim()}
              onClick={() => {
                if (!noteText.trim()) return;
                onSaveNote({
                  timeSec: Math.round(currentTimeSec * 10) / 10,
                  endSec: Math.round(fragEndSec * 10) / 10,
                  category: noteCategory,
                  text: noteText.trim(),
                });
                setNoteText('');
              }}
            >
              Guardar nota
            </button>
          </div>

          {notes.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--ut-stone)' }}>
              Aún no hay notas guardadas para esta sesión.
            </div>
          ) : (
            <div className="ut-list">
              {notes.map((n) => (
                <div key={n.id} className="ut-row">
                  <div>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <button
                        type="button"
                        className="ut-btn ut-mono"
                        style={{ padding: '2px 7px', fontSize: 11 }}
                        onClick={() => onJumpToTime(n.timeSec)}
                      >
                        {fmtSec(n.timeSec)}
                      </button>
                      <span className="ut-tag">{n.category}</span>
                    </div>
                    <div style={{ marginTop: 4 }}>{n.text}</div>
                  </div>
                  <button type="button" className="ut-btn" onClick={() => onDeleteNote(n.id)}>
                    Eliminar
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="ut-surface">
          <div className="ut-surface-header">
            <div className="ut-section-label">Centro de Exportación & Referencia</div>
            <span className="ut-tag">SMF / JSON v2 / CSV / MD</span>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
            <button
              type="button"
              className="ut-btn is-ochre"
              onClick={() => {
                const midi = buildMidiBinary(analysis);
                triggerDownload(`${safeSlug}.mid`, new Uint8Array(midi).buffer, 'audio/midi');
              }}
            >
              Exportar MIDI (.mid)
            </button>
            <button
              type="button"
              className="ut-btn"
              onClick={() => triggerDownload(`${safeSlug}_v2.json`, buildJsonV2Export(analysis), 'application/json')}
            >
              JSON v2 (.json)
            </button>
            <button
              type="button"
              className="ut-btn"
              onClick={() => triggerDownload(`${safeSlug}_undertone.csv`, buildCsvExport(analysis), 'text/csv')}
            >
              CSV (.csv)
            </button>
            <button
              type="button"
              className="ut-btn"
              onClick={() => triggerDownload(`${safeSlug}_informe.md`, buildAnalysisMarkdownReport(analysis), 'text/markdown')}
            >
              Informe (.md)
            </button>
          </div>

          <div style={{ borderTop: '1px solid var(--ut-slate)', paddingTop: 12 }}>
            <div className="ut-section-label" style={{ marginBottom: 8 }}>
              Comparar contra sesión guardada
            </div>
            <select
              className="ut-select"
              value={compareTrackKey}
              onChange={(e) => onSelectCompareTrack(e.target.value)}
              aria-label="Comparar pista guardada"
              style={{ width: '100%', marginBottom: 10 }}
            >
              <option value="">Selecciona otra sesión local...</option>
              {savedList
                .filter((s) => s.trackKey !== analysis.trackKey)
                .map((s) => (
                  <option key={s.trackKey} value={s.trackKey}>
                    {s.title} — {s.artist} ({s.bpm} BPM · {s.keyLabel})
                  </option>
                ))}
            </select>

            {refCompare && compareAnalysis ? (
              <div className="ut-list">
                <div className="ut-row">
                  <span style={{ color: 'var(--ut-stone)' }}>Compatibilidad armónica</span>
                  <strong>{refCompare.harmonicCompatibility}</strong>
                </div>
                <div className="ut-row">
                  <span style={{ color: 'var(--ut-stone)' }}>Delta BPM / Energía / Dinámica</span>
                  <span className="ut-mono">
                    {refCompare.bpmDelta >= 0 ? '+' : ''}
                    {refCompare.bpmDelta} BPM · {refCompare.energyDelta >= 0 ? '+' : ''}
                    {refCompare.energyDelta}% · {refCompare.dynamicDeltaDb >= 0 ? '+' : ''}
                    {refCompare.dynamicDeltaDb} dB
                  </span>
                </div>
                <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--ut-stone)' }}>{refCompare.summary}</p>
              </div>
            ) : (
              <div style={{ fontSize: 12, color: 'var(--ut-stone)' }}>
                Analiza o guarda más canciones para comparar Camelot, tempo y rango dinámico aquí.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
