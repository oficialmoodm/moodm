import { memo, useEffect, useState } from 'react';
import { sharedLyricsClock } from '../engine/lyricsClock';
import { LYRICS_LINE_SWITCH_LEAD_MS, LYRICS_WORD_LEAD_MS } from '../lyricsService';

interface DebugMetrics {
  source: 'audio' | 'smtc';
  playing: boolean;
  confidence: string;
  positionSec: number;
  driftMs: number;
  jitterMs: number;
  rate: number;
  autoLatencyMs: number;
  manualLatencyMs: number;
  transportLatencyMs: number;
  effectiveDelayMs: number;
  resyncCount: number;
  fps: number;
  longTaskCount: number;
  maxLongTaskMs: number;
}

/**
 * Optional real-time Lyrics Sync Telemetry HUD (zero overhead when disabled).
 * Shows sharedLyricsClock drift, jitter, auto/manual/transport latency,
 * FPS, and PerformanceObserver 'longtask' spikes (> 50 ms) over a 10 s window.
 */
export const LyricsSyncDebugOverlay = memo(function LyricsSyncDebugOverlay({
  enabled,
  onClose,
}: {
  enabled: boolean;
  onClose?: () => void;
}) {
  const [metrics, setMetrics] = useState<DebugMetrics | null>(null);

  useEffect(() => {
    if (!enabled) {
      setMetrics(null);
      return;
    }

    const longTasks: Array<{ at: number; dur: number }> = [];
    let observer: PerformanceObserver | null = null;
    try {
      if (typeof PerformanceObserver !== 'undefined') {
        observer = new PerformanceObserver((list) => {
          const now = performance.now();
          for (const entry of list.getEntries()) {
            longTasks.push({ at: now, dur: entry.duration });
          }
        });
        observer.observe({ entryTypes: ['longtask'] });
      }
    } catch {
      observer = null;
    }

    let frames = 0;
    let lastFpsAt = performance.now();
    let currentFps = 60;
    let rafId = 0;
    const countFrame = (now: number) => {
      frames += 1;
      const elapsed = now - lastFpsAt;
      if (elapsed >= 500) {
        currentFps = Math.round((frames * 1000) / elapsed);
        frames = 0;
        lastFpsAt = now;
      }
      rafId = requestAnimationFrame(countFrame);
    };
    rafId = requestAnimationFrame(countFrame);

    const poll = () => {
      const now = performance.now();
      while (longTasks.length > 0 && now - longTasks[0].at > 10000) {
        longTasks.shift();
      }
      let maxLt = 0;
      for (const lt of longTasks) {
        if (lt.dur > maxLt) maxLt = lt.dur;
      }
      const snap = sharedLyricsClock.snapshot(now);
      setMetrics({
        source: sharedLyricsClock.getSource(),
        playing: snap.playing,
        confidence: snap.confidence,
        positionSec: snap.positionMs / 1000,
        driftMs: snap.driftMs,
        jitterMs: snap.jitterMs,
        rate: snap.rate || snap.measuredRate || 1,
        autoLatencyMs: snap.breakdown.autoLatencyMs,
        manualLatencyMs: snap.breakdown.manualLatencyMs,
        transportLatencyMs: snap.breakdown.transportLatencyMs,
        effectiveDelayMs: snap.breakdown.effectiveDelayMs,
        resyncCount: snap.resyncCount,
        fps: currentFps,
        longTaskCount: longTasks.length,
        maxLongTaskMs: Math.round(maxLt),
      });
    };

    poll();
    const timer = window.setInterval(poll, 250);

    return () => {
      window.clearInterval(timer);
      cancelAnimationFrame(rafId);
      try {
        observer?.disconnect();
      } catch {}
    };
  }, [enabled]);

  if (!enabled || !metrics) return null;

  const driftColor =
    Math.abs(metrics.driftMs) <= 25
      ? '#4ade80'
      : Math.abs(metrics.driftMs) <= 60
        ? '#fbbf24'
        : '#f87171';

  return (
    <aside
      aria-label="Diagnóstico de sincronización de letras"
      style={{
        position: 'fixed',
        left: 20,
        bottom: 108,
        zIndex: 80,
        minWidth: 270,
        padding: '10px 12px',
        borderRadius: 6,
        background: 'rgba(6, 8, 12, 0.86)',
        border: '1px solid rgba(255, 255, 255, 0.16)',
        backdropFilter: 'blur(12px)',
        fontFamily: "var(--font-mono-core, 'Geist Mono', monospace)",
        fontSize: 11,
        lineHeight: 1.55,
        color: 'rgba(255, 255, 255, 0.88)',
        pointerEvents: 'auto',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
        <strong style={{ letterSpacing: '0.12em', fontSize: 10, color: '#d6bfa2' }}>
          SYNC HUD · {metrics.source === 'audio' ? 'AUDIO PLL' : 'SMTC KALMAN'}
        </strong>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            style={{
              border: 'none',
              background: 'transparent',
              color: 'rgba(255,255,255,0.6)',
              cursor: 'pointer',
              fontSize: 12,
              padding: '0 4px',
            }}
            title="Cerrar diagnóstico"
          >
            ×
          </button>
        )}
      </div>
      <div>
        POS: <strong>{metrics.positionSec.toFixed(2)}s</strong> · RATE: <strong>{metrics.rate.toFixed(3)}×</strong> ·{' '}
        <span>{metrics.confidence.toUpperCase()}</span>
      </div>
      <div>
        DRIFT: <strong style={{ color: driftColor }}>{metrics.driftMs >= 0 ? `+${metrics.driftMs}` : metrics.driftMs} ms</strong> ·
        JITTER: <strong>{metrics.jitterMs} ms</strong> · RESYNC: <strong>{metrics.resyncCount}</strong>
      </div>
      <div>
        LATENCY: auto <strong>{metrics.autoLatencyMs}</strong> · man <strong>{metrics.manualLatencyMs}</strong> · ipc{' '}
        <strong>{metrics.transportLatencyMs}</strong> ms
      </div>
      <div>
        LEAD: line <strong>{LYRICS_LINE_SWITCH_LEAD_MS}ms</strong> · word <strong>{LYRICS_WORD_LEAD_MS}ms</strong>
      </div>
      <div>
        FPS: <strong>{metrics.fps}</strong> · LONG TASKS (10s):{' '}
        <strong style={{ color: metrics.longTaskCount === 0 ? '#4ade80' : '#fbbf24' }}>
          {metrics.longTaskCount}
        </strong>
        {metrics.maxLongTaskMs > 0 ? ` (max ${metrics.maxLongTaskMs}ms)` : ''}
      </div>
    </aside>
  );
});
