"use client";

import React, { useState } from "react";

export type WebMedalTier = "copper" | "silver" | "gold" | "obsidian";

const MEDAL_GLYPHS: readonly string[] = [
  "M12 2L14.9 8.6L22 9.3L16.6 14L18.2 21L12 17.3L5.8 21L7.4 14L2 9.3L9.1 8.6L12 2Z",
  "M12 3C7.03 3 3 7.03 3 12C3 16.97 7.03 21 12 21C16.97 21 21 16.97 21 12C21 7.03 16.97 3 12 3ZM12 7V12.4L15.6 14.5",
  "M12 2L14.5 9.5L22 12L14.5 14.5L12 22L9.5 14.5L2 12L9.5 9.5L12 2Z",
  "M12 3V15.5A3.5 3.5 0 1 1 9.5 12.2M12 3L19 5V9L12 7",
  "M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5A7.5 7.5 0 1 0 19.5 14.5Z",
  "M12 3V5M12 19V21M4.93 4.93L6.34 6.34M17.66 17.66L19.07 19.07M2 12H4M20 12H22M7 15A5 5 0 1 1 17 15",
  "M17 2L21 6L17 10M3 11V9A4 4 0 0 1 7 5H21M7 22L3 18L7 14M21 13V15A4 4 0 0 1 17 19H3",
  "M12 3C7 3 3 7 3 12C3 17 7 21 12 21C17 21 21 17 21 12C21 7 17 3 12 3ZM12 9A3 3 0 1 1 12 15A3 3 0 1 1 12 9Z",
  "M3 6L9 3L15 6L21 3V18L15 21L9 18L3 21V6ZM9 3V18M15 6V21",
  "M4 13H7L9.5 6L13 18L15.5 10L17.5 13H20",
  "M12 2L19 6.5V17.5L12 22L5 17.5V6.5L12 2ZM12 8V16M8 10.5L16 14.5",
  "M12 21.35L10.55 20.03C5.4 15.36 2 12.27 2 8.5A5.5 5.5 0 0 1 12 5.09A5.5 5.5 0 0 1 22 8.5C22 12.27 18.6 15.36 13.45 20.04L12 21.35Z",
  "M4 5H10V11H4V5ZM14 5H20V11H14V5ZM4 15H10V21H4V15ZM14 15H20V21H14V15Z",
  "M12 2A10 10 0 1 0 12 22A10 10 0 1 0 12 2ZM2 12H22M12 2A14 14 0 0 1 16 12A14 14 0 0 1 12 22A14 14 0 0 1 8 12A14 14 0 0 1 12 2Z",
  "M5 6H19V20H5V6ZM8 3V6M16 3V6M5 10H19M9 14L11.2 16.2L15.5 12",
  "M4 17L6 7L12 12L18 7L20 17H4Z",
];

function tierOf(index: number): WebMedalTier {
  if ([7, 10, 14, 15].includes(index)) return "obsidian";
  if ([1, 2, 11, 13].includes(index)) return "gold";
  if ([3, 5, 8, 9].includes(index)) return "silver";
  return "copper";
}

export function MedalBadge3D({
  index,
  title,
  unlocked,
  compact = false,
}: {
  index: number;
  title: string;
  unlocked: boolean;
  compact?: boolean;
}) {
  const [tilt, setTilt] = useState<{ rx: number; ry: number; lx: number; ly: number } | null>(null);
  const [flipped, setFlipped] = useState(false);

  const tier = tierOf(index);
  const iconPath = MEDAL_GLYPHS[index % MEDAL_GLYPHS.length];
  const roman = String(index + 1).padStart(2, "0");

  const stageStyle = {
    "--medal-delay": `${-((index * 0.43) % 4).toFixed(2)}s`,
    "--rx": `${tilt ? tilt.rx : 0}deg`,
    "--ry": `${(tilt ? tilt.ry : 0) + (flipped ? 180 : 0)}deg`,
    "--lx": `${tilt ? tilt.lx : 50}%`,
    "--ly": `${tilt ? tilt.ly : 28}%`,
  } as React.CSSProperties;

  return (
    <div
      className={`moodm-medal-3d-stage ${unlocked ? `tier-${tier}` : "is-locked"} ${compact ? "is-compact" : ""} ${tilt ? "is-interacting" : ""}`}
      style={stageStyle}
      role="button"
      tabIndex={0}
      aria-label={`${title} (${unlocked ? "Desbloqueada" : "En progreso"})`}
      title={flipped ? "Clic para volver al anverso" : "Pasa el cursor o haz clic para girar la medalla 3D"}
      onMouseMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        const nx = (e.clientX - r.left) / Math.max(1, r.width);
        const ny = (e.clientY - r.top) / Math.max(1, r.height);
        setTilt({
          rx: (0.5 - ny) * 30,
          ry: (nx - 0.5) * 34,
          lx: Math.round(nx * 100),
          ly: Math.round(ny * 100),
        });
      }}
      onMouseLeave={() => setTilt(null)}
      onClick={(e) => {
        e.stopPropagation();
        setFlipped((f) => !f);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          setFlipped((f) => !f);
        }
      }}
    >
      <div className="moodm-medal-3d-coin">
        <span className="medal-3d-rim medal-3d-rim-back" aria-hidden="true" />
        <span className="medal-3d-rim medal-3d-rim-mid" aria-hidden="true" />
        <div className="medal-3d-face medal-3d-front">
          <div className="medal-3d-specular" aria-hidden="true" />
          <div className="medal-3d-ring-inner" aria-hidden="true" />
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.65"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="medal-3d-emblem"
            aria-hidden="true"
          >
            <path d={iconPath} />
          </svg>
          {!compact && <span className="medal-3d-serial">{roman}</span>}
        </div>
        <div className="medal-3d-face medal-3d-back">
          <div className="medal-3d-ring-inner" aria-hidden="true" />
          <strong className="medal-3d-back-code">#{roman}</strong>
          <span className="medal-3d-back-state">{unlocked ? "ESTUDIO" : "PROGRESO"}</span>
        </div>
      </div>
    </div>
  );
}
