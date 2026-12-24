import { useState } from 'react';
import type {
  UndertoneAnalysis,
  UndertoneExplanationTopic,
  UndertoneMixSnapshot,
  UndertoneStemId,
} from '../types';
import type { StemsControlMap } from '../studioAudioEngine';

interface StudioModuleProps {
  analysis: UndertoneAnalysis;
  stemsState: StemsControlMap;
  stemLevels: Record<UndertoneStemId, number>;
  abOriginalMix: boolean;
  hasRealAudio: boolean;
  snapshots: UndertoneMixSnapshot[];
  onToggleMute: (id: UndertoneStemId) => void;
  onToggleSolo: (id: UndertoneStemId) => void;
  onGainChange: (id: UndertoneStemId, gain: number) => void;
  onPanChange: (id: UndertoneStemId, pan: number) => void;
  onResetMixer: () => void;
  onToggleAbOriginal: () => void;
  onSaveSnapshot: (name: string) => void;
  onLoadSnapshot: (snap: UndertoneMixSnapshot) => void;
  onDeleteSnapshot: (id: string) => void;
  onInspect: (topic: UndertoneExplanationTopic) => void;
}

export function StudioModule({
  analysis,
  stemsState,
  stemLevels,
  abOriginalMix,
  hasRealAudio,
  snapshots,
  onToggleMute,
  onToggleSolo,
  onGainChange,
  onPanChange,
  onResetMixer,
  onToggleAbOriginal,
  onSaveSnapshot,
  onLoadSnapshot,
  onDeleteSnapshot,
  onInspect,
}: StudioModuleProps) {
  const [snapName, setSnapName] = useState('');

  return (
    <div className="ut-module-pane">
      <div className="ut-surface">
        <div className="ut-surface-header">
          <div>
            <div className="ut-section-label">04 / Studio — Mezclador de Pistas Aisladas</div>
            <h2 className="ut-serif" style={{ margin: '4px 0 0', fontSize: 22, fontWeight: 400 }}>
              4 Buses WebAudio (Mid/Side + Bandas)
            </h2>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button
              type="button"
              className={`ut-btn ${abOriginalMix ? 'is-ochre' : ''}`}
              onClick={onToggleAbOriginal}
            >
              {abOriginalMix ? 'Comparador A/B: Mezcla Original' : 'Comparador A/B: Stems Aislados'}
            </button>
            <button type="button" className="ut-btn" onClick={onResetMixer}>
              Restablecer mezcla
            </button>
          </div>
        </div>

        <div className="ut-stem-grid">
          {analysis.stems.map((stem) => {
            const ctrl = stemsState[stem.id];
            const pan = typeof ctrl.pan === 'number' ? ctrl.pan : 0;
            const vu = stemLevels[stem.id] || (hasRealAudio ? 0 : Math.round(stem.energyPct * 0.45));
            const panLabel = pan === 0 ? 'C' : pan < 0 ? `${Math.round(Math.abs(pan) * 100)}L` : `${Math.round(pan * 100)}R`;

            return (
              <div key={stem.id} className="ut-stem-channel">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => onInspect({ kind: 'stem', stem })}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: 'var(--ut-paper)',
                      cursor: 'pointer',
                      textAlign: 'left',
                      padding: 0,
                      fontWeight: 700,
                      fontSize: 13.5,
                    }}
                  >
                    {stem.label}
                  </button>
                  <div style={{ display: 'flex', gap: 5 }}>
                    <button
                      type="button"
                      className={`ut-stem-btn ${ctrl.muted ? 'active-mute' : ''}`}
                      onClick={() => onToggleMute(stem.id)}
                      aria-label={`Silenciar ${stem.label}`}
                      aria-pressed={ctrl.muted}
                    >
                      M
                    </button>
                    <button
                      type="button"
                      className={`ut-stem-btn ${ctrl.solo ? 'active-solo' : ''}`}
                      onClick={() => onToggleSolo(stem.id)}
                      aria-label={`Aislar ${stem.label}`}
                      aria-pressed={ctrl.solo}
                    >
                      S
                    </button>
                  </div>
                </div>

                <div style={{ fontSize: 11, color: 'var(--ut-stone)', minHeight: 28 }}>{stem.subtitle}</div>

                <div className="ut-vu-track" aria-hidden="true">
                  <div className="ut-vu-fill" style={{ width: `${Math.min(100, Math.round(vu * ctrl.gain))}%` }} />
                </div>

                {/* Volume Fader */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 10.5, color: 'var(--ut-stone)', minWidth: 32 }}>Nivel</span>
                  <input
                    type="range"
                    min={0}
                    max={140}
                    step={5}
                    aria-label={`Nivel de ${stem.label}`}
                    value={Math.round(ctrl.gain * 100)}
                    onChange={(e) => onGainChange(stem.id, Number(e.target.value) / 100)}
                    className="ut-range"
                  />
                  <span className="ut-mono" style={{ fontSize: 11, minWidth: 36, textAlign: 'right' }}>
                    {Math.round(ctrl.gain * 100)}%
                  </span>
                </div>

                {/* Stereo Pan Fader */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 10.5, color: 'var(--ut-stone)', minWidth: 32 }}>Pan</span>
                  <input
                    type="range"
                    min={-100}
                    max={100}
                    step={5}
                    aria-label={`Paneo estéreo de ${stem.label}`}
                    value={Math.round(pan * 100)}
                    onChange={(e) => onPanChange(stem.id, Number(e.target.value) / 100)}
                    className="ut-range"
                  />
                  <span className="ut-mono" style={{ fontSize: 11, minWidth: 36, textAlign: 'right' }}>
                    {panLabel}
                  </span>
                </div>

                <div style={{ fontSize: 10.5, color: 'var(--ut-stone)', borderTop: '1px solid var(--ut-slate)', paddingTop: 6 }}>
                  {stem.dominantRange} · {stem.methodLabel}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Mix Snapshots Persistence */}
      <div className="ut-surface">
        <div className="ut-surface-header">
          <div>
            <div className="ut-section-label">Snapshots de Mezcla</div>
            <span style={{ fontSize: 12, color: 'var(--ut-stone)' }}>
              Guarda distintas configuraciones (ej. Karaoke sin voz, Solo ritmo, Bajo + Voz) localmente.
            </span>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <input
              type="text"
              placeholder="Ej. Sin voz (Karaoke)"
              value={snapName}
              onChange={(e) => setSnapName(e.target.value)}
              className="ut-input"
              style={{ width: 185 }}
            />
            <button
              type="button"
              className="ut-btn is-active"
              onClick={() => {
                onSaveSnapshot(snapName.trim() || `Snapshot ${snapshots.length + 1}`);
                setSnapName('');
              }}
            >
              Guardar snapshot
            </button>
          </div>
        </div>

        <div className="ut-list">
          {snapshots.length === 0 ? (
            <div className="ut-row" style={{ color: 'var(--ut-stone)' }}>
              No hay snapshots guardados para esta pista todavía.
            </div>
          ) : (
            snapshots.map((snap) => (
              <div key={snap.id} className="ut-row">
                <div>
                  <strong>{snap.name}</strong>
                  <div className="ut-mono" style={{ fontSize: 11, color: 'var(--ut-stone)' }}>
                    {snap.abOriginal ? 'Bypass original' : 'Stems aislados'} · Voz {Math.round((snap.stems?.vocals?.gain ?? 1) * 100)}% · Bat {Math.round((snap.stems?.drums?.gain ?? 1) * 100)}%
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button type="button" className="ut-btn" onClick={() => onLoadSnapshot(snap)}>
                    Aplicar
                  </button>
                  <button type="button" className="ut-btn" onClick={() => onDeleteSnapshot(snap.id)}>
                    Eliminar
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
