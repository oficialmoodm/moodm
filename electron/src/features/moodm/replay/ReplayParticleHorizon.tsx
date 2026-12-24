import { memo, useEffect, useRef } from 'react';

interface ReplayParticleHorizonProps {
  colors: string[];
  energy?: number;
  burstTick?: number;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [214, 191, 162];
  const n = parseInt(clean, 16);
  if (Number.isNaN(n)) return [214, 191, 162];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function boostSaturation([r, g, b]: [number, number, number]): [number, number, number] {
  const avg = (r + g + b) / 3;
  const k = 1.45;
  return [
    Math.max(0, Math.min(255, Math.round(avg + (r - avg) * k))),
    Math.max(0, Math.min(255, Math.round(avg + (g - avg) * k))),
    Math.max(0, Math.min(255, Math.round(avg + (b - avg) * k))),
  ];
}

interface BurstPixel {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
}

/**
 * Moodm × Hydra Sweeping Dot-Matrix Light-Ribbon Canvas:
 * Pure obsidian (#030406) stage with perspective-flared luminous dot-matrix
 * streams driven by Moodm's dynamic album-cover palette + square pixel bursts.
 */
export const ReplayParticleHorizon = memo(function ReplayParticleHorizon({
  colors,
  energy = 0.16,
  burstTick = 0,
}: ReplayParticleHorizonProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const energyRef = useRef(energy);
  const colorsRef = useRef(colors);
  const burstsRef = useRef<BurstPixel[]>([]);

  energyRef.current = energy;
  colorsRef.current = colors;

  useEffect(() => {
    if (!burstTick) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const w = canvas.width || 960;
    const h = canvas.height || 540;
    const cx = w * 0.5;
    const cy = h * 0.48;
    const pal = colorsRef.current.length ? colorsRef.current : ['#ffffff', '#e879f9', '#60a5fa', '#f43f5e'];
    for (let i = 0; i < 72; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 110 + Math.random() * 320;
      burstsRef.current.push({
        x: cx + (Math.random() - 0.5) * 48,
        y: cy + (Math.random() - 0.5) * 48,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 65,
        size: 2.5 + Math.random() * 4.5,
        life: 0,
        maxLife: 0.72 + Math.random() * 0.55,
        color: i % 4 === 0 ? '#ffffff' : pal[i % pal.length],
      });
    }
  }, [burstTick]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let t = 0;
    let lastDraw = 0;
    let lastNow = performance.now();

    const draw = (now: number) => {
      if (document.visibilityState !== 'visible') {
        lastNow = now;
        raf = requestAnimationFrame(draw);
        return;
      }
      if (now - lastDraw < 32) {
        raf = requestAnimationFrame(draw);
        return;
      }
      lastDraw = now;
      const dt = Math.min(0.08, (now - lastNow) / 1000);
      lastNow = now;

      const dpr = Math.min(1.25, window.devicePixelRatio || 1);
      const w = Math.max(320, Math.floor(canvas.clientWidth * dpr * 0.75));
      const h = Math.max(220, Math.floor(canvas.clientHeight * dpr * 0.75));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }

      const pulse = energyRef.current;
      t += dt * (0.48 + pulse * 0.85);

      const rawPal =
        colorsRef.current.length >= 3
          ? colorsRef.current
          : ['#f43f5e', '#a855f7', '#3b82f6', '#d6bfa2'];
      const rgbs = rawPal.slice(0, 4).map((hex) => boostSaturation(hexToRgb(hex)));

      // Pure pitch-black obsidian canvas
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#030406';
      ctx.fillRect(0, 0, w, h);

      // Perspective-flared dot-matrix luminous ribbons (Hydra signature wave in Moodm palette)
      const cols = 86;
      const rows = 30;
      const cellX = w / cols;
      const midY = h * 0.52;

      for (let c = 0; c < cols; c++) {
        const u = (c / (cols - 1)) * 2 - 1; // -1..1 left to right
        // Perspective flare: narrower waist near center, sweeping wider at left & right edges
        const flare = 0.44 + 0.56 * (u * u);
        const bandH = h * (0.58 * flare);
        const x = (c + 0.5) * cellX;

        // 3 sweeping luminous stream centers across this column
        const s1 = Math.sin(u * 2.1 + t * 0.85) * 0.34;
        const s2 = Math.cos(u * 1.65 - t * 0.62 + 1.1) * 0.48;
        const s3 = Math.sin(u * 3.1 - t * 1.05 + 2.4) * 0.24;

        for (let r = 0; r < rows; r++) {
          const v = (r / (rows - 1)) * 2 - 1; // -1..1 top to bottom of band
          const d1 = Math.abs(v - s1);
          const d2 = Math.abs(v - s2);
          const d3 = Math.abs(v - s3);

          const g1 = Math.exp(-d1 * d1 * 28);
          const g2 = Math.exp(-d2 * d2 * 20);
          const g3 = Math.exp(-d3 * d3 * 36);
          const intensity = Math.min(1, g1 * 0.9 + g2 * 0.8 + g3 * 0.65);

          // Skip near-dark dots for crisp contrast and high performance
          if (intensity < 0.045) continue;

          // Subtle vertical ripple
          const ripple = Math.sin(c * 0.14 + r * 0.25 - t * 1.5) * (2.2 + pulse * 4);
          const y = midY + v * (bandH * 0.5) + ripple;

          // Dominant ribbon selects Moodm palette color; white-hot crest at peak intensity
          const colA = rgbs[0];
          const colB = rgbs[1] || rgbs[0];
          const colC = rgbs[2] || rgbs[0];
          const wSum = g1 + g2 + g3 + 0.0001;
          let rr = (colA[0] * g1 + colB[0] * g2 + colC[0] * g3) / wSum;
          let gg = (colA[1] * g1 + colB[1] * g2 + colC[1] * g3) / wSum;
          let bb = (colA[2] * g1 + colB[2] * g2 + colC[2] * g3) / wSum;

          if (intensity > 0.68) {
            const hot = (intensity - 0.68) / 0.32;
            rr = rr + (255 - rr) * hot * 0.85;
            gg = gg + (255 - gg) * hot * 0.85;
            bb = bb + (255 - bb) * hot * 0.85;
          }

          const edgeFade = 0.32 + 0.68 * Math.min(1, Math.abs(u) * 1.1 + 0.25);
          const alpha = Math.min(0.95, intensity * edgeFade * (0.72 + pulse * 0.45));
          const dotSize = intensity > 0.6 ? 2.2 : 1.55;

          ctx.fillStyle = `rgba(${Math.round(rr)},${Math.round(gg)},${Math.round(bb)},${alpha.toFixed(3)})`;
          ctx.fillRect(x - dotSize * 0.5, y - dotSize * 0.5, dotSize, dotSize);
        }
      }

      // Subtle center readability vignette so typography stays razor-sharp
      const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.08, w * 0.5, h * 0.5, w * 0.56);
      vig.addColorStop(0, 'rgba(3, 4, 6, 0.56)');
      vig.addColorStop(0.65, 'rgba(3, 4, 6, 0.22)');
      vig.addColorStop(1, 'rgba(3, 4, 6, 0.08)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);

      // Pixel confetti bursts
      const bursts = burstsRef.current;
      for (let i = bursts.length - 1; i >= 0; i--) {
        const b = bursts[i];
        b.life += dt;
        if (b.life >= b.maxLife) {
          bursts.splice(i, 1);
          continue;
        }
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.vy += 320 * dt;
        const a = Math.max(0, 1 - b.life / b.maxLife);
        ctx.globalAlpha = a;
        ctx.fillStyle = b.color;
        ctx.fillRect(b.x, b.y, b.size, b.size);
      }
      ctx.globalAlpha = 1;

      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  return <canvas ref={canvasRef} className="mr-horizon-canvas" aria-hidden="true" />;
});
