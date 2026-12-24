import React, { useEffect, useRef, useState } from 'react';

export interface MeshGradientCanvasProps {
  colors: [string, string, string];
  isPaused?: boolean;
  speed?: number;
}

const VERTEX_SHADER = `
  attribute vec2 a_position;
  varying vec2 v_uv;
  void main() {
    v_uv = a_position * 0.5 + 0.5;
    gl_Position = vec4(a_position, 0.0, 1.0);
  }
`;

const FRAGMENT_SHADER = `
  precision mediump float;
  varying vec2 v_uv;

  uniform float u_time;
  uniform vec2 u_resolution;
  uniform vec3 u_color1;
  uniform vec3 u_color2;
  uniform vec3 u_color3;

  vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec2 mod289(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec3 permute(vec3 x) { return mod289(((x * 34.0) + 1.0) * x); }

  float snoise(vec2 v) {
    const vec4 C = vec4(0.211324865405187, 0.366025403784439,
                       -0.577350269189626, 0.024390243902439);
    vec2 i  = floor(v + dot(v, C.yy));
    vec2 x0 = v - i + dot(i, C.xx);
    vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
    vec4 x12 = x0.xyxy + C.xxzz;
    x12.xy -= i1;
    i = mod289(i);
    vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
    vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
    m = m * m;
    m = m * m;
    vec3 x = 2.0 * fract(p * C.www) - 1.0;
    vec3 h = abs(x) - 0.5;
    vec3 ox = floor(x + 0.5);
    vec3 a0 = x - ox;
    m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
    vec3 g;
    g.x  = a0.x  * x0.x  + h.x  * x0.y;
    g.yz = a0.yz * x12.xz + h.yz * x12.yw;
    return 130.0 * dot(m, g);
  }

  void main() {
    vec2 uv = v_uv;
    float aspect = u_resolution.x / max(u_resolution.y, 1.0);
    vec2 p = vec2(uv.x * aspect, uv.y);

    float t = u_time * 0.18;

    float n1 = snoise(p * 1.15 + vec2(t, -t * 0.6));
    float n2 = snoise(p * 1.6 + vec2(n1 * 0.7 - t * 0.5, n1 * 0.7 + t * 0.4));

    vec3 col = mix(u_color1, u_color2, smoothstep(-0.6, 0.65, n1));
    col = mix(col, u_color3, smoothstep(-0.35, 0.75, n2));

    float vignette = smoothstep(1.35, 0.25, distance(uv, vec2(0.5)));
    col *= mix(0.58, 1.0, vignette);

    gl_FragColor = vec4(col, 1.0);
  }
`;

function hexToRgbNormalized(hex: string): [number, number, number] {
  const clean = (hex || '#11100F').replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [0.1, 0.1, 0.12];
  // Deepen very bright accent colors slightly so editorial typography always stays crisp
  const r = (((num >> 16) & 255) / 255) * 0.68;
  const g = (((num >> 8) & 255) / 255) * 0.68;
  const b = ((num & 255) / 255) * 0.68;
  return [r, g, b];
}

export const MeshGradientCanvas: React.FC<MeshGradientCanvasProps> = ({
  colors,
  isPaused = false,
  speed = 1,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const targetColorsRef = useRef(colors.map(hexToRgbNormalized));
  const isPausedRef = useRef(isPaused);
  const [webglUnsupported, setWebglUnsupported] = useState(false);

  useEffect(() => {
    targetColorsRef.current = colors.map(hexToRgbNormalized);
  }, [colors]);

  useEffect(() => {
    isPausedRef.current = isPaused;
  }, [isPaused]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let gl: WebGLRenderingContext | null = null;
    try {
      gl = canvas.getContext('webgl', { antialias: false, powerPreference: 'low-power' });
    } catch {
      gl = null;
    }
    if (!gl) {
      setWebglUnsupported(true);
      return;
    }

    const compile = (type: number, source: string) => {
      const shader = gl!.createShader(type);
      if (!shader) return null;
      gl!.shaderSource(shader, source);
      gl!.compileShader(shader);
      if (!gl!.getShaderParameter(shader, gl!.COMPILE_STATUS)) {
        gl!.deleteShader(shader);
        return null;
      }
      return shader;
    };

    const vs = compile(gl.VERTEX_SHADER, VERTEX_SHADER);
    const fs = compile(gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    const program = gl.createProgram();
    if (!vs || !fs || !program) {
      setWebglUnsupported(true);
      return;
    }
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      setWebglUnsupported(true);
      return;
    }
    gl.useProgram(program);

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW,
    );

    const posLoc = gl.getAttribLocation(program, 'a_position');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    const uTime = gl.getUniformLocation(program, 'u_time');
    const uRes = gl.getUniformLocation(program, 'u_resolution');
    const uC1 = gl.getUniformLocation(program, 'u_color1');
    const uC2 = gl.getUniformLocation(program, 'u_color2');
    const uC3 = gl.getUniformLocation(program, 'u_color3');

    const currentColors = targetColorsRef.current.map((c) => [...c]);
    let time = 0;
    let lastNow = performance.now();
    let rafId: number;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = Math.max(1, Math.floor(canvas.clientWidth * dpr));
      const h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl!.viewport(0, 0, w, h);
      }
    };

    resize();
    window.addEventListener('resize', resize);

    const render = (now: number) => {
      const delta = Math.min((now - lastNow) / 1000, 0.1);
      lastNow = now;

      if (!isPausedRef.current && document.visibilityState === 'visible') {
        time += delta * speed;
      }

      const lerpFactor = Math.min(delta * 3.5, 1);
      for (let i = 0; i < 3; i++) {
        for (let ch = 0; ch < 3; ch++) {
          currentColors[i][ch] += (targetColorsRef.current[i][ch] - currentColors[i][ch]) * lerpFactor;
        }
      }

      gl!.uniform1f(uTime, time);
      gl!.uniform2f(uRes, canvas.width, canvas.height);
      gl!.uniform3fv(uC1, currentColors[0]);
      gl!.uniform3fv(uC2, currentColors[1]);
      gl!.uniform3fv(uC3, currentColors[2]);

      gl!.drawArrays(gl!.TRIANGLES, 0, 6);
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      gl?.deleteBuffer(buffer);
      gl?.deleteShader(vs);
      gl?.deleteShader(fs);
      gl?.deleteProgram(program);
    };
  }, [speed]);

  if (webglUnsupported) {
    const [c1, c2, c3] = colors;
    return (
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          background: `radial-gradient(circle at 20% 20%, ${c1} 0%, transparent 62%), radial-gradient(circle at 80% 75%, ${c2} 0%, transparent 62%), radial-gradient(circle at 50% 50%, ${c3} 0%, #11100F 100%)`,
          transition: 'background 0.8s cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      />
    );
  }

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
      }}
    />
  );
};
