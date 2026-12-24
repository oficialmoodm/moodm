import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { analyzePcmSignal } from './dspAnalyzer';
import { createDemoUndertoneAnalysis } from './demoDataset';
import {
  analyzeFragmentIntelligence,
  applyNonDestructiveCorrections,
  buildAnalysisMarkdownReport,
  buildCsvExport,
  buildMidiBinary,
  compareAnalyses,
  explainMusicalElement,
  findMomentsByQuery,
} from './musicTheory';
import { APP_CODENAME, APP_DISPLAY_VERSION, APP_VERSION } from '@/shared/config/version';
import pkg from '../../../package.json';

vi.mock('../moodm/state', () => ({
  useMoodm: () => ({
    snapshot: null,
  }),
}));

vi.mock('@/features/player/store/playerStore', () => ({
  usePlayerStore: (selector: (s: { currentTrack: null }) => unknown) =>
    selector({ currentTrack: null }),
}));

import { UndertonePage } from './UndertonePage';

afterEach(() => {
  vi.clearAllMocks();
});

function synthesizeAmBeatSignal(sampleRate = 22050, durationSec = 6) {
  const total = Math.floor(sampleRate * durationSec);
  const left = new Float32Array(total);
  const right = new Float32Array(total);

  // A minor triad (A3 = 220Hz, C4 = 261.63Hz, E4 = 329.63Hz) + 120 BPM drum pulse (every 0.5s)
  for (let i = 0; i < total; i++) {
    const t = i / sampleRate;
    const harmonic =
      0.26 * Math.sin(2 * Math.PI * 220 * t) +
      0.22 * Math.sin(2 * Math.PI * 261.63 * t) +
      0.20 * Math.sin(2 * Math.PI * 329.63 * t) +
      0.14 * Math.sin(2 * Math.PI * 110 * t);

    const beatPhase = (t * 2) % 1; // 2 Hz = 120 BPM
    const drumTransient = beatPhase < 0.05 ? Math.exp(-beatPhase * 55) * 0.65 * Math.sin(2 * Math.PI * 75 * t) : 0;

    left[i] = harmonic + drumTransient;
    right[i] = harmonic * 0.92 - drumTransient * 0.8 + 0.06 * Math.sin(2 * Math.PI * 440 * t);
  }

  return { left, right, sampleRate };
}

describe('MOODM / UNDERTONE 2.0 engine & UI', () => {
  it('exposes version metadata matching package.json', () => {
    expect(APP_VERSION).toBe(pkg.version);
    expect(APP_CODENAME).toBe('PULSE');
    expect(APP_DISPLAY_VERSION).toBe(`${APP_VERSION} ${APP_CODENAME}`);
  });

  it('provides the conceptual V2 demonstration dataset with clear disclosure', () => {
    const demo = createDemoUndertoneAnalysis();
    expect(demo.schemaVersion).toBe(2);
    expect(demo.title).toBe('Untitled Session');
    expect(demo.isDemo).toBe(true);
    expect(demo.rhythm.bpm).toBe(92);
    expect(demo.rhythm.halfTimeBpm).toBe(46);
    expect(demo.rhythm.doubleTimeBpm).toBe(184);
    expect(demo.theory.keyLabel).toBe('La menor');
    expect(demo.theory.topProgression).toEqual(['Am', 'F', 'C', 'G']);
    expect(demo.stems.map((s) => s.id)).toEqual(['vocals', 'drums', 'bass', 'other']);
    expect(demo.estimates?.lufsIntegrated.source).toBe('measured');
    expect(demo.momentFeatures?.vocalActivity.length).toBeGreaterThan(10);
  });

  it('analyzes synthesized A-minor stereo PCM with V2 forensics, beatsGrid, pianoRoll and momentFeatures', () => {
    const { left, right, sampleRate } = synthesizeAmBeatSignal();
    const res = analyzePcmSignal(left, right, sampleRate, {
      trackKey: 'test:am-120bpm',
      title: 'Test Signal',
      artist: 'Moodm Lab',
      format: 'WAV',
      sourceKind: 'local-file',
    });

    expect(res.isDemo).toBe(false);
    expect(res.isEstimatedOnly).toBe(false);
    expect(res.audio.channels).toBe(2);
    expect(res.audio.sampleRateHz).toBe(sampleRate);
    expect(res.theory.keyLabel).toBe('La menor');
    expect(res.theory.rootNote).toBe('A');
    expect(res.rhythm.bpm).toBeGreaterThanOrEqual(65);
    expect(res.rhythm.bpm).toBeLessThanOrEqual(180);
    expect(res.rhythm.beatsGrid?.length).toBeGreaterThan(0);
    expect(res.pianoRoll?.length).toBeGreaterThan(0);
    expect(res.momentFeatures?.rmsCurve.length).toBeGreaterThan(0);
    expect(typeof res.production.truePeakDbtp).toBe('number');
    expect(typeof res.production.lufsIntegrated).toBe('number');
    expect(typeof res.production.stereoCorrelation).toBe('number');
    expect(res.spectrogram.timeFrames).toBe(56);
    expect(res.spectrogram.freqBins).toBe(16);
    expect(res.spectrogram.magnitudes).toHaveLength(56 * 16);
    expect(res.spectrogram.chromagram).toHaveLength(56);
    expect(res.stems).toHaveLength(4);
    expect(res.structure.length).toBeGreaterThanOrEqual(2);
    expect(res.production.frequencyBands).toHaveLength(6);
  });

  it('supports non-destructive chord/BPM corrections, Moment Finder, honest fragment Intelligence, MIDI and CSV exports', () => {
    const demo = createDemoUndertoneAnalysis();
    const firstChord = demo.theory.chordsTimeline[0];

    const corrected = applyNonDestructiveCorrections(demo, {
      trackKey: demo.trackKey,
      bpm: 96,
      chordEdits: [
        {
          timeSec: firstChord.timeSec,
          endSec: firstChord.endSec,
          originalChord: firstChord.chord,
          correctedChord: 'Am7/E',
          inversion: 'E',
          updatedAt: new Date().toISOString(),
        },
      ],
    });
    expect(corrected.rhythm.bpm).toBe(96);
    expect(corrected.estimates?.bpm.source).toBe('user_corrected');
    expect(corrected.theory.chordsTimeline[0].chord).toBe('Am7/E');
    expect(corrected.theory.chordsTimeline[0].originalChord).toBe(firstChord.chord);
    expect(corrected.theory.chordsTimeline[0].correctedByUser).toBe(true);

    const drumDropMatches = findMomentsByQuery(demo, 'Batería se detiene donde entra solo voz');
    expect(drumDropMatches.length).toBeGreaterThan(0);
    expect(drumDropMatches[0].timeSec).toBeGreaterThanOrEqual(140);

    const intel = analyzeFragmentIntelligence(demo, 156, 190, '¿Cómo practicar este tramo?');
    expect(intel.items.map((i) => i.category)).toEqual([
      'MEDIDO',
      'ESTIMADO',
      'DOCUMENTADO',
      'INTERPRETADO',
    ]);
    // Honest disclosure: when demo credits are not verified, do not hallucinate
    const docItem = intel.items.find((i) => i.category === 'DOCUMENTADO');
    expect(docItem?.detail).toContain('no inventa');

    const midi = buildMidiBinary(corrected);
    expect(String.fromCharCode(midi[0], midi[1], midi[2], midi[3])).toBe('MThd');
    expect(String.fromCharCode(midi[14], midi[15], midi[16], midi[17])).toBe('MTrk');
    expect(midi.length).toBeGreaterThan(60);

    const csv = buildCsvExport(corrected);
    expect(csv).toContain('type,start_sec,end_sec,label');
    expect(csv).toContain('Am7/E');
  });

  it('generates educational explanations, track comparisons, and markdown reports', () => {
    const demo = createDemoUndertoneAnalysis();
    const { left, right, sampleRate } = synthesizeAmBeatSignal();
    const real = analyzePcmSignal(left, right, sampleRate, {
      trackKey: 'test:am-120bpm',
      title: 'Synth Study',
      artist: 'Lab',
    });

    const keyExp = explainMusicalElement({ kind: 'key' }, demo);
    expect(keyExp.title).toContain('La menor');
    const chordExp = explainMusicalElement({ kind: 'chord', chord: demo.theory.chordsTimeline[0] }, demo);
    expect(chordExp.explanation).toContain('Am');

    const diff = compareAnalyses(demo, real);
    expect(typeof diff.bpmDelta).toBe('number');
    expect(diff.harmonicCompatibility.length).toBeGreaterThan(5);

    const report = buildAnalysisMarkdownReport(real);
    expect(report).toContain('# MOODM / UNDERTONE');
    expect(report).toContain('Synth Study');
    expect(report).toContain('La menor');
  });

  it('renders UndertonePage V2 modular workspace, switches Studio & Harmony tabs, isolates stems, and updates Right Inspector', async () => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    await act(async () => {
      root.render(createElement(UndertonePage));
    });

    expect(host.textContent).toContain('MOODM / UNDERTONE');
    expect(host.textContent).toContain('Untitled Session');
    expect(host.textContent).toContain('Demostración conceptual');
    expect(host.textContent).toContain('La menor');

    // Switch to 04 Studio tab and test 4 stems + M/S isolation buttons
    const studioTab = Array.from(host.querySelectorAll('button[role="tab"]')).find((b) =>
      b.textContent?.includes('Studio'),
    ) as HTMLButtonElement | undefined;
    expect(studioTab).toBeTruthy();

    await act(async () => {
      studioTab!.click();
    });

    expect(host.textContent).toContain('Voz principal');
    expect(host.textContent).toContain('Batería');
    expect(host.textContent).toContain('Bajo');
    expect(host.textContent).toContain('Instrumental');

    const muteButtons = Array.from(host.querySelectorAll('button')).filter(
      (b) => b.textContent?.trim() === 'M',
    );
    const soloButtons = Array.from(host.querySelectorAll('button')).filter(
      (b) => b.textContent?.trim() === 'S',
    );
    expect(muteButtons).toHaveLength(4);
    expect(soloButtons).toHaveLength(4);

    await act(async () => {
      muteButtons[0].click();
      soloButtons[2].click();
    });

    expect(muteButtons[0].className).toContain('active-mute');
    expect(muteButtons[0].getAttribute('aria-pressed')).toBe('true');
    expect(soloButtons[2].className).toContain('active-solo');
    expect(soloButtons[2].getAttribute('aria-pressed')).toBe('true');

    // Switch to 02 Harmony tab and click chord F to inspect in Right Inspector Drawer
    const harmonyTab = Array.from(host.querySelectorAll('button[role="tab"]')).find((b) =>
      b.textContent?.includes('Harmony'),
    ) as HTMLButtonElement | undefined;
    expect(harmonyTab).toBeTruthy();

    await act(async () => {
      harmonyTab!.click();
    });

    const fChordButton = Array.from(host.querySelectorAll('button.ut-chord-cell')).find((b) =>
      b.querySelector('strong')?.textContent?.trim() === 'F',
    ) as HTMLButtonElement | undefined;
    expect(fChordButton).toBeTruthy();

    await act(async () => {
      fChordButton!.click();
    });
    expect(host.textContent).toContain('Acorde F (VI)');

    await act(async () => {
      root.unmount();
    });
    host.remove();
  });
});
