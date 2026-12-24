import { useState } from 'react';
import { useAppearance } from '@/themes/ThemeProvider';
import { writeBackgroundDisplayConfig } from '@/features/moodm/AppleMusicLyricsBg';
import {
  PIXEL_PALETTES,
  PIXEL_PLAYER_STYLES,
  PIXEL_SCENES,
  type PixelPalette,
} from '@/themes/theme-types';

const PALETTE_ORDER: readonly PixelPalette[] = [
  'midnight',
  'warm-crt',
  'moss',
  'mono',
];

export function PixelEditionSettings() {
  const {
    settings,
    isPixelEdition,
    setTheme,
    updatePixelSettings,
    resetAppearance,
  } = useAppearance();
  const [resetDone, setResetDone] = useState(false);

  const handleFullReset = () => {
    resetAppearance();
    try {
      writeBackgroundDisplayConfig({ style: 'apple-fluid', speed: 1, scale: 1, saturation: 1 });
      localStorage.removeItem('moodm_interface_palette');
      localStorage.setItem('moodm_auto_cover_palette', 'true');
      localStorage.setItem('moodm_interactive_bg', 'true');
      localStorage.setItem('moodm_lyric_size', 'normal');
      window.dispatchEvent(new Event('moodm:settings-changed'));
      window.dispatchEvent(new Event('moodm:appearance-changed'));
    } catch {}
    setResetDone(true);
    window.setTimeout(() => setResetDone(false), 2600);
  };

  return (
    <section
      className="pixel-edition-panel"
      aria-label="Moodm Pixel Edition"
      data-testid="pixel-edition-settings"
    >
      <div className="pixel-edition-header">
        <div>
          <span className="pixel-edition-kicker">Apariencia · 256 Pixeles</span>
          <h3 style={{ margin: '2px 0 4px', fontSize: 17 }}>
            Moodm Edición 256 Pixeles
          </h3>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            Diseño contemporáneo en alta definición con el fondo ambiental desvanecido original y controles modernos en cristal.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button
            type="button"
            className="moodm-btn"
            aria-pressed={isPixelEdition}
            onClick={() => setTheme(isPixelEdition ? 'default' : 'pixel')}
            style={{
              padding: '8px 14px',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {isPixelEdition ? 'Pixel Edition: Activo' : 'Activar Pixel Edition'}
          </button>

          <button
            type="button"
            className="moodm-btn"
            onClick={handleFullReset}
            style={{ padding: '8px 12px', cursor: 'pointer' }}
          >
            {resetDone ? '✓ Apariencia restablecida' : 'Restablecer apariencia predeterminada'}
          </button>
        </div>
      </div>

      {/* Paletas oficiales */}
      <div>
        <strong style={{ display: 'block', fontSize: 13, marginBottom: 8 }}>
          Paleta oficial de Pixel Edition
        </strong>
        <div className="pixel-palette-grid" role="radiogroup" aria-label="Paletas de Pixel Edition">
          {PALETTE_ORDER.map((paletteId) => {
            const palette = PIXEL_PALETTES[paletteId];
            const selected = settings.pixelPalette === palette.id;
            return (
              <button
                key={palette.id}
                type="button"
                role="radio"
                aria-checked={selected}
                className={`pixel-palette-card ${selected ? 'selected' : ''}`}
                onClick={() => updatePixelSettings({ pixelPalette: palette.id })}
              >
                <div className="pixel-swatch-strip" aria-hidden="true">
                  {palette.swatch.map((hex, i) => (
                    <span key={`${palette.id}-${i}`} style={{ backgroundColor: hex }} />
                  ))}
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', gap: 8 }}>
                  <strong style={{ fontSize: 13 }}>{palette.name}</strong>
                  {selected && (
                    <span style={{ fontSize: 11, fontWeight: 700 }}>ACTIVA</span>
                  )}
                </div>
                <small style={{ fontSize: 11.5 }}>{palette.subtitle}</small>
              </button>
            );
          })}
        </div>
      </div>

      {/* Estilo del reproductor */}
      <div>
        <strong style={{ display: 'block', fontSize: 13, marginBottom: 8 }}>
          Estilo del reproductor pixelado
        </strong>
        <div className="pixel-option-grid" role="radiogroup" aria-label="Estilo del reproductor pixelado">
          {PIXEL_PLAYER_STYLES.map((styleOpt) => {
            const selected = settings.pixelPlayerStyle === styleOpt.id;
            return (
              <button
                key={styleOpt.id}
                type="button"
                role="radio"
                aria-checked={selected}
                className={`pixel-choice-btn ${selected ? 'selected' : ''}`}
                onClick={() => updatePixelSettings({ pixelPlayerStyle: styleOpt.id })}
              >
                <strong style={{ fontSize: 13 }}>{styleOpt.name}</strong>
                <small style={{ fontSize: 11.5 }}>{styleOpt.description}</small>
              </button>
            );
          })}
        </div>
      </div>

      {/* Escenario nocturno */}
      <div>
        <strong style={{ display: 'block', fontSize: 13, marginBottom: 8 }}>
          Escenario decorativo nocturno
        </strong>
        <div className="pixel-option-grid" role="radiogroup" aria-label="Escenario decorativo nocturno">
          {PIXEL_SCENES.map((sceneOpt) => {
            const selected = settings.pixelScene === sceneOpt.id;
            return (
              <button
                key={sceneOpt.id}
                type="button"
                role="radio"
                aria-checked={selected}
                className={`pixel-choice-btn ${selected ? 'selected' : ''}`}
                onClick={() => updatePixelSettings({ pixelScene: sceneOpt.id })}
              >
                <strong style={{ fontSize: 13 }}>{sceneOpt.name}</strong>
                <small style={{ fontSize: 11.5 }}>{sceneOpt.description}</small>
              </button>
            );
          })}
        </div>
      </div>

      {/* Opciones modulares */}
      <div className="pixel-toggles-grid">
        <label className="pixel-toggle-row">
          <div>
            <strong style={{ display: 'block', fontSize: 12.5 }}>Tipografía pixelada</strong>
            <small style={{ fontSize: 11 }}>Encabezados, badges e indicadores retro.</small>
          </div>
          <input
            type="checkbox"
            checked={settings.pixelFont}
            onChange={(e) => updatePixelSettings({ pixelFont: e.target.checked })}
          />
        </label>

        <label className="pixel-toggle-row">
          <div>
            <strong style={{ display: 'block', fontSize: 12.5 }}>Escenario animado</strong>
            <small style={{ fontSize: 11 }}>Estrellas y lámparas por fotogramas.</small>
          </div>
          <input
            type="checkbox"
            checked={settings.animatedBackground}
            onChange={(e) =>
              updatePixelSettings({ animatedBackground: e.target.checked })
            }
          />
        </label>

        <label className="pixel-toggle-row">
          <div>
            <strong style={{ display: 'block', fontSize: 12.5 }}>Pixelar portadas musicales</strong>
            <small style={{ fontSize: 11 }}>Renderizado nítido por bloques en carátulas.</small>
          </div>
          <input
            type="checkbox"
            checked={settings.pixelateCovers}
            onChange={(e) =>
              updatePixelSettings({ pixelateCovers: e.target.checked })
            }
          />
        </label>

        <label className="pixel-toggle-row">
          <div>
            <strong style={{ display: 'block', fontSize: 12.5 }}>Letras progresivas</strong>
            <small style={{ fontSize: 11 }}>Aparición escalonada al cambiar de verso.</small>
          </div>
          <input
            type="checkbox"
            checked={settings.progressiveLyrics}
            onChange={(e) =>
              updatePixelSettings({ progressiveLyrics: e.target.checked })
            }
          />
        </label>

        <label className="pixel-toggle-row">
          <div>
            <strong style={{ display: 'block', fontSize: 12.5 }}>Reducir movimiento</strong>
            <small style={{ fontSize: 11 }}>Detiene animaciones retro de sprites y fondos.</small>
          </div>
          <input
            type="checkbox"
            checked={settings.reduceMotion}
            onChange={(e) =>
              updatePixelSettings({ reduceMotion: e.target.checked })
            }
          />
        </label>
      </div>
    </section>
  );
}
