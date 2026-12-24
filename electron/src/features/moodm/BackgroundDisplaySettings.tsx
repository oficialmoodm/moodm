import { useEffect, useState } from 'react';
import { LuMonitor, LuPause, LuPlay, LuSparkles } from 'react-icons/lu';
import {
  AppleMusicLyricsBg,
  readBackgroundDisplayConfig,
  writeBackgroundDisplayConfig,
  type BackgroundDisplayConfig,
  type BackgroundStyleId,
} from './AppleMusicLyricsBg';
import type { CoverPalette } from './extractCoverPalette';
import type { SongGenre } from './songMotionProfiles';
import { useArtwork, useMoodm } from './state';
import { usePlayerStore } from '@/features/player/store/playerStore';

const BG_MODES: Array<{
  id: BackgroundStyleId;
  title: string;
  tag: string;
  desc: string;
}> = [
  {
    id: 'apple-fluid',
    title: 'Fluido · Olas WebGL',
    tag: 'Domain Warping',
    desc: 'Olas cromáticas de 5 colores con turbulencia orgánica que reaccionan al género y graves.',
  },
  {
    id: 'orbital-masses',
    title: 'Masas Orbitales',
    tag: "Don't Be Dumb",
    desc: '5 masas de color gaussianas orbitando en rotación lenta con grano cinematográfico.',
  },
  {
    id: 'cover-blur',
    title: 'Portada Difuminada',
    tag: 'Apple Blur',
    desc: 'Textura real de la portada ultra-difuminada con cuadrantes flotando en GPU.',
  },
  {
    id: 'live-pulse',
    title: 'Pulso Adaptable',
    tag: 'BPM & Energía',
    desc: 'Nubes cromáticas elásticas que laten al ritmo del BPM y la energía de la canción.',
  },
  {
    id: 'album-canvas',
    title: 'Album Canvas 2D',
    tag: 'Apple Mac / iOS',
    desc: 'Portada difuminada en pan/zoom lentísimo combinada con manchas de color en composición multiply/screen.',
  },
];

const DEMO_PALETTES: Array<{
  id: string;
  label: string;
  genre: SongGenre;
  bpm: number;
  palette: CoverPalette | null;
  sampleVerse: string;
}> = [
  {
    id: 'current',
    label: 'Portada actual',
    genre: 'rnb',
    bpm: 105,
    palette: null,
    sampleVerse: 'Tu música ilumina cada verso en tiempo real…',
  },
  {
    id: 'dbd',
    label: "Don't Be Dumb",
    genre: 'hiphop',
    bpm: 112,
    palette: [
      [0.08, 0.06, 0.07],
      [0.84, 0.14, 0.19],
      [0.22, 0.50, 0.80],
      [0.42, 0.72, 0.24],
      [0.86, 0.62, 0.15],
    ],
    sampleVerse: 'Heavy basslines rolling through the midnight studio…',
  },
  {
    id: 'furia',
    label: 'Ciudad de la Furia',
    genre: 'rock',
    bpm: 124,
    palette: [
      [0.05, 0.07, 0.12],
      [0.20, 0.42, 0.76],
      [0.54, 0.24, 0.68],
      [0.14, 0.60, 0.64],
      [0.82, 0.32, 0.36],
    ],
    sampleVerse: 'Me verás volar por la ciudad de la furia…',
  },
  {
    id: 'midnight',
    label: 'Medianoche',
    genre: 'ambient',
    bpm: 78,
    palette: [
      [0.05, 0.05, 0.09],
      [0.24, 0.28, 0.62],
      [0.42, 0.22, 0.56],
      [0.16, 0.48, 0.58],
      [0.64, 0.36, 0.48],
    ],
    sampleVerse: 'Silencio cálido entre sintetizadores nocturnos…',
  },
];

export function BackgroundDisplaySettings() {
  const [config, setConfig] = useState<BackgroundDisplayConfig>(readBackgroundDisplayConfig);
  const [previewPlaying, setPreviewPlaying] = useState(true);
  const [demoPresetId, setDemoPresetId] = useState<string>('current');

  const { snapshot } = useMoodm();
  const track = usePlayerStore((s) => s.currentTrack);
  const native = snapshot?.Observed || snapshot?.Current;
  const coverUrl = track?.coverUrl || native?.ArtworkPath;
  const liveTitle = track?.title || native?.Title;
  const liveArtist = track?.artists || native?.Artist;
  const resolvedCover = useArtwork(coverUrl, liveTitle, liveArtist);

  const activeDemo = DEMO_PALETTES.find((d) => d.id === demoPresetId) || DEMO_PALETTES[0];

  useEffect(() => {
    const onAppearanceSync = () => setConfig(readBackgroundDisplayConfig());
    window.addEventListener('moodm:appearance-changed', onAppearanceSync);
    window.addEventListener('moodm:settings-changed', onAppearanceSync);
    window.addEventListener('storage', onAppearanceSync);
    return () => {
      window.removeEventListener('moodm:appearance-changed', onAppearanceSync);
      window.removeEventListener('moodm:settings-changed', onAppearanceSync);
      window.removeEventListener('storage', onAppearanceSync);
    };
  }, []);

  const updateConfig = (patch: Partial<BackgroundDisplayConfig>) => {
    const next = writeBackgroundDisplayConfig(patch);
    setConfig(next);
  };

  return (
    <section
      aria-label="Pantalla y fondo en vivo"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
        padding: '18px 0 22px',
        borderBottom: '1px solid rgba(255,255,255,0.08)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <strong style={{ fontSize: 15, color: '#ffffff', display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <LuMonitor size={16} />
            <span>Pantalla · Motores de fondo en vivo</span>
          </strong>
          <small style={{ display: 'block', marginTop: 4, color: 'rgba(255,255,255,0.58)', lineHeight: 1.45 }}>
            Elige entre los diferentes motores visuales (olas WebGL, masas orbitales, portada difuminada blur o pulso BPM) y previsualízalo en vivo en el canvas.
          </small>
        </div>
      </div>

      {/* Live Interactive Preview Canvas */}
      <div
        data-testid="screen-bg-preview-canvas"
        style={{
          position: 'relative',
          width: '100%',
          aspectRatio: '16 / 8',
          minHeight: 190,
          maxHeight: 280,
          borderRadius: 18,
          overflow: 'hidden',
          border: '1px solid rgba(255,255,255,0.14)',
          background: '#090b10',
        }}
      >
        <AppleMusicLyricsBg
          coverUrl={activeDemo.palette ? null : resolvedCover}
          overridePalette={activeDemo.palette}
          genre={activeDemo.genre}
          bpm={activeDemo.bpm}
          isPlaying={previewPlaying}
          mode={config.style}
          speedMultiplier={config.speed}
          scaleMultiplier={config.scale}
          saturationMultiplier={config.saturation}
        />

        {/* Overlay mockup typography + live preview controls */}
        <div
          style={{
            position: 'relative',
            zIndex: 2,
            height: '100%',
            padding: '16px 20px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            boxSizing: 'border-box',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '4px 10px',
                borderRadius: 999,
                background: 'rgba(8,10,14,0.56)',
                fontSize: 10.5,
                fontWeight: 600,
                letterSpacing: '0.12em',
                textTransform: 'uppercase',
                color: '#ffffff',
              }}
            >
              <LuSparkles size={11} />
              <span>Vista previa en vivo · {BG_MODES.find((m) => m.id === config.style)?.title}</span>
            </span>

            <div style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>
              {DEMO_PALETTES.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setDemoPresetId(preset.id)}
                  style={{
                    padding: '4px 10px',
                    borderRadius: 999,
                    border: 'none',
                    background: demoPresetId === preset.id ? '#ffffff' : 'rgba(8,10,14,0.52)',
                    color: demoPresetId === preset.id ? '#090b10' : 'rgba(255,255,255,0.82)',
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {preset.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setPreviewPlaying((p) => !p)}
                aria-label={previewPlaying ? 'Pausar vista previa' : 'Reanudar vista previa'}
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 999,
                  border: 'none',
                  background: 'rgba(8,10,14,0.62)',
                  color: '#ffffff',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                {previewPlaying ? <LuPause size={12} /> : <LuPlay size={12} />}
              </button>
            </div>
          </div>

          <div>
            <p
              style={{
                margin: 0,
                fontFamily: "var(--font-bodoni), 'Bodoni Moda', Georgia, serif",
                fontSize: 'clamp(22px, 2.6vw, 32px)',
                fontWeight: 500,
                color: '#ffffff',
                lineHeight: 1.15,
              }}
            >
              {activeDemo.id === 'current' && liveTitle ? `${liveTitle}…` : activeDemo.sampleVerse}
            </p>
            <small style={{ color: 'rgba(255,255,255,0.66)', fontSize: 12 }}>
              {previewPlaying
                ? `Animando a ${config.speed.toFixed(2)}× · Saturación ${config.saturation.toFixed(2)}`
                : 'Pausado · desaceleración suave estilo Apple Music (0.08×)'}
            </small>
          </div>
        </div>
      </div>

      {/* 4 Background Mode Selector Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10 }}>
        {BG_MODES.map((m) => {
          const active = config.style === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => updateConfig({ style: m.id })}
              aria-pressed={active}
              style={{
                padding: '12px 14px',
                borderRadius: 12,
                border: active ? '1px solid #ffffff' : '1px solid rgba(255,255,255,0.10)',
                background: active ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.03)',
                textAlign: 'left',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                <strong style={{ fontSize: 13, color: '#ffffff' }}>{m.title}</strong>
                <span style={{ fontSize: 9.5, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.55)' }}>
                  {m.tag}
                </span>
              </div>
              <span style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.62)', lineHeight: 1.4 }}>{m.desc}</span>
            </button>
          );
        })}
      </div>

      {/* Fine-tune Sliders (Velocidad, Escala/Fluidez, Saturación) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 14 }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: 'rgba(255,255,255,0.78)' }}>
          <span style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Velocidad</span>
            <strong style={{ fontVariantNumeric: 'tabular-nums' }}>{config.speed.toFixed(2)}×</strong>
          </span>
          <input
            type="range"
            min={0.2}
            max={2.4}
            step={0.05}
            value={config.speed}
            onChange={(e) => updateConfig({ speed: Number(e.target.value) })}
          />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: 'rgba(255,255,255,0.78)' }}>
          <span style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Escala y fluidez</span>
            <strong style={{ fontVariantNumeric: 'tabular-nums' }}>{config.scale.toFixed(2)}</strong>
          </span>
          <input
            type="range"
            min={0.5}
            max={2.1}
            step={0.05}
            value={config.scale}
            onChange={(e) => updateConfig({ scale: Number(e.target.value) })}
          />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: 'rgba(255,255,255,0.78)' }}>
          <span style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Saturación</span>
            <strong style={{ fontVariantNumeric: 'tabular-nums' }}>{config.saturation.toFixed(2)}</strong>
          </span>
          <input
            type="range"
            min={0.5}
            max={1.9}
            step={0.05}
            value={config.saturation}
            onChange={(e) => updateConfig({ saturation: Number(e.target.value) })}
          />
        </label>
      </div>
    </section>
  );
}
