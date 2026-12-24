import type { ListeningSession } from './state';
import { LISTENING_COMPLETED_RATIO, LISTENING_QUALIFIED_MS } from './listeningThresholds';

export function completedRecent(sessions: ListeningSession[]) {
  const seen = new Set<string>();
  return [...sessions]
    .sort((a, b) => Date.parse(b.StartedAt) - Date.parse(a.StartedAt))
    .filter(s => {
      const duration = Math.max(0, s.DurationMs || 0);
      const listenedRatio = duration > 0 ? s.ListenedMs / duration : 0;
      const reachedEnd = duration > 0 && (s.PositionEndMs || 0) >= duration * 0.9 && s.ListenedMs >= LISTENING_QUALIFIED_MS;
      const completed = s.Completed === true || listenedRatio >= LISTENING_COMPLETED_RATIO || reachedEnd;
      if (s.Excluded || !s.EndedAt || !completed) return false;
      const cleanArtist = (s.Artist || '').split(/\s+[—–]\s+/)[0].trim().toLowerCase();
      const key = `${(s.Title || '').trim().toLowerCase()}\u001f${cleanArtist}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}
