import type { Track } from '@/shared/types';
import type { DailyMix } from '@/features/home/hooks/useDailyMixes';
import type { ListeningSession } from './state';
import { LISTENING_COMPLETED_RATIO, LISTENING_QUALIFIED_MS, LISTENING_SKIPPED_RATIO } from './listeningThresholds';

export interface DjRecommendedTrack {
  track?: Track;
  title: string;
  artist: string;
  bpm: string;
  energy: string;
  why: string;
  similarityScore: number;
}

export interface DjGeneratedSession {
  prompt: string;
  title: string;
  reasoningSummary: string;
  matchedArtists: string[];
  tracks: DjRecommendedTrack[];
}

interface CatalogSeed {
  id: string;
  title: string;
  artist: string;
  album: string;
  genres: string[];
  bpm: number;
  energy: number;
  nocturnal: number;
  coverUrl: string;
  durationMs: number;
  note: string;
}

const STUDIO_SEED_CATALOG: CatalogSeed[] = [
  {
    id: 'seed_sundress',
    title: 'Sundress',
    artist: 'A$AP Rocky',
    album: 'Sundress',
    genres: ['hip-hop', 'psychedelic', 'indie', 'chill'],
    bpm: 125,
    energy: 0.64,
    nocturnal: 0.72,
    coverUrl: '/images/album-sundress.jpg',
    durationMs: 158000,
    note: 'Bajo cálido sobre sample psicodélico de Tame Impala con entrada luminosa.',
  },
  {
    id: 'seed_lsd',
    title: 'L$D',
    artist: 'A$AP Rocky',
    album: 'AT.LONG.LAST.A$AP',
    genres: ['hip-hop', 'psychedelic', 'cloud', 'chill', 'nocturnal'],
    bpm: 64,
    energy: 0.34,
    nocturnal: 0.96,
    coverUrl: '/images/album-at-long-last.jpg',
    durationMs: 238000,
    note: 'Reverberación amplia y cadencia lenta pensada para la madrugada.',
  },
  {
    id: 'seed_praise',
    title: 'Praise The Lord (Da Shine)',
    artist: 'A$AP Rocky & Skepta',
    album: 'TESTING',
    genres: ['hip-hop', 'experimental', 'grime', 'energetic'],
    bpm: 80,
    energy: 0.86,
    nocturnal: 0.68,
    coverUrl: '/images/album-testing.jpg',
    durationMs: 205000,
    note: 'Metales en bucle y sub-bajo grime con pegada directa para subir el pulso.',
  },
  {
    id: 'seed_nights',
    title: 'Nights',
    artist: 'Frank Ocean',
    album: 'Blonde',
    genres: ['r&b', 'alternative', 'chill', 'nocturnal'],
    bpm: 88,
    energy: 0.56,
    nocturnal: 0.94,
    coverUrl: '/images/frank-ocean-blonde.png',
    durationMs: 307000,
    note: 'Cambio de compás central ideal como puente armónico entre atmósferas.',
  },
  {
    id: 'seed_self_control',
    title: 'Self Control',
    artist: 'Frank Ocean',
    album: 'Blonde',
    genres: ['r&b', 'indie', 'acoustic', 'chill', 'nocturnal'],
    bpm: 76,
    energy: 0.32,
    nocturnal: 0.92,
    coverUrl: '/images/frank-ocean-blonde.png',
    durationMs: 254000,
    note: 'Guitarras íntimas y armonías vocales en capas para cierre introspectivo.',
  },
  {
    id: 'seed_pink_white',
    title: 'Pink + White',
    artist: 'Frank Ocean',
    album: 'Blonde',
    genres: ['r&b', 'soul', 'chill', 'warm'],
    bpm: 80,
    energy: 0.51,
    nocturnal: 0.65,
    coverUrl: '/images/frank-ocean-blonde.png',
    durationMs: 184000,
    note: 'Flujo fluido en 6/8 con cuerdas suaves que equilibran energía y calma.',
  },
  {
    id: 'seed_after_hours',
    title: 'After Hours',
    artist: 'The Weeknd',
    album: 'After Hours',
    genres: ['synthwave', 'r&b', 'electronic', 'nocturnal', 'experimental'],
    bpm: 109,
    energy: 0.71,
    nocturnal: 0.95,
    coverUrl: '/images/artist-weeknd.jpg',
    durationMs: 361000,
    note: 'Sintetizadores cinematográficos oscuros que expanden la mitad de la sesión.',
  },
  {
    id: 'seed_skeletons',
    title: 'SKELETONS',
    artist: 'Travis Scott',
    album: 'ASTROWORLD',
    genres: ['hip-hop', 'psychedelic', 'experimental', 'nocturnal'],
    bpm: 89,
    energy: 0.58,
    nocturnal: 0.89,
    coverUrl: '/images/artist-travis.jpg',
    durationMs: 145000,
    note: 'Diseño espacial con teclados analógicos y textura nocturna.',
  },
  {
    id: 'seed_hazard',
    title: 'HAZARD DUTY PAY!',
    artist: 'JPEGMAFIA',
    album: 'OFFLINE!',
    genres: ['experimental', 'hip-hop', 'industrial', 'energetic'],
    bpm: 91,
    energy: 0.88,
    nocturnal: 0.75,
    coverUrl: '/images/album-testing.jpg',
    durationMs: 162000,
    note: 'Sample soulful recortado con percusión densa de alta densidad energética.',
  },
  {
    id: 'seed_french_exit',
    title: 'Hate Yourself',
    artist: 'TV Girl',
    album: 'French Exit',
    genres: ['indie', 'dream-pop', 'chill', 'nocturnal'],
    bpm: 104,
    energy: 0.49,
    nocturnal: 0.84,
    coverUrl: '/images/tv-girl-french-exit.jpg',
    durationMs: 213000,
    note: 'Textura lo-fi melancólica con línea vocal etérea para transiciones nocturnas.',
  },
];

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function circadianDistanceHours(a: number, b: number): number {
  const diff = Math.abs(a - b) % 24;
  return diff > 12 ? 24 - diff : diff;
}

export interface AggregatedTrackSignal {
  key: string;
  trackId: string;
  title: string;
  artist: string;
  album: string;
  coverUrl?: string;
  durationMs: number;
  genres: string[];
  plays: number;
  completedPlays: number;
  skipCount: number;
  avgHour: number;
  lastPlayedAt: number;
  affinityScore: number;
}

export function extractTrackSignals(
  sessions: ListeningSession[],
  favorites: string[] = [],
  nowMs: number = Date.now(),
): AggregatedTrackSignal[] {
  const favSet = new Set(favorites.map((f) => String(f).toLowerCase()));
  const currentHour = new Date(nowMs).getHours();
  const byKey = new Map<
    string,
    {
      key: string;
      trackId: string;
      title: string;
      artist: string;
      album: string;
      coverUrl?: string;
      durationMs: number;
      genres: Set<string>;
      plays: number;
      completedPlays: number;
      skipCount: number;
      weightedCompletionSum: number;
      hourVecX: number;
      hourVecY: number;
      lastPlayedAt: number;
      repeatHits: number;
    }
  >();

  for (const s of sessions) {
    if (s.Excluded || !s.Title?.trim()) continue;
    const cleanArtist = (s.Artist || 'Artista').split(/\s+[—–]\s+/)[0].trim();
    const key = `${s.Title.trim().toLowerCase()}::${cleanArtist.toLowerCase()}`;
    const duration = Math.max(30_000, s.DurationMs || 180_000);
    const completion = clamp01((s.ListenedMs || 0) / duration);
    const ts = Number.isFinite(Date.parse(s.StartedAt)) ? Date.parse(s.StartedAt) : nowMs;
    const hr = new Date(ts).getHours();
    const angle = (hr / 24) * 2 * Math.PI;
    const isSkip = completion < LISTENING_SKIPPED_RATIO && (s.ListenedMs || 0) < LISTENING_QUALIFIED_MS;

    let entry = byKey.get(key);
    if (!entry) {
      entry = {
        key,
        trackId: s.TrackId || `sig:${key}`,
        title: s.Title.trim(),
        artist: cleanArtist,
        album: s.Album || '',
        coverUrl: s.ArtworkPath || undefined,
        durationMs: duration,
        genres: new Set<string>(),
        plays: 0,
        completedPlays: 0,
        skipCount: 0,
        weightedCompletionSum: 0,
        hourVecX: 0,
        hourVecY: 0,
        lastPlayedAt: ts,
        repeatHits: 0,
      };
      byKey.set(key, entry);
    }

    entry.plays += 1;
    if (s.Completed === true || completion >= LISTENING_COMPLETED_RATIO) entry.completedPlays += 1;
    if (isSkip) entry.skipCount += 1;
    entry.weightedCompletionSum += completion;
    entry.hourVecX += Math.cos(angle);
    entry.hourVecY += Math.sin(angle);
    entry.lastPlayedAt = Math.max(entry.lastPlayedAt, ts);
    if (!entry.coverUrl && s.ArtworkPath) entry.coverUrl = s.ArtworkPath;
    if (s.RepeatCandidate) entry.repeatHits += 1;
    for (const g of s.Genres || []) {
      if (g?.trim()) entry.genres.add(g.trim().toLowerCase());
    }
  }

  return [...byKey.values()].map((entry) => {
    const avgCompletion = entry.plays > 0 ? entry.weightedCompletionSum / entry.plays : 0.5;
    const skipRatio = entry.plays > 0 ? entry.skipCount / entry.plays : 0;
    const ageHours = Math.max(0, (nowMs - entry.lastPlayedAt) / 3_600_000);
    // Exponential 7-day recency decay balanced by long-term play depth
    const recencyBoost = Math.exp(-ageHours / 168);
    const playDepth = Math.log1p(entry.completedPlays * 1.3 + entry.plays * 0.45);
    const repeatBoost = 1 + Math.min(0.45, entry.repeatHits * 0.12);
    const isFav =
      favSet.has(entry.trackId.toLowerCase()) || favSet.has(entry.key);
    const favBoost = isFav ? 1.45 : 1.0;
    const avgAngle = Math.atan2(entry.hourVecY, entry.hourVecX);
    const avgHour = ((avgAngle >= 0 ? avgAngle : avgAngle + 2 * Math.PI) / (2 * Math.PI)) * 24;
    const circDist = circadianDistanceHours(avgHour, currentHour);
    const circadianBoost = 0.85 + 0.35 * Math.exp(-Math.pow(circDist / 4.5, 2));
    const skipPenalty = Math.max(0.25, 1 - skipRatio * 0.65);

    const affinityScore = Number(
      (
        (0.4 + playDepth) *
        (0.45 + avgCompletion * 0.85) *
        (0.75 + recencyBoost * 0.55) *
        repeatBoost *
        favBoost *
        circadianBoost *
        skipPenalty
      ).toFixed(4),
    );

    return {
      key: entry.key,
      trackId: entry.trackId,
      title: entry.title,
      artist: entry.artist,
      album: entry.album,
      coverUrl: entry.coverUrl,
      durationMs: entry.durationMs,
      genres: [...entry.genres],
      plays: entry.plays,
      completedPlays: entry.completedPlays,
      skipCount: entry.skipCount,
      avgHour,
      lastPlayedAt: entry.lastPlayedAt,
      affinityScore,
    };
  });
}

function diverseSequence(signals: AggregatedTrackSignal[], limit: number): AggregatedTrackSignal[] {
  const pool = [...signals].sort((a, b) => b.affinityScore - a.affinityScore);
  const picked: AggregatedTrackSignal[] = [];
  const used = new Set<string>();
  const artistCounts = new Map<string, number>();

  while (picked.length < limit && picked.length < pool.length) {
    let bestIdx = -1;
    let bestAdjusted = -Infinity;
    const prevArtist = picked[picked.length - 1]?.artist.toLowerCase();

    for (let i = 0; i < pool.length; i++) {
      const cand = pool[i];
      if (used.has(cand.key)) continue;
      const artistKey = cand.artist.toLowerCase();
      const count = artistCounts.get(artistKey) || 0;
      const sameAsPrev = prevArtist && artistKey === prevArtist ? 0.58 : 1.0;
      const diversityDecay = 1 / (1 + count * 0.55);
      const score = cand.affinityScore * sameAsPrev * diversityDecay;
      if (score > bestAdjusted) {
        bestAdjusted = score;
        bestIdx = i;
      }
    }

    if (bestIdx < 0) break;
    const chosen = pool[bestIdx];
    used.add(chosen.key);
    picked.push(chosen);
    const ak = chosen.artist.toLowerCase();
    artistCounts.set(ak, (artistCounts.get(ak) || 0) + 1);
  }

  return picked;
}

function signalToTrack(sig: AggregatedTrackSignal): Track {
  return {
    id: sig.trackId,
    title: sig.title,
    artists: sig.artist,
    album: sig.album ? { id: sig.album.toLowerCase().replace(/\s+/g, '_'), title: sig.album } : undefined,
    coverUrl: sig.coverUrl || '/images/frank-ocean-blonde.png',
    durationMs: sig.durationMs,
    playCount: sig.plays,
  };
}

export function buildAdaptiveDailyMixes(
  sessions: ListeningSession[],
  favorites: string[] = [],
  baseFallback: DailyMix[] = [],
  nowMs: number = Date.now(),
): DailyMix[] {
  const signals = extractTrackSignals(sessions, favorites, nowMs);
  if (signals.length < 3) {
    return baseFallback;
  }

  const hour = new Date(nowMs).getHours();
  const isNight = hour >= 21 || hour < 5;

  const signaturePool = diverseSequence(signals, 8);
  const nocturnalPool = diverseSequence(
    signals.filter((s) => circadianDistanceHours(s.avgHour, isNight ? 1 : hour) <= 5),
    8,
  );
  const discoveryPool = diverseSequence(
    [...signals].sort((a, b) => a.plays - b.plays || b.affinityScore - a.affinityScore),
    8,
  );

  const mixes: DailyMix[] = [];
  if (signaturePool.length >= 2) {
    const tracks = signaturePool.map(signalToTrack);
    mixes.push({
      id: 'ai-mix-signature',
      title: 'Mix IA · Alta Afinidad',
      description: 'Ponderado por escuchas completas, repetición y frescura reciente.',
      clusterArtists: [...new Set(signaturePool.map((s) => s.artist))].slice(0, 4),
      coverUrl: tracks.find((t) => t.coverUrl)?.coverUrl,
      trackCount: tracks.length,
      tracks,
    });
  }

  if (nocturnalPool.length >= 2) {
    const tracks = nocturnalPool.map(signalToTrack);
    mixes.push({
      id: 'ai-mix-circadian',
      title: isNight ? 'Mix IA · Pulso de Madrugada' : 'Mix IA · Sintonía de Esta Hora',
      description: 'Ajustado automáticamente a tu horario actual y hábito circadiano.',
      clusterArtists: [...new Set(nocturnalPool.map((s) => s.artist))].slice(0, 4),
      coverUrl: tracks.find((t) => t.coverUrl)?.coverUrl,
      trackCount: tracks.length,
      tracks,
    });
  }

  if (discoveryPool.length >= 2) {
    const tracks = discoveryPool.map(signalToTrack);
    mixes.push({
      id: 'ai-mix-rediscovery',
      title: 'Mix IA · Redescubrimiento & Rotación',
      description: 'Joyas poco reproducidas mezcladas con variedad de artistas sin saltos bruscos.',
      clusterArtists: [...new Set(discoveryPool.map((s) => s.artist))].slice(0, 4),
      coverUrl: tracks.find((t) => t.coverUrl)?.coverUrl,
      trackCount: tracks.length,
      tracks,
    });
  }

  return mixes.length > 0 ? [...mixes, ...baseFallback.slice(0, Math.max(0, 3 - mixes.length))] : baseFallback;
}

export function generateDjSessionFromPrompt(
  rawPrompt: string,
  sessions: ListeningSession[] = [],
  favorites: string[] = [],
  nowMs: number = Date.now(),
): DjGeneratedSession {
  const prompt = rawPrompt.trim() || 'Ponme hip-hop tranquilo de madrugada con buena transición';
  const q = prompt.toLowerCase();
  const signals = extractTrackSignals(sessions, favorites, nowMs);
  const signalMap = new Map(signals.map((s) => [s.key, s]));

  const wantsNight = /madrugada|noche|nocturn|night|oscuro|late/.test(q);
  const wantsChill = /tranquil|calm|suave|chill|lento|ambient|relaj|acústic|acoustic/.test(q);
  const wantsHighEnergy = /energ|intenso|fiesta|rápid|fuerte|pesad|gym|bajo|grime|testing/.test(q);
  const wantsExperimental = /experimental|psicodel|industrial|alternativ|raro|testing/.test(q);

  const mentionedArtists = ['rocky', 'frank', 'weeknd', 'travis', 'jpegmafia', 'tv girl', 'tyler', 'kendrick']
    .filter((a) => q.includes(a));

  // Merge user history tracks and studio catalog into unified candidate list
  const candidates: Array<{
    key: string;
    track: Track;
    title: string;
    artist: string;
    bpm: number;
    energy: number;
    nocturnal: number;
    genres: string[];
    baseNote: string;
    score: number;
    fromUserLibrary: boolean;
  }> = [];

  for (const seed of STUDIO_SEED_CATALOG) {
    const key = `${seed.title.toLowerCase()}::${seed.artist.toLowerCase()}`;
    const sig = signalMap.get(key);
    let score = sig ? 1.4 + Math.min(2.2, sig.affinityScore) : 1.0;

    if (wantsNight) score += seed.nocturnal * 1.45;
    if (wantsChill) score += (1 - seed.energy) * 1.4;
    if (wantsHighEnergy) score += seed.energy * 1.5;
    if (wantsExperimental && seed.genres.some((g) => ['experimental', 'psychedelic', 'industrial'].includes(g))) {
      score += 1.35;
    }

    const hay = `${seed.title} ${seed.artist} ${seed.album} ${seed.genres.join(' ')}`.toLowerCase();
    for (const tok of q.split(/[\s,.;:!?]+/).filter((w) => w.length >= 3)) {
      if (hay.includes(tok)) score += 1.25;
    }

    candidates.push({
      key,
      track: {
        id: sig?.trackId || seed.id,
        title: seed.title,
        artists: seed.artist,
        album: { id: seed.album.toLowerCase().replace(/\s+/g, '_'), title: seed.album },
        coverUrl: sig?.coverUrl || seed.coverUrl,
        durationMs: sig?.durationMs || seed.durationMs,
        playCount: sig?.plays || 0,
      },
      title: seed.title,
      artist: seed.artist,
      bpm: seed.bpm,
      energy: seed.energy,
      nocturnal: seed.nocturnal,
      genres: seed.genres,
      baseNote: seed.note,
      score,
      fromUserLibrary: Boolean(sig),
    });
  }

  for (const sig of signals.slice(0, 45)) {
    if (candidates.some((c) => c.key === sig.key)) continue;
    const isNightTrack = sig.avgHour >= 21 || sig.avgHour < 5;
    let score = 1.25 + Math.min(2.5, sig.affinityScore);
    if (wantsNight && isNightTrack) score += 1.3;
    const hay = `${sig.title} ${sig.artist} ${sig.album} ${sig.genres.join(' ')}`.toLowerCase();
    for (const tok of q.split(/[\s,.;:!?]+/).filter((w) => w.length >= 3)) {
      if (hay.includes(tok)) score += 1.45;
    }
    candidates.push({
      key: sig.key,
      track: signalToTrack(sig),
      title: sig.title,
      artist: sig.artist,
      bpm: isNightTrack ? 86 : 102,
      energy: isNightTrack ? 0.45 : 0.65,
      nocturnal: isNightTrack ? 0.9 : 0.5,
      genres: sig.genres,
      baseNote:
        sig.completedPlays > 0
          ? `De tu historial (${sig.completedPlays} escuchas completas, ${sig.artist}) integrada por afinidad real.`
          : `Presente en tu biblioteca reciente con transición armónica hacia el resto del mix.`,
      score,
      fromUserLibrary: true,
    });
  }

  // Pick top 4 with artist variety, then order smoothly as an arc (Opener -> Build -> Peak/Core -> Resolution)
  candidates.sort((a, b) => b.score - a.score);
  const picked: typeof candidates = [];
  const usedArtists = new Map<string, number>();

  for (const cand of candidates) {
    if (picked.length >= 4) break;
    const artKey = cand.artist.toLowerCase();
    if ((usedArtists.get(artKey) || 0) >= 2) continue;
    picked.push(cand);
    usedArtists.set(artKey, (usedArtists.get(artKey) || 0) + 1);
  }

  const ordered =
    picked.length <= 2
      ? picked
      : [
          picked[0],
          picked[2] || picked[1],
          picked[1],
          ...(picked[3] ? [picked[3]] : []),
        ];

  const roles = [
    'Elegida como apertura para fijar el tono rítmico y cromático.',
    'Funciona como puente armónico elevando la cohesión del bloque.',
    'Actúa como núcleo atmosférico principal de la sesión.',
    'Cierra el arco sonoro con caída suave y continuidad.',
  ];

  const scoreDenominator = Math.max(ordered[0]?.score || 1, 5.2);
  const tracks: DjRecommendedTrack[] = ordered.map((c, idx) => ({
    track: c.track,
    title: c.title,
    artist: c.artist,
    bpm: `${c.bpm} BPM`,
    energy: c.energy >= 0.7 ? 'Alta' : c.energy <= 0.42 ? 'Íntima' : 'Media',
    why: `${c.baseNote} ${roles[idx] || ''}`.trim(),
    similarityScore: Math.min(98, Math.max(12, Math.round((c.score / scoreDenominator) * 94))),
  }));

  const modeTag = wantsExperimental
    ? 'ARQUITECTURA EXPERIMENTAL'
    : wantsNight
      ? 'ATMÓSFERA NOCTURNA'
      : wantsHighEnergy
        ? 'ENERGÍA Y PULSO'
        : wantsChill
          ? 'FLUJO TRANQUILO'
          : 'SESIÓN CURADA POR IA';

  const matchedArtists = [...new Set(tracks.map((t) => t.artist))];
  const libHits = ordered.filter((x) => x.fromUserLibrary).length;

  return {
    prompt,
    title: `SESIÓN GENERADA · ${modeTag}`,
    reasoningSummary:
      mentionedArtists.length > 0
        ? `Calibrada para tu referencia (${mentionedArtists.join(', ')}) combinando ${libHits} señales locales y similitud acústica.`
        : libHits > 0
          ? `Curada con ${libHits} pistas de tu historial real (penalizando saltos tempranos) y contraste armónico.`
          : 'Secuenciada por energía, tempo y coherencia tonal sin sesgo comercial.',
    matchedArtists,
    tracks,
  };
}
