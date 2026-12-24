// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import type { ListeningSession } from '../moodm/state';
import {
  buildEmotionalReplayChapters,
  buildMoodShiftPlaylist,
  classifyTrackEmotions,
  computePulseSummary,
  createDemoPulseDataset,
} from './pulseEngine';

const sampleSessions: ListeningSession[] = [
  {
    Id: 's-1',
    TrackId: 't-1',
    Title: 'White Ferrari',
    Artist: 'Frank Ocean',
    Album: 'Blonde',
    Source: 'Apple Music',
    StartedAt: new Date(Date.now() - 2 * 3600_000).toISOString(),
    EndedAt: new Date(Date.now() - 1.5 * 3600_000).toISOString(),
    DurationMs: 248_000,
    ListenedMs: 36_000_000, // 10 h weighted
    PositionEndMs: 248_000,
    Completed: true,
    Excluded: false,
  },
  {
    Id: 's-2',
    TrackId: 't-2',
    Title: 'FE!N',
    Artist: 'Travis Scott',
    Album: 'UTOPIA',
    Source: 'Apple Music',
    StartedAt: new Date(Date.now() - 5 * 3600_000).toISOString(),
    EndedAt: new Date(Date.now() - 4.9 * 3600_000).toISOString(),
    DurationMs: 191_000,
    ListenedMs: 60_000, // 1 min
    PositionEndMs: 60_000,
    Completed: true,
    Excluded: false,
  },
  {
    Id: 's-3',
    TrackId: 't-3',
    Title: 'Blinding Lights',
    Artist: 'The Weeknd',
    Album: 'After Hours',
    Source: 'Apple Music',
    StartedAt: new Date(2026, 6, 14, 15, 0, 0).toISOString(),
    EndedAt: new Date(2026, 6, 14, 17, 0, 0).toISOString(),
    DurationMs: 200_000,
    ListenedMs: 7_200_000,
    PositionEndMs: 200_000,
    Completed: true,
    Excluded: false,
  },
  {
    Id: 's-4',
    TrackId: 't-4',
    Title: 'Lofi Study Rain',
    Artist: 'Nujabes',
    Album: 'Focus Tape',
    Source: 'Apple Music',
    StartedAt: new Date(2026, 2, 10, 23, 30, 0).toISOString(),
    EndedAt: new Date(2026, 2, 11, 1, 30, 0).toISOString(),
    DurationMs: 180_000,
    ListenedMs: 7_200_000,
    PositionEndMs: 180_000,
    Completed: true,
    Excluded: false,
  },
];

vi.mock('../moodm/state', () => ({
  useMoodm: () => ({
    sessions: sampleSessions,
  }),
}));

vi.mock('../player/engine/playerEngine', () => ({
  playerEngine: {
    playTrack: vi.fn(),
  },
}));

import { PulsePage } from './PulsePage';

afterEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  document.body.innerHTML = '';
});

describe('MOODM / PULSE engine & privacy-first UI', () => {
  it('assigns overlapping multi-label scores and raises confidence with Undertone DSP telemetry', () => {
    const cls = classifyTrackEmotions({
      title: 'White Ferrari',
      artist: 'Frank Ocean',
      album: 'Blonde',
      avgHour: 23,
      undertone: { bpm: 86, keyLabel: 'La menor', mode: 'menor', energyPct: 38 },
    });
    expect(cls.scores.melancolia).toBeGreaterThan(0.7);
    expect(cls.scores.calma).toBeGreaterThan(0.5);
    expect(cls.confidencePct).toBeGreaterThanOrEqual(60);
    expect(cls.confidencePct).toBeLessThan(80);
    expect(cls.sourceMethod).toBe('audio+metadata');
  });

  it('weights distribution strictly by listened time rather than song count', () => {
    const weightedSessions: ListeningSession[] = [
      sampleSessions[0], // 10h Frank Ocean (melancolía)
      sampleSessions[1], // 1m FE!N
      { ...sampleSessions[1], Id: 's-2b', Title: 'Yeezus Rage Track', ListenedMs: 60_000 },
      { ...sampleSessions[1], Id: 's-2c', Title: 'Sicko Mode', ListenedMs: 60_000 },
    ];
    const summary = computePulseSummary(weightedSessions, 7);
    expect(summary.items[0].id).toBe('melancolia');
    expect(summary.items.reduce((a, b) => a + b.normalizedPct, 0)).toBe(100);
    expect(summary.disclaimer).toMatch(/no diagnostica/i);
  });

  it('provides the conceptual demonstration dataset clearly flagged as synthetic', () => {
    const demo = createDemoPulseDataset();
    expect(demo.isDemo).toBe(true);
    expect(demo.items.find((i) => i.id === 'melancolia')?.normalizedPct).toBe(38);
    expect(demo.items.find((i) => i.id === 'euforia')?.normalizedPct).toBe(26);
    expect(demo.items.find((i) => i.id === 'calma')?.normalizedPct).toBe(19);
  });

  it('builds both steady ("continuar") and gradual ("transicion") Mood Shift mixes', () => {
    const cont = buildMoodShiftPlaylist(sampleSessions, 'calma', 'continuar', 'melancolia');
    const trans = buildMoodShiftPlaylist(sampleSessions, 'euforia', 'transicion', 'melancolia');
    expect(cont.tracks.length).toBeGreaterThan(0);
    expect(trans.tracks.length).toBeGreaterThan(0);
    expect(trans.title).toContain('→');
  });

  it('generates Emotional Replay chapters for night calm and peak energy month', () => {
    const replay = buildEmotionalReplayChapters(sampleSessions, 2026);
    expect(replay.chapters.some((c) => c.title.includes('noches más tranquilas'))).toBe(true);
    expect(replay.chapters.some((c) => c.title.includes('mes más energético'))).toBe(true);
  });

  it('uses an honest low-confidence neutral fallback for unknown artists without hash-invented moods', () => {
    const a = classifyTrackEmotions({ title: 'Xyzqv 1', artist: 'Artista Desconocido Alpha' });
    const b = classifyTrackEmotions({ title: 'Qwerty 9', artist: 'Proyecto Desconocido Beta' });
    expect(a.sourceMethod).toBe('neutral-fallback');
    expect(b.sourceMethod).toBe('neutral-fallback');
    expect(a.confidencePct).toBeLessThanOrEqual(30);
    expect(a.scores).toEqual(b.scores);
  });

  it('starts opt-in disabled by default, activates cleanly, and saves Mood Journal entries locally', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(createElement(PulsePage));
    });

    expect(container.textContent).toContain('Moodm Pulse está desactivado por defecto');

    const activateBtn = [...container.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Activar análisis local'),
    );
    expect(activateBtn).toBeTruthy();

    await act(async () => {
      activateBtn?.click();
    });

    expect(container.textContent).toContain('Tu paisaje musical');
    expect(container.textContent).toContain('Mood Journal');
    expect(container.textContent).toContain('Resumen local determinista');
    expect(container.textContent).not.toContain('moodm-pulse.db');

    const noteInput = container.querySelector('input[type="text"]') as HTMLInputElement;
    const submitBtn = container.querySelector('button[type="submit"]') as HTMLButtonElement;
    await act(async () => {
      noteInput.value = 'Escuchando música suave antes de dormir';
      noteInput.dispatchEvent(new Event('input', { bubbles: true }));
      submitBtn.click();
    });

    expect(container.textContent).toContain('Privado en Perfil');

    await act(async () => {
      root.unmount();
    });
  });
});
