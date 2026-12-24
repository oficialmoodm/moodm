import { describe, expect, it } from 'vitest';
import {
  buildAdaptiveDailyMixes,
  extractTrackSignals,
  generateDjSessionFromPrompt,
} from './moodmAiEngine';
import type { ListeningSession } from './state';

describe('moodmAiEngine', () => {
  it('ranks completed/repeated tracks higher than early skips and builds diverse daily mixes', () => {
    const now = Date.UTC(2026, 10, 12, 23, 0, 0);
    const sessions: ListeningSession[] = [
      {
        Id: 's1',
        TrackId: 't-nights',
        Title: 'Nights',
        Artist: 'Frank Ocean',
        Album: 'Blonde',
        Source: 'Moodm',
        StartedAt: new Date(now - 3600_000).toISOString(),
        EndedAt: new Date(now - 3293_000).toISOString(),
        DurationMs: 307_000,
        ListenedMs: 300_000,
        PositionEndMs: 300_000,
        RepeatCandidate: true,
        Genres: ['R&B', 'Alternative'],
      },
      {
        Id: 's2',
        TrackId: 't-skip',
        Title: 'Quick Skip',
        Artist: 'Random',
        Album: 'Single',
        Source: 'Moodm',
        StartedAt: new Date(now - 1800_000).toISOString(),
        EndedAt: new Date(now - 1788_000).toISOString(),
        DurationMs: 200_000,
        ListenedMs: 12_000,
        PositionEndMs: 12_000,
      },
      {
        Id: 's3',
        TrackId: 't-sundress',
        Title: 'Sundress',
        Artist: 'A$AP Rocky',
        Album: 'Sundress',
        Source: 'Moodm',
        StartedAt: new Date(now - 7200_000).toISOString(),
        EndedAt: new Date(now - 7050_000).toISOString(),
        DurationMs: 158_000,
        ListenedMs: 150_000,
        PositionEndMs: 150_000,
        Genres: ['Hip-Hop'],
      },
      {
        Id: 's4',
        TrackId: 't-after-hours',
        Title: 'After Hours',
        Artist: 'The Weeknd',
        Album: 'After Hours',
        Source: 'Moodm',
        StartedAt: new Date(now - 9000_000).toISOString(),
        EndedAt: new Date(now - 8650_000).toISOString(),
        DurationMs: 361_000,
        ListenedMs: 350_000,
        PositionEndMs: 350_000,
        Genres: ['R&B'],
      },
    ];

    const signals = extractTrackSignals(sessions, ['t-nights'], now);
    const nights = signals.find((s) => s.trackId === 't-nights')!;
    const skipped = signals.find((s) => s.trackId === 't-skip')!;
    expect(nights.affinityScore).toBeGreaterThan(skipped.affinityScore * 2);

    const mixes = buildAdaptiveDailyMixes(sessions, ['t-nights'], [], now);
    expect(mixes.length).toBeGreaterThanOrEqual(2);
    expect(mixes[0].tracks.length).toBeGreaterThanOrEqual(2);
  });

  it('generates prompt-tailored Moodm DJ sessions with artist diversity and similarity scores', () => {
    const dj = generateDjSessionFromPrompt('Algo oscuro y experimental como TESTING de Rocky');
    expect(dj.title).toContain('EXPERIMENTAL');
    expect(dj.tracks.length).toBe(4);
    expect(dj.tracks.some((t) => /Rocky/i.test(t.artist))).toBe(true);
    expect(dj.tracks[0].similarityScore).toBeGreaterThanOrEqual(70);
    expect(dj.tracks.every((t) => t.similarityScore >= 12 && t.similarityScore <= 98)).toBe(true);

    const lowMatch = generateDjSessionFromPrompt('Polka bávara tradicional sin instrumentos modernos');
    expect(lowMatch.tracks.some((t) => t.similarityScore < 65)).toBe(true);
  });
});
