import React, { useRef, useState } from 'react';
import { motion, useSpring } from 'framer-motion';

/**
 * 1. SoundPrism3D — Interactive multi-faceted 3D luminous crystal prism + orbital rings for Prologue
 */
export const SoundPrism3D: React.FC<{
  colors: [string, string, string];
  onPulse?: () => void;
}> = ({ colors, onPulse }) => {
  const dragRef = useRef<{ x: number; y: number } | null>(null);
  const rotX = useSpring(-16, { stiffness: 180, damping: 20 });
  const rotY = useSpring(28, { stiffness: 180, damping: 20 });
  const [spinBoost, setSpinBoost] = useState(false);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    dragRef.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    e.stopPropagation();
    const dx = e.clientX - dragRef.current.x;
    const dy = e.clientY - dragRef.current.y;
    rotY.set(28 + dx * 0.9);
    rotX.set(Math.max(-65, Math.min(65, -16 - dy * 0.7)));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    dragRef.current = null;
    setSpinBoost((b) => !b);
    onPulse?.();
  };

  const faceStyle = (transform: string, bg: string): React.CSSProperties => ({
    position: 'absolute',
    inset: 18,
    borderRadius: 16,
    background: bg,
    border: '1px solid rgba(255, 255, 255, 0.34)',
    boxShadow: 'inset 0 0 24px rgba(255,255,255,0.18), 0 0 28px rgba(0,0,0,0.35)',
    backdropFilter: 'blur(6px)',
    transform,
    backfaceVisibility: 'visible',
  });

  return (
    <div
      data-interactive
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      title="Arrastra para rotar el prisma 3D o toca para emitir pulso"
      style={{
        position: 'relative',
        width: 148,
        height: 148,
        perspective: 780,
        cursor: 'grab',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        margin: '4px 0',
      }}
    >
      {/* Outer 3D Gyroscope Rings */}
      <motion.div
        animate={{ rotateZ: 360, rotateX: 66 }}
        transition={{ repeat: Infinity, ease: 'linear', duration: spinBoost ? 4 : 12 }}
        style={{
          position: 'absolute',
          inset: 4,
          borderRadius: '50%',
          border: '1px solid rgba(255,255,255,0.26)',
          boxShadow: `0 0 24px ${colors[0]}66`,
          pointerEvents: 'none',
        }}
      />
      <motion.div
        animate={{ rotateZ: -360, rotateY: 62 }}
        transition={{ repeat: Infinity, ease: 'linear', duration: spinBoost ? 5 : 15 }}
        style={{
          position: 'absolute',
          inset: 12,
          borderRadius: '50%',
          border: '1px dashed rgba(255,255,255,0.22)',
          pointerEvents: 'none',
        }}
      />

      {/* Interactive 3D Crystal Cube-Prism Core */}
      <motion.div
        animate={{ rotateY: spinBoost ? [0, 360] : [0, 18, 0] }}
        transition={{
          repeat: Infinity,
          duration: spinBoost ? 5.5 : 9,
          ease: 'easeInOut',
        }}
        style={{
          width: 108,
          height: 108,
          position: 'relative',
          transformStyle: 'preserve-3d',
          rotateX: rotX,
          rotateY: rotY,
        }}
      >
        <div
          style={faceStyle(
            'translateZ(36px)',
            `linear-gradient(135deg, ${colors[0]}cc, rgba(255,255,255,0.16))`,
          )}
        />
        <div
          style={faceStyle(
            'rotateY(180deg) translateZ(36px)',
            `linear-gradient(135deg, ${colors[1]}cc, rgba(255,255,255,0.12))`,
          )}
        />
        <div
          style={faceStyle(
            'rotateY(90deg) translateZ(36px)',
            `linear-gradient(135deg, ${colors[2]}cc, ${colors[0]}88)`,
          )}
        />
        <div
          style={faceStyle(
            'rotateY(-90deg) translateZ(36px)',
            `linear-gradient(135deg, ${colors[0]}aa, ${colors[2]}aa)`,
          )}
        />
        <div
          style={faceStyle(
            'rotateX(90deg) translateZ(36px)',
            'radial-gradient(circle, rgba(255,255,255,0.45), rgba(255,255,255,0.06))',
          )}
        />
        <div
          style={faceStyle(
            'rotateX(-90deg) translateZ(36px)',
            `linear-gradient(135deg, ${colors[1]}aa, #0b0b0d)`,
          )}
        />
      </motion.div>
    </div>
  );
};

/**
 * 2. VinylTurntable3D — Interactive 3D perspective turntable platter, tonearm, sleeve & spinning LP
 */
export const VinylTurntable3D: React.FC<{
  coverUrl?: string;
  title?: string;
  accentColor: string;
  boost: boolean;
  onToggleBoost: () => void;
}> = ({ coverUrl, title, accentColor, boost, onToggleBoost }) => {
  const tiltX = useSpring(22, { stiffness: 170, damping: 22 });
  const tiltY = useSpring(-12, { stiffness: 170, damping: 22 });

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    tiltX.set(16 + (0.5 - ny) * 22);
    tiltY.set(-8 + (nx - 0.5) * 26);
  };

  return (
    <div
      data-interactive
      onPointerMove={handleMove}
      onPointerLeave={() => {
        tiltX.set(22);
        tiltY.set(-12);
      }}
      onClick={(e) => {
        e.stopPropagation();
        onToggleBoost();
      }}
      title="Mueve para inclinar en 3D · Toca para cambiar RPM (33⅓ ↔ 78)"
      style={{
        perspective: 920,
        width: 268,
        height: 204,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: 'pointer',
      }}
    >
      <motion.div
        style={{
          position: 'relative',
          width: 252,
          height: 186,
          transformStyle: 'preserve-3d',
          rotateX: tiltX,
          rotateY: tiltY,
        }}
      >
        {/* 3D Brushed Plinth Base */}
        <div
          style={{
            position: 'absolute',
            inset: '14px 6px 6px 6px',
            borderRadius: 22,
            background: 'linear-gradient(145deg, rgba(28,28,34,0.95), rgba(12,12,15,0.98))',
            border: '1px solid rgba(255,255,255,0.18)',
            boxShadow: '0 28px 54px rgba(0,0,0,0.72), inset 0 1px 0 rgba(255,255,255,0.2)',
            transform: 'translateZ(-14px)',
          }}
        />

        {/* Floating Album Cover Sleeve in 3D foreground */}
        <div
          style={{
            position: 'absolute',
            left: 10,
            top: 14,
            width: 146,
            height: 146,
            borderRadius: 14,
            overflow: 'hidden',
            border: '1px solid rgba(255,255,255,0.26)',
            boxShadow: '0 20px 42px rgba(0,0,0,0.68)',
            background: '#18181b',
            transform: 'translateZ(20px) rotateY(8deg)',
          }}
        >
          {coverUrl ? (
            <img
              src={coverUrl}
              alt={title || ''}
              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            />
          ) : (
            <div style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center', fontSize: 32 }}>
              ♪
            </div>
          )}
        </div>

        {/* Spinning Grooved 3D Vinyl Record */}
        <motion.div
          animate={{ rotate: 360 }}
          transition={{
            repeat: Infinity,
            ease: 'linear',
            duration: boost ? 1.35 : 5.4,
          }}
          style={{
            position: 'absolute',
            right: 12,
            top: 15,
            width: 146,
            height: 146,
            borderRadius: '50%',
            background:
              'repeating-radial-gradient(circle at center, #111215 0px, #111215 2.5px, #25272c 3.5px, #101114 5.5px)',
            border: '1px solid rgba(255,255,255,0.22)',
            boxShadow: `0 14px 34px rgba(0,0,0,0.65), 0 0 24px ${accentColor}55`,
            transform: 'translateZ(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {/* Specular Vinyl Conic Sheen */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              borderRadius: '50%',
              background:
                'conic-gradient(from 30deg, transparent 0deg, rgba(255,255,255,0.16) 35deg, transparent 75deg, transparent 180deg, rgba(255,255,255,0.14) 215deg, transparent 255deg)',
              pointerEvents: 'none',
            }}
          />
          <div
            style={{
              width: 50,
              height: 50,
              borderRadius: '50%',
              overflow: 'hidden',
              border: '2px solid rgba(255,255,255,0.32)',
              background: accentColor,
              position: 'relative',
            }}
          >
            {coverUrl && (
              <img
                src={coverUrl}
                alt=""
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            )}
          </div>
        </motion.div>

        {/* Metallic Tonearm in 3D space */}
        <div
          style={{
            position: 'absolute',
            right: 10,
            top: 20,
            width: 8,
            height: 92,
            borderRadius: 999,
            background: 'linear-gradient(90deg, #d4d4d8, #71717a)',
            transformOrigin: 'top center',
            transform: `translateZ(26px) rotate(${boost ? 24 : 18}deg)`,
            boxShadow: '0 6px 14px rgba(0,0,0,0.5)',
            pointerEvents: 'none',
          }}
        />

        {/* RPM Strobe Pill */}
        <span
          style={{
            position: 'absolute',
            right: 18,
            bottom: 12,
            transform: 'translateZ(28px)',
            padding: '2px 8px',
            borderRadius: 999,
            background: 'rgba(0,0,0,0.72)',
            border: '1px solid rgba(255,255,255,0.2)',
            fontSize: 9.5,
            fontFamily: "'Geist Mono', monospace",
            color: boost ? '#9ef0ba' : '#f4f1ea',
          }}
        >
          {boost ? '78 RPM · TURBO' : '33⅓ RPM · 3D'}
        </span>
      </motion.div>
    </div>
  );
};

/**
 * 3. AlbumJewelCase3D — Interactive 360° rotatable 3D Album Case with front cover, spine & back plate
 */
export const AlbumJewelCase3D: React.FC<{
  coverUrl?: string;
  albumTitle: string;
  artistName: string;
  minutes: number;
  plays: number;
  accentColor: string;
}> = ({ coverUrl, albumTitle, artistName, minutes, plays, accentColor }) => {
  const [flipped, setFlipped] = useState(false);
  const dragStartRef = useRef<number | null>(null);
  const baseAngleRef = useRef(-18);
  const rotY = useSpring(-18, { stiffness: 160, damping: 21 });
  const rotX = useSpring(8, { stiffness: 160, damping: 21 });

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    dragStartRef.current = e.clientX;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartRef.current === null) return;
    e.stopPropagation();
    const dx = e.clientX - dragStartRef.current;
    rotY.set(baseAngleRef.current + dx * 0.95);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (dragStartRef.current !== null && Math.abs(e.clientX - dragStartRef.current) < 6) {
      const nextFlip = !flipped;
      setFlipped(nextFlip);
      baseAngleRef.current = nextFlip ? 164 : -18;
      rotY.set(baseAngleRef.current);
    } else {
      baseAngleRef.current = rotY.get();
    }
    dragStartRef.current = null;
  };

  return (
    <div
      data-interactive
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      title="Arrastra en 360° o toca para voltear la caja 3D del álbum"
      style={{
        perspective: 1000,
        width: 210,
        height: 204,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: 'grab',
        margin: '2px auto',
      }}
    >
      <motion.div
        style={{
          width: 176,
          height: 176,
          position: 'relative',
          transformStyle: 'preserve-3d',
          rotateX: rotX,
          rotateY: rotY,
        }}
      >
        {/* Front Jewel Cover */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            borderRadius: 14,
            overflow: 'hidden',
            transform: 'translateZ(12px)',
            backfaceVisibility: 'hidden',
            border: '1px solid rgba(255,255,255,0.32)',
            boxShadow: `0 24px 50px rgba(0,0,0,0.68), 0 0 32px ${accentColor}44`,
            background: '#16161a',
          }}
        >
          {coverUrl ? (
            <img
              src={coverUrl}
              alt={albumTitle}
              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            />
          ) : (
            <div
              style={{
                width: '100%',
                height: '100%',
                background: `linear-gradient(135deg, ${accentColor}, #141418)`,
                display: 'grid',
                placeItems: 'center',
                fontSize: 40,
              }}
            >
              💿
            </div>
          )}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background:
                'linear-gradient(125deg, rgba(255,255,255,0.26) 0%, transparent 38%, rgba(255,255,255,0.06) 100%)',
              pointerEvents: 'none',
            }}
          />
        </div>

        {/* Back Tracklist & Telemetry Plate */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            borderRadius: 14,
            padding: 16,
            boxSizing: 'border-box',
            transform: 'rotateY(180deg) translateZ(12px)',
            backfaceVisibility: 'hidden',
            background: `linear-gradient(155deg, #17171c, ${accentColor}66)`,
            border: '1px solid rgba(255,255,255,0.28)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            textAlign: 'left',
          }}
        >
          <div>
            <span style={{ fontSize: 9.5, letterSpacing: '0.18em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.64)' }}>
              EDICIÓN DE ARCHIVO 3D
            </span>
            <strong style={{ display: 'block', fontSize: 14, marginTop: 6, lineHeight: 1.25 }}>
              {albumTitle}
            </strong>
            <small style={{ color: 'rgba(244,241,234,0.72)', fontSize: 11.5 }}>{artistName}</small>
          </div>
          <div style={{ borderTop: '1px solid rgba(255,255,255,0.16)', paddingTop: 8, fontSize: 11, fontFamily: "'Geist Mono', monospace" }}>
            <div>{minutes} MIN ESCUCHADOS</div>
            <div style={{ color: 'rgba(255,255,255,0.68)' }}>{plays} SESIONES VERIFICADAS</div>
          </div>
        </div>

        {/* Left 3D Spine */}
        <div
          style={{
            position: 'absolute',
            top: 2,
            bottom: 2,
            left: -12,
            width: 24,
            background: 'linear-gradient(180deg, rgba(255,255,255,0.28), rgba(24,24,28,0.95))',
            border: '1px solid rgba(255,255,255,0.22)',
            transform: 'rotateY(-90deg)',
          }}
        />
        {/* Right 3D Edge */}
        <div
          style={{
            position: 'absolute',
            top: 2,
            bottom: 2,
            right: -12,
            width: 24,
            background: 'rgba(20,20,24,0.92)',
            border: '1px solid rgba(255,255,255,0.16)',
            transform: 'rotateY(90deg)',
          }}
        />
      </motion.div>
    </div>
  );
};

/**
 * 4. ArchetypeTrophy3D — Interactive 3D Metallic/Holographic Medallion Totem
 */
export const ArchetypeTrophy3D: React.FC<{
  colors: [string, string, string];
  year: number;
  onBurst?: () => void;
}> = ({ colors, year, onBurst }) => {
  const rotY = useSpring(0, { stiffness: 150, damping: 18 });
  const dragXRef = useRef<number | null>(null);

  return (
    <div
      data-interactive
      onPointerDown={(e) => {
        e.stopPropagation();
        dragXRef.current = e.clientX;
      }}
      onPointerMove={(e) => {
        if (dragXRef.current === null) return;
        e.stopPropagation();
        rotY.set((e.clientX - dragXRef.current) * 1.2);
      }}
      onPointerUp={(e) => {
        e.stopPropagation();
        dragXRef.current = null;
        onBurst?.();
      }}
      title="Arrastra o toca tu insignia 3D"
      style={{
        perspective: 800,
        width: 112,
        height: 112,
        margin: '0 auto 4px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: 'grab',
      }}
    >
      <motion.div
        animate={{ rotateY: [0, 360] }}
        transition={{ repeat: Infinity, ease: 'linear', duration: 14 }}
        style={{
          width: 92,
          height: 92,
          position: 'relative',
          transformStyle: 'preserve-3d',
          rotateY: rotY,
        }}
      >
        {/* Medallion Front */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            borderRadius: '50%',
            transform: 'translateZ(8px)',
            background: `conic-gradient(from 45deg, ${colors[0]}, #f4f1ea, ${colors[1]}, ${colors[2]}, ${colors[0]})`,
            border: '2px solid rgba(255,255,255,0.55)',
            boxShadow: `0 12px 32px rgba(0,0,0,0.55), 0 0 26px ${colors[0]}77`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <div
            style={{
              width: 66,
              height: 66,
              borderRadius: '50%',
              background: 'radial-gradient(circle at 35% 30%, #27272f, #0d0d11)',
              border: '1px solid rgba(255,255,255,0.34)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              fontFamily: "'Geist Mono', monospace",
            }}
          >
            <span style={{ fontSize: 9, letterSpacing: '0.16em', color: 'rgba(255,255,255,0.68)' }}>MOODM</span>
            <strong style={{ fontSize: 13, color: '#ffffff' }}>{year}</strong>
          </div>
        </div>

        {/* Medallion Back */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            borderRadius: '50%',
            transform: 'rotateY(180deg) translateZ(8px)',
            background: `linear-gradient(135deg, ${colors[1]}, #121216)`,
            border: '2px solid rgba(255,255,255,0.45)',
            display: 'grid',
            placeItems: 'center',
            fontSize: 20,
          }}
        >
          ✦
        </div>

        {/* Orbital Halo */}
        <div
          style={{
            position: 'absolute',
            inset: -10,
            borderRadius: '50%',
            border: '1px solid rgba(255,255,255,0.28)',
            transform: 'rotateX(72deg)',
            pointerEvents: 'none',
          }}
        />
      </motion.div>
    </div>
  );
};
