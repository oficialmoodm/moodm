export type SongGenre =
  | 'ambient'
  | 'rnb'
  | 'hiphop'
  | 'pop'
  | 'electronic'
  | 'rock'
  | 'classical';

export interface MotionProfile {
  /** Velocidad base de desplazamiento del fluido */
  speed: number;
  /** Qué tanto se retuercen y mezclan las manchas de color (0.4 = suave, 1.8 = caótico) */
  turbulence: number;
  /** Rotación orbital de los bloques de color */
  swirl: number;
  /** Escala de las manchas (menor = manchas más grandes y difusas) */
  scale: number;
  /** Intensidad cromática (1.0 = natural, 1.35 = vibrante estilo Apple Music) */
  saturation: number;
}

export const GENRE_PROFILES: Record<SongGenre, MotionProfile> = {
  ambient:    { speed: 0.14, turbulence: 0.55, swirl: 0.12, scale: 0.85, saturation: 1.05 },
  classical:  { speed: 0.18, turbulence: 0.65, swirl: 0.20, scale: 0.90, saturation: 1.00 },
  rnb:        { speed: 0.24, turbulence: 0.80, swirl: 0.30, scale: 0.95, saturation: 1.20 },
  hiphop:     { speed: 0.36, turbulence: 1.15, swirl: 0.45, scale: 1.10, saturation: 1.28 },
  pop:        { speed: 0.44, turbulence: 1.05, swirl: 0.55, scale: 1.05, saturation: 1.35 },
  rock:       { speed: 0.58, turbulence: 1.55, swirl: 0.70, scale: 1.25, saturation: 1.25 },
  electronic: { speed: 0.72, turbulence: 1.65, swirl: 0.95, scale: 1.20, saturation: 1.40 },
};

/**
 * Calcula el perfil final combinando género + BPM opcional (ej. 60 a 170 BPM).
 */
export function getSongMotionProfile(genre: SongGenre, bpm?: number): MotionProfile {
  const base = GENRE_PROFILES[genre] ?? GENRE_PROFILES.hiphop;
  if (!bpm || bpm <= 0) return base;

  // Normaliza el BPM respecto a 105 BPM como referencia central
  const bpmFactor = Math.max(0.55, Math.min(bpm / 105, 1.8));

  return {
    ...base,
    speed: base.speed * bpmFactor,
    swirl: base.swirl * (0.7 + bpmFactor * 0.3),
  };
}

/**
 * Mapea cualquier etiqueta de género libre (iTunes, SMTC, ID3, Spotify) al perfil físico SongGenre.
 */
export function normalizeSongGenre(raw?: string | string[] | null): SongGenre {
  const joined = (Array.isArray(raw) ? raw.join(' ') : raw || '').toLowerCase();
  if (!joined) return 'rnb';

  if (/electro|house|techno|edm|dance|trance|drum|dubstep|synth|idm/.test(joined)) {
    return 'electronic';
  }
  if (/rock|metal|punk|grunge|hardcore|indie rock|alternativ/.test(joined)) {
    return 'rock';
  }
  if (/hip[\s-]?hop|rap|trap|urbano|reggaeton|drill/.test(joined)) {
    return 'hiphop';
  }
  if (/ambient|chill|lo[\s-]?fi|downtempo|new age|sleep|drone/.test(joined)) {
    return 'ambient';
  }
  if (/classic|orchestra|piano|instrumental|soundtrack|score|jazz|acoustic/.test(joined)) {
    return 'classical';
  }
  if (/r&b|rnb|soul|neo[\s-]?soul|funk|motown/.test(joined)) {
    return 'rnb';
  }
  if (/pop|latin|k-pop|disco/.test(joined)) {
    return 'pop';
  }
  return 'rnb';
}

import { getItunesStoreCountry } from '@/shared/utils/localeRegion';

const genreLookupCache = new Map<string, SongGenre>();

/**
 * Consulta ligera en caché del género real de la pista cuando el reproductor externo (SMTC) no lo envía.
 */
export async function lookupTrackSongGenre(title?: string, artist?: string): Promise<SongGenre | null> {
  const t = (title || '').trim();
  const a = (artist || '').trim();
  if (!t) return null;
  const key = `${a.toLowerCase()}::${t.toLowerCase()}`;
  const hit = genreLookupCache.get(key);
  if (hit) return hit;

  try {
    const q = encodeURIComponent(`${t} ${a}`.trim());
    const res = await fetch(
      `https://itunes.apple.com/search?media=music&entity=song&limit=1&country=${getItunesStoreCountry()}&term=${q}`,
      { signal: AbortSignal.timeout(4500) },
    );
    if (!res.ok) return null;
    const json: any = await res.json().catch(() => null);
    const primaryGenre = json?.results?.[0]?.primaryGenreName;
    if (typeof primaryGenre === 'string' && primaryGenre.trim()) {
      const resolved = normalizeSongGenre(primaryGenre);
      if (genreLookupCache.size >= 120) {
        const first = genreLookupCache.keys().next().value;
        if (first) genreLookupCache.delete(first);
      }
      genreLookupCache.set(key, resolved);
      return resolved;
    }
  } catch {}
  return null;
}
