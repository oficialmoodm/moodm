import { describe, expect, it, vi } from 'vitest';
import { mergeCurrentSession, positionOf, sanitizeAndConsolidateSessions, type ListeningSession, type Snapshot } from './state';
import { boundedPlaybackElapsed } from '@/features/lyrics/hooks/useLyricsAnimator';
import { parseRawLyrics } from '@/features/lyrics/engine/lyricsParser';

describe('Moodm playback and lyrics', () => {
  it('uses the Windows timeline and clamps extrapolation when observations become stale', () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-10-17T10:00:04Z'));
    const sample = { Playback: 'Playing', Observed: { PositionMs: 1000, DurationMs: 5000, Utc: '2026-10-17T10:00:00Z' }, Current: null } as unknown as Snapshot;
    expect(positionOf(sample)).toBe(4000);
    sample.Playback = 'Paused'; expect(positionOf(sample)).toBe(1000);
    vi.useRealTimers();
  });
  it('parses actual timed lines for the animator', () => {
    const parsed = parseRawLyrics('[00:01.00]Primera línea\n[00:03.50]Segunda línea', 'lrc', 10000);
    expect(parsed.syncedLines.map(line => [line.timeMs, line.text])).toEqual([[1000, 'Primera línea'], [3500, 'Segunda línea']]);
  });
});


describe('historial y escucha actual', () => {
  it('incorpora la sesión en curso y reemplaza una copia guardada sin duplicarla', () => {
    const saved = [{ Id: 'one', ListenedMs: 1000 }, { Id: 'two', ListenedMs: 3000 }] as ListeningSession[];
    const current = { Id: 'one', ListenedMs: 2000 } as ListeningSession;
    const result = mergeCurrentSession(saved, current);
    expect(result.map(s => s.Id)).toEqual(['one', 'two']);
    expect(result.reduce((total,s) => total + s.ListenedMs, 0)).toBe(5000);
    expect(saved[0].ListenedMs).toBe(1000);
    expect(mergeCurrentSession(saved, null)).toBe(saved);
  });
});


it('detiene la interpolación de letras cuando se agota la observación del reproductor', () => {
  expect(boundedPlaybackElapsed(1500, 1000, 10500, 12000)).toBe(500);
  expect(boundedPlaybackElapsed(5000, 1000, 14000, 12000)).toBe(2000);
  expect(boundedPlaybackElapsed(6000, 1000, 15000, 12000)).toBe(2000);
  expect(boundedPlaybackElapsed(1500, 1000, 10500, NaN)).toBe(0);
});

it('recupera segundos perdidos entre fragmentos SMTC cortados por ReadError con avance continuo', () => {
  const f1: ListeningSession = {
    Id: 'frag-1',
    TrackId: 'track-nights',
    Title: 'Nights',
    Artist: 'Frank Ocean',
    Album: 'Blonde',
    Source: 'Apple Music',
    StartedAt: '2026-11-12T10:00:00.000Z',
    EndedAt: '2026-11-12T10:00:30.000Z',
    DurationMs: 307_000,
    ListenedMs: 30_000,
    PositionStartMs: 0,
    PositionEndMs: 30_000,
    EndReason: 'ReadError',
    Completed: false,
    Excluded: false,
  };
  const f2: ListeningSession = {
    Id: 'frag-2',
    TrackId: 'track-nights',
    Title: 'Nights',
    Artist: 'Frank Ocean',
    Album: 'Blonde',
    Source: 'Apple Music',
    StartedAt: '2026-11-12T10:00:34.000Z',
    EndedAt: '2026-11-12T10:01:04.000Z',
    DurationMs: 307_000,
    ListenedMs: 30_000,
    PositionStartMs: 34_000,
    PositionEndMs: 64_000,
    EndReason: 'TrackChanged',
    Completed: false,
    Excluded: false,
  };
  const merged = sanitizeAndConsolidateSessions([f1, f2]);
  expect(merged).toHaveLength(1);
  expect(merged[0].ListenedMs).toBe(64_000);
});

it('mergeCurrentSession updates only matching Id and preserves historical sessions with the same TrackId', () => {
  const trackId = 'track-same-song';
  const historical: ListeningSession = {
    Id: 'hist-1',
    TrackId: trackId,
    Title: '7-3',
    Artist: 'Artist',
    Album: 'Album',
    Source: 'Spotify',
    StartedAt: '2026-10-01T12:00:00Z',
    EndedAt: '2026-10-01T12:03:20Z',
    DurationMs: 200_000,
    ListenedMs: 200_000,
    PositionStartMs: 0,
    PositionEndMs: 200_000,
    EndReason: 'Completed',
    Completed: true,
    Excluded: false,
  };
  const active: ListeningSession = {
    ...historical,
    Id: 'active-2',
    StartedAt: '2026-11-15T12:00:00Z',
    EndedAt: '',
    ListenedMs: 12_000,
    PositionEndMs: 12_000,
    EndReason: 'Active',
    Completed: false,
  };
  const updatedCurrent: ListeningSession = {
    ...active,
    ListenedMs: 18_000,
    PositionEndMs: 18_000,
  };

  const result = mergeCurrentSession([active, historical], updatedCurrent);
  expect(result).toHaveLength(2);
  const resActive = result.find((s) => s.Id === 'active-2');
  const resHist = result.find((s) => s.Id === 'hist-1');
  expect(resActive?.ListenedMs).toBe(18_000);
  expect(resHist?.ListenedMs).toBe(200_000);
  expect(resHist?.EndReason).toBe('Completed');
  expect(resHist?.StartedAt).toBe('2026-10-01T12:00:00Z');
});

it('sanitizeAndConsolidateSessions skips transient buffering placeholders and merges ReadError continuations beyond 1.35x', () => {
  const start = new Date('2026-11-14T10:00:00.000Z').getTime();
  const s1: ListeningSession = {
    Id: 's1',
    TrackId: 't-73',
    Title: '7-3',
    Artist: 'Artist',
    Album: 'Album',
    Source: 'MusicBee',
    StartedAt: new Date(start).toISOString(),
    EndedAt: new Date(start + 120_000).toISOString(),
    DurationMs: 0,
    ListenedMs: 120_000,
    PositionStartMs: 0,
    PositionEndMs: 120_000,
    EndReason: 'ReadError',
    Completed: false,
    Excluded: false,
  };
  const buffering: ListeningSession = {
    ...s1,
    Id: 'buf-1',
    TrackId: 't-conn',
    Title: 'Conectando…',
    Artist: '',
    StartedAt: new Date(start + 120_010).toISOString(),
    EndedAt: new Date(start + 120_019).toISOString(),
    ListenedMs: 9,
    DurationMs: 0,
    PositionEndMs: 9,
    EndReason: 'Skipped',
  };
  const s2: ListeningSession = {
    ...s1,
    Id: 's2',
    StartedAt: new Date(start + 120_500).toISOString(),
    EndedAt: new Date(start + 260_500).toISOString(),
    ListenedMs: 140_000,
    DurationMs: 0,
    PositionStartMs: 120_500,
    PositionEndMs: 260_500,
    EndReason: 'ReadError',
  };

  const merged = sanitizeAndConsolidateSessions([s1, buffering, s2]);
  expect(merged).toHaveLength(1);
  expect(merged[0].Title).toBe('7-3');
  expect(merged[0].ListenedMs).toBe(260_500);
});
