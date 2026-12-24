import type { ListeningSession } from './state';

export function buildReplay(sessions: ListeningSession[], year: number, month?: number) {
  const start = new Date(year, month ?? 0, 1).getTime();
  const end = new Date(year, month === undefined ? 12 : month + 1, 1).getTime();
  const tracks = new Map<string, { title: string; artist: string; ms: number; plays: number }>();
  const artists = new Map<string, number>();
  const genres = new Map<string, number>();
  const buckets = Array<number>(month === undefined ? 12 : new Date(year, month + 1, 0).getDate()).fill(0);
  const days = new Set<string>();
  const seen = new Set<string>();
  let ms = 0;
  for (const s of sessions) {
    const date = new Date(s.StartedAt);
    if (s.Excluded || !Number.isFinite(s.ListenedMs) || s.ListenedMs <= 0 || !(+date >= start && +date < end) || seen.has(s.Id)) continue;
    seen.add(s.Id);
    ms += s.ListenedMs;
    days.add(`${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`);
    buckets[month === undefined ? date.getMonth() : date.getDate() - 1] += s.ListenedMs;
    const key = s.TrackId || `${s.Title}\0${s.Artist}`;
    const track = tracks.get(key) || { title: s.Title, artist: s.Artist, ms: 0, plays: 0 };
    track.ms += s.ListenedMs; track.plays++; tracks.set(key, track);
    artists.set(s.Artist, (artists.get(s.Artist) || 0) + s.ListenedMs);
    const labels = [...new Set(s.Genres?.filter(Boolean) || [])];
    for (const genre of labels) genres.set(genre, (genres.get(genre) || 0) + s.ListenedMs / labels.length);
  }
  return { ms, days: days.size, buckets, tracks: [...tracks.values()].sort((a,b) => b.ms-a.ms), artists: [...artists].sort((a,b)=>b[1]-a[1]), genres: [...genres].sort((a,b)=>b[1]-a[1]) };
}
