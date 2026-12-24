import { useEffect, useState } from 'react';
import { COMMON_KEYS, compareAnalyses } from './musicTheory';
import type {
  UndertoneAnalysis,
  UndertoneExplanationTopic,
  UndertoneOverrides,
  UndertoneSavedSummary,
} from './types';

function formatTimestamp(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

interface BreakdownProps {
  analysis: UndertoneAnalysis;
  savedList: UndertoneSavedSummary[];
  compareTarget: UndertoneAnalysis | null;
  onSelectCompare: (trackKey: string) => void;
  onExplain: (topic: UndertoneExplanationTopic) => void;
  onSeek: (sec: number) => void;
  onSaveOverrides: (overrides: UndertoneOverrides) => Promise<void>;
}

export function UndertoneBreakdownGrid({
  analysis,
  savedList,
  compareTarget,
  onSelectCompare,
  onExplain,
  onSeek,
  onSaveOverrides,
}: BreakdownProps) {
  const effectiveBpm = analysis.overrides?.bpm || analysis.rhythm.bpm;
  const effectiveKey = analysis.overrides?.keyLabel || analysis.theory.keyLabel;
  const effectiveMeter = analysis.overrides?.timeSignature || analysis.rhythm.timeSignature;

  const [bpmDraft, setBpmDraft] = useState(String(effectiveBpm));
  const [keyDraft, setKeyDraft] = useState(effectiveKey);
  const [meterDraft, setMeterDraft] = useState(effectiveMeter);
  const [notesDraft, setNotesDraft] = useState(analysis.overrides?.notes || '');
  const [savingCal, setSavingCal] = useState(false);

  useEffect(() => {
    setBpmDraft(String(analysis.overrides?.bpm || analysis.rhythm.bpm));
    setKeyDraft(analysis.overrides?.keyLabel || analysis.theory.keyLabel);
    setMeterDraft(analysis.overrides?.timeSignature || analysis.rhythm.timeSignature);
    setNotesDraft(analysis.overrides?.notes || '');
  }, [analysis.trackKey, analysis.overrides, analysis.rhythm.bpm, analysis.theory.keyLabel, analysis.rhythm.timeSignature]);

  const compareMetrics = compareTarget ? compareAnalyses(analysis, compareTarget) : null;

  return (
    <div className="undertone-specs-grid">
      {/* 1. Teoría musical */}
      <section className="undertone-card">
        <div className="undertone-section-heading">
          <h3>Teoría Musical</h3>
          <span className="undertone-pill-tag">{analysis.theory.keyConfidence}% conf.</span>
        </div>
        <div className="undertone-kv-list">
          <div className="undertone-kv-row">
            <span>Tonalidad</span>
            <strong>{effectiveKey}</strong>
          </div>
          <div className="undertone-kv-row">
            <span>Modo / Escala</span>
            <strong>{analysis.theory.mode} ({analysis.theory.scaleNotes.join(' · ')})</strong>
          </div>
          <div className="undertone-kv-row">
            <span>Notación Camelot</span>
            <strong>{analysis.theory.camelot}</strong>
          </div>
          <div className="undertone-kv-row">
            <span>Progresión principal</span>
            <strong>{analysis.theory.topProgression.join(' – ')}</strong>
          </div>
          <div className="undertone-kv-row">
            <span>Dinamismo armónico</span>
            <strong>{analysis.theory.harmonicChangeRatePct}%</strong>
          </div>
        </div>
      </section>

      {/* 2. Ritmo y Audio técnico */}
      <section className="undertone-card">
        <div className="undertone-section-heading">
          <h3>Ritmo & Audio</h3>
          <span className="undertone-pill-tag">{analysis.rhythm.bpmConfidence}% conf.</span>
        </div>
        <div className="undertone-kv-list">
          <div className="undertone-kv-row">
            <span>Tempo / Compás</span>
            <strong>{effectiveBpm} BPM · {effectiveMeter}</strong>
          </div>
          <div className="undertone-kv-row">
            <span>Pulsos / Compases</span>
            <strong>{analysis.rhythm.beatTimesSec.length} pulsos · {analysis.rhythm.downbeatsSec.length} compases</strong>
          </div>
          <div className="undertone-kv-row">
            <span>Estabilidad</span>
            <strong>{analysis.rhythm.tempoStabilityPct}% ({analysis.rhythm.grooveFeel})</strong>
          </div>
          <div className="undertone-kv-row">
            <span>Muestreo / Canales</span>
            <strong>{analysis.audio.sampleRateHz} Hz · {analysis.audio.channels === 2 ? 'Estéreo (2 ch)' : 'Mono'}</strong>
          </div>
          <div className="undertone-kv-row">
            <span>Duración / Formato</span>
            <strong>{formatTimestamp(analysis.audio.durationSec)} · {analysis.audio.format}</strong>
          </div>
        </div>
      </section>

      {/* 3. Producción y espectro frecuencial */}
      <section className="undertone-card">
        <div className="undertone-section-heading">
          <h3>Producción & Espectro</h3>
          <span className="undertone-pill-tag">DR {analysis.production.dynamicRangeDb} dB</span>
        </div>
        <div className="undertone-kv-list">
          <div className="undertone-kv-row">
            <span>Energía / Estéreo</span>
            <strong>{analysis.production.energyPct}% · {analysis.production.stereoWidthPct}% amplitud</strong>
          </div>
          <div className="undertone-kv-row">
            <span>RMS / Pico real</span>
            <strong>{analysis.production.rmsDb} dBFS / {analysis.production.peakDb} dBFS</strong>
          </div>
          <div className="undertone-kv-row">
            <span>Centroide espectral</span>
            <strong>{analysis.production.spectralCentroidHz} Hz</strong>
          </div>
          {analysis.production.frequencyBands.map((band) => (
            <div key={band.label}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: '#cfe0e6' }}>
                <span>{band.label} ({band.rangeHz})</span>
                <strong>{band.energyPct}%</strong>
              </div>
              <div className="undertone-band-bar">
                <span style={{ width: `${band.energyPct}%` }} />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 4. Instrumentación detectada */}
      <section className="undertone-card">
        <div className="undertone-section-heading">
          <h3>Instrumentación</h3>
          <span className="undertone-pill-tag">Clic para estudiar</span>
        </div>
        <div className="undertone-kv-list">
          {analysis.instrumentation.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onExplain({ kind: 'instrument', instrument: item })}
              style={{
                textAlign: 'left',
                border: '1px solid rgba(255,255,255,0.08)',
                borderRadius: 10,
                padding: '8px 10px',
                background: 'rgba(255,255,255,0.03)',
                color: '#e6f0f3',
                cursor: 'pointer',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
                <strong>{item.name}</strong>
                <span style={{ color: item.detected ? '#9be8be' : '#9aaab2' }}>
                  {item.presencePct}%
                </span>
              </div>
              <small style={{ display: 'block', fontSize: 11, color: 'rgba(205,218,224,0.68)', marginTop: 2 }}>
                {item.dominantRange}
              </small>
            </button>
          ))}
        </div>
      </section>

      {/* 5. Estructura musical */}
      <section className="undertone-card">
        <div className="undertone-section-heading">
          <h3>Estructura Musical</h3>
          <span className="undertone-pill-tag">{analysis.structure.length} secciones</span>
        </div>
        <div className="undertone-kv-list">
          {analysis.structure.map((seg) => (
            <button
              key={seg.id}
              type="button"
              onClick={() => {
                onSeek(seg.startSec);
                onExplain({ kind: 'section', segment: seg });
              }}
              style={{
                textAlign: 'left',
                border: '1px solid rgba(255,255,255,0.08)',
                borderRadius: 10,
                padding: '8px 10px',
                background: 'rgba(255,255,255,0.03)',
                color: '#e6f0f3',
                cursor: 'pointer',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
                <strong>{seg.label}</strong>
                <span>{formatTimestamp(seg.startSec)} – {formatTimestamp(seg.endSec)} · {seg.energyPct}%</span>
              </div>
              <small style={{ display: 'block', fontSize: 11, color: 'rgba(205,218,224,0.68)', marginTop: 2 }}>
                {seg.description}
              </small>
            </button>
          ))}
        </div>
      </section>

      {/* 6. Créditos MusicBrainz + Last.fm */}
      <section className="undertone-card">
        <div className="undertone-section-heading">
          <h3>Créditos & Ficha</h3>
          <span className="undertone-pill-tag">{analysis.credits.source}</span>
        </div>
        <div className="undertone-kv-list">
          <div className="undertone-kv-row">
            <span>Productores</span>
            <strong>{analysis.credits.producers.map((p) => p.name).join(', ') || 'No publicado'}</strong>
          </div>
          <div className="undertone-kv-row">
            <span>Compositores</span>
            <strong>{analysis.credits.composers.map((p) => p.name).join(', ') || 'No publicado'}</strong>
          </div>
          <div className="undertone-kv-row">
            <span>Ingeniería</span>
            <strong>{analysis.credits.engineers.map((p) => p.name).join(', ') || 'No publicado'}</strong>
          </div>
          <div className="undertone-kv-row">
            <span>Intérpretes</span>
            <strong>{analysis.credits.performers.map((p) => `${p.name} (${p.role})`).slice(0, 3).join(', ') || analysis.artist}</strong>
          </div>
          <div className="undertone-kv-row">
            <span>Sello / Año</span>
            <strong>{[analysis.credits.label, analysis.credits.releaseDate].filter(Boolean).join(' · ') || 'Sin registro público'}</strong>
          </div>
          {analysis.credits.note && (
            <p style={{ margin: '4px 0 0', fontSize: 11, color: 'rgba(205,218,224,0.72)' }}>{analysis.credits.note}</p>
          )}
        </div>
      </section>

      {/* 7. Calibración manual y notas (persistido localmente) */}
      <section className="undertone-card">
        <div className="undertone-section-heading">
          <h3>Calibración Manual (Local)</h3>
          <span className="undertone-pill-tag">Editable</span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          <label style={{ display: 'grid', gridTemplateColumns: '1fr 120px', alignItems: 'center', fontSize: 12, color: '#d0dfe4' }}>
            <span>BPM corregido</span>
            <input
              type="number"
              min={40}
              max={240}
              step={0.5}
              value={bpmDraft}
              onChange={(e) => setBpmDraft(e.target.value)}
              style={{ padding: '6px 8px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.16)', background: 'rgba(255,255,255,0.06)', color: '#fff' }}
            />
          </label>
          <label style={{ display: 'grid', gridTemplateColumns: '1fr 140px', alignItems: 'center', fontSize: 12, color: '#d0dfe4' }}>
            <span>Tonalidad</span>
            <select
              value={keyDraft}
              onChange={(e) => setKeyDraft(e.target.value)}
              style={{ padding: '6px 8px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.16)', background: '#121920', color: '#fff' }}
            >
              {!COMMON_KEYS.includes(keyDraft) && <option value={keyDraft}>{keyDraft}</option>}
              {COMMON_KEYS.map((k) => (
                <option key={k} value={k}>{k}</option>
              ))}
            </select>
          </label>
          <label style={{ display: 'grid', gridTemplateColumns: '1fr 120px', alignItems: 'center', fontSize: 12, color: '#d0dfe4' }}>
            <span>Compás</span>
            <select
              value={meterDraft}
              onChange={(e) => setMeterDraft(e.target.value)}
              style={{ padding: '6px 8px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.16)', background: '#121920', color: '#fff' }}
            >
              <option value="4/4">4/4</option>
              <option value="3/4">3/4</option>
              <option value="6/8">6/8</option>
              <option value="2/4">2/4</option>
            </select>
          </label>
          <textarea
            rows={2}
            placeholder="Notas de mezcla, afinación o estructura..."
            value={notesDraft}
            onChange={(e) => setNotesDraft(e.target.value)}
            style={{ padding: '7px 9px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.14)', background: 'rgba(255,255,255,0.04)', color: '#fff', fontSize: 12 }}
          />
          <button
            type="button"
            className="undertone-btn primary"
            disabled={savingCal}
            onClick={() => {
              const parsedBpm = Number(bpmDraft);
              setSavingCal(true);
              void onSaveOverrides({
                bpm: Number.isFinite(parsedBpm) && parsedBpm >= 40 ? parsedBpm : undefined,
                keyLabel: keyDraft,
                timeSignature: meterDraft,
                notes: notesDraft.trim() || undefined,
              }).finally(() => setSavingCal(false));
            }}
          >
            {savingCal ? 'Guardando…' : 'Guardar calibración'}
          </button>
        </div>
      </section>

      {/* 8. Análisis comparativo (Phase 6 Anatomy Advanced) */}
      <section className="undertone-card" style={{ gridColumn: 'span 2' }}>
        <div className="undertone-section-heading">
          <h3>Análisis Comparativo (Anatomy Advanced)</h3>
          <span className="undertone-pill-tag">{savedList.length} en caché local</span>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', marginBottom: 12 }}>
          <span style={{ fontSize: 12.5, color: '#cfe0e6' }}>Comparar contra otra pista analizada:</span>
          <select
            value={compareTarget?.trackKey || ''}
            onChange={(e) => onSelectCompare(e.target.value)}
            style={{ padding: '7px 10px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.16)', background: '#121920', color: '#fff', minWidth: 240 }}
          >
            <option value="">Selecciona una canción guardada…</option>
            {savedList
              .filter((item) => item.trackKey !== analysis.trackKey)
              .map((item) => (
                <option key={item.trackKey} value={item.trackKey}>
                  {item.title} — {item.artist} ({item.bpm} BPM · {item.keyLabel})
                </option>
              ))}
          </select>
        </div>
        {compareTarget && compareMetrics ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
            <div className="undertone-chord-pill">
              <small>Δ Tempo</small>
              <strong>{compareMetrics.bpmDelta >= 0 ? `+${compareMetrics.bpmDelta}` : compareMetrics.bpmDelta} BPM</strong>
              <small>{compareTarget.title}: {compareTarget.overrides?.bpm || compareTarget.rhythm.bpm} BPM</small>
            </div>
            <div className="undertone-chord-pill">
              <small>Compatibilidad Tonal</small>
              <strong style={{ fontSize: 15 }}>{compareTarget.overrides?.keyLabel || compareTarget.theory.keyLabel}</strong>
              <small>{compareMetrics.harmonicCompatibility}</small>
            </div>
            <div className="undertone-chord-pill">
              <small>Δ Energía / Dinámica</small>
              <strong style={{ fontSize: 17 }}>{compareMetrics.energyDelta >= 0 ? `+${compareMetrics.energyDelta}` : compareMetrics.energyDelta}%</strong>
              <small>DR {compareMetrics.dynamicDeltaDb >= 0 ? `+${compareMetrics.dynamicDeltaDb}` : compareMetrics.dynamicDeltaDb} dB</small>
            </div>
          </div>
        ) : (
          <p style={{ margin: 0, fontSize: 12, color: 'rgba(205,218,224,0.68)' }}>
            Analiza dos o más canciones locales o de tu Bóveda para comparar tempo, compatibilidad Camelot, energía y rango dinámico lado a lado.
          </p>
        )}
      </section>
    </div>
  );
}
