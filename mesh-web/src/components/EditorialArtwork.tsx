'use client';

import React from 'react';

/** Monochrome brutalist concrete corner artwork matching MESH's editorial visual system. */
export function BrutalistCornerArt() {
  return (
    <svg
      viewBox="0 0 420 260"
      width="100%"
      height="100%"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="meshSky" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#f5f2ec" />
          <stop offset="58%" stopColor="#e6e1d8" />
          <stop offset="100%" stopColor="#cbc6bd" />
        </linearGradient>
        <linearGradient id="meshConcreteFace" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#c5c1ba" />
          <stop offset="45%" stopColor="#99958e" />
          <stop offset="100%" stopColor="#686661" />
        </linearGradient>
        <linearGradient id="meshConcreteSide" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#6b6964" />
          <stop offset="100%" stopColor="#292927" />
        </linearGradient>
        <linearGradient id="meshUnderside" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#252523" />
          <stop offset="100%" stopColor="#111110" />
        </linearGradient>
        <filter id="meshGrain">
          <feTurbulence type="fractalNoise" baseFrequency=".72" numOctaves="2" seed="8" />
          <feColorMatrix type="saturate" values="0" />
          <feComponentTransfer><feFuncA type="table" tableValues="0 .09" /></feComponentTransfer>
        </filter>
      </defs>
      <rect width="420" height="260" fill="url(#meshSky)" />
      {/* Cantilevered concrete volume, composed like a close architectural photograph. */}
      <polygon points="160,260 274,13 420,0 420,260" fill="url(#meshConcreteFace)" />
      <polygon points="274,13 420,0 420,94 326,143" fill="#d1cdc5" />
      <polygon points="160,260 274,13 326,143 252,260" fill="url(#meshConcreteSide)" />
      <polygon points="252,260 326,143 420,94 420,260" fill="url(#meshUnderside)" />
      <polygon points="216,260 274,131 326,143 252,260" fill="#111110" opacity=".9" />
      <polygon points="274,13 326,143 420,94" fill="#373633" opacity=".52" />
      {/* Formwork joints and long vertical casting seams. */}
      <path d="M198 179L420 129M177 225L420 175M287 44L420 29M301 82L420 65" fill="none" stroke="#dedad2" strokeWidth=".75" opacity=".42" />
      <path d="M340 24L340 137M369 18L369 121M398 13L398 106M278 57L320 70M265 86L333 108" fill="none" stroke="#4a4945" strokeWidth=".8" opacity=".48" />
      <path d="M274 13L326 143L420 94" fill="none" stroke="#f0ede7" strokeWidth="1.2" opacity=".62" />
      <rect width="420" height="260" filter="url(#meshGrain)" opacity=".7" />
    </svg>
  );
}

/** Monochrome mountain ridge silhouette for MESH splash / authentication panels. */
export function MountainRidgeArt() {
  return (
    <svg
      viewBox="0 0 600 220"
      width="100%"
      height="100%"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="ridgeBack" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#353432" />
          <stop offset="100%" stopColor="#121212" />
        </linearGradient>
        <linearGradient id="ridgeFront" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#5c5954" />
          <stop offset="100%" stopColor="#0f0f0f" />
        </linearGradient>
      </defs>
      <polygon points="0,220 95,120 185,155 310,60 440,145 530,90 600,140 600,220" fill="url(#ridgeBack)" opacity="0.7" />
      <polygon points="0,220 130,148 240,92 365,168 485,48 600,132 600,220" fill="url(#ridgeFront)" />
      <polygon points="485,48 522,124 448,142" fill="#d8d3c9" opacity="0.18" />
      <polygon points="240,92 276,156 212,164" fill="#d8d3c9" opacity="0.14" />
    </svg>
  );
}
