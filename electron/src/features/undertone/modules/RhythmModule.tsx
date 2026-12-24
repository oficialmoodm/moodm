import { useRef, useState } from 'react';
import type { UndertoneAnalysis, UndertonePracticeConfig } from '../types';

interface RhythmModuleProps {
  analysis: UndertoneAnalysis;
  currentTimeSec: number;
  effBpm: number;
  effMeter: string;
  playbackSpeed: number;
  metronomeEnabled: boolean;
  countInBars: number;
  practicePresets: UndertonePracticeConfig[];
  onToggleMetronome: () => void;
  onSetCountInBars: (bars: number) => void;
  onPlayClick: (downbeat: boolean) => void;
  onJumpToTime: (sec: number) => void;
  onSaveBpmMeterCorrection: (bpm: number, meter: string) => void;
  onSavePracticePreset: (name: string) => void;
  onApplyPracticePreset: (preset: UndertonePracticeConfig) => void;
  onDeletePracticePreset: (id: string) => void;
}

export function RhythmModule({
  analysis,
  currentTimeSec,
  effBpm,
  effMeter,
  playbackSpeed,
  metronomeEnabled,
  countInBars,
  practicePresets,
  onToggleMetronome,
  onSetCountInBars,
  onPlayClick,
  onJumpToTime,
  onSaveBpmMeterCorrection,
  onSavePracticePreset,
  onApplyPracticePreset,
  onDeletePracticePreset,
}: RhythmModuleProps) {
  const [tapTimes, setTapTimes] = useState<number[]>([]);
  const [presetName, setPresetName] = useState('');
  const lastTapRef = useRef<number>(0);

  const beats = analysis.rhythm.beatsGrid || [];
  const halfBpm = analysis.rhythm.halfTimeBpm ?? Math.round((effBpm / 2) * 10) / 10;
  const doubleBpm = analysis.rhythm.doubleTimeBpm ?? Math.round(effBpm * 2 * 10) / 10;

  const handleTapTempo = () => {
    const now = performance.now();
    if (now - lastTapRef.current > 2400) {
      setTapTimes([now]);
      lastTapRef.current = now;
      return;
    }
    const next = [...tapTimes, now].slice(-6);
    setTapTimes(next);
    lastTapRef.current = now;
    if (next.length >= 2) {
      let total = 0;
      for (let i = 1; i < next.length; i++) total += next[i] - next[i - 1];
      const avgMs = total / (next.length - 1);
      const tapped = Math.round((60000 / Math.max(200, avgMs)) * 10) / 10;
      if (tapped >= 35 && tapped <= 250) {
        onSaveBpmMeterCorrection(tapped, effMeter);
      }
    }
    onPlayClick(next.length % 4 === 1);
  };

  return (
    <div className="ut-module-pane">
      {/* 1. Beat Grid & Tempo Comparator */}
      <div className="ut-surface">
        <div className="ut-surface-header">
          <div>
            <div className="ut-section-label">03 / Rhythm — Laboratorio Rítmico</div>
            <h2 className="ut-serif" style={{ margin: '4px 0 0', fontSize: 22, fontWeight: 400 }}>
              {effBpm} BPM · Compás {effMeter}
            </h2>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
            <button type="button" className="ut-btn" onClick={handleTapTempo}>
              Tap Tempo
            </button>
            <button
              type="button"
              className={`ut-btn ${metronomeEnabled ? 'is-active' : ''}`}
              onClick={onToggleMetronome}
            >
              {metronomeEnabled ? 'Metrónomo: Activo' : 'Metrónomo: Off'}
            </button>
            <button
              type="button"
              className="ut-btn"
              onClick={() => onSetCountInBars(countInBars > 0 ? 0 : 1)}
            >
              Conteo previo: {countInBars > 0 ? '1 compás' : 'Off'}
            </button>
          </div>
        </div>

        {/* Half-time / Normal / Double-time comparator */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
          {[
            { label: 'Half-time', value: halfBpm },
            { label: 'Tempo base actual', value: effBpm },
            { label: 'Double-time', value: doubleBpm },
          ].map((mode) => (
            <button
              key={mode.label}
              type="button"
              className={`ut-btn ${Math.abs(mode.value - effBpm) < 0.5 ? 'is-active' : ''}`}
              onClick={() => onSaveBpmMeterCorrection(mode.value, effMeter)}
            >
              <span>{mode.label}:</span>
              <span className="ut-mono">{mode.value} BPM</span>
            </button>
          ))}
          <select
            aria-label="Corregir compás"
            className="ut-select"
            value={effMeter}
            onChange={(e) => onSaveBpmMeterCorrection(effBpm, e.target.value)}
          >
            {['4/4', '3/4', '6/8', '2/4', '5/4'].map((m) => (
              <option key={m} value={m}>
                Compás {m}
              </option>
            ))}
          </select>
        </div>

        {/* Interactive Beat Grid */}
        <div className="ut-section-label" style={{ marginBottom: 8 }}>
          Rejilla de pulsos y downbeats (clic para saltar al pulso exacto)
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(38px, 1fr))',
            gap: 4,
            background: 'var(--ut-obsidian)',
            border: '1px solid var(--ut-slate)',
            borderRadius: 8,
            padding: 10,
          }}
        >
          {(beats.length ? beats.slice(0, 48) : analysis.rhythm.beatTimesSec.slice(0, 48).map((t, idx) => ({
            timeSec: t,
            measure: Math.floor(idx / 4) + 1,
            beatInMeasure: (idx % 4) + 1,
            isDownbeat: idx % 4 === 0,
            strength: idx % 4 === 0 ? 1 : 0.6,
          }))).map((b, idx) => {
            const isNear = Math.abs(currentTimeSec - b.timeSec) < 0.35;
            return (
              <button
                key={`beat-${idx}`}
                type="button"
                onClick={() => onJumpToTime(b.timeSec)}
                title={`Compás ${b.measure} · Pulso ${b.beatInMeasure} (${b.timeSec.toFixed(2)}s)`}
                style={{
                  padding: '6px 4px',
                  borderRadius: 5,
                  border: `1px solid ${isNear ? 'var(--ut-paper)' : b.isDownbeat ? 'var(--ut-stone)' : 'var(--ut-slate)'}`,
                  background: isNear ? 'var(--ut-paper)' : b.isDownbeat ? '#282725' : 'var(--ut-graphite-deep)',
                  color: isNear ? 'var(--ut-obsidian)' : b.isDownbeat ? 'var(--ut-paper)' : 'var(--ut-stone)',
                  fontSize: 10.5,
                  fontFamily: 'monospace',
                  cursor: 'pointer',
                }}
              >
                {b.isDownbeat ? `M${b.measure}` : `.${b.beatInMeasure}`}
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Practice Mode & Saved Exercises */}
      <div className="ut-surface">
        <div className="ut-surface-header">
          <div>
            <div className="ut-section-label">Modo Práctica y Ejercicios Guardados</div>
            <span style={{ fontSize: 12, color: 'var(--ut-stone)' }}>
              Tempo efectivo con velocidad actual ({playbackSpeed.toFixed(2)}x):{' '}
              <strong className="ut-mono" style={{ color: 'var(--ut-paper)' }}>
                {Math.round(effBpm * playbackSpeed)} BPM
              </strong>
            </span>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <input
              type="text"
              placeholder="Nombre del ejercicio (ej. Coro lento)"
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              className="ut-input"
              style={{ width: 210 }}
            />
            <button
              type="button"
              className="ut-btn is-active"
              onClick={() => {
                onSavePracticePreset(presetName.trim() || `Ejercicio ${Math.round(effBpm * playbackSpeed)} BPM`);
                setPresetName('');
              }}
            >
              Guardar ejercicio
            </button>
          </div>
        </div>

        <div className="ut-list">
          {practicePresets.length === 0 ? (
            <div className="ut-row" style={{ color: 'var(--ut-stone)' }}>
              Aún no hay ejercicios guardados para esta pista. Configura Loop Lab + Velocidad + Transposición arriba y pulsa &quot;Guardar ejercicio&quot;.
            </div>
          ) : (
            practicePresets.map((p, idx) => (
              <div key={p.id || idx} className="ut-row">
                <div>
                  <strong style={{ fontSize: 12.5 }}>{p.name}</strong>
                  <div className="ut-mono" style={{ fontSize: 11, color: 'var(--ut-stone)' }}>
                    {p.speed.toFixed(2)}x · {p.transposeSt >= 0 ? `+${p.transposeSt}` : p.transposeSt} st · Loop {p.loopStartSec.toFixed(1)}–{p.loopEndSec.toFixed(1)}s
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button type="button" className="ut-btn" onClick={() => onApplyPracticePreset(p)}>
                    Cargar
                  </button>
                  {p.id && (
                    <button type="button" className="ut-btn" onClick={() => onDeletePracticePreset(p.id!)}>
                      Eliminar
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
