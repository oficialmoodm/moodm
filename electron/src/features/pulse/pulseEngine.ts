import type { ListeningSession } from '../moodm/state';
import type {
  MoodShiftPlaylistResult,
  MoodShiftStrategy,
  MoodShiftTrackItem,
  PulseDistributionResult,
  PulseMoodId,
  PulseMoodMeta,
  PulseMoodMetric,
  PulseReplayChapter,
  PulseScoresMap,
  PulseTimelinePoint,
  PulseTrackClassification,
  PulseUndertoneHint,
} from './types';

export const PULSE_MOODS: PulseMoodMeta[] = [
  {
    id: 'melancolia',
    label: 'Melancolía',
    subtitle: 'Introspectiva, nostálgica',
    color: '#8aa7db',
    accentSoft: 'rgba(138, 167, 219, 0.16)',
  },
  {
    id: 'euforia',
    label: 'Euforia',
    subtitle: 'Intensa, estimulante',
    color: '#f09d68',
    accentSoft: 'rgba(240, 157, 104, 0.16)',
  },
  {
    id: 'calma',
    label: 'Calma',
    subtitle: 'Suave, relajante',
    color: '#82cbb8',
    accentSoft: 'rgba(130, 203, 184, 0.16)',
  },
  {
    id: 'tension',
    label: 'Tensión',
    subtitle: 'Oscura, agresiva',
    color: '#d46a82',
    accentSoft: 'rgba(212, 106, 130, 0.16)',
  },
  {
    id: 'alegria',
    label: 'Alegría',
    subtitle: 'Positiva, luminosa',
    color: '#e5c66c',
    accentSoft: 'rgba(229, 198, 108, 0.16)',
  },
  {
    id: 'enfoque',
    label: 'Enfoque',
    subtitle: 'Estable, envolvente',
    color: '#a796dc',
    accentSoft: 'rgba(167, 150, 220, 0.16)',
  },
];

export const PULSE_MOOD_MAP: Record<PulseMoodId, PulseMoodMeta> = Object.fromEntries(
  PULSE_MOODS.map((m) => [m.id, m]),
) as Record<PulseMoodId, PulseMoodMeta>;

export const PULSE_ETHICAL_DISCLAIMER =
  'Moodm Pulse describe únicamente el carácter musical de lo que escuchas; no diagnostica ni afirma cómo te sientes.';

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function emptyScores(base = 0): PulseScoresMap {
  return {
    melancolia: base,
    euforia: base,
    calma: base,
    tension: base,
    alegria: base,
    enfoque: base,
  };
}

export function normalizeTrackIdentity(title: string, artist: string): string {
  const baseTitle = (title || '')
    .replace(/\s*[\(\[][^)\]]*(?:feat\.?|ft\.?|with|remix|version|edition)[^)\]]*[\)\]]/gi, '')
    .replace(/\s+-\s+.*(?:remix|version|edit)$/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  const primaryArtist = (artist || '')
    .split(/\s+[—–]\s+/)[0]
    .split(/\s*(?:,|&|feat\.?|ft\.?|with)\s*/i)[0]
    .trim()
    .toLowerCase();
  return `${baseTitle || (title || '').trim().toLowerCase()}::${primaryArtist}`;
}

interface KeywordMoodPrior {
  tokens: string[];
  weights: Partial<PulseScoresMap>;
  label: string;
}

const CONTEXT_PRIORS: KeywordMoodPrior[] = [
  {
    tokens: ['frank ocean', 'blonde', 'self control', 'white ferrari', 'ivy', 'seigfried', 'nights', 'lana del rey', 'ultraviolence', 'joji', 'slow dancing', 'tv girl', 'blue hair', 'lovers rock', 'cigarettes out'],
    weights: { melancolia: 0.84, calma: 0.56, enfoque: 0.42 },
    label: 'R&B / indie introspectivo',
  },
  {
    tokens: ['l$d', 'asap rocky', 'a$ap rocky', 'palace', 'peso', 'sandman', 'fka twigs', 'clams casino', 'cloud rap', 'ambient', 'dream'],
    weights: { calma: 0.72, enfoque: 0.66, melancolia: 0.52 },
    label: 'Textura envolvente / cloud',
  },
  {
    tokens: ['playboi carti', 'travis scott', 'fe!n', 'sicko mode', 'yeat', 'ken carson', 'opium', 'rage', 'metal', 'industrial', 'yeezus', 'phonk', 'drill', 'dark'],
    weights: { tension: 0.84, euforia: 0.74, enfoque: 0.25 },
    label: 'Producción intensa / graves densos',
  },
  {
    tokens: ['the weeknd', 'blinding lights', 'after hours', 'starboy', 'synthwave', 'electro', 'dance', 'house', 'techno', 'praise the lord', 'daft punk', 'kanye'],
    weights: { euforia: 0.82, alegria: 0.52, tension: 0.34, enfoque: 0.46 },
    label: 'Pulso electrónico rítmico',
  },
  {
    tokens: ['sundress', 'tyler', 'see you again', 'earfquake', 'mac miller', 'pop', 'funk', 'disco', 'pharell', 'pharrell', 'bruno mars', 'bad bunny', 'summer'],
    weights: { alegria: 0.82, euforia: 0.64, calma: 0.36 },
    label: 'Armonía brillante y melódica',
  },
  {
    tokens: ['lofi', 'lo-fi', 'study', 'piano', 'jazz', 'classical', 'instrumental', 'soundtrack', 'score', 'nujabes', 'metro boomin', 'focus'],
    weights: { enfoque: 0.88, calma: 0.76 },
    label: 'Estructura constante instrumental',
  },
  {
    tokens: ['kendrick lamar', 'hip-hop', 'hip hop', 'rap', 'trap', 'r&b', 'soul', 'indie', 'alternative'],
    weights: { enfoque: 0.54, euforia: 0.46, melancolia: 0.44, tension: 0.36 },
    label: 'Perfil rítmico lírico',
  },
];

/**
 * Classifies an individual track using multi-label overlapping scores p_{i,m} in [0, 1],
 * blending real Undertone acoustic metrics (when present), genres/artist cues, and nocturnal ratio.
 */
export function classifyTrackEmotions(input: {
  title: string;
  artist: string;
  album?: string;
  artwork?: string;
  genres?: string[];
  avgHour?: number;
  undertone?: PulseUndertoneHint | null;
}): PulseTrackClassification {
  const scores = emptyScores(0.14);
  const reasons: string[] = [];
  let confidence = 48;
  let hasPrior = false;

  const haystack = `${input.title || ''} ${input.artist || ''} ${input.album || ''} ${(input.genres || []).join(' ')}`.toLowerCase();

  for (const prior of CONTEXT_PRIORS) {
    if (prior.tokens.some((tok) => haystack.includes(tok))) {
      hasPrior = true;
      confidence = Math.max(confidence, 68);
      reasons.push(prior.label);
      for (const [k, v] of Object.entries(prior.weights)) {
        const mood = k as PulseMoodId;
        scores[mood] = Math.max(scores[mood], v ?? 0);
      }
    }
  }

  const u = input.undertone;
  const hasAudioTelemetry = Boolean(u && (typeof u.bpm === 'number' || typeof u.energyPct === 'number'));

  // Neutral low-confidence baseline when neither genre priors nor Undertone audio analysis exist yet
  if (!hasPrior && !hasAudioTelemetry) {
    scores.enfoque = 0.24;
    scores.calma = 0.22;
    confidence = 22;
    reasons.push('Sin clasificación suficiente: falta análisis acústico o género explícito');
  }

  // Real DSP audio telemetry from Moodm UNDERTONE (when track has been decoded locally).
  // Listening time (avgHour) is kept strictly as contextual habit data and never alters track emotion.
  let sourceMethod: PulseTrackClassification['sourceMethod'] = hasPrior ? 'metadata' : 'neutral-fallback';
  if (u && (typeof u.bpm === 'number' || typeof u.energyPct === 'number')) {
    sourceMethod = hasPrior ? 'audio+metadata' : 'undertone-dsp';
    confidence = Math.max(confidence, hasPrior ? 72 : 58);
    const bpm = u.bpm || 100;
    const energy = (u.energyPct ?? 55) / 100;
    const bright = (u.brightnessPct ?? 50) / 100;
    const isMinor = u.mode === 'menor' || (u.keyLabel || '').toLowerCase().includes('menor');

    if (isMinor) {
      scores.melancolia = clamp01(Math.max(scores.melancolia, 0.52) + (1 - energy) * 0.34);
      if (energy >= 0.68) scores.tension = clamp01(scores.tension + 0.28);
      reasons.unshift(`Tonalidad ${u.keyLabel || 'menor'} (${Math.round(bpm)} BPM)`);
    } else if (u.mode === 'Mayor' || (u.keyLabel || '').toLowerCase().includes('mayor')) {
      scores.alegria = clamp01(scores.alegria + 0.26 + bright * 0.22);
      if (bpm >= 112) scores.euforia = clamp01(scores.euforia + 0.22);
      reasons.unshift(`Tonalidad ${u.keyLabel || 'Mayor'} (${Math.round(bpm)} BPM)`);
    }

    if (bpm >= 118 && energy >= 0.65) {
      scores.euforia = clamp01(Math.max(scores.euforia, 0.58) + energy * 0.32);
      if (bright < 0.45 && isMinor) scores.tension = clamp01(scores.tension + 0.22);
    } else if (bpm <= 92 && energy <= 0.56) {
      scores.calma = clamp01(Math.max(scores.calma, 0.54) + (1 - energy) * 0.34);
    }

    if ((u.dynamicRangeDb ?? 8) >= 7.5 && energy >= 0.35 && energy <= 0.72) {
      scores.enfoque = clamp01(scores.enfoque + 0.26);
    }
  }

  const ranked = (Object.entries(scores) as Array<[PulseMoodId, number]>).sort(
    (a, b) => b[1] - a[1],
  );
  const dominantMood = ranked[0][0];
  const secondaryMoods = ranked
    .slice(1)
    .filter(([, val]) => val >= 0.48)
    .map(([id]) => id);

  const trackKey = normalizeTrackIdentity(input.title, input.artist);
  return {
    trackKey,
    title: input.title,
    artist: input.artist,
    album: input.album || '',
    artwork: input.artwork,
    scores,
    dominantMood,
    secondaryMoods,
    confidencePct: Math.min(96, Math.round(confidence)),
    sourceMethod,
    reasons: reasons.slice(0, 3),
  };
}

/**
 * Conceptual demonstration payload clearly flagged as synthetic ("Demostración con datos ficticios").
 */
export function createDemoPulseDataset(): PulseDistributionResult {
  const demoWeights: Array<[PulseMoodId, number, number]> = [
    ['melancolia', 38, 0.76],
    ['euforia', 26, 0.52],
    ['calma', 19, 0.38],
    ['alegria', 10, 0.20],
    ['tension', 7, 0.14],
    ['enfoque', 0, 0.12],
  ];
  const items: PulseMoodMetric[] = demoWeights.map(([id, pct, rawScore]) => ({
    id,
    label: PULSE_MOOD_MAP[id].label,
    subtitle: PULSE_MOOD_MAP[id].subtitle,
    color: PULSE_MOOD_MAP[id].color,
    rawScore,
    normalizedPct: pct,
    weightedHours: Math.round((42 * (pct / 100)) * 10) / 10,
  }));

  return {
    periodLabel: '30 días · Demostración con datos ficticios',
    isDemo: true,
    isNormalized: true,
    totalHours: 42.0,
    weightedMinutes: 2520,
    trackCount: 184,
    confidencePct: 84,
    nightRatioPct: 58,
    items: items.filter((i) => i.normalizedPct > 0),
    observation:
      'Durante este período, la música de carácter melancólico tuvo mayor presencia en tus escuchas. Las canciones eufóricas ocuparon el segundo lugar.',
    disclaimer: PULSE_ETHICAL_DISCLAIMER,
  };
}

/**
 * Computes time-weighted S_m = sum(t_i * p_{i,m}) / sum(t_i) across real playback sessions.
 */
export function computePulseSummary(
  sessions: ListeningSession[],
  periodDays: 7 | 30 | 90 | 0 = 30,
  undertoneHints?: Record<string, PulseUndertoneHint>,
): PulseDistributionResult {
  const cutoffMs = periodDays > 0 ? Date.now() - periodDays * 86_400_000 : 0;
  const periodLabel =
    periodDays === 7
      ? 'Últimos 7 días'
      : periodDays === 30
        ? 'Últimos 30 días'
        : periodDays === 90
          ? 'Últimos 90 días'
          : 'Histórico completo';

  const trackCache = new Map<string, PulseTrackClassification>();
  const weightedSums = emptyScores(0);
  let totalSec = 0;
  let weightedConf = 0;
  let nightSec = 0;
  const uniqueTracks = new Set<string>();

  for (const s of sessions) {
    if (!s || s.Excluded || !s.Title) continue;
    const sec = Math.max(0, Number(s.ListenedMs || 0)) / 1000;
    if (sec <= 0) continue;
    if (cutoffMs > 0) {
      const ts = Date.parse(s.StartedAt);
      if (Number.isNaN(ts) || ts < cutoffMs) continue;
    }

    const hour = new Date(s.StartedAt).getHours();
    if (!Number.isNaN(hour) && (hour >= 21 || hour < 5)) nightSec += sec;

    const key = normalizeTrackIdentity(s.Title, s.Artist);
    uniqueTracks.add(key);

    let cls = trackCache.get(key);
    if (!cls) {
      cls = classifyTrackEmotions({
        title: s.Title,
        artist: s.Artist,
        album: s.Album,
        artwork: s.ArtworkPath,
        genres: s.Genres,
        avgHour: Number.isNaN(hour) ? undefined : hour,
        undertone: undertoneHints?.[key] || null,
      });
      trackCache.set(key, cls);
    }

    totalSec += sec;
    weightedConf += sec * cls.confidencePct;
    for (const mood of PULSE_MOODS) {
      weightedSums[mood.id] += sec * cls.scores[mood.id];
    }
  }

  if (totalSec <= 0) {
    return {
      periodLabel,
      isDemo: false,
      isNormalized: true,
      totalHours: 0,
      weightedMinutes: 0,
      trackCount: 0,
      confidencePct: 0,
      nightRatioPct: 0,
      items: PULSE_MOODS.map((m) => ({
        id: m.id,
        label: m.label,
        subtitle: m.subtitle,
        color: m.color,
        rawScore: 0,
        normalizedPct: 0,
        weightedHours: 0,
      })),
      observation: 'Aún no hay escuchas activas suficientes en este periodo para trazar tu paisaje musical.',
      disclaimer: PULSE_ETHICAL_DISCLAIMER,
    };
  }

  const rawMap = emptyScores(0);
  let sumRaw = 0;
  for (const mood of PULSE_MOODS) {
    const sm = weightedSums[mood.id] / totalSec;
    rawMap[mood.id] = sm;
    sumRaw += sm;
  }

  const safeSum = Math.max(1e-6, sumRaw);
  const totalHours = totalSec / 3600;
  const items: PulseMoodMetric[] = PULSE_MOODS.map((m) => {
    const rawScore = Math.round(rawMap[m.id] * 1000) / 1000;
    const share = rawMap[m.id] / safeSum;
    return {
      id: m.id,
      label: m.label,
      subtitle: m.subtitle,
      color: m.color,
      rawScore,
      normalizedPct: Math.round(share * 100),
      weightedHours: Math.round(totalHours * share * 10) / 10,
    };
  }).sort((a, b) => b.normalizedPct - a.normalizedPct);

  // Adjust rounding drift so normalizedPct sums cleanly to 100
  const pctDiff = 100 - items.reduce((a, b) => a + b.normalizedPct, 0);
  if (items.length > 0 && pctDiff !== 0) {
    items[0].normalizedPct = Math.max(0, items[0].normalizedPct + pctDiff);
  }

  const top1 = items[0];
  const top2 = items[1];
  const nightRatioPct = Math.round((nightSec / totalSec) * 100);
  const confidencePct = Math.round(weightedConf / totalSec);

  const observation =
    nightRatioPct >= 48
      ? `Durante este período (${periodLabel.toLowerCase()}), la música de carácter ${top1.label.toLowerCase()} (${top1.normalizedPct}%) encabezó tus reproducciones y ${top2.label.toLowerCase()} (${top2.normalizedPct}%) ocupó el segundo lugar, con ${nightRatioPct}% de escucha concentrada en horario nocturno.`
      : `Durante este período (${periodLabel.toLowerCase()}), la música de carácter ${top1.label.toLowerCase()} (${top1.normalizedPct}%) tuvo mayor presencia en tu tiempo escuchado, seguida por atmósferas de ${top2.label.toLowerCase()} (${top2.normalizedPct}%).`;

  return {
    periodLabel,
    isDemo: false,
    isNormalized: true,
    totalHours: Math.round(totalHours * 10) / 10,
    weightedMinutes: Math.round(totalSec / 60),
    trackCount: uniqueTracks.size,
    confidencePct,
    nightRatioPct,
    items,
    observation,
    disclaimer: PULSE_ETHICAL_DISCLAIMER,
  };
}

/**
 * Aggregates chronological timeline buckets (day / week / month) weighted by listened seconds.
 */
export function buildEmotionalTimeline(
  sessions: ListeningSession[],
  granularity: 'day' | 'week' | 'month' = 'day',
  daypart: 'all' | 'morning' | 'afternoon' | 'night' = 'all',
  undertoneHints?: Record<string, PulseUndertoneHint>,
): PulseTimelinePoint[] {
  const buckets = new Map<
    string,
    { label: string; totalSec: number; nightSec: number; sums: PulseScoresMap }
  >();
  const trackCache = new Map<string, PulseTrackClassification>();

  for (const s of sessions) {
    if (!s || s.Excluded || !s.Title || s.ListenedMs <= 0) continue;
    const d = new Date(s.StartedAt);
    if (Number.isNaN(d.getTime())) continue;
    const hr = d.getHours();
    if (daypart === 'morning' && !(hr >= 5 && hr < 12)) continue;
    if (daypart === 'afternoon' && !(hr >= 12 && hr < 21)) continue;
    if (daypart === 'night' && !(hr >= 21 || hr < 5)) continue;

    let bucketKey = '';
    let label = '';
    if (granularity === 'day') {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      bucketKey = `${y}-${m}-${day}`;
      label = d.toLocaleDateString('es-MX', { day: 'numeric', month: 'short' });
    } else if (granularity === 'month') {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      bucketKey = `${y}-${m}`;
      label = d.toLocaleDateString('es-MX', { month: 'short', year: '2-digit' });
    } else {
      const wkStart = new Date(d);
      wkStart.setHours(0, 0, 0, 0);
      const dayOfWeek = wkStart.getDay() === 0 ? 6 : wkStart.getDay() - 1;
      wkStart.setDate(wkStart.getDate() - dayOfWeek);
      const y = wkStart.getFullYear();
      const m = String(wkStart.getMonth() + 1).padStart(2, '0');
      const day = String(wkStart.getDate()).padStart(2, '0');
      bucketKey = `${y}-${m}-${day}`;
      label = `Sem ${wkStart.getDate()} ${wkStart.toLocaleDateString('es-MX', { month: 'short' })}`;
    }

    const key = normalizeTrackIdentity(s.Title, s.Artist);
    let cls = trackCache.get(key);
    if (!cls) {
      cls = classifyTrackEmotions({
        title: s.Title,
        artist: s.Artist,
        album: s.Album,
        genres: s.Genres,
        avgHour: hr,
        undertone: undertoneHints?.[key] || null,
      });
      trackCache.set(key, cls);
    }

    let bucket = buckets.get(bucketKey);
    if (!bucket) {
      bucket = { label, totalSec: 0, nightSec: 0, sums: emptyScores(0) };
      buckets.set(bucketKey, bucket);
    }
    const sec = s.ListenedMs / 1000;
    bucket.totalSec += sec;
    if (hr >= 21 || hr < 5) bucket.nightSec += sec;
    for (const m of PULSE_MOODS) bucket.sums[m.id] += sec * cls.scores[m.id];
  }

  const maxPoints = granularity === 'day' ? 14 : granularity === 'week' ? 10 : 12;
  const sortedKeys = [...buckets.keys()].sort().slice(-maxPoints);

  return sortedKeys.map((k) => {
    const b = buckets.get(k)!;
    const rawTotal = PULSE_MOODS.reduce((acc, m) => acc + b.sums[m.id] / Math.max(1, b.totalSec), 0) || 1;
    const percentages = emptyScores(0);
    let dominantMood: PulseMoodId = 'calma';
    let bestPct = -1;
    for (const m of PULSE_MOODS) {
      const pct = Math.round(((b.sums[m.id] / Math.max(1, b.totalSec)) / rawTotal) * 100);
      percentages[m.id] = pct;
      if (pct > bestPct) {
        bestPct = pct;
        dominantMood = m.id;
      }
    }
    return {
      bucketKey: k,
      label: b.label,
      totalHours: Math.round((b.totalSec / 3600) * 10) / 10,
      nightHours: Math.round((b.nightSec / 3600) * 10) / 10,
      dominantMood,
      percentages,
    };
  });
}

/**
 * Builds a Mood Shift experience playlist from the listener's real catalog,
 * supporting steady atmospheric focus ("continuar") or gradual curve ("transicion").
 */
export function buildMoodShiftPlaylist(
  sessions: ListeningSession[],
  targetMood: PulseMoodId,
  strategy: MoodShiftStrategy = 'continuar',
  currentDominantMood?: PulseMoodId,
  undertoneHints?: Record<string, PulseUndertoneHint>,
): MoodShiftPlaylistResult {
  const uniqueMap = new Map<
    string,
    {
      cls: PulseTrackClassification;
      ms: number;
      durationMs: number;
      coverUrl?: string;
      album: string;
    }
  >();

  for (const s of sessions) {
    if (!s || s.Excluded || !s.Title) continue;
    const key = normalizeTrackIdentity(s.Title, s.Artist);
    const existing = uniqueMap.get(key);
    if (existing) {
      existing.ms += s.ListenedMs;
      if (!existing.coverUrl && s.ArtworkPath) existing.coverUrl = s.ArtworkPath;
    } else {
      const cls = classifyTrackEmotions({
        title: s.Title,
        artist: s.Artist,
        album: s.Album,
        artwork: s.ArtworkPath,
        genres: s.Genres,
        undertone: undertoneHints?.[key] || null,
      });
      uniqueMap.set(key, {
        cls,
        ms: s.ListenedMs,
        durationMs: s.DurationMs || 200_000,
        coverUrl: s.ArtworkPath,
        album: s.Album || '',
      });
    }
  }

  const all = [...uniqueMap.entries()].map(([trackKey, v]) => ({
    trackKey,
    ...v,
  }));

  const anchorMood = currentDominantMood || targetMood;
  const rankFor = (mood: PulseMoodId) =>
    [...all].sort(
      (a, b) =>
        b.cls.scores[mood] * 1.3 + Math.min(0.25, b.ms / 7_200_000) -
        (a.cls.scores[mood] * 1.3 + Math.min(0.25, a.ms / 7_200_000)),
    );

  const picked: MoodShiftTrackItem[] = [];
  const used = new Set<string>();
  const usedTitles = new Set<string>();
  const targetMeta = PULSE_MOOD_MAP[targetMood];

  const baseTitleKey = (rawTitle: string) =>
    (rawTitle || '')
      .replace(/\s*[\(\[][^)\]]*[\)\]]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();

  if (strategy === 'continuar' || anchorMood === targetMood) {
    const candidates = rankFor(targetMood);
    for (const c of candidates) {
      if (picked.length >= 6) break;
      const tKey = baseTitleKey(c.cls.title);
      if (used.has(c.trackKey) || (tKey && usedTitles.has(tKey))) continue;
      used.add(c.trackKey);
      if (tKey) usedTitles.add(tKey);
      picked.push({
        trackKey: c.trackKey,
        title: c.cls.title,
        artist: c.cls.artist,
        album: c.album,
        coverUrl: c.coverUrl,
        durationMs: c.durationMs,
        targetMatchPct: Math.min(99, Math.round(c.cls.scores[targetMood] * 100)),
        bridgeRole: `Afinidad directa con ${targetMeta.label}`,
        dominantMood: c.cls.dominantMood,
        scores: c.cls.scores,
      });
    }
  } else {
    // Gradual 6-track transition: 2 anchor -> 2 bridge (blend) -> 2 destination
    const startCands = rankFor(anchorMood);
    const bridgeCands = [...all].sort(
      (a, b) =>
        (b.cls.scores[anchorMood] + b.cls.scores[targetMood]) -
        (a.cls.scores[anchorMood] + a.cls.scores[targetMood]),
    );
    const destCands = rankFor(targetMood);

    const takeFrom = (pool: typeof all, count: number, role: string) => {
      let added = 0;
      for (const c of pool) {
        const tKey = baseTitleKey(c.cls.title);
        if (added >= count || used.has(c.trackKey) || (tKey && usedTitles.has(tKey))) continue;
        used.add(c.trackKey);
        if (tKey) usedTitles.add(tKey);
        picked.push({
          trackKey: c.trackKey,
          title: c.cls.title,
          artist: c.cls.artist,
          album: c.album,
          coverUrl: c.coverUrl,
          durationMs: c.durationMs,
          targetMatchPct: Math.min(99, Math.round(c.cls.scores[targetMood] * 100)),
          bridgeRole: role,
          dominantMood: c.cls.dominantMood,
          scores: c.cls.scores,
        });
        added++;
      }
    };

    takeFrom(startCands, 2, `Inicio desde ${PULSE_MOOD_MAP[anchorMood].label}`);
    takeFrom(bridgeCands, 2, 'Puente armónico de transición');
    takeFrom(destCands, 2, `Llegada hacia ${targetMeta.label}`);
  }

  return {
    title:
      strategy === 'transicion' && anchorMood !== targetMood
        ? `Mood Shift · ${PULSE_MOOD_MAP[anchorMood].label} → ${targetMeta.label}`
        : `Mood Shift · ${targetMeta.label}`,
    subtitle:
      strategy === 'transicion'
        ? `Transición progresiva en ${picked.length} canciones hacia una atmósfera ${targetMeta.subtitle.toLowerCase()}.`
        : `Prioriza canciones con carácter ${targetMeta.subtitle.toLowerCase()} de tu historia musical.`,
    targetMood,
    strategy,
    tracks: picked,
  };
}

/**
 * Builds yearly Emotional Replay chapters ("Tus noches más tranquilas", "El mes más energético", etc.).
 */
export function buildEmotionalReplayChapters(
  sessions: ListeningSession[],
  year: number,
  undertoneHints?: Record<string, PulseUndertoneHint>,
): { summary: PulseDistributionResult; chapters: PulseReplayChapter[] } {
  const yearSessions = sessions.filter((s) => {
    if (!s || s.Excluded) return false;
    const d = new Date(s.StartedAt);
    return !Number.isNaN(d.getTime()) && d.getFullYear() === year;
  });

  const summary = computePulseSummary(yearSessions, 0, undertoneHints);
  if (!yearSessions.length) {
    return {
      summary,
      chapters: [],
    };
  }

  const timelineMonthly = buildEmotionalTimeline(yearSessions, 'month', 'all', undertoneHints);
  const nightTimeline = buildEmotionalTimeline(yearSessions, 'month', 'night', undertoneHints);

  let peakEnergyMonth = timelineMonthly[0];
  for (const pt of timelineMonthly) {
    const e = pt.percentages.euforia + pt.percentages.tension;
    const bestE = (peakEnergyMonth?.percentages.euforia || 0) + (peakEnergyMonth?.percentages.tension || 0);
    if (e > bestE) peakEnergyMonth = pt;
  }

  let calmestNight = nightTimeline[0];
  for (const pt of nightTimeline) {
    const c = pt.percentages.calma + pt.percentages.melancolia;
    const bestC = (calmestNight?.percentages.calma || 0) + (calmestNight?.percentages.melancolia || 0);
    if (c > bestC) calmestNight = pt;
  }

  const lead = summary.items[0];
  const second = summary.items[1];
  const chapters: PulseReplayChapter[] = [
    {
      id: 'chapter-dominant',
      title: `Tu pulso principal: ${lead.label}`,
      kicker: `PANORAMA ${year}`,
      summary: `${lead.normalizedPct}% de presencia ponderada por tiempo escuchado, seguida de ${second.label} (${second.normalizedPct}%).`,
      moodId: lead.id,
      statLabel: `${lead.weightedHours} h ponderadas`,
    },
  ];

  if (calmestNight) {
    chapters.push({
      id: 'chapter-nights',
      title: 'Tus noches más tranquilas',
      kicker: `NOCTURNO · ${calmestNight.label.toUpperCase()}`,
      summary: `Después de las 21:00 h predominaron piezas suaves e introspectivas (${calmestNight.percentages.calma}% Calma · ${calmestNight.percentages.melancolia}% Melancolía).`,
      moodId: 'calma',
      statLabel: `${calmestNight.nightHours} h de madrugada/noche`,
    });
  }

  if (peakEnergyMonth) {
    chapters.push({
      id: 'chapter-energy',
      title: 'El mes más energético',
      kicker: `PICO DINÁMICO · ${peakEnergyMonth.label.toUpperCase()}`,
      summary: `Las pistas intensas y estimulantes concentraron ${peakEnergyMonth.percentages.euforia + peakEnergyMonth.percentages.tension}% de la atmósfera mensual.`,
      moodId: 'euforia',
      statLabel: `${peakEnergyMonth.totalHours} h escuchadas`,
    });
  }

  return { summary, chapters };
}
