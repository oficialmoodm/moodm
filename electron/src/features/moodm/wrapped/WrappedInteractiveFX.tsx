import React, { useEffect, useImperativeHandle, useRef, forwardRef } from 'react';

export type WrappedFxStyle = 'stellar' | 'prism' | 'analog' | 'minimal';

export interface WrappedInteractiveFXHandle {
  triggerBurst: (normX?: number, normY?: number) => void;
}

interface Props {
  colors: [string, string, string];
  fxStyle: WrappedFxStyle;
  isPaused: boolean;
  pointerNorm: { x: number; y: number };
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  depth: number;
  colorIdx: number;
  phase: number;
}

interface Ripple {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  color: string;
}

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16) || 180,
      parseInt(clean[1] + clean[1], 16) || 180,
      parseInt(clean[2] + clean[2], 16) || 200,
    ];
  }
  return [
    parseInt(clean.slice(0, 2), 16) || 180,
    parseInt(clean.slice(2, 4), 16) || 180,
    parseInt(clean.slice(4, 6), 16) || 200,
  ];
}

export const WrappedInteractiveFX = forwardRef<WrappedInteractiveFXHandle, Props>(
  function WrappedInteractiveFX({ colors, fxStyle, isPaused, pointerNorm }, ref) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const ripplesRef = useRef<Ripple[]>([]);
    const particlesRef = useRef<Particle[]>([]);
    const pointerRef = useRef(pointerNorm);
    pointerRef.current = pointerNorm;

    const colorsRef = useRef(colors);
    colorsRef.current = colors;

    const styleRef = useRef(fxStyle);
    styleRef.current = fxStyle;

    const pausedRef = useRef(isPaused);
    pausedRef.current = isPaused;

    useImperativeHandle(ref, () => ({
      triggerBurst(normX = 0.5, normY = 0.5) {
        const c = canvasRef.current;
        if (!c) return;
        const x = normX * c.width;
        const y = normY * c.height;
        ripplesRef.current.push({
          x,
          y,
          radius: 8,
          maxRadius: Math.max(c.width, c.height) * 0.72,
          alpha: 0.58,
          color: colorsRef.current[0] || '#ffffff',
        });
        // Add a handful of energetic sparks on burst
        for (let i = 0; i < 12; i++) {
          const ang = (Math.PI * 2 * i) / 12 + Math.random() * 0.3;
          const spd = 1.2 + Math.random() * 2.4;
          particlesRef.current.push({
            x,
            y,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            size: 1.8 + Math.random() * 2.8,
            alpha: 0.85,
            depth: 0.9,
            colorIdx: i % 3,
            phase: Math.random() * Math.PI * 2,
          });
        }
        if (particlesRef.current.length > 96) {
          particlesRef.current.splice(0, particlesRef.current.length - 96);
        }
      },
    }));

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      let ctx: CanvasRenderingContext2D | null = null;
      try {
        ctx = canvas.getContext('2d');
      } catch {
        ctx = null;
      }
      if (!ctx) return;

      const resize = () => {
        const rect = canvas.getBoundingClientRect();
        canvas.width = Math.max(240, Math.round(rect.width || 360));
        canvas.height = Math.max(420, Math.round(rect.height || 640));
      };
      resize();
      window.addEventListener('resize', resize);

      // Seed ambient particles
      const baseCount = 42;
      particlesRef.current = Array.from({ length: baseCount }, (_, i) => ({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        vx: (Math.random() - 0.5) * 0.32,
        vy: -0.18 - Math.random() * 0.42,
        size: 1.2 + Math.random() * 3.2,
        alpha: 0.16 + Math.random() * 0.46,
        depth: 0.3 + Math.random() * 0.7,
        colorIdx: i % 3,
        phase: Math.random() * Math.PI * 2,
      }));

      let rafId = 0;
      let t = 0;

      const render = () => {
        const w = canvas.width;
        const h = canvas.height;
        ctx!.clearRect(0, 0, w, h);

        const mode = styleRef.current;
        if (mode !== 'minimal') {
          if (!pausedRef.current) t += 0.016;

          const rgbList = colorsRef.current.map(hexToRgbTuple);
          const px = (pointerRef.current.x - 0.5) * 28;
          const py = (pointerRef.current.y - 0.5) * 28;

          // 1. Prism / Light-leak beam when in 'prism' mode
          if (mode === 'prism') {
            const gx = w * pointerRef.current.x;
            const gy = h * pointerRef.current.y;
            const beam = ctx!.createRadialGradient(gx, gy, 10, gx, gy, Math.max(w, h) * 0.65);
            const [r0, g0, b0] = rgbList[0];
            const [r2, g2, b2] = rgbList[2];
            beam.addColorStop(0, `rgba(${r0}, ${g0}, ${b0}, 0.22)`);
            beam.addColorStop(0.45, `rgba(${r2}, ${g2}, ${b2}, 0.10)`);
            beam.addColorStop(1, 'rgba(0, 0, 0, 0)');
            ctx!.globalCompositeOperation = 'screen';
            ctx!.fillStyle = beam;
            ctx!.fillRect(0, 0, w, h);
          }

          // 2. Analog scanlines / warm vignette accents
          if (mode === 'analog') {
            ctx!.globalCompositeOperation = 'overlay';
            ctx!.fillStyle = 'rgba(255, 232, 200, 0.045)';
            const scanY = ((t * 55) % (h + 80)) - 40;
            ctx!.fillRect(0, scanY, w, 34);
          }

          // 3. Floating Bokeh / Stardust Particles with Parallax
          ctx!.globalCompositeOperation = 'screen';
          for (const p of particlesRef.current) {
            if (!pausedRef.current) {
              p.x += p.vx + Math.sin(t + p.phase) * 0.14;
              p.y += p.vy;
              p.vx *= 0.992;
              if (p.y < -12) {
                p.y = h + 12;
                p.x = Math.random() * w;
              }
              if (p.x < -12) p.x = w + 12;
              if (p.x > w + 12) p.x = -12;
            }

            const drawX = p.x + px * p.depth;
            const drawY = p.y + py * p.depth;
            const [r, g, b] = rgbList[p.colorIdx % rgbList.length];
            const twinkle = 0.65 + 0.35 * Math.sin(t * 2.4 + p.phase);
            const rad = p.size * (mode === 'prism' ? 2.1 : 1.0);

            ctx!.beginPath();
            ctx!.arc(drawX, drawY, rad, 0, Math.PI * 2);
            ctx!.fillStyle = `rgba(${Math.min(255, r + 55)}, ${Math.min(255, g + 55)}, ${Math.min(255, b + 55)}, ${(p.alpha * twinkle).toFixed(3)})`;
            ctx!.fill();
          }

          // 4. Interactive Shockwave Ripples
          const nextRipples: Ripple[] = [];
          for (const rp of ripplesRef.current) {
            rp.radius += pausedRef.current ? 2.5 : 6.8;
            rp.alpha *= 0.94;
            if (rp.alpha > 0.02 && rp.radius < rp.maxRadius) {
              ctx!.beginPath();
              ctx!.arc(rp.x, rp.y, rp.radius, 0, Math.PI * 2);
              ctx!.strokeStyle = `rgba(255, 255, 255, ${rp.alpha.toFixed(3)})`;
              ctx!.lineWidth = 1.6;
              ctx!.stroke();
              nextRipples.push(rp);
            }
          }
          ripplesRef.current = nextRipples;
          ctx!.globalCompositeOperation = 'source-over';
        }

        rafId = requestAnimationFrame(render);
      };

      rafId = requestAnimationFrame(render);
      return () => {
        cancelAnimationFrame(rafId);
        window.removeEventListener('resize', resize);
      };
    }, []);

    return (
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          pointerEvents: 'none',
          zIndex: 4,
        }}
      />
    );
  },
);
