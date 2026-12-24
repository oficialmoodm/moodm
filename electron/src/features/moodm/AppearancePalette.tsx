import { useState } from 'react';
import type { Palette } from './atmosphere';

export const interfacePalettes = [
  { name: 'Salvia', color: '#b3c5b9', rgb: [179, 197, 185] },
  { name: 'Pizarra', color: '#adbfce', rgb: [173, 191, 206] },
  { name: 'Lavanda', color: '#bdb5ce', rgb: [189, 181, 206] },
  { name: 'Arcilla', color: '#c8b3ad', rgb: [200, 179, 173] },
  { name: 'Perla', color: '#c6c9c7', rgb: [198, 201, 199] },
] as const;

export function readInterfacePalette(): Palette {
  let name = '';
  try { name = localStorage.getItem('moodm.interface.palette') || ''; } catch {}
  const choice = interfacePalettes.find(p => p.name === name) || interfacePalettes[0];
  return { primary: [...choice.rgb], secondary: [...choice.rgb] };
}

/** Retain the cover hue while limiting saturation and maintaining readable controls. */
export function softenPalette(palette: Palette): Palette {
  const soften = (rgb: readonly number[]): [number, number, number] => {
    const gray = (rgb[0] + rgb[1] + rgb[2]) / 3;
    return rgb.map(c => Math.round(Math.max(145, Math.min(215, 179 + (c - gray) * .27)))) as [number, number, number];
  };
  return { primary: soften(palette.primary), secondary: soften(palette.secondary) };
}

export function AppearancePalette() {
  const [selected, setSelected] = useState(() => {
    try { return localStorage.getItem('moodm.interface.palette') || 'Salvia'; } catch { return 'Salvia'; }
  });
  const [error, setError] = useState('');
  return <section className="appearance-palette" aria-label="Paleta de la interfaz">
    <h3>Tu paleta</h3>
    <p className="muted">Colores suaves para botones, iconos, gráficas y controles. Elige uno para usar un color fijo.</p>
    <div className="appearance-swatches">
      {interfacePalettes.map(p => <button key={p.name} type="button" aria-pressed={selected === p.name}
        onClick={() => {
          try {
            localStorage.setItem('moodm.interface.palette', p.name);
            localStorage.setItem('moodm_auto_cover_palette', 'false');
            setSelected(p.name); setError('');
            window.dispatchEvent(new Event('moodm:settings-changed'));
          } catch { setError('No se pudo guardar la paleta.'); }
        }}><span style={{ background: p.color }} /><strong>{p.name}</strong></button>)}
    </div>
    {error && <p role="status">{error}</p>}
  </section>;
}
