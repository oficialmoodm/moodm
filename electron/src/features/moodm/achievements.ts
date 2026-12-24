import type { ListeningSession } from './state';

export type Achievement = { name:string; subtitle:string; progress:number; target:number; unlocked:boolean };
const DAY_MS = 86_400_000;

function computeConsecutiveDayStreak(rows: ListeningSession[]): number {
  const uniqueDays = Array.from(
    new Set(
      rows
        .map((s) => new Date(s.StartedAt))
        .filter((d) => !Number.isNaN(d.getTime()))
        .map((d) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS)),
    ),
  ).sort((a, b) => a - b);
  if (!uniqueDays.length) return 0;

  let best = 1;
  let current = 1;
  for (let i = 1; i < uniqueDays.length; i++) {
    if (uniqueDays[i] === uniqueDays[i - 1] + 1) {
      current += 1;
      if (current > best) best = current;
    } else {
      current = 1;
    }
  }
  return best;
}

function overlapMs(aStart: number, aEnd: number, bStart: number, bEnd: number): number {
  const lo = Math.max(aStart, bStart);
  const hi = Math.min(aEnd, bEnd);
  return hi > lo ? hi - lo : 0;
}

/** Measures the portion of a session falling between 22:00 and 05:00 local time. */
function computeNightOverlapMs(session: ListeningSession): number {
  if (!session.EndedAt || session.ListenedMs <= 0) return 0;
  const startMs = Date.parse(session.StartedAt);
  const endMs = Date.parse(session.EndedAt);
  if (Number.isNaN(startMs)) return 0;
  const wallEndMs = !Number.isNaN(endMs) && endMs > startMs ? endMs : startMs + session.ListenedMs;
  const wallMs = wallEndMs - startMs;
  if (wallMs <= 0) {
    const h = new Date(startMs).getHours();
    return h >= 22 || h < 5 ? session.ListenedMs : 0;
  }

  let nightWallMs = 0;
  const startDate = new Date(startMs);
  const cursor = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
  while (cursor.getTime() < wallEndMs) {
    const y = cursor.getFullYear();
    const m = cursor.getMonth();
    const d = cursor.getDate();
    const dayStart = new Date(y, m, d, 0, 0, 0, 0).getTime();
    const fiveAm = new Date(y, m, d, 5, 0, 0, 0).getTime();
    const tenPm = new Date(y, m, d, 22, 0, 0, 0).getTime();
    const nextDay = new Date(y, m, d + 1, 0, 0, 0, 0).getTime();

    nightWallMs += overlapMs(startMs, wallEndMs, dayStart, fiveAm);
    nightWallMs += overlapMs(startMs, wallEndMs, tenPm, nextDay);
    cursor.setDate(d + 1);
  }

  return Math.min(session.ListenedMs, session.ListenedMs * (nightWallMs / wallMs));
}

/** Mirrors Moodm.Core.Achievements: only completed, non-excluded sessions count. */
export function evaluateAchievements(sessions: ListeningSession[]): Achievement[] {
  const rows = sessions.filter((s) => !s.Excluded && s.EndedAt);
  const hours = rows.reduce((n, s) => n + s.ListenedMs, 0) / 3_600_000;
  const tracks = new Set(rows.map((s) => s.TrackId || s.Title).filter(Boolean)).size;
  const artists = new Set(
    rows
      .map((s) => (s.Artist || '').split(/\s+[—–]\s+/)[0].trim())
      .filter(Boolean)
      .map((s) => s.toLowerCase()),
  ).size;
  const albums = new Set(
    rows
      .filter((s) => s.Album?.trim())
      .map((s) => `${(s.Artist || '').split(/\s+[—–]\s+/)[0].trim().toLowerCase()}\u001f${s.Album.trim().toLowerCase()}`),
  ).size;
  const explicitGenres = new Set(rows.flatMap((s) => s.Genres || []).map((s) => s.trim().toLowerCase()).filter(Boolean)).size;
  // SMTC streams often omit explicit genre tags; estimate sonic scene breadth conservatively from distinct artists explored
  const inferredScenes = artists >= 64 ? 8 : Math.floor(artists / 8);
  const genres = Math.max(explicitGenres, inferredScenes);
  const streak = computeConsecutiveDayStreak(rows);
  const repeats = rows.filter((s) => s.RepeatCandidate).length;
  const night = rows.reduce((n, s) => n + computeNightOverlapMs(s), 0) / 3_600_000;
  const values: [string, string, number, number][] = [
    ['Primer ritmo', '2 horas', hours, 2],
    ['Sesión amplia', '8 horas', hours, 8],
    ['En sintonía', '20 horas', hours, 20],
    ['Ritmo constante', '40 horas', hours, 40],
    ['Oyente firme', '75 horas', hours, 75],
    ['Huella sonora', '150 horas', hours, 150],
    ['Memoria musical', '300 horas', hours, 300],
    ['Archivo vivo', '750 horas', hours, 750],
    ['Descubrimiento inicial', '25 canciones', tracks, 25],
    ['Explorador', '50 canciones distintas', tracks, 50],
    ['Voces nuevas', '50 artistas', artists, 50],
    ['Colección creciente', '25 álbumes', albums, 25],
    ['Mapa sonoro', '8 escenas sonoras', genres, 8],
    ['Constancia', '14 días seguidos', streak, 14],
    ['En rotación', '25 repeticiones (estimación)', repeats, 25],
    ['Nocturno', '20 horas nocturnas', night, 20],
  ];
  return values.map(([name, subtitle, progress, target]) => ({
    name,
    subtitle,
    progress,
    target,
    unlocked: progress >= target,
  }));
}
