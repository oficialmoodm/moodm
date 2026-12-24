import { memo, useEffect, useRef } from 'react';

interface ReplayAuroraCanvasProps {
  colors: string[];
  energy?: number;
  intensity?: number;
  className?: string;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [250, 45, 72];
  const n = parseInt(clean, 16);
  if (Number.isNaN(n)) return [250, 45, 72];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * Apple Music Replay Liquid-Glass Aurora Canvas:
 * Renders orbiting iridescent light ribbons & soft bokeh particles that
 * breathe in real time with the Replay soundtrack beat energy.
 */
export const ReplayAuroraCanvas = memo(function ReplayAuroraCanvas({
  colors,
  energy = 0.2,
  intensity = 1,
  className = '',
}: ReplayAuroraCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const energyRef = useRef(energy);
  const colorsRef = useRef(colors);
  energyRef.current = energy;
  colorsRef.current = colors;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bokeh = Array.from({ length: 18 }, (_, i) => ({
      x: ((i * 73) % 100) / 100,
      y: ((i * 41) % 100) / 100,
      r: 1.5 + (i % 4) * 1.4,
      speed: 0.012 + (i % 5) * 0.006,
      phase: i * 1.1,
    }));

    let rafId = 0;
    let t = 0;
    let lastDraw = 0;
    let lastNow = performance.now();

    const draw = (now: number) => {
      if (document.visibilityState !== 'visible') {
        lastNow = now;
        rafId = requestAnimationFrame(draw);
        return;
      }
      if (now - lastDraw < 32) {
        rafId = requestAnimationFrame(draw);
        return;
      }
      lastDraw = now;
      const dt = Math.min(0.08, (now - lastNow) / 1000);
      lastNow = now;

      const w = Math.max(120, Math.floor(canvas.clientWidth * 0.5));
      const h = Math.max(120, Math.floor(canvas.clientHeight * 0.5));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }

      const pulse = energyRef.current;
      t += dt * (0.45 + pulse * 0.85);

      const palette = colorsRef.current.length >= 3
        ? colorsRef.current
        : ['#fa2d48', '#a855f7', '#38bdf8', '#fbbf24'];
      const rgbs = palette.slice(0, 4).map(hexToRgb);

      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#07080c';
      ctx.fillRect(0, 0, w, h);

      ctx.globalCompositeOperation = 'screen';

      const orbs = [
        { x: 0.24 + Math.sin(t * 0.72) * 0.16, y: 0.28 + Math.cos(t * 0.58) * 0.14, r: 0.56 + pulse * 0.12, c: rgbs[0], a: 0.52 * intensity },
        { x: 0.78 + Math.cos(t * 0.63) * 0.15, y: 0.34 + Math.sin(t * 0.78) * 0.15, r: 0.52 + pulse * 0.1, c: rgbs[1] || rgbs[0], a: 0.44 * intensity },
        { x: 0.52 + Math.sin(t * 0.48 + 2.1) * 0.2, y: 0.76 + Math.cos(t * 0.52) * 0.12, r: 0.58 + pulse * 0.14, c: rgbs[2] || rgbs[0], a: 0.38 * intensity },
        { x: 0.62 + Math.cos(t * 0.85 + 1.2) * 0.18, y: 0.2 + Math.sin(t * 0.6 + 0.7) * 0.14, r: 0.4 + pulse * 0.1, c: rgbs[3] || rgbs[1] || rgbs[0], a: 0.32 * intensity },
      ];

      const maxDim = Math.max(w, h);
      for (const orb of orbs) {
        const cx = orb.x * w;
        const cy = orb.y * h;
        const rad = orb.r * maxDim;
        const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
        grad.addColorStop(0, `rgba(${orb.c[0]}, ${orb.c[1]}, ${orb.c[2]}, ${orb.a})`);
        grad.addColorStop(0.52, `rgba(${orb.c[0]}, ${orb.c[1]}, ${orb.c[2]}, ${orb.a * 0.35})`);
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      }

      // Soft iridescent bokeh motes drifting upward
      for (const b of bokeh) {
        b.y -= b.speed * dt * (1 + pulse * 1.4);
        if (b.y < -0.05) b.y = 1.05;
        const bx = (b.x + Math.sin(t * 0.8 + b.phase) * 0.025) * w;
        const by = b.y * h;
        const alpha = (0.14 + 0.22 * (0.5 + 0.5 * Math.sin(t * 2 + b.phase))) * (0.7 + pulse * 0.6);
        ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
        ctx.beginPath();
        ctx.arc(bx, by, b.r * (1 + pulse * 0.35), 0, Math.PI * 2);
        ctx.fill();
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [intensity]);

  return (
    <canvas
      ref={canvasRef}
      className={`am-aurora-canvas ${className}`}
      aria-hidden="true"
    />
  );
});
