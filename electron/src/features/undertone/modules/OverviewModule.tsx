import type {
  UndertoneAnalysis,
  UndertoneExplanationTopic,
  UndertoneModuleId,
  UndertoneStructureSegment,
  UndertoneViewMode,
} from '../types';

interface OverviewModuleProps {
  analysis: UndertoneAnalysis;
  viewMode: UndertoneViewMode;
  currentTimeSec: number;
  effBpm: number;
  effKey: string;
  effMeter: string;
  onJumpToTime: (sec: number, loopSegment?: UndertoneStructureSegment) => void;
  onInspect: (topic: UndertoneExplanationTopic) => void;
  onSwitchModule: (mod: UndertoneModuleId) => void;
}

const fmtSec = (sec: number) =>
  `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

export function OverviewModule({
  analysis,
  viewMode,
  currentTimeSec,
  effBpm,
  effKey,
  effMeter,
  onJumpToTime,
  onInspect,
  onSwitchModule,
}: OverviewModuleProps) {
  const { production, audio, credits, structure, instrumentation, theory } = analysis;

  return (
    <div className="ut-module-pane">
      {/* 1. Core Summary & Estimates Table */}
      <div className="ut-surface">
        <div className="ut-surface-header">
          <div>
            <div className="ut-section-label">01 / Overview — Síntesis Musical</div>
            <h2 className="ut-serif" style={{ margin: '4px 0 0', fontSize: 24, fontWeight: 400 }}>
              {analysis.title}
            </h2>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <span className={`ut-tag ${analysis.estimates?.bpm.source || 'estimated'}`}>
              Tempo: {analysis.estimates?.bpm.source === 'user_corrected' ? 'Corregido' : 'Estimado'}
            </span>
            <span className={`ut-tag ${credits.found ? 'documented' : 'estimated'}`}>
              Créditos: {credits.found ? 'Documentado' : 'Sin registro'}
            </span>
          </div>
        </div>

        <div className="ut-two-col">
          <div className="ut-list">
            <div className="ut-row">
              <span style={{ color: 'var(--ut-stone)' }}>Tempo y compás</span>
              <strong className="ut-mono">{effBpm} BPM · {effMeter}</strong>
            </div>
            <div className="ut-row">
              <span style={{ color: 'var(--ut-stone)' }}>Tonalidad y Camelot</span>
              <button
                type="button"
                className="ut-btn"
                onClick={() => onInspect({ kind: 'key' })}
                style={{ padding: '3px 9px' }}
              >
                {effKey} · {theory.camelot}
              </button>
            </div>
            <div className="ut-row">
              <span style={{ color: 'var(--ut-stone)' }}>Progresión predominante</span>
              <span className="ut-mono">{theory.topProgression.join(' – ')}</span>
            </div>
            <div className="ut-row">
              <span style={{ color: 'var(--ut-stone)' }}>Formato de entrada</span>
              <span className="ut-mono">
                {audio.sampleRateHz} Hz · {audio.channels}ch · {audio.format}
              </span>
            </div>
          </div>

          <div className="ut-list">
            <div className="ut-row">
              <span style={{ color: 'var(--ut-stone)' }}>Energía / Brillo espectral</span>
              <strong className="ut-mono">{production.energyPct}% · {production.brightnessPct}%</strong>
            </div>
            <div className="ut-row">
              <span style={{ color: 'var(--ut-stone)' }}>Loudness (LUFS / RMS)</span>
              <strong className="ut-mono">
                {production.lufsIntegrated ?? production.rmsDb} LUFS · {production.rmsDb} dBFS
              </strong>
            </div>
            <div className="ut-row">
              <span style={{ color: 'var(--ut-stone)' }}>Dinámica (DR / Cresta)</span>
              <span className="ut-mono">
                DR{production.dynamicRangeDr ?? Math.round(production.dynamicRangeDb)} · {production.crestFactorDb} dB
              </span>
            </div>
            {viewMode === 'studio' && (
              <div className="ut-row">
                <span style={{ color: 'var(--ut-stone)' }}>True Peak / Correlación L-R</span>
                <span className="ut-mono">
                  {production.truePeakDbtp ?? production.peakDb} dBTP · r={production.stereoCorrelation ?? 'N/D'}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 2. Clickable Structure & Smart Segments */}
      <div className="ut-surface">
        <div className="ut-surface-header">
          <div>
            <div className="ut-section-label">Estructura y Smart Segments</div>
            <span style={{ fontSize: 12, color: 'var(--ut-stone)' }}>
              Haz clic en cualquier bloque para saltar, inspeccionar o activar un Loop de estudio.
            </span>
          </div>
          <button
            type="button"
            className="ut-btn"
            onClick={() => onSwitchModule('harmony')}
          >
            Ver en Harmony →
          </button>
        </div>

        <div className="ut-list">
          {structure.map((seg) => {
            const active = currentTimeSec >= seg.startSec && currentTimeSec < seg.endSec;
            return (
              <div
                key={seg.id}
                className="ut-row"
                style={{
                  background: active ? '#2B2A28' : 'transparent',
                  borderRadius: 6,
                  paddingInline: 10,
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <strong style={{ fontSize: 13 }}>{seg.label}</strong>
                    <span className="ut-mono" style={{ fontSize: 11.5, color: 'var(--ut-stone)' }}>
                      {fmtSec(seg.startSec)} – {fmtSec(seg.endSec)}
                    </span>
                    <span className="ut-tag">Energía {seg.energyPct}%</span>
                  </div>
                  <span style={{ fontSize: 12, color: 'var(--ut-stone)' }}>{seg.description}</span>
                </div>
                <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                  <button
                    type="button"
                    className="ut-btn"
                    onClick={() => {
                      onJumpToTime(seg.startSec);
                      onInspect({ kind: 'section', segment: seg });
                    }}
                  >
                    Ir
                  </button>
                  <button
                    type="button"
                    className="ut-btn"
                    onClick={() => onJumpToTime(seg.startSec, seg)}
                    title="Activar Loop Lab sobre esta sección"
                  >
                    Loop
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 3. Instrumentation & MusicBrainz Credits */}
      <div className="ut-two-col">
        <div className="ut-surface">
          <div className="ut-surface-header">
            <div className="ut-section-label">Instrumentación detectada</div>
            <button type="button" className="ut-btn" onClick={() => onSwitchModule('studio')}>
              Aislar en Studio →
            </button>
          </div>
          <div className="ut-list">
            {instrumentation.map((inst) => (
              <div key={inst.id} className="ut-row">
                <button
                  type="button"
                  onClick={() => onInspect({ kind: 'instrument', instrument: inst })}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--ut-paper)',
                    cursor: 'pointer',
                    textAlign: 'left',
                    padding: 0,
                    fontWeight: 600,
                    minWidth: 125,
                  }}
                >
                  {inst.name}
                </button>
                <div className="ut-bar-track">
                  <div className="ut-bar-fill" style={{ width: `${inst.presencePct}%` }} />
                </div>
                <span className="ut-mono" style={{ minWidth: 38, textAlign: 'right', color: 'var(--ut-stone)' }}>
                  {inst.presencePct}%
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="ut-surface">
          <div className="ut-surface-header">
            <div className="ut-section-label">Créditos verificados</div>
            <span className="ut-tag documented">{credits.source}</span>
          </div>
          <div className="ut-list">
            <div className="ut-row">
              <span style={{ color: 'var(--ut-stone)' }}>Producción</span>
              <span>{credits.producers.map((p) => p.name).join(', ') || 'No publicado'}</span>
            </div>
            <div className="ut-row">
              <span style={{ color: 'var(--ut-stone)' }}>Composición</span>
              <span>{credits.composers.map((p) => p.name).join(', ') || 'No publicado'}</span>
            </div>
            <div className="ut-row">
              <span style={{ color: 'var(--ut-stone)' }}>Ingeniería</span>
              <span>{credits.engineers.map((p) => p.name).join(', ') || 'No publicado'}</span>
            </div>
            <div className="ut-row">
              <span style={{ color: 'var(--ut-stone)' }}>Intérpretes / Sello</span>
              <span>
                {[credits.performers.map((p) => p.name).join(', '), credits.label].filter(Boolean).join(' · ') || 'No publicado'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
