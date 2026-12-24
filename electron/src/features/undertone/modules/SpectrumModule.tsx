import { useEffect, useState } from 'react';
import { SpectrogramCanvas, type SpectrogramMode } from '../SpectrogramCanvas';
import type { UndertoneAnalysis } from '../types';

interface SpectrumModuleProps {
  analysis: UndertoneAnalysis;
  specMode: SpectrogramMode;
  onChangeSpecMode: (mode: SpectrogramMode) => void;
  currentTimeSec: number;
  loopEnabled: boolean;
  loopStartSec: number;
  loopEndSec: number;
  isPlaying: boolean;
  getMasterFrequencyData: () => number[];
  onSeek: (sec: number) => void;
}

const BAND_DEFAULT_BARS = 24;

export function SpectrumModule({
  analysis,
  specMode,
  onChangeSpecMode,
  currentTimeSec,
  loopEnabled,
  loopStartSec,
  loopEndSec,
  isPlaying,
  getMasterFrequencyData,
  onSeek,
}: SpectrumModuleProps) {
  const { production, structure, momentFeatures } = analysis;
  const [fftBars, setFftBars] = useState<number[]>(() => new Array(BAND_DEFAULT_BARS).fill(14));
  const [segAId, setSegAId] = useState<string>(() => structure[0]?.id || '');
  const [segBId, setSegBId] = useState<string>(() => structure[Math.min(2, Math.max(0, structure.length - 1))]?.id || '');

  useEffect(() => {
    setSegAId(structure[0]?.id || '');
    setSegBId(structure[Math.min(2, Math.max(0, structure.length - 1))]?.id || '');
  }, [analysis.trackKey, structure]);

  useEffect(() => {
    if (!isPlaying) {
      // Static balanced fallback derived from measured bands when paused
      const seeded = Array.from({ length: BAND_DEFAULT_BARS }, (_, i) => {
        const bandIdx = Math.min(
          Math.max(0, production.frequencyBands.length - 1),
          Math.floor((i / BAND_DEFAULT_BARS) * production.frequencyBands.length),
        );
        return Math.max(8, Math.round((production.frequencyBands[bandIdx]?.energyPct ?? 30) * 0.72));
      });
      setFftBars(seeded);
      return;
    }

    let rafId = 0;
    const tick = () => {
      const data = getMasterFrequencyData();
      if (data.length > 0) {
        setFftBars(data.slice(0, BAND_DEFAULT_BARS).map((v) => Math.max(6, Math.min(100, v))));
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, getMasterFrequencyData, production.frequencyBands]);

  const segA = structure.find((s) => s.id === segAId) || structure[0];
  const segB = structure.find((s) => s.id === segBId) || structure[structure.length - 1] || structure[0];

  const getSegmentRmsAverage = (startSec: number, endSec: number): number | null => {
    if (!momentFeatures || momentFeatures.rmsCurve.length === 0) return null;
    const dur = Math.max(1, analysis.audio.durationSec);
    const f0 = Math.max(0, Math.floor((startSec / dur) * momentFeatures.rmsCurve.length));
    const f1 = Math.min(momentFeatures.rmsCurve.length, Math.max(f0 + 1, Math.ceil((endSec / dur) * momentFeatures.rmsCurve.length)));
    let sum = 0;
    for (let f = f0; f < f1; f++) sum += momentFeatures.rmsCurve[f] ?? 0;
    return Math.round((sum / Math.max(1, f1 - f0)) * 100);
  };

  const rmsA = segA ? getSegmentRmsAverage(segA.startSec, segA.endSec) : null;
  const rmsB = segB ? getSegmentRmsAverage(segB.startSec, segB.endSec) : null;

  return (
    <div className="ut-module-pane">
      {/* 1. Spectrogram / Chromagram / Transients Canvas */}
      <div className="ut-surface">
        <div className="ut-surface-header">
          <div>
            <div className="ut-section-label">05 / Spectrum — Espectrograma & Forensics</div>
            <h2 className="ut-serif" style={{ margin: '4px 0 0', fontSize: 22, fontWeight: 400 }}>
              Analizador Espectral, Loudness & Imagen Estéreo
            </h2>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {(
              [
                { id: 'spectrogram', label: 'Espectrograma' },
                { id: 'chromagram', label: 'Cromagrama 12-Tonos' },
                { id: 'transients', label: 'Transitorios' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                className={`ut-btn ${specMode === m.id ? 'is-active' : ''}`}
                onClick={() => onChangeSpecMode(m.id)}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <div className="undertone-canvas-wrap">
          <SpectrogramCanvas
            data={analysis.spectrogram}
            mode={specMode}
            durationSec={analysis.audio.durationSec}
            currentTimeSec={currentTimeSec}
            loopEnabled={loopEnabled}
            loopStartSec={loopStartSec}
            loopEndSec={loopEndSec}
            onSeek={onSeek}
          />
        </div>

        {/* Live FFT Bar Meter */}
        <div style={{ marginTop: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--ut-stone)', marginBottom: 6 }}>
            <span>Analizador FFT en vivo ({isPlaying ? 'Señal activa' : 'Perfil base en pausa'})</span>
            <span className="ut-mono">20 Hz — 20 kHz</span>
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-end',
              gap: 3,
              height: 46,
              background: 'var(--ut-obsidian)',
              border: '1px solid var(--ut-slate)',
              borderRadius: 6,
              padding: '6px 8px',
            }}
          >
            {fftBars.map((val, idx) => (
              <div
                key={idx}
                style={{
                  flex: 1,
                  height: `${Math.max(8, Math.min(100, val))}%`,
                  background: val > 78 ? 'var(--ut-ochre)' : 'var(--ut-paper)',
                  borderRadius: 2,
                  transition: 'height 70ms linear',
                }}
              />
            ))}
          </div>
        </div>
      </div>

      {/* 2. Frequency Bands & Forensics Metrics */}
      <div className="ut-two-col">
        <div className="ut-surface">
          <div className="ut-surface-header">
            <div className="ut-section-label">Energía por Bandas de Frecuencia</div>
            <span className="ut-tag measured">Medido</span>
          </div>
          <div className="ut-list">
            {production.frequencyBands.map((band) => (
              <div key={band.label} className="ut-row">
                <div style={{ minWidth: 138 }}>
                  <div style={{ fontWeight: 600 }}>{band.label}</div>
                  <div className="ut-mono" style={{ fontSize: 11, color: 'var(--ut-stone)' }}>
                    {band.rangeHz}
                  </div>
                </div>
                <div className="ut-bar-track">
                  <div className="ut-bar-fill" style={{ width: `${band.energyPct}%` }} />
                </div>
                <span className="ut-mono" style={{ minWidth: 38, textAlign: 'right' }}>
                  {band.energyPct}%
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="ut-surface">
          <div className="ut-surface-header">
            <div className="ut-section-label">Forensics de Master & Estéreo</div>
            <span className="ut-tag measured">Medido</span>
          </div>
          <div className="ut-list">
            <div className="ut-row">
              <span style={{ color: 'var(--ut-stone)' }}>LUFS Integrado / True Peak</span>
              <strong className="ut-mono">
                {production.lufsIntegrated ?? production.rmsDb} LUFS · {production.truePeakDbtp ?? production.peakDb} dBTP
              </strong>
            </div>
            <div className="ut-row">
              <span style={{ color: 'var(--ut-stone)' }}>RMS / Pico digital</span>
              <span className="ut-mono">
                {production.rmsDb} dBFS · {production.peakDb} dBFS
              </span>
            </div>
            <div className="ut-row">
              <span style={{ color: 'var(--ut-stone)' }}>Dinámica (Crest / DR)</span>
              <strong className="ut-mono">
                {production.crestFactorDb} dB · DR{production.dynamicRangeDr ?? Math.round(production.dynamicRangeDb)}
              </strong>
            </div>
            <div className="ut-row">
              <span style={{ color: 'var(--ut-stone)' }}>Correlación de fase (L/R)</span>
              <strong className="ut-mono">{production.stereoCorrelation ?? '0.82'}</strong>
            </div>
            <div className="ut-row">
              <span style={{ color: 'var(--ut-stone)' }}>Mid vs Side / Amplitud</span>
              <span className="ut-mono">
                Mid {production.midRmsDb ?? production.rmsDb} dB · Side {production.sideRmsDb ?? -22} dB ({production.stereoWidthPct}%)
              </span>
            </div>
            <div className="ut-row">
              <span style={{ color: 'var(--ut-stone)' }}>Centroide espectral / Brillo</span>
              <span className="ut-mono">
                {production.spectralCentroidHz} Hz · {production.brightnessPct}%
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Segment A vs Segment B Comparator */}
      {segA && segB && (
        <div className="ut-surface">
          <div className="ut-surface-header">
            <div className="ut-section-label">Comparador Segmento A vs Segmento B</div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <select className="ut-select" value={segA.id} onChange={(e) => setSegAId(e.target.value)} aria-label="Segmento A">
                {structure.map((s) => (
                  <option key={s.id} value={s.id}>
                    A: {s.label} ({Math.round(s.startSec)}s–{Math.round(s.endSec)}s)
                  </option>
                ))}
              </select>
              <span style={{ color: 'var(--ut-stone)', fontSize: 12 }}>vs</span>
              <select className="ut-select" value={segB.id} onChange={(e) => setSegBId(e.target.value)} aria-label="Segmento B">
                {structure.map((s) => (
                  <option key={s.id} value={s.id}>
                    B: {s.label} ({Math.round(s.startSec)}s–{Math.round(s.endSec)}s)
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="ut-list">
            <div className="ut-row">
              <span style={{ color: 'var(--ut-stone)' }}>Diferencia de energía estimada</span>
              <strong className="ut-mono">
                {segA.label} ({segA.energyPct}%) vs {segB.label} ({segB.energyPct}%) →{' '}
                {segB.energyPct - segA.energyPct >= 0 ? '+' : ''}
                {segB.energyPct - segA.energyPct}%
              </strong>
            </div>
            <div className="ut-row">
              <span style={{ color: 'var(--ut-stone)' }}>Densidad armónica</span>
              <span className="ut-mono">
                {segA.harmonyDensityPct}% vs {segB.harmonyDensityPct}% (
                {segB.harmonyDensityPct - segA.harmonyDensityPct >= 0 ? '+' : ''}
                {segB.harmonyDensityPct - segA.harmonyDensityPct}%)
              </span>
            </div>
            {rmsA !== null && rmsB !== null && (
              <div className="ut-row">
                <span style={{ color: 'var(--ut-stone)' }}>RMS relativo por curva temporal</span>
                <span className="ut-mono">
                  A: {rmsA}% vs B: {rmsB}% ({rmsB - rmsA >= 0 ? '+' : ''}
                  {rmsB - rmsA}%)
                </span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
