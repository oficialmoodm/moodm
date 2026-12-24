import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { createDemoUndertoneAnalysis } from '../demoDataset';
import { createDemoPlayExercise, evaluatePlayMilestones } from './playInstruments';
import {
  centsDifference,
  computeDtwAlignment,
  detectChordFromSamples,
  detectPitchYin,
  evaluatePerformanceEvent,
  evaluateSessionSummary,
  freqToMidiFloat,
  midiToFreqHz,
} from './performanceEngine';
import {
  buildPlayExerciseFromUndertone,
  parseMidiBytesToPlayScore,
  parseMusicXmlToPlayScore,
} from './scoreImporter';
import type { PlayedNote } from './playTypes';

vi.mock('@coderline/alphatab', () => {
  class MockAlphaTabApi {
    playbackSpeed = 1;
    isLooping = false;
    timePosition = 0;
    renderFinished = { on: vi.fn() };
    error = { on: vi.fn() };
    playerStateChanged = { on: vi.fn() };
    playerPositionChanged = { on: vi.fn() };
    load() {
      return true;
    }
    tex() {}
    play() {}
    pause() {}
    destroy() {}
  }
  return {
    AlphaTabApi: MockAlphaTabApi,
    LayoutMode: { Page: 0 },
    ScrollMode: { Off: 0 },
    synth: { PlayerState: { Playing: 1, Paused: 0 } },
    importer: {
      ScoreLoader: {
        loadScoreFromBytes: () => {
          throw new Error('mock fallback');
        },
        loadAlphaTex: () => {
          throw new Error('mock fallback');
        },
      },
    },
  };
});

vi.mock('../../moodm/state', () => ({
  useMoodm: () => ({ snapshot: null }),
}));

vi.mock('@/features/player/store/playerStore', () => ({
  usePlayerStore: (selector: (s: { currentTrack: null }) => unknown) =>
    selector({ currentTrack: null }),
}));

import { PlayModule } from './PlayModule';
import { UndertonePage } from '../UndertonePage';

afterEach(() => {
  vi.clearAllMocks();
});

function synthSine(freqHz: number, sampleRate = 44100, length = 4096): Float32Array {
  const buf = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    buf[i] = 0.7 * Math.sin((2 * Math.PI * freqHz * i) / sampleRate);
  }
  return buf;
}

function synthChord(freqs: number[], sampleRate = 22050, length = 4096): Float32Array {
  const buf = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    let val = 0;
    for (const f of freqs) {
      val += Math.sin((2 * Math.PI * f * i) / sampleRate);
    }
    buf[i] = (0.7 * val) / freqs.length;
  }
  return buf;
}

function buildMinimalSmfMidi(midiNote = 69, tempoBpm = 120): Uint8Array {
  const usPerBeat = Math.round(60000000 / tempoBpm);
  const trackBytes = [
    // Tempo meta event at delta 0
    0x00, 0xff, 0x51, 0x03, (usPerBeat >> 16) & 0xff, (usPerBeat >> 8) & 0xff, usPerBeat & 0xff,
    // Note On ch0
    0x00, 0x90, midiNote, 0x64,
    // Delta 480 (0x83 0x60) Note Off ch0
    0x83, 0x60, 0x80, midiNote, 0x00,
    // End of track
    0x00, 0xff, 0x2f, 0x00,
  ];
  const header = [
    0x4d, 0x54, 0x68, 0x64, // MThd
    0x00, 0x00, 0x00, 0x06,
    0x00, 0x00, // Format 0
    0x00, 0x01, // 1 track
    0x01, 0xe0, // 480 ticks/beat
  ];
  const mtrk = [
    0x4d, 0x54, 0x72, 0x6b,
    0x00, 0x00, 0x00, trackBytes.length,
    ...trackBytes,
  ];
  return new Uint8Array([...header, ...mtrk]);
}

describe('MOODM / UNDERTONE Play DSP, Score Import & Assessment Engine', () => {
  it('computes exact MIDI pitch, frequency, and cents deviations', () => {
    expect(freqToMidiFloat(440, 440)).toBeCloseTo(69, 5);
    expect(midiToFreqHz(69, 440)).toBeCloseTo(440, 5);
    expect(freqToMidiFloat(432, 432)).toBeCloseTo(69, 5);
    expect(Math.round(centsDifference(440 * Math.pow(2, 1 / 12), 440))).toBe(100);
  });

  it('detects clean monophonic pitches with YIN autocorrelation (A4 & A3)', () => {
    const a4 = detectPitchYin(synthSine(440, 44100), 44100);
    expect(a4.frequencyHz).toBeGreaterThan(438);
    expect(a4.frequencyHz).toBeLessThan(442);
    expect(a4.confidence).toBeGreaterThan(0.85);

    const a3 = detectPitchYin(synthSine(220, 44100), 44100);
    expect(a3.frequencyHz).toBeGreaterThan(218);
    expect(a3.frequencyHz).toBeLessThan(222);
    expect(a3.confidence).toBeGreaterThan(0.85);
  });

  it('recognizes Am triad via polyphonic Goertzel chroma detector', () => {
    // A3 (220), C4 (261.63), E4 (329.63)
    const amBuf = synthChord([220, 261.63, 329.63], 22050, 4096);
    const res = detectChordFromSamples(amBuf, 22050, 440);
    expect(res.chord).toBe('Am');
    expect(res.confidence).toBeGreaterThan(0.5);
  });

  it('imports Standard MIDI (.mid) binary files accurately', () => {
    const smf = buildMinimalSmfMidi(60, 100);
    const ex = parseMidiBytesToPlayScore(smf, 'piano', 'escala_do.mid');
    expect(ex.origin).toBe('score-imported');
    expect(ex.bpm).toBe(100);
    expect(ex.expectedEvents.length).toBeGreaterThan(0);
    expect(ex.expectedEvents[0].midiNotes).toEqual([60]);
    expect(ex.expectedEvents[0].label).toBe('C4');
  });

  it('imports MusicXML scores with tempo, chords, notes & fret/string annotations', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
    <score-partwise version="3.1">
      <work><work-title>Estudio en La menor</work-title></work>
      <part-list><score-part id="P1"><part-name>Acoustic Guitar</part-name></score-part></part-list>
      <part id="P1">
        <measure number="1">
          <attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
          <direction><sound tempo="96"/></direction>
          <harmony><root><root-step>A</root-step></root><kind>minor</kind></harmony>
          <note>
            <pitch><step>A</step><octave>3</octave></pitch>
            <duration>2</duration>
            <notations><technical><string>5</string><fret>0</fret></technical></notations>
          </note>
          <note>
            <pitch><step>C</step><octave>4</octave></pitch>
            <duration>2</duration>
          </note>
        </measure>
      </part>
    </score-partwise>`;

    const ex = parseMusicXmlToPlayScore(xml, 'guitar', 'estudio.musicxml');
    expect(ex.title).toBe('Estudio en La menor');
    expect(ex.bpm).toBe(96);
    expect(ex.origin).toBe('score-imported');
    expect(ex.expectedEvents.length).toBe(2);
    expect(ex.expectedEvents[0].midiNotes).toEqual([57]); // A3
    expect(ex.expectedEvents[0].chordSymbol).toBe('Am');
    expect(ex.expectedEvents[0].stringFrets?.[0]).toEqual({ string: 5, fret: 0 });
  });

  it('builds clearly badged provisional audio-estimated exercises from UNDERTONE analysis', () => {
    const demoAnalysis = createDemoUndertoneAnalysis();
    const guitarGuide = buildPlayExerciseFromUndertone(demoAnalysis, 'guitar');
    const pianoGuide = buildPlayExerciseFromUndertone(demoAnalysis, 'piano');
    const bassGuide = buildPlayExerciseFromUndertone(demoAnalysis, 'bass');
    const drumsGuide = buildPlayExerciseFromUndertone(demoAnalysis, 'drums');

    expect(guitarGuide.origin).toBe('audio-estimated');
    expect(guitarGuide.originLabel).toContain('provisional');
    expect(guitarGuide.expectedEvents.length).toBeGreaterThan(2);
    expect(pianoGuide.expectedEvents[0].hand).toBe('both');
    expect(bassGuide.expectedEvents[0].midiNotes[0]).toBeLessThan(56);
    expect(drumsGuide.expectedEvents[0].drumPieces?.length).toBeGreaterThan(0);
  });

  it('grades early, late, wrong_pitch, uncertain, missing intervals, and DTW Smart Loops', () => {
    const demo = createDemoPlayExercise('guitar');
    const firstEv = demo.expectedEvents[0]; // Am at t=0

    // Uncertain on noisy microphone capture
    const uncertainFb = evaluatePerformanceEvent(firstEv, [
      {
        timestampMs: 100,
        songTimeSec: 0,
        midiNote: 57,
        frequencyHz: 220,
        velocity: 0.3,
        confidence: 0.2,
        inputSource: 'microphone',
      },
    ]);
    expect(uncertainFb.status).toBe('uncertain');

    // Early timing (-200ms) with right pitch
    const earlyFb = evaluatePerformanceEvent(firstEv, [
      {
        timestampMs: 100,
        songTimeSec: firstEv.startSec - 0.2,
        midiNote: 57,
        frequencyHz: 220,
        velocity: 0.8,
        confidence: 0.95,
        inputSource: 'midi',
      },
    ]);
    expect(earlyFb.status).toBe('early');

    // Missing third interval warning on partial chord
    const partialChroma = new Array(12).fill(0);
    partialChroma[9] = 0.95; // A
    partialChroma[4] = 0.9; // E (no C!)
    const partialFb = evaluatePerformanceEvent(firstEv, [
      {
        timestampMs: 120,
        songTimeSec: firstEv.startSec,
        midiNote: 57,
        frequencyHz: 220,
        velocity: 0.85,
        confidence: 0.92,
        inputSource: 'microphone',
        chroma: partialChroma,
      },
    ]);
    expect(partialFb.status).toBe('correct');
    expect(partialFb.missingIntervalLabels).toContain('Falta la tercera del acorde');

    // Rhythm Only mode accepts rhythmic hit regardless of note pitch
    const rhythmOnlyFb = evaluatePerformanceEvent(
      firstEv,
      [
        {
          timestampMs: 130,
          songTimeSec: firstEv.startSec + 0.02,
          midiNote: 50,
          frequencyHz: 146.8,
          velocity: 0.8,
          confidence: 0.9,
          inputSource: 'midi',
        },
      ],
      { rhythmOnly: true },
    );
    expect(rhythmOnlyFb.status).toBe('correct');

    // Full session DTW & Smart Loop generation when F/G fail
    const played: PlayedNote[] = demo.expectedEvents.slice(0, 12).map((ev, idx) => ({
      timestampMs: idx * 500,
      songTimeSec: ev.measure === 2 ? ev.startSec + 0.28 : ev.startSec,
      midiNote: ev.measure === 2 ? 42 : ev.midiNotes[0],
      frequencyHz: midiToFreqHz(ev.measure === 2 ? 42 : ev.midiNotes[0]),
      velocity: 0.85,
      confidence: 0.95,
      inputSource: 'midi',
    }));

    const aligned = computeDtwAlignment(demo.expectedEvents, played, 1);
    expect(aligned.length).toBe(demo.expectedEvents.length);

    const summary = evaluateSessionSummary(demo, played, {
      trackKey: 'demo',
      mode: 'practice',
      inputSource: 'midi',
      tempoScale: 1,
      durationPracticedSec: 12,
    });
    expect(summary.scorePct).toBeGreaterThan(0);
    expect(summary.problemMeasures).toContain(2);
    expect(summary.smartLoops.length).toBeGreaterThan(0);
    expect(summary.smartLoops[0].recommendedTempoScale).toBe(0.75);

    const milestones = evaluatePlayMilestones([summary]);
    expect(milestones[0].unlocked).toBe(true);
  });
});

describe('MOODM / UNDERTONE Play UI integration', () => {
  it('renders PlayModule inside UndertonePage tab 07 / Play and switches Guitar/Piano/Bass/Drums', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(createElement(UndertonePage, { initialModule: 'play' }));
    });

    expect(container.textContent).toContain('07Play');
    expect(container.textContent).toContain('PLAY.');
    expect(container.textContent).toContain('Guitarra acústica · Ejercicio de demostración');
    expect(container.textContent).toContain('PATRÓN DE RASGUEO');

    // Trigger Piano tab
    const pianoTab = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Piano / Teclado'),
    );
    expect(pianoTab).toBeTruthy();
    await act(async () => {
      pianoTab!.click();
    });
    expect(container.textContent).toContain('Mano Izquierda');

    // Trigger Bass tab & 5-string switch
    const bassTab = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('4/5/6 Cuerdas'),
    );
    expect(bassTab).toBeTruthy();
    await act(async () => {
      bassTab!.click();
    });
    expect(container.textContent).toContain('Bajo de 4 cuerdas');
    const fiveStrBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.trim() === '5 cuerdas',
    );
    await act(async () => {
      fiveStrBtn!.click();
    });
    expect(container.textContent).toContain('Bajo de 5 cuerdas');

    // Trigger Drums tab and test interactive pad feedback
    const drumsTab = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Batería'),
    );
    await act(async () => {
      drumsTab!.click();
    });
    expect(container.textContent).toContain('Bombo');
    const bomboPad = Array.from(container.querySelectorAll('.ut-play-drum-pad')).find((b) =>
      b.textContent?.includes('Bombo'),
    ) as HTMLButtonElement | undefined;
    expect(bomboPad).toBeTruthy();
    await act(async () => {
      bomboPad!.click();
    });
    expect(container.textContent).toContain('Capturas');

    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it('supports starting and stopping live session evaluation with Smart Loops', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const demoAnalysis = createDemoUndertoneAnalysis();

    await act(async () => {
      root.render(
        createElement(PlayModule, {
          analysis: demoAnalysis,
          currentTimeSec: 0,
          isPlaying: false,
          practice: {
            name: 'Test',
            speed: 1,
            transposeSt: 0,
            loopEnabled: false,
            loopStartSec: 0,
            loopEndSec: 16,
            countInBars: 0,
            metronomeEnabled: false,
          },
          ghostInstrumentEnabled: false,
          ghostActiveInstrument: null,
          onSeek: vi.fn(),
          onTogglePlay: vi.fn(),
          onPracticeChange: vi.fn(),
          onGhostInstrumentChange: vi.fn(),
        }),
      );
    });

    const toggleListenBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Iniciar escucha'),
    );
    await act(async () => {
      toggleListenBtn!.click();
    });

    const markPulseBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Marcar pulso actual'),
    );
    expect(markPulseBtn).toBeTruthy();
    await act(async () => {
      markPulseBtn!.click();
    });
    expect(container.textContent).toContain('CORRECTO');

    const stopBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Detener y evaluar'),
    );
    expect(stopBtn).toBeTruthy();
    await act(async () => {
      stopBtn!.click();
    });
    expect(container.textContent).toContain('RESUMEN DTW DE LA SESIÓN');

    await act(async () => {
      root.unmount();
    });
    container.remove();
  });
});
