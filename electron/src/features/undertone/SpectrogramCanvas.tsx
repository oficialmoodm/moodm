import { useEffect, useRef } from 'react';
import { NOTE_NAMES } from './musicTheory';
import type { UndertoneSpectrogramData } from './types';

export type SpectrogramMode = 'spectrogram' | 'chromagram' | 'transients';

interface SpectrogramCanvasProps {
  data: UndertoneSpectrogramData;
  mode: SpectrogramMode;
  durationSec: number;
  currentTimeSec: number;
  loopStartSec?: number;
  loopEndSec?: number;
  loopEnabled?: boolean;
  onSeek: (sec: number) => void;
}

function heatColor(v: number): string {
  const t = Math.max(0, Math.min(1, v));
  if (t < 0.32) {
    const k = t / 0.32;
    return `rgb(${Math.round(18 + k * 24)}, ${Math.round(18 + k * 24)}, ${Math.round(18 + k * 22)})`;
  }
  if (t < 0.68) {
    const k = (t - 0.32) / 0.36;
    return `rgb(${Math.round(42 + k * 102)}, ${Math.round(42 + k * 98)}, ${Math.round(40 + k * 90)})`;
  }
  const k = (t - 0.68) / 0.32;
  return `rgb(${Math.round(144 + k * 96)}, ${Math.round(140 + k * 97)}, ${Math.round(130 + k * 100)})`;
}

export function SpectrogramCanvas({
  data,
  mode,
  durationSec,
  currentTimeSec,
  loopStartSec = 0,
  loopEndSec = 0,
  loopEnabled = false,
  onSeek,
}: SpectrogramCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = (canvas.width = canvas.clientWidth || 720);
    const height = (canvas.height = canvas.clientHeight || 220);
    ctx.fillStyle = '#101010';
    ctx.fillRect(0, 0, width, height);

    const padLeft = 42;
    const plotW = Math.max(40, width - padLeft - 10);
    const plotH = Math.max(40, height - 18);

    if (mode === 'spectrogram') {
      const cols = Math.max(1, data.timeFrames);
      const rows = Math.max(1, data.freqBins);
      const cw = plotW / cols;
      const rh = plotH / rows;
      for (let f = 0; f < cols; f++) {
        for (let b = 0; b < rows; b++) {
          const val = data.magnitudes[f * rows + b] ?? 0;
          ctx.fillStyle = heatColor(val);
          const x = padLeft + f * cw;
          const y = 6 + (rows - 1 - b) * rh;
          ctx.fillRect(x, y, Math.ceil(cw), Math.ceil(rh));
        }
      }
      ctx.fillStyle = '#A9A59B';
      ctx.font = '10px monospace';
      for (let b = 0; b < rows; b += 3) {
        const y = 6 + (rows - 1 - b) * rh + rh * 0.7;
        ctx.fillText(data.freqLabels[b] || '', 4, y);
      }
    } else if (mode === 'chromagram') {
      const cols = Math.max(1, data.chromagram.length);
      const cw = plotW / cols;
      const rh = plotH / 12;
      for (let f = 0; f < cols; f++) {
        const vec = data.chromagram[f];
        for (let pc = 0; pc < 12; pc++) {
          ctx.fillStyle = heatColor(vec?.[pc] ?? 0);
          ctx.fillRect(padLeft + f * cw, 6 + (11 - pc) * rh, Math.ceil(cw), Math.ceil(rh - 1));
        }
      }
      ctx.fillStyle = '#F0EDE6';
      ctx.font = '10px monospace';
      for (let pc = 0; pc < 12; pc++) {
        ctx.fillText(NOTE_NAMES[pc], 10, 6 + (11 - pc) * rh + rh * 0.7);
      }
    } else {
      const count = Math.max(1, data.transientEnvelope.length);
      const bw = plotW / count;
      for (let i = 0; i < count; i++) {
        const amp = Math.max(0.04, data.transientEnvelope[i] || 0);
        const barH = amp * (plotH - 12);
        const x = padLeft + i * bw;
        const y = 6 + (plotH - barH) / 2;
        ctx.fillStyle = amp > 0.72 ? '#D4B483' : '#A9A59B';
        ctx.fillRect(x + 1, y, Math.max(2, bw - 2), barH);
      }
      ctx.fillStyle = '#A9A59B';
      ctx.font = '10px monospace';
      ctx.fillText('Trans', 4, height / 2);
    }

    if (loopEnabled && durationSec > 0 && loopEndSec > loopStartSec) {
      const x0 = padLeft + Math.max(0, Math.min(1, loopStartSec / durationSec)) * plotW;
      const x1 = padLeft + Math.max(0, Math.min(1, loopEndSec / durationSec)) * plotW;
      ctx.strokeStyle = '#D4B483';
      ctx.lineWidth = 1;
      ctx.strokeRect(x0, 4, Math.max(2, x1 - x0), height - 10);
    }

    if (durationSec > 0) {
      const ratio = Math.max(0, Math.min(1, currentTimeSec / durationSec));
      const px = padLeft + ratio * plotW;
      ctx.strokeStyle = '#F0EDE6';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px, 4);
      ctx.lineTo(px, height - 6);
      ctx.stroke();
    }
  }, [data, mode, durationSec, currentTimeSec, loopEnabled, loopStartSec, loopEndSec]);

  return (
    <div className="undertone-canvas-wrap">
      <canvas
        ref={canvasRef}
        className="undertone-canvas"
        aria-label={`Visualización acústica: ${mode}`}
        onClick={(e) => {
          if (durationSec <= 0) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const padLeft = 42;
          const rel = Math.max(0, Math.min(1, (e.clientX - rect.left - padLeft) / Math.max(1, rect.width - padLeft - 10)));
          onSeek(rel * durationSec);
        }}
      />
    </div>
  );
}
