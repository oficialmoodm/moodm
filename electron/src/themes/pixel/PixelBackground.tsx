import { useMemo } from 'react';
import { useAppearance } from '../ThemeProvider';
import type { PixelSceneId } from '../theme-types';

const STARS = [
  { x: 18, y: 12, delay: '0s' },
  { x: 46, y: 24, delay: '0.7s' },
  { x: 78, y: 16, delay: '1.3s' },
  { x: 112, y: 28, delay: '0.4s' },
  { x: 148, y: 11, delay: '1.1s' },
  { x: 196, y: 20, delay: '0.9s' },
  { x: 238, y: 14, delay: '0.2s' },
  { x: 282, y: 26, delay: '1.5s' },
];

function MidnightRoomScene({ animate }: { animate: boolean }) {
  return (
    <svg
      viewBox="0 0 320 180"
      preserveAspectRatio="xMidYMid slice"
      shapeRendering="crispEdges"
      className="pixel-scene-svg"
      aria-hidden="true"
    >
      {/* Wall + Floor */}
      <rect x="0" y="0" width="320" height="142" fill="var(--pixel-bg)" />
      <rect x="0" y="142" width="320" height="38" fill="var(--pixel-surface)" />
      <rect x="0" y="140" width="320" height="2" fill="var(--pixel-border)" />

      {/* Wallpaper subtle brick/grid blocks */}
      {Array.from({ length: 16 }).map((_, i) => (
        <rect
          key={`w-${i}`}
          x={i * 22 + 4}
          y={18 + (i % 3) * 28}
          width="8"
          height="2"
          fill="var(--pixel-surface-raised)"
          opacity="0.45"
        />
      ))}

      {/* Large Night Window */}
      <rect x="194" y="18" width="96" height="86" fill="var(--pixel-border)" />
      <rect x="198" y="22" width="88" height="78" fill="#0B0D14" />
      {/* Stars & Pixel Moon inside Window */}
      <rect x="260" y="30" width="10" height="10" fill="var(--pixel-text)" />
      <rect x="256" y="32" width="4" height="6" fill="var(--pixel-text)" opacity="0.85" />
      <rect x="264" y="30" width="6" height="4" fill="#0B0D14" />
      <rect
        x="212"
        y="34"
        width="2"
        height="2"
        fill="var(--pixel-text)"
        className={animate ? 'pixel-star-twinkle' : undefined}
      />
      <rect
        x="234"
        y="46"
        width="2"
        height="2"
        fill="var(--pixel-accent)"
        className={animate ? 'pixel-star-twinkle-alt' : undefined}
      />
      <rect x="248" y="64" width="2" height="2" fill="var(--pixel-text-muted)" />
      {/* Distant silhouette roofs */}
      <rect x="198" y="80" width="22" height="20" fill="var(--pixel-surface)" />
      <rect x="220" y="72" width="18" height="28" fill="var(--pixel-surface-raised)" />
      <rect x="238" y="84" width="26" height="16" fill="var(--pixel-surface)" />
      <rect x="264" y="76" width="22" height="24" fill="var(--pixel-surface-raised)" />
      {/* Window Mullions */}
      <rect x="241" y="22" width="2" height="78" fill="var(--pixel-border)" />
      <rect x="198" y="60" width="88" height="2" fill="var(--pixel-border)" />
      <rect x="190" y="104" width="104" height="4" fill="var(--pixel-surface-raised)" />

      {/* Record Shelf Left */}
      <rect x="20" y="42" width="110" height="6" fill="var(--pixel-border)" />
      <rect x="26" y="18" width="6" height="24" fill="var(--pixel-surface-raised)" />
      <rect x="33" y="22" width="5" height="20" fill="var(--pixel-accent)" />
      <rect x="39" y="16" width="7" height="26" fill="var(--pixel-border)" />
      <rect x="47" y="20" width="6" height="22" fill="var(--pixel-surface)" />
      <rect x="54" y="24" width="5" height="18" fill="var(--pixel-text-muted)" />
      <rect x="64" y="26" width="14" height="16" fill="var(--pixel-surface-raised)" />
      <rect x="66" y="28" width="10" height="8" fill="var(--pixel-bg)" />

      {/* Turntable + Desk + Retro Lamp */}
      <rect x="16" y="114" width="132" height="28" fill="var(--pixel-surface-raised)" />
      <rect x="16" y="112" width="132" height="3" fill="var(--pixel-border)" />
      {/* Desk Lamp */}
      <rect x="28" y="108" width="14" height="4" fill="var(--pixel-border)" />
      <rect x="33" y="88" width="4" height="20" fill="var(--pixel-border)" />
      <rect x="33" y="86" width="14" height="4" fill="var(--pixel-border)" />
      <rect x="40" y="90" width="12" height="6" fill="var(--pixel-accent)" />
      <polygon
        points="40,96 52,96 60,112 32,112"
        fill="var(--pixel-accent)"
        opacity={animate ? '0.16' : '0.12'}
        className={animate ? 'pixel-lamp-pulse' : undefined}
      />

      {/* Pixel Turntable Box */}
      <rect x="74" y="98" width="46" height="14" fill="var(--pixel-surface)" />
      <rect x="74" y="96" width="46" height="2" fill="var(--pixel-border)" />
      <rect x="82" y="92" width="24" height="4" fill="#0B0D14" />
      <rect x="92" y="90" width="4" height="2" fill="var(--pixel-accent)" />
      <rect x="112" y="90" width="3" height="8" fill="var(--pixel-text-muted)" />
    </svg>
  );
}

function CityAfterDarkScene({ animate }: { animate: boolean }) {
  const towers = [
    { x: 0, w: 34, y: 74 },
    { x: 36, w: 28, y: 54 },
    { x: 66, w: 42, y: 66 },
    { x: 110, w: 32, y: 44 },
    { x: 144, w: 46, y: 62 },
    { x: 192, w: 36, y: 48 },
    { x: 230, w: 44, y: 70 },
    { x: 276, w: 44, y: 52 },
  ];

  return (
    <svg
      viewBox="0 0 320 180"
      preserveAspectRatio="xMidYMid slice"
      shapeRendering="crispEdges"
      className="pixel-scene-svg"
      aria-hidden="true"
    >
      <rect x="0" y="0" width="320" height="180" fill="var(--pixel-bg)" />

      {/* Crescent Moon */}
      <rect x="256" y="20" width="16" height="16" fill="var(--pixel-text)" />
      <rect x="262" y="18" width="12" height="12" fill="var(--pixel-bg)" />

      {/* Twinkling Pixel Stars */}
      {STARS.map((star, idx) => (
        <rect
          key={idx}
          x={star.x}
          y={star.y}
          width="2"
          height="2"
          fill={idx % 2 === 0 ? 'var(--pixel-text)' : 'var(--pixel-accent)'}
          style={animate ? { animationDelay: star.delay } : undefined}
          className={animate ? 'pixel-star-twinkle' : undefined}
        />
      ))}

      {/* Back skyline layer */}
      {towers.map((t, idx) => (
        <g key={idx}>
          <rect
            x={t.x}
            y={t.y}
            width={t.w}
            height={180 - t.y}
            fill={idx % 2 === 0 ? 'var(--pixel-surface)' : 'var(--pixel-surface-raised)'}
          />
          <rect x={t.x} y={t.y} width={t.w} height="2" fill="var(--pixel-border)" />
          {Array.from({ length: 4 }).map((_, row) =>
            Array.from({ length: Math.max(2, Math.floor((t.w - 8) / 8)) }).map(
              (__, col) => {
                const lit = (idx + row * 3 + col * 5) % 4 === 0;
                return (
                  <rect
                    key={`${row}-${col}`}
                    x={t.x + 6 + col * 8}
                    y={t.y + 10 + row * 12}
                    width="4"
                    height="6"
                    fill={lit ? 'var(--pixel-accent)' : 'var(--pixel-bg)'}
                    opacity={lit ? 0.72 : 0.6}
                  />
                );
              },
            ),
          )}
        </g>
      ))}
    </svg>
  );
}

function RecordArchiveScene({ animate }: { animate: boolean }) {
  return (
    <svg
      viewBox="0 0 320 180"
      preserveAspectRatio="xMidYMid slice"
      shapeRendering="crispEdges"
      className="pixel-scene-svg"
      aria-hidden="true"
    >
      <rect x="0" y="0" width="320" height="180" fill="var(--pixel-bg)" />

      {/* Three shelf rows */}
      {[38, 86, 134].map((y, rowIdx) => (
        <g key={y}>
          <rect x="16" y={y} width="288" height="4" fill="var(--pixel-border)" />
          {Array.from({ length: 24 }).map((_, i) => {
            const h = 22 + ((i * 7 + rowIdx * 5) % 10);
            const isAccent = (i + rowIdx) % 7 === 0;
            return (
              <rect
                key={i}
                x={22 + i * 11}
                y={y - h}
                width="8"
                height={h}
                fill={
                  isAccent
                    ? 'var(--pixel-accent)'
                    : i % 2 === 0
                      ? 'var(--pixel-surface)'
                      : 'var(--pixel-surface-raised)'
                }
                opacity={isAccent ? 0.5 : 0.9}
              />
            );
          })}
        </g>
      ))}

      {/* Hanging lamp center */}
      <rect x="159" y="0" width="2" height="22" fill="var(--pixel-border)" />
      <rect x="148" y="22" width="24" height="6" fill="var(--pixel-surface-raised)" />
      <rect x="154" y="28" width="12" height="4" fill="var(--pixel-accent)" />
      <polygon
        points="148,32 172,32 220,170 100,170"
        fill="var(--pixel-accent)"
        opacity={animate ? '0.09' : '0.07'}
        className={animate ? 'pixel-lamp-pulse' : undefined}
      />
    </svg>
  );
}

function QuietForestScene({ animate }: { animate: boolean }) {
  const pines = [14, 40, 68, 96, 134, 174, 212, 246, 282, 304];

  return (
    <svg
      viewBox="0 0 320 180"
      preserveAspectRatio="xMidYMid slice"
      shapeRendering="crispEdges"
      className="pixel-scene-svg"
      aria-hidden="true"
    >
      <rect x="0" y="0" width="320" height="180" fill="var(--pixel-bg)" />

      {/* Stars + Moon */}
      <rect x="44" y="22" width="14" height="14" fill="var(--pixel-text)" />
      <rect x="48" y="20" width="10" height="10" fill="var(--pixel-bg)" />
      {STARS.map((star, idx) => (
        <rect
          key={idx}
          x={star.x}
          y={star.y + 6}
          width="2"
          height="2"
          fill="var(--pixel-text-muted)"
          className={animate ? 'pixel-star-twinkle' : undefined}
          style={animate ? { animationDelay: star.delay } : undefined}
        />
      ))}

      {/* Ridge silhouette */}
      <rect x="0" y="132" width="320" height="48" fill="var(--pixel-surface)" />

      {/* Pixel Pine Trees */}
      {pines.map((x, idx) => {
        const base = 148 + (idx % 3) * 8;
        const color =
          idx % 2 === 0
            ? 'var(--pixel-surface-raised)'
            : 'var(--pixel-border)';
        return (
          <g key={x}>
            <rect x={x - 2} y={base - 6} width="4" height="12" fill="var(--pixel-bg)" />
            <rect x={x - 14} y={base - 18} width="28" height="12" fill={color} />
            <rect x={x - 10} y={base - 30} width="20" height="12" fill={color} />
            <rect x={x - 6} y={base - 40} width="12" height="10" fill={color} />
            <rect x={x - 2} y={base - 48} width="4" height="8" fill={color} />
          </g>
        );
      })}
    </svg>
  );
}

const SCENE_COMPONENTS: Record<PixelSceneId, typeof MidnightRoomScene> = {
  'midnight-room': MidnightRoomScene,
  'city-after-dark': CityAfterDarkScene,
  'record-archive': RecordArchiveScene,
  'quiet-forest': QuietForestScene,
};

export function PixelBackground() {
  const { settings, isPixelEdition, isDocumentVisible } = useAppearance();

  const shouldAnimate =
    isPixelEdition &&
    settings.animatedBackground &&
    !settings.reduceMotion &&
    isDocumentVisible;

  const SceneComponent = useMemo(
    () => SCENE_COMPONENTS[settings.pixelScene] || MidnightRoomScene,
    [settings.pixelScene],
  );

  if (!isPixelEdition) return null;

  return (
    <div
      className="pixel-background-stage"
      data-scene={settings.pixelScene}
      data-animated={shouldAnimate ? 'true' : 'false'}
      aria-hidden="true"
    >
      <SceneComponent animate={shouldAnimate} />
      <div className="pixel-background-scrim" />
    </div>
  );
}
