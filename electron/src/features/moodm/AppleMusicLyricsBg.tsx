import React, { useEffect, useRef, useState } from 'react';
import {
  extractCoverPalette,
  FALLBACK_COVER_PALETTE,
  type CoverPalette,
} from './extractCoverPalette';
import {
  getSongMotionProfile,
  type SongGenre,
  type MotionProfile,
} from './songMotionProfiles';
import { AlbumCanvasEngine } from './AlbumCanvasEngine';

export type BackgroundStyleId =
  | 'apple-fluid'
  | 'orbital-masses'
  | 'cover-blur'
  | 'live-pulse'
  | 'album-canvas';

export interface BackgroundDisplayConfig {
  style: BackgroundStyleId;
  speed: number;
  scale: number;
  saturation: number;
}

const DEFAULT_BG_CONFIG: BackgroundDisplayConfig = {
  style: 'apple-fluid',
  speed: 1.0,
  scale: 1.12,
  saturation: 1.25,
};

export function readBackgroundDisplayConfig(): BackgroundDisplayConfig {
  try {
    const rawStyle = localStorage.getItem('moodm_bg_style');
    const style: BackgroundStyleId =
      rawStyle === 'orbital-masses' ||
      rawStyle === 'cover-blur' ||
      rawStyle === 'live-pulse' ||
      rawStyle === 'album-canvas'
        ? rawStyle
        : 'apple-fluid';
    const speed = Number(localStorage.getItem('moodm_bg_speed'));
    const scale = Number(localStorage.getItem('moodm_bg_scale'));
    const saturation = Number(localStorage.getItem('moodm_bg_saturation'));
    return {
      style,
      speed: Number.isFinite(speed) && speed >= 0.2 && speed <= 2.5 ? speed : DEFAULT_BG_CONFIG.speed,
      scale: Number.isFinite(scale) && scale >= 0.5 && scale <= 2.2 ? scale : DEFAULT_BG_CONFIG.scale,
      saturation:
        Number.isFinite(saturation) && saturation >= 0.4 && saturation <= 2.0
          ? saturation
          : DEFAULT_BG_CONFIG.saturation,
    };
  } catch {
    return DEFAULT_BG_CONFIG;
  }
}

export function writeBackgroundDisplayConfig(patch: Partial<BackgroundDisplayConfig>): BackgroundDisplayConfig {
  const next = { ...readBackgroundDisplayConfig(), ...patch };
  try {
    localStorage.setItem('moodm_bg_style', next.style);
    localStorage.setItem('moodm_bg_speed', String(next.speed));
    localStorage.setItem('moodm_bg_scale', String(next.scale));
    localStorage.setItem('moodm_bg_saturation', String(next.saturation));
    window.dispatchEvent(new Event('moodm:settings-changed'));
    window.dispatchEvent(new Event('moodm:appearance-changed'));
  } catch {}
  return next;
}

export interface AppleMusicLyricsBgProps {
  coverUrl?: string | null;
  genre: SongGenre;
  bpm?: number;
  isPlaying?: boolean;
  isStatic?: boolean;
  bassEnergy?: number;
  mode?: BackgroundStyleId;
  speedMultiplier?: number;
  scaleMultiplier?: number;
  saturationMultiplier?: number;
  overridePalette?: CoverPalette | null;
  className?: string;
}

const MODE_TO_INT: Record<BackgroundStyleId, number> = {
  'apple-fluid': 0,
  'orbital-masses': 1,
  'cover-blur': 2,
  'live-pulse': 3,
  'album-canvas': 0,
};

const VERTEX_SHADER = `
  attribute vec2 a_pos;
  varying vec2 v_uv;
  void main() {
    v_uv = a_pos * 0.5 + 0.5;
    gl_Position = vec4(a_pos, 0.0, 1.0);
  }
`;

const FRAGMENT_SHADER = `
  precision highp float;
  varying vec2 v_uv;

  uniform float u_time;
  uniform vec2 u_res;
  uniform int u_mode;
  uniform vec3 u_c0;
  uniform vec3 u_c1;
  uniform vec3 u_c2;
  uniform vec3 u_c3;
  uniform vec3 u_c4;

  uniform float u_turbulence;
  uniform float u_swirl;
  uniform float u_scale;
  uniform float u_saturation;
  uniform float u_bass;
  uniform float u_bpm;
  uniform float u_hasTex;
  uniform sampler2D u_tex;

  mat2 rot(float a) {
    float s = sin(a), c = cos(a);
    return mat2(c, -s, s, c);
  }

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
    m = m * m; m = m * m;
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

  vec3 adjustSaturation(vec3 col, float sat) {
    float luma = dot(col, vec3(0.299, 0.587, 0.114));
    return mix(vec3(luma), col, sat);
  }

  void main() {
    vec2 uv = v_uv;
    float aspect = u_res.x / max(u_res.y, 1.0);
    vec2 p = (uv - 0.5) * vec2(aspect, 1.0) * u_scale;
    vec3 col = u_c0;

    if (u_mode == 0) {
      // MODE 0: Fluido Dinámico · Olas WebGL (Domain Warping 2 pasadas)
      vec2 wp = rot(sin(u_time * 0.24) * u_swirl + u_time * 0.04 * u_swirl) * p;
      float dynTurb = u_turbulence + u_bass * 0.36;
      vec2 q = vec2(
        snoise(wp + vec2(u_time * 0.32, -u_time * 0.21)),
        snoise(wp + vec2(-u_time * 0.26, u_time * 0.29) + 4.2)
      );
      vec2 r = vec2(
        snoise(wp + q * dynTurb + vec2(1.7, 9.2) + u_time * 0.19),
        snoise(wp + q * dynTurb + vec2(8.3, 2.8) - u_time * 0.17)
      );
      float f = snoise(wp + r * (dynTurb * 0.85));

      col = u_c0;
      col = mix(col, u_c1, smoothstep(-0.62, 0.55, q.x + u_bass * 0.18));
      col = mix(col, u_c2, smoothstep(-0.42, 0.68, q.y));
      col = mix(col, u_c3, smoothstep(-0.30, 0.78, r.x));
      col = mix(col, u_c4, smoothstep(0.04, 0.88, f));
      col = adjustSaturation(col, u_saturation);
      col *= (0.86 + u_bass * 0.18);
    } else if (u_mode == 1) {
      // MODE 1: Masas Orbitales (Don't Be Dumb Gaussian Orbiting Masses)
      float t = u_time * 0.42;
      vec2 rp = rot(t * 0.35) * p;
      vec2 warp1 = vec2(
        snoise(rp * 0.9 + vec2(t * 0.7, -t * 0.5)),
        snoise(rp * 0.9 + vec2(-t * 0.6, t * 0.8) + 4.2)
      );
      vec2 warp2 = vec2(
        snoise(rp * 1.3 + warp1 * 0.85 + vec2(t * 0.4, t * 0.3)),
        snoise(rp * 1.3 + warp1 * 0.85 + vec2(-t * 0.3, -t * 0.5) + 8.7)
      );
      vec2 q = rp + warp2 * 0.62;

      vec2 pos0 = vec2(sin(t * 0.9) * 0.55, cos(t * 0.7) * 0.45);
      vec2 pos1 = vec2(cos(t * 0.8 + 1.4) * 0.60, sin(t * 0.6 + 0.5) * 0.50);
      vec2 pos2 = vec2(sin(t * 0.65 + 2.8) * 0.50, cos(t * 0.85 + 2.1) * 0.55);
      vec2 pos3 = vec2(cos(t * 0.75 + 4.2) * 0.65, sin(t * 0.9 + 3.6) * 0.45);
      vec2 pos4 = vec2(sin(t * 0.55 + 5.1) * 0.45, cos(t * 0.6 + 4.8) * 0.60);

      float w0 = exp(-1.65 * dot(q - pos0, q - pos0));
      float w1 = exp(-1.55 * dot(q - pos1, q - pos1));
      float w2 = exp(-1.50 * dot(q - pos2, q - pos2));
      float w3 = exp(-1.75 * dot(q - pos3, q - pos3));
      float w4 = exp(-1.65 * dot(q - pos4, q - pos4));

      float sumW = w0 + w1 + w2 + w3 + w4 + 0.0001;
      col = (u_c0 * w0 + u_c1 * w1 + u_c2 * w2 + u_c3 * w3 + u_c4 * w4) / sumW;
      col = adjustSaturation(col, u_saturation);
      col = pow(max(col, 0.0), vec3(1.06)) * (0.78 + u_bass * 0.14);
    } else if (u_mode == 2) {
      // MODE 2: Portada Difuminada (Apple Music Blur Lyrics — 4 cuadrantes orbitando)
      float t = u_time * 0.34;
      vec2 uv1 = fract((rot(t * 0.18) * (uv - 0.5)) * 0.72 + 0.5 + vec2(sin(t * 0.35) * 0.12, cos(t * 0.28) * 0.12));
      vec2 uv2 = fract((rot(-t * 0.22 + 1.2) * (uv - 0.5)) * 0.66 + 0.5 + vec2(cos(t * 0.31) * 0.14, sin(t * 0.24) * 0.14));
      vec2 uv3 = fract((rot(t * 0.14 + 2.4) * (uv - 0.5)) * 0.78 + 0.5 + vec2(sin(t * 0.22) * 0.10, -cos(t * 0.26) * 0.10));

      if (u_hasTex > 0.5) {
        vec3 t1 = texture2D(u_tex, clamp(uv1, 0.04, 0.96)).rgb;
        vec3 t2 = texture2D(u_tex, clamp(uv2, 0.04, 0.96)).rgb;
        vec3 t3 = texture2D(u_tex, clamp(uv3, 0.04, 0.96)).rgb;
        col = t1 * 0.45 + t2 * 0.33 + t3 * 0.22;
      } else {
        vec2 q = p + vec2(sin(t * 0.4), cos(t * 0.3)) * 0.3;
        col = mix(u_c0, u_c1, smoothstep(-0.8, 0.8, sin(q.x * 1.4 + t * 0.3)));
        col = mix(col, u_c2, smoothstep(-0.7, 0.7, cos(q.y * 1.3 - t * 0.25)) * 0.65);
        col = mix(col, u_c3, smoothstep(-0.6, 0.8, sin((q.x + q.y) * 1.1 + t * 0.2)) * 0.45);
      }
      col = adjustSaturation(col, u_saturation * 1.18) * (0.76 + u_bass * 0.14);
    } else {
      // MODE 3: Pulso Adaptable BPM & Energía (Live Background adaptable)
      float t = u_time * 0.65;
      float beatPulse = pow(0.5 + 0.5 * cos(t * max(u_bpm / 60.0, 1.0) * 3.14159), 5.0);
      float pulse = max(u_bass, beatPulse * 0.65);
      vec2 rp = rot(t * 0.16) * p;
      float spread = 1.0 + pulse * 0.24;

      vec2 b0 = vec2(sin(t * 0.52 + 0.3) * 0.48, cos(t * 0.44 + 1.1) * 0.42);
      vec2 b1 = vec2(cos(t * 0.47 + 2.1) * 0.54, sin(t * 0.58 + 0.4) * 0.46);
      vec2 b2 = vec2(sin(t * 0.39 + 4.0) * 0.46, cos(t * 0.51 + 2.7) * 0.50);
      vec2 b3 = vec2(cos(t * 0.56 + 5.2) * 0.50, sin(t * 0.42 + 3.8) * 0.44);

      float d0 = exp(-1.85 / spread * dot(rp - b0, rp - b0));
      float d1 = exp(-1.75 / spread * dot(rp - b1, rp - b1));
      float d2 = exp(-1.80 / spread * dot(rp - b2, rp - b2));
      float d3 = exp(-1.90 / spread * dot(rp - b3, rp - b3));

      col = u_c0;
      col = mix(col, u_c1, clamp(d0 * 0.95, 0.0, 1.0));
      col = mix(col, u_c2, clamp(d1 * 0.88, 0.0, 1.0));
      col = mix(col, u_c3, clamp(d2 * 0.82, 0.0, 1.0));
      col = mix(col, u_c4, clamp(d3 * 0.78, 0.0, 1.0));
      col = adjustSaturation(col, u_saturation * 1.12) * (0.82 + pulse * 0.18);
    }

    // Viñeta oscura en bordes para legibilidad de letras blancas
    float vig = smoothstep(1.38, 0.20, length(uv - 0.5));
    col *= mix(0.44, 1.0, vig);

    gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  }
`;

function toCssRgb([r, g, b]: [number, number, number]): string {
  return `rgb(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)})`;
}

async function buildBlurredTextureCanvas(imageUrl: string): Promise<HTMLCanvasElement | null> {
  if (!imageUrl || typeof document === 'undefined') return null;
  let safeSrc = imageUrl;
  if (/^https?:\/\//i.test(imageUrl)) {
    if (window.moodmElectron?.moodmImageProxy) {
      const proxied = await window.moodmElectron.moodmImageProxy(imageUrl).catch(() => null);
      if (proxied) safeSrc = proxied;
    } else if (!window.moodmElectron) {
      safeSrc = `/api/image-proxy?url=${encodeURIComponent(imageUrl)}`;
    }
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const tiny = document.createElement('canvas');
        tiny.width = 24;
        tiny.height = 24;
        const tCtx = tiny.getContext('2d');
        if (!tCtx) return resolve(null);
        tCtx.drawImage(img, 0, 0, 24, 24);

        const out = document.createElement('canvas');
        out.width = 128;
        out.height = 128;
        const oCtx = out.getContext('2d');
        if (!oCtx) return resolve(null);
        if ('filter' in oCtx) {
          oCtx.filter = 'blur(14px) saturate(1.45)';
        }
        oCtx.drawImage(tiny, -16, -16, 160, 160);
        resolve(out);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = safeSrc;
  });
}

export const AppleMusicLyricsBg: React.FC<AppleMusicLyricsBgProps> = ({
  coverUrl,
  genre,
  bpm = 105,
  isPlaying = true,
  isStatic = false,
  bassEnergy,
  mode,
  speedMultiplier,
  scaleMultiplier,
  saturationMultiplier,
  overridePalette,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [webglUnsupported, setWebglUnsupported] = useState(false);
  const [storedCfg, setStoredCfg] = useState<BackgroundDisplayConfig>(readBackgroundDisplayConfig);
  const [fallbackPalette, setFallbackPalette] = useState<CoverPalette>(
    overridePalette || FALLBACK_COVER_PALETTE,
  );

  const effectiveMode = mode ?? storedCfg.style;
  const effectiveSpeedMult = speedMultiplier ?? storedCfg.speed;
  const effectiveScaleMult = scaleMultiplier ?? storedCfg.scale;
  const effectiveSatMult = saturationMultiplier ?? storedCfg.saturation;

  const targetPaletteRef = useRef<CoverPalette>(overridePalette || FALLBACK_COVER_PALETTE);
  const targetProfileRef = useRef<MotionProfile>(getSongMotionProfile(genre, bpm));
  const isPlayingRef = useRef(isPlaying);
  const isStaticRef = useRef(isStatic);
  const bassPropRef = useRef(bassEnergy);
  const modeRef = useRef<number>(MODE_TO_INT[effectiveMode]);
  const multRef = useRef({
    speed: effectiveSpeedMult,
    scale: effectiveScaleMult,
    sat: effectiveSatMult,
    bpm: bpm || 105,
  });
  const texCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const texDirtyRef = useRef(false);

  // Sync user settings changes in real time
  useEffect(() => {
    const sync = () => setStoredCfg(readBackgroundDisplayConfig());
    window.addEventListener('moodm:settings-changed', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('moodm:settings-changed', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  useEffect(() => {
    modeRef.current = MODE_TO_INT[effectiveMode];
  }, [effectiveMode]);

  useEffect(() => {
    multRef.current = {
      speed: effectiveSpeedMult,
      scale: effectiveScaleMult,
      sat: effectiveSatMult,
      bpm: bpm || 105,
    };
  }, [effectiveSpeedMult, effectiveScaleMult, effectiveSatMult, bpm]);

  useEffect(() => {
    let active = true;
    if (overridePalette) {
      targetPaletteRef.current = overridePalette;
      setFallbackPalette(overridePalette);
      texCanvasRef.current = null;
      texDirtyRef.current = true;
      return;
    }
    if (!coverUrl) {
      targetPaletteRef.current = FALLBACK_COVER_PALETTE;
      setFallbackPalette(FALLBACK_COVER_PALETTE);
      texCanvasRef.current = null;
      texDirtyRef.current = true;
      return;
    }
    void extractCoverPalette(coverUrl).then((palette) => {
      if (active) {
        targetPaletteRef.current = palette;
        setFallbackPalette(palette);
      }
    });
    void buildBlurredTextureCanvas(coverUrl).then((blurCanvas) => {
      if (active) {
        texCanvasRef.current = blurCanvas;
        texDirtyRef.current = true;
      }
    });
    return () => {
      active = false;
    };
  }, [coverUrl, overridePalette]);

  useEffect(() => {
    targetProfileRef.current = getSongMotionProfile(genre, bpm);
  }, [genre, bpm]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    isStaticRef.current = isStatic;
  }, [isStatic]);

  useEffect(() => {
    bassPropRef.current = bassEnergy;
  }, [bassEnergy]);

  const isAlbumCanvas = effectiveMode === 'album-canvas';

  useEffect(() => {
    if (isAlbumCanvas) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    setWebglUnsupported(false);
    // Ensure any already-loaded blurred cover texture is uploaded to the new WebGL context
    if (texCanvasRef.current) {
      texDirtyRef.current = true;
    }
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

    const compile = (type: number, src: string) => {
      const sh = gl!.createShader(type);
      if (!sh) return null;
      gl!.shaderSource(sh, src);
      gl!.compileShader(sh);
      if (!gl!.getShaderParameter(sh, gl!.COMPILE_STATUS)) {
        gl!.deleteShader(sh);
        return null;
      }
      return sh;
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

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW,
    );

    const posLoc = gl.getAttribLocation(program, 'a_pos');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      1,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array([16, 18, 24, 255]),
    );

    const loc = {
      time: gl.getUniformLocation(program, 'u_time'),
      res: gl.getUniformLocation(program, 'u_res'),
      mode: gl.getUniformLocation(program, 'u_mode'),
      c0: gl.getUniformLocation(program, 'u_c0'),
      c1: gl.getUniformLocation(program, 'u_c1'),
      c2: gl.getUniformLocation(program, 'u_c2'),
      c3: gl.getUniformLocation(program, 'u_c3'),
      c4: gl.getUniformLocation(program, 'u_c4'),
      turbulence: gl.getUniformLocation(program, 'u_turbulence'),
      swirl: gl.getUniformLocation(program, 'u_swirl'),
      scale: gl.getUniformLocation(program, 'u_scale'),
      saturation: gl.getUniformLocation(program, 'u_saturation'),
      bass: gl.getUniformLocation(program, 'u_bass'),
      bpm: gl.getUniformLocation(program, 'u_bpm'),
      hasTex: gl.getUniformLocation(program, 'u_hasTex'),
      tex: gl.getUniformLocation(program, 'u_tex'),
    };
    gl.uniform1i(loc.tex, 0);

    const curColors = targetPaletteRef.current.map((c) => [...c]);
    const curProfile = { ...targetProfileRef.current };
    let curPlayMult = isPlayingRef.current ? 1.0 : 0.08;
    let curBass = 0;
    let hasUploadedTex = 0;
    let time = 0;
    let lastNow = performance.now();
    let lastDraw = 0;
    let rafId: number;
    let fftScratch: Uint8Array<ArrayBuffer> | null = null;

    const resize = () => {
      const w = Math.max(1, Math.floor(canvas.clientWidth * 0.35));
      const h = Math.max(1, Math.floor(canvas.clientHeight * 0.35));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl!.viewport(0, 0, w, h);
      }
    };

    resize();
    window.addEventListener('resize', resize);

    const render = (now: number) => {
      if (document.visibilityState !== 'visible') {
        lastNow = now;
        rafId = requestAnimationFrame(render);
        return;
      }
      // Cap blurred ambient WebGL background to ~30 FPS so lyrics & UI keep full 60 FPS headroom
      if (!texDirtyRef.current && now - lastDraw < 31) {
        rafId = requestAnimationFrame(render);
        return;
      }
      lastDraw = now;
      const dt = Math.min((now - lastNow) / 1000, 0.1);
      lastNow = now;

      if (texDirtyRef.current) {
        texDirtyRef.current = false;
        if (texCanvasRef.current) {
          gl!.activeTexture(gl!.TEXTURE0);
          gl!.bindTexture(gl!.TEXTURE_2D, tex);
          gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, gl!.RGBA, gl!.UNSIGNED_BYTE, texCanvasRef.current);
          hasUploadedTex = 1;
        } else {
          hasUploadedTex = 0;
        }
      }

      const colorLerp = Math.min(dt * 2.2, 1);
      for (let i = 0; i < 5; i++) {
        for (let ch = 0; ch < 3; ch++) {
          curColors[i][ch] += (targetPaletteRef.current[i][ch] - curColors[i][ch]) * colorLerp;
        }
      }

      const physLerp = Math.min(dt * 2.0, 1);
      const tgt = targetProfileRef.current;
      curProfile.speed += (tgt.speed - curProfile.speed) * physLerp;
      curProfile.turbulence += (tgt.turbulence - curProfile.turbulence) * physLerp;
      curProfile.swirl += (tgt.swirl - curProfile.swirl) * physLerp;
      curProfile.scale += (tgt.scale - curProfile.scale) * physLerp;
      curProfile.saturation += (tgt.saturation - curProfile.saturation) * physLerp;

      let rawBass = bassPropRef.current ?? 0;
      if (bassPropRef.current === undefined && isPlayingRef.current && !isStaticRef.current) {
        const analyser = (window as unknown as { __moodm_vocal_analyser?: AnalyserNode })
          .__moodm_vocal_analyser;
        if (analyser && typeof analyser.getByteFrequencyData === 'function') {
          const binCount = Math.min(analyser.frequencyBinCount || 16, 16);
          if (!fftScratch || fftScratch.length !== binCount) {
            fftScratch = new Uint8Array(new ArrayBuffer(binCount));
          }
          analyser.getByteFrequencyData(fftScratch);
          let sum = 0;
          const bassBins = Math.min(6, binCount);
          for (let b = 0; b < bassBins; b++) sum += fftScratch[b];
          rawBass = Math.min(1, Math.max(0, sum / (bassBins * 255) - 0.18) * 1.45);
        }
      }

      const targetPlay = isStaticRef.current ? 0.0 : isPlayingRef.current ? 1.0 : 0.08;
      curPlayMult += (targetPlay - curPlayMult) * Math.min(dt * 3.0, 1);
      curBass += (rawBass - curBass) * Math.min(dt * 8.0, 1);

      if (document.visibilityState === 'visible') {
        time += dt * curProfile.speed * multRef.current.speed * curPlayMult;
      }

      gl!.uniform1f(loc.time, time);
      gl!.uniform2f(loc.res, canvas.width, canvas.height);
      gl!.uniform1i(loc.mode, modeRef.current);
      gl!.uniform3fv(loc.c0, curColors[0]);
      gl!.uniform3fv(loc.c1, curColors[1]);
      gl!.uniform3fv(loc.c2, curColors[2]);
      gl!.uniform3fv(loc.c3, curColors[3]);
      gl!.uniform3fv(loc.c4, curColors[4]);
      gl!.uniform1f(loc.turbulence, curProfile.turbulence);
      gl!.uniform1f(loc.swirl, curProfile.swirl);
      gl!.uniform1f(loc.scale, curProfile.scale * multRef.current.scale);
      gl!.uniform1f(loc.saturation, (curProfile.saturation / 1.25) * multRef.current.sat);
      gl!.uniform1f(loc.bass, curBass);
      gl!.uniform1f(loc.bpm, multRef.current.bpm);
      gl!.uniform1f(loc.hasTex, hasUploadedTex);

      gl!.drawArrays(gl!.TRIANGLES, 0, 6);
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      gl?.deleteTexture(tex);
      gl?.deleteBuffer(buf);
      gl?.deleteShader(vs);
      gl?.deleteShader(fs);
      gl?.deleteProgram(program);
    };
  }, [isAlbumCanvas]);

  if (effectiveMode === 'album-canvas') {
    return (
      <AlbumCanvasBridge
        coverUrl={coverUrl}
        overridePalette={overridePalette}
        isPlaying={isPlaying && !isStatic}
        speed={effectiveSpeedMult}
        saturation={effectiveSatMult}
        className={className}
      />
    );
  }

  if (webglUnsupported) {
    return (
      <div
        aria-hidden="true"
        className={className}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          pointerEvents: 'none',
          background: `radial-gradient(circle at 22% 24%, ${toCssRgb(fallbackPalette[1])} 0%, transparent 58%), radial-gradient(circle at 78% 72%, ${toCssRgb(fallbackPalette[2])} 0%, transparent 60%), radial-gradient(circle at 50% 48%, ${toCssRgb(fallbackPalette[3])} 0%, ${toCssRgb(fallbackPalette[0])} 100%)`,
        }}
      />
    );
  }

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={className}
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

interface AlbumCanvasBridgeProps {
  coverUrl?: string | null;
  overridePalette?: CoverPalette | null;
  isPlaying: boolean;
  speed: number;
  saturation: number;
  className?: string;
}

const AlbumCanvasBridge: React.FC<AlbumCanvasBridgeProps> = ({
  coverUrl,
  overridePalette,
  isPlaying,
  speed,
  saturation,
  className = '',
}) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<AlbumCanvasEngine | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let engine: AlbumCanvasEngine | null = null;
    try {
      engine = new AlbumCanvasEngine(canvas, {
        mode: overridePalette ? 'color' : 'blend',
        speed,
        saturation,
        quality: 'medium',
        intensity: 0.85,
        grain: 0,
        vignette: 0.28,
      });
      engineRef.current = engine;
      if (isPlaying) engine.play();
      else engine.renderOnce();
    } catch {
      engineRef.current = null;
    }
    return () => {
      engine?.destroy();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setSpeed(speed);
    engine.options.saturation = saturation;
    if (isPlaying) {
      engine.play();
    } else {
      engine.pause();
      engine.renderOnce();
    }
  }, [isPlaying, speed, saturation]);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (overridePalette) {
      engine.setMode('color');
      engine.setPalette(
        overridePalette.map((rgb) => ({
          rgb: [Math.round(rgb[0] * 255), Math.round(rgb[1] * 255), Math.round(rgb[2] * 255)],
        })),
      );
      engine.renderOnce();
      return;
    }
    if (!coverUrl) {
      engine.setMode('color');
      engine.setPalette(
        FALLBACK_COVER_PALETTE.map((rgb) => ({
          rgb: [Math.round(rgb[0] * 255), Math.round(rgb[1] * 255), Math.round(rgb[2] * 255)],
        })),
      );
      engine.renderOnce();
      return;
    }
    let alive = true;
    const loadSrc = async () => {
      let resolved = coverUrl;
      if (/^https?:\/\//i.test(coverUrl) && window.moodmElectron?.moodmImageProxy) {
        try {
          const proxied = await window.moodmElectron.moodmImageProxy(coverUrl);
          if (proxied) resolved = proxied;
        } catch {}
      }
      if (!alive || !engineRef.current) return;
      engineRef.current.setMode('blend');
      engineRef.current.setArtwork(resolved);
    };
    void loadSrc();
    return () => {
      alive = false;
    };
  }, [coverUrl, overridePalette]);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className={className}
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
