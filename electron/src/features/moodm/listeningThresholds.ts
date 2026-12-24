export const LISTENING_QUALIFIED_MS = 30_000;
export const LISTENING_COMPLETED_RATIO = 0.8;
export const LISTENING_SKIPPED_RATIO = 0.3;

export interface ThresholdSessionShape {
  ListenedMs: number;
  DurationMs?: number;
  Completed?: boolean;
  Excluded?: boolean;
}

/** Valid listen (>= 30s observed, matching Windows PlaybackTracker). */
export function isQualifiedListen(session: ThresholdSessionShape): boolean {
  return !session.Excluded && ((session.ListenedMs || 0) >= LISTENING_QUALIFIED_MS || session.Completed === true);
}

/** Completed listen (>= 80% of track duration, matching Windows PlaybackTracker). */
export function isCompletedListen(session: ThresholdSessionShape): boolean {
  if (session.Excluded) return false;
  const duration = Math.max(0, session.DurationMs || 0);
  return session.Completed === true || (duration > 0 && (session.ListenedMs || 0) >= duration * LISTENING_COMPLETED_RATIO);
}

/** Early skip (< 30% of track duration, matching Windows PlaybackTracker). */
export function isSkippedListen(session: ThresholdSessionShape): boolean {
  if (session.Excluded) return false;
  const duration = Math.max(0, session.DurationMs || 0);
  return duration > 0 && (session.ListenedMs || 0) < duration * LISTENING_SKIPPED_RATIO;
}
