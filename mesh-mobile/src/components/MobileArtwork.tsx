import React from 'react';
import Svg, { Defs, Line, LinearGradient, Polygon, Rect, Stop } from 'react-native-svg';

export function BrutalistMobileHeroSvg({ width = 180, height = 160 }: { width?: number; height?: number }) {
  return (
    <Svg width={width} height={height} viewBox="0 0 220 180">
      <Defs>
        <LinearGradient id="mLight" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#B8B3AA" />
          <stop offset="100%" stopColor="#7C7870" />
        </LinearGradient>
        <LinearGradient id="mDark" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0%" stopColor="#31302D" />
          <Stop offset="100%" stopColor="#141414" />
        </LinearGradient>
      </Defs>
      <Rect width="220" height="180" fill="transparent" />
      <Polygon points="15,180 128,16 128,180" fill="url(#mDark)" />
      <Polygon points="128,16 220,96 220,180 128,180" fill="#9E9A92" />
      <Line x1="128" y1="16" x2="128" y2="180" stroke="#0F0F0F" strokeWidth="1.5" />
      <Line x1="128" y1="86" x2="220" y2="144" stroke="#6E6A63" strokeWidth="1" />
    </Svg>
  );
}

export function MountainFooterSvg({ height = 74 }: { height?: number }) {
  return (
    <Svg width="100%" height={height} viewBox="0 0 400 100" preserveAspectRatio="none">
      <Polygon points="0,100 65,48 130,68 205,22 290,64 345,38 400,62 400,100" fill="#2A2927" opacity="0.7" />
      <Polygon points="0,100 90,62 178,34 255,74 335,16 400,58 400,100" fill="#141414" />
      <Polygon points="335,16 362,52 310,64" fill="#DDD8CE" opacity="0.24" />
      <Polygon points="178,34 202,68 156,72" fill="#DDD8CE" opacity="0.18" />
    </Svg>
  );
}
