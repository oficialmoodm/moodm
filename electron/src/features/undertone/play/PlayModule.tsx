import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LuActivity,
  LuCheck,
  LuDisc,
  LuFileMusic,
  LuFolderOpen,
  LuHeadphones,
  LuHistory,
  LuMic,
  LuPause,
  LuPlay,
  LuRepeat,
  LuSlidersHorizontal,
  LuSparkles,
  LuVolume2,
  LuVolumeX,
} from 'react-icons/lu';
import type { UndertoneAnalysis, UndertonePracticeConfig } from '../types';
import { AlphaTabScoreView } from './AlphaTabScoreView';
import { CalibrationModal } from './CalibrationModal';
import { InstrumentStage } from './InstrumentStage';
import {
  enumerateAudioInputs,
  LiveAudioCaptureEngine,
  WebMidiInputManager,
  type AudioInputDeviceOption,
  type MidiInputDeviceOption,
} from './liveAudioCapture';
import {
  evaluatePerformanceEvent,
  evaluateSessionSummary,
  midiToFreqHz,
} from './performanceEngine';
import {
  createDemoPlayExercise,
  evaluatePlayMilestones,
  midiDrumToPiece,
  midiToNoteName,
} from './playInstruments';
import type {
  DrumPieceId,
  ExpectedNote,
  NoteEvaluationStatus,
  NoteFeedback,
  PlayCalibrationConfig,
  PlayDetectedFrame,
  PlayedNote,
  PlayInstrumentId,
  PlayLiveDiagnosticFeedItem,
  PlayModeId,
  PlayScoreExercise,
  PlaySessionSummary,
  PlaySmartLoop,
} from './playTypes';
import {
  buildPlayExerciseFromUndertone,
  parseScoreBytesToPlayExercise,
} from './scoreImporter';

interface PlayModuleProps {
  analysis: UndertoneAnalysis;
  currentTimeSec: number;
  isPlaying: boolean;
  practice: UndertonePracticeConfig;
  ghostInstrumentEnabled: boolean;
  ghostActiveInstrument: PlayInstrumentId | null;
  onSeek: (sec: number) => void;
  onTogglePlay: () => void;
  onPracticeChange: (partial: Partial<UndertonePracticeConfig>) => void;
  onGhostInstrumentChange: (instrument: PlayInstrumentId, enabled: boolean) => void;
}

const INSTRUMENT_TABS: Array<{ id: PlayInstrumentId; label: string; badge: string }> = [
  { id: 'guitar', label: 'Guitarra', badge: 'Acordes · Tabs · Rasgueo' },
  { id: 'piano', label: 'Piano / Teclado', badge: 'Partitura · MIDI · 2 Manos' },
  { id: 'bass', label: 'Bajo', badge: '4/5/6 Cuerdas · Tónicas' },
  { id: 'drums', label: 'Batería', badge: '6 Piezas · Pulso · MIDI Ch10' },
];

const MODE_LABELS: Record<PlayModeId, { label: string; hint: string }> = {
  learn: {
    label: 'Learn',
    hint: 'Guia paso a paso con Follow Me opcional: el ejercicio espera hasta que des la nota o acorde.',
  },
  practice: {
    label: 'Practice',
    hint: 'Corrección en vivo sobre pulso, tempo ajustable y bucles inteligentes.',
  },
  performance: {
    label: 'Performance',
    hint: 'Toma continua sobre la pista real para resumen DTW y porcentaje de precisión.',
  },
};

function decodeBase64ToUint8Array(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

export const PlayModule: React.FC<PlayModuleProps> = ({
  analysis,
  currentTimeSec,
  isPlaying,
  practice,
  ghostInstrumentEnabled,
  onSeek,
  onTogglePlay,
  onPracticeChange,
  onGhostInstrumentChange,
}) => {
  const [instrument, setInstrument] = useState<PlayInstrumentId>('guitar');
  const [mode, setMode] = useState<PlayModeId>('learn');
  const [followMe, setFollowMe] = useState<boolean>(true);
  const [rhythmOnly, setRhythmOnly] = useState<boolean>(false);
  const [bassStringsCount, setBassStringsCount] = useState<4 | 5 | 6>(4);

  const [exercise, setExercise] = useState<PlayScoreExercise>(() => createDemoPlayExercise('guitar'));
  const [exerciseSourceMode, setExerciseSourceMode] = useState<'demo' | 'undertone' | 'imported'>('demo');
  const [playCursorSec, setPlayCursorSec] = useState<number>(0);
  const [localSessionRunning, setLocalSessionRunning] = useState<boolean>(false);
  const [waitingFollowMe, setWaitingFollowMe] = useState<boolean>(false);
  const [importError, setImportError] = useState<string | null>(null);

  // Input capture & calibration state
  const [calibrationOpen, setCalibrationOpen] = useState(false);
  const [calibration, setCalibration] = useState<PlayCalibrationConfig>({
    deviceKey: 'default',
    inputSource: 'microphone',
    noiseFloorDb: -52,
    latencyMs: 25,
    referenceHz: 440,
  });
  const [audioDevices, setAudioDevices] = useState<AudioInputDeviceOption[]>([]);
  const [midiDevices, setMidiDevices] = useState<MidiInputDeviceOption[]>([]);
  const [liveFrame, setLiveFrame] = useState<PlayDetectedFrame | null>(null);
  const [captureError, setCaptureError] = useState<string | null>(null);

  // Assessment tracking
  const playedNotesRef = useRef<PlayedNote[]>([]);
  const [recordedCount, setRecordedCount] = useState(0);
  const [detectedMidis, setDetectedMidis] = useState<number[]>([]);
  const [detectedDrumPiece, setDetectedDrumPiece] = useState<DrumPieceId | undefined>(undefined);
  const [lastStatus, setLastStatus] = useState<NoteEvaluationStatus | undefined>(undefined);
  const [diagnosticFeed, setDiagnosticFeed] = useState<PlayLiveDiagnosticFeedItem[]>([]);
  const [sessionSummary, setSessionSummary] = useState<PlaySessionSummary | null>(null);
  const [historySessions, setHistorySessions] = useState<PlaySessionSummary[]>([]);

  const audioEngineRef = useRef<LiveAudioCaptureEngine | null>(null);
  const midiManagerRef = useRef<WebMidiInputManager | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const songTimeRef = useRef<number>(0);
  const sessionStartMsRef = useRef<number>(0);

  const effectiveTimeSec =
    exerciseSourceMode === 'undertone' ? currentTimeSec : playCursorSec;

  useEffect(() => {
    songTimeRef.current = effectiveTimeSec;
  }, [effectiveTimeSec]);

  // Load persisted calibration & Play practice history from Electron SQLite
  useEffect(() => {
    let active = true;
    const api = window.moodmElectron;
    if (!api) return;
    api.undertonePlayGetCalibration?.('default').then((res) => {
      if (!active || !res) return;
      setCalibration({
        deviceKey: res.deviceKey || 'default',
        inputSource: (res.inputSource as PlayCalibrationConfig['inputSource']) || 'microphone',
        noiseFloorDb: Number(res.noiseFloorDb ?? -52),
        latencyMs: Number(res.latencyMs ?? 25),
        referenceHz: Number(res.referenceHz ?? 440),
        updatedAt: res.updatedAt,
      });
    }).catch(() => {});

    api.undertonePlayListSessions?.(analysis.trackKey).then((rows) => {
      if (!active || !Array.isArray(rows)) return;
      setHistorySessions(rows as PlaySessionSummary[]);
    }).catch(() => {});

    return () => {
      active = false;
    };
  }, [analysis.trackKey]);

  // Enumerate Audio & MIDI inputs
  useEffect(() => {
    let mounted = true;
    enumerateAudioInputs().then((list) => {
      if (mounted) setAudioDevices(list);
    });
    if (!midiManagerRef.current) midiManagerRef.current = new WebMidiInputManager();
    midiManagerRef.current.listDevices().then((list) => {
      if (mounted) setMidiDevices(list);
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Re-build exercise automatically when user switches instrument in Demo or UNDERTONE provisional mode
  const handleSelectInstrument = (nextInstr: PlayInstrumentId) => {
    setInstrument(nextInstr);
    setDetectedMidis([]);
    setDetectedDrumPiece(undefined);
    setLastStatus(undefined);
    setSessionSummary(null);
    setWaitingFollowMe(false);
    setPlayCursorSec(0);
    if (ghostInstrumentEnabled) {
      onGhostInstrumentChange(nextInstr, true);
    }
    if (exerciseSourceMode === 'undertone') {
      setExercise(buildPlayExerciseFromUndertone(analysis, nextInstr));
    } else if (exerciseSourceMode === 'demo') {
      setExercise(createDemoPlayExercise(nextInstr));
    }
  };

  // Current & Next Expected Event lookup
  const { activeEvent, nextEvent, activeIdx } = useMemo(() => {
    const events = exercise.expectedEvents;
    if (!events.length) return { activeEvent: null, nextEvent: null, activeIdx: -1 };
    let idx = events.findIndex((ev) => effectiveTimeSec >= ev.startSec - 0.12 && effectiveTimeSec <= ev.endSec);
    if (idx === -1) {
      idx = events.findIndex((ev) => ev.startSec >= effectiveTimeSec);
    }
    if (idx === -1) idx = events.length - 1;
    return {
      activeEvent: events[idx] ?? null,
      nextEvent: events[idx + 1] ?? null,
      activeIdx: idx,
    };
  }, [exercise.expectedEvents, effectiveTimeSec]);

  const activeEventRef = useRef<ExpectedNote | null>(null);
  useEffect(() => {
    activeEventRef.current = activeEvent;
  }, [activeEvent]);

  // Real-time practice cursor loop when practicing Demo or Imported score without backing track
  useEffect(() => {
    if (!localSessionRunning || exerciseSourceMode === 'undertone') return;
    if (mode === 'learn' && followMe && waitingFollowMe) return;

    let lastTick = performance.now();
    let lastEmit = lastTick;
    let rafId = 0;
    let pendingWaitFollowMe = false;

    const step = (now: number) => {
      const dt = (now - lastTick) / 1000;
      lastTick = now;

      // Throttle React state updates to ~20Hz so jsdom/UI stays responsive
      if (now - lastEmit >= 50) {
        const elapsedSec = (now - lastEmit) / 1000;
        lastEmit = now;
        const currActive = activeEventRef.current;
        setPlayCursorSec((prev) => {
          const next = prev + Math.max(dt, elapsedSec) * (practice.speed || 1);
          const loopStart = practice.loopEnabled ? practice.loopStartSec : 0;
          const loopEnd =
            practice.loopEnabled && practice.loopEndSec > loopStart + 0.5
              ? practice.loopEndSec
              : exercise.durationSec;

          if (next >= loopEnd) {
            return loopStart;
          }
          // In Learn + Follow Me mode, pause upon reaching the next unplayed expected event
          if (
            mode === 'learn' &&
            followMe &&
            currActive &&
            prev < currActive.startSec &&
            next >= currActive.startSec
          ) {
            pendingWaitFollowMe = true;
            return currActive.startSec;
          }
          return next;
        });

        if (pendingWaitFollowMe) {
          pendingWaitFollowMe = false;
          setWaitingFollowMe(true);
          return;
        }
      }
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [
    localSessionRunning,
    exerciseSourceMode,
    mode,
    followMe,
    waitingFollowMe,
    practice.speed,
    practice.loopEnabled,
    practice.loopStartSec,
    practice.loopEndSec,
    exercise.durationSec,
  ]);

  const handleIncomingPlayedNote = useCallback(
    (note: PlayedNote) => {
      playedNotesRef.current.push(note);
      setRecordedCount(playedNotesRef.current.length);

      if (note.midiNote > 0) {
        setDetectedMidis([note.midiNote]);
      }
      if (note.drumPiece) {
        setDetectedDrumPiece(note.drumPiece);
      }

      if (!activeEvent) return;
      const fb = evaluatePerformanceEvent(activeEvent, [note], {
        rhythmOnly,
        referenceHz: calibration.referenceHz,
      });

      setLastStatus(fb.status);
      setDiagnosticFeed((prev) => [
        {
          id: `${Date.now()}-${prev.length}`,
          timestampMs: Date.now(),
          noteLabel:
            note.drumPiece
              ? note.drumPiece.toUpperCase()
              : note.midiNote > 0
                ? midiToNoteName(note.midiNote)
                : activeEvent.chordSymbol || '--',
          frequencyHz: Math.round(note.frequencyHz),
          centsOff: fb.pitchErrorCents,
          timingErrorMs: fb.timingErrorMs,
          status: fb.status,
          hint: fb.message,
        },
        ...prev.slice(0, 11),
      ]);

      // Advance Follow Me cursor if user played acceptable note/chord or rhythm hit
      if (mode === 'learn' && followMe && waitingFollowMe && fb.status !== 'wrong_pitch' && fb.status !== 'uncertain') {
        setWaitingFollowMe(false);
        if (nextEvent) {
          setPlayCursorSec(nextEvent.startSec);
        }
      }
    },
    [activeEvent, nextEvent, rhythmOnly, calibration.referenceHz, mode, followMe, waitingFollowMe],
  );

  // Cleanup audio & MIDI listeners on unmount
  useEffect(() => {
    return () => {
      audioEngineRef.current?.stop();
      midiManagerRef.current?.disconnect();
    };
  }, []);

  const stopLiveSession = useCallback(async () => {
    setLocalSessionRunning(false);
    setWaitingFollowMe(false);
    audioEngineRef.current?.stop();
    midiManagerRef.current?.disconnect();
    if (exerciseSourceMode === 'undertone' && isPlaying) {
      onTogglePlay();
    }

    if (playedNotesRef.current.length > 0) {
      const practicedSec = Math.max(2, (Date.now() - sessionStartMsRef.current) / 1000);
      const summary = evaluateSessionSummary(exercise, playedNotesRef.current, {
        trackKey: analysis.trackKey,
        mode,
        inputSource: calibration.inputSource,
        tempoScale: practice.speed || 1,
        durationPracticedSec: practicedSec,
        rhythmOnly,
        referenceHz: calibration.referenceHz,
      });
      setSessionSummary(summary);
      try {
        const res = await window.moodmElectron?.undertonePlaySaveSession?.(summary);
        if (res?.id) {
          summary.id = res.id;
        }
        setHistorySessions((prev) => [summary, ...prev.slice(0, 19)]);
      } catch {}
    }
  }, [
    exercise,
    exerciseSourceMode,
    isPlaying,
    onTogglePlay,
    analysis.trackKey,
    mode,
    calibration.inputSource,
    calibration.referenceHz,
    practice.speed,
    rhythmOnly,
  ]);

  const startLiveSession = async () => {
    setCaptureError(null);
    setSessionSummary(null);
    playedNotesRef.current = [];
    setRecordedCount(0);
    setDiagnosticFeed([]);
    sessionStartMsRef.current = Date.now();

    if (calibration.inputSource === 'microphone') {
      try {
        if (!audioEngineRef.current) audioEngineRef.current = new LiveAudioCaptureEngine();
        audioEngineRef.current.setConfig({
          instrument,
          noiseFloorDb: calibration.noiseFloorDb,
          latencyMs: calibration.latencyMs,
          referenceHz: calibration.referenceHz,
        });
        await audioEngineRef.current.start(
          calibration.deviceKey,
          (frame, onsetNote) => {
            setLiveFrame(frame);
            if (onsetNote) {
              handleIncomingPlayedNote(onsetNote);
            }
          },
          () => songTimeRef.current,
        );
      } catch (err: any) {
        setCaptureError(
          err?.message ||
            'No se pudo abrir el micrófono/interfaz. Puedes usar el instrumento interactivo o cambiar a Simulación en Calibrar.',
        );
      }
    } else if (calibration.inputSource === 'midi') {
      if (!midiManagerRef.current) midiManagerRef.current = new WebMidiInputManager();
      const connected = await midiManagerRef.current.connect(
        calibration.deviceKey === 'default' ? undefined : calibration.deviceKey,
        (note) => handleIncomingPlayedNote(note),
        () => songTimeRef.current,
        calibration.referenceHz,
      );
      if (!connected) {
        setCaptureError('No se detectó ningún controlador MIDI conectado. Conecta tu teclado/batería o usa los pads interactivos.');
      }
    }

    setLocalSessionRunning(true);
    if (exerciseSourceMode === 'undertone' && !isPlaying) {
      onTogglePlay();
    }
  };

  const handleInteractiveStageNote = (midi: number, drumPiece?: DrumPieceId) => {
    const resolvedDrum = instrument === 'drums' ? drumPiece ?? midiDrumToPiece(midi) : undefined;
    const simulated: PlayedNote = {
      timestampMs: performance.now(),
      songTimeSec: activeEvent ? activeEvent.startSec + 0.012 : effectiveTimeSec,
      midiNote: midi,
      frequencyHz: midiToFreqHz(midi, calibration.referenceHz),
      velocity: 0.85,
      confidence: 1,
      drumPiece: resolvedDrum,
      inputSource: calibration.inputSource === 'microphone' ? 'simulated' : calibration.inputSource,
    };
    if (!localSessionRunning) {
      sessionStartMsRef.current = sessionStartMsRef.current || Date.now();
    }
    handleIncomingPlayedNote(simulated);
  };

  const handleImportScoreFromDialog = async () => {
    setImportError(null);
    const api = window.moodmElectron;
    if (api?.pickScoreFile && api?.undertonePlayReadScoreFile) {
      try {
        const picked = await api.pickScoreFile();
        if (!picked || picked.length === 0) return;
        const target = picked[0];
        const fileRes = await api.undertonePlayReadScoreFile(target.path);
        if (!fileRes?.ok || !fileRes.base64) {
          setImportError(fileRes?.error || 'No se pudo leer el archivo seleccionado.');
          return;
        }
        const bytes = decodeBase64ToUint8Array(fileRes.base64);
        const parsed = parseScoreBytesToPlayExercise(
          bytes,
          fileRes.ext || target.ext,
          instrument,
          fileRes.fileName || target.name,
        );
        setExercise(parsed);
        setInstrument(parsed.instrument);
        setExerciseSourceMode('imported');
        setPlayCursorSec(0);
        setSessionSummary(null);
      } catch (err: any) {
        setImportError(err?.message || 'Error al analizar la partitura o tablatura.');
      }
      return;
    }
    fileInputRef.current?.click();
  };

  const handleBrowserFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      const ext = `.${file.name.split('.').pop()?.toLowerCase() || ''}`;
      const parsed = parseScoreBytesToPlayExercise(buf, ext, instrument, file.name);
      setExercise(parsed);
      setInstrument(parsed.instrument);
      setExerciseSourceMode('imported');
      setPlayCursorSec(0);
      setSessionSummary(null);
    } catch (err: any) {
      setImportError(err?.message || 'Formato de partitura no soportado.');
    }
  };

  const handleSwitchTrack = (trackIndex: number) => {
    if (!exercise.rawScoreBytes || !exercise.rawScoreExt) return;
    try {
      const reparsed = parseScoreBytesToPlayExercise(
        exercise.rawScoreBytes,
        exercise.rawScoreExt,
        instrument,
        exercise.title,
        trackIndex,
      );
      setExercise(reparsed);
      setInstrument(reparsed.instrument);
      setPlayCursorSec(0);
    } catch {}
  };

  const handleApplySmartLoop = (loop: PlaySmartLoop) => {
    onPracticeChange({
      loopEnabled: true,
      loopStartSec: loop.startSec,
      loopEndSec: loop.endSec,
      speed: loop.recommendedTempoScale,
      targetSection: loop.label,
    });
    setPlayCursorSec(loop.startSec);
    if (exerciseSourceMode === 'undertone') {
      onSeek(loop.startSec);
    }
  };

  const handleLoadFromUndertone = () => {
    setImportError(null);
    const provisional = buildPlayExerciseFromUndertone(analysis, instrument);
    setExercise(provisional);
    setExerciseSourceMode('undertone');
    setPlayCursorSec(0);
    onSeek(0);
    setSessionSummary(null);
  };

  const handleLoadDemo = () => {
    setImportError(null);
    setExercise(createDemoPlayExercise(instrument));
    setExerciseSourceMode('demo');
    setPlayCursorSec(0);
    setSessionSummary(null);
  };

  const milestones = useMemo(() => evaluatePlayMilestones(historySessions), [historySessions]);

  const currentConceptFeedback = useMemo<NoteFeedback>(() => {
    if (diagnosticFeed[0]) {
      return {
        expectedId: activeEvent?.id || 'live',
        measure: activeEvent?.measure || 1,
        status: diagnosticFeed[0].status,
        timingErrorMs: diagnosticFeed[0].timingErrorMs,
        pitchErrorCents: diagnosticFeed[0].centsOff,
        expectedMidi: activeEvent?.midiNotes || [],
        detectedMidi: detectedMidis,
        chordSymbol: activeEvent?.chordSymbol,
        message: diagnosticFeed[0].hint,
        confidence: 1,
        timestampMs: diagnosticFeed[0].timestampMs,
      };
    }
    return {
      expectedId: 'concept-example',
      measure: 1,
      status: 'early',
      timingErrorMs: -78,
      pitchErrorCents: 4,
      expectedMidi: [45, 52, 57, 60, 64],
      detectedMidi: [45, 52, 57, 60, 64],
      chordSymbol: 'Am',
      message:
        'Ejemplo conceptual: detectamos que tocaste el acorde correcto, pero el segundo rasgueo se adelantó al pulso.',
      confidence: 0.9,
      timestampMs: 0,
    };
  }, [diagnosticFeed, activeEvent, detectedMidis]);

  return (
    <div className="ut-play-root">
      {/* Hidden browser file input fallback */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".musicxml,.xml,.mxl,.gp,.gp3,.gp4,.gp5,.gpx,.mid,.midi,.tex"
        style={{ display: 'none' }}
        onChange={handleBrowserFileChange}
      />

      {/* Top Editorial Banner */}
      <section className="ut-play-banner">
        <div>
          <div className="ut-section-label">
            INTERACTIVE MUSIC LEARNING · REAL-TIME AUDIO INTELLIGENCE
          </div>
          <div className="ut-play-hero-title">
            <span className="ut-play-brand">MOODM / UNDERTONE</span>
            <h2 className="ut-editorial-title">
              PLAY. <span>Learn it. Play it. Feel it.</span>
            </h2>
          </div>
          <p className="ut-muted" style={{ fontSize: 12.5, marginTop: 4 }}>
            {exercise.title} · {exercise.subtitle}
          </p>
        </div>
        <div className="ut-play-banner-badges">
          <div className="ut-play-stat-chip">
            <span>TEMPO</span>
            <strong>{Math.round(exercise.bpm * (practice.speed || 1))} BPM</strong>
          </div>
          <div className="ut-play-stat-chip">
            <span>ORIGEN</span>
            <strong>
              {exercise.origin === 'demo-conceptual'
                ? 'DEMO'
                : exercise.origin === 'audio-estimated'
                  ? 'ESTIMADA'
                  : 'PARTITURA'}
            </strong>
          </div>
          <div className="ut-play-stat-chip">
            <span>ENTRADA</span>
            <strong>
              {calibration.inputSource === 'microphone'
                ? 'MIC / WASAPI'
                : calibration.inputSource === 'midi'
                  ? 'USB MIDI'
                  : 'SIMULADA'}
            </strong>
          </div>
        </div>
      </section>

      {/* Honest provenance / conceptual disclosure */}
      <div className={`ut-play-origin-bar is-${exercise.origin}`}>
        <div>
          <strong>{exercise.originLabel}:</strong> {exercise.disclaimer}
        </div>
        {captureError && <span className="ut-play-error-pill">{captureError}</span>}
        {importError && <span className="ut-play-error-pill">{importError}</span>}
      </div>

      {/* Instrument tabs + Score Source + Training Toggles */}
      <div className="ut-play-controls-card">
        <div className="ut-play-instrument-tabs" role="tablist" aria-label="Instrumentos de UNDERTONE Play">
          {INSTRUMENT_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={instrument === tab.id}
              className={`ut-play-instr-tab ${instrument === tab.id ? 'is-active' : ''}`}
              onClick={() => handleSelectInstrument(tab.id)}
            >
              <strong>{tab.label}</strong>
              <span>{tab.badge}</span>
            </button>
          ))}
        </div>

        <div className="ut-play-toolbar-row">
          {/* Study Mode */}
          <div className="ut-segmented" title={MODE_LABELS[mode].hint}>
            {(['learn', 'practice', 'performance'] as PlayModeId[]).map((m) => (
              <button
                key={m}
                type="button"
                className={mode === m ? 'is-active' : ''}
                onClick={() => setMode(m)}
              >
                {MODE_LABELS[m].label}
              </button>
            ))}
          </div>

          {/* Score source buttons */}
          <div className="ut-play-source-btns">
            <button type="button" className="ut-btn ut-btn-sm" onClick={handleImportScoreFromDialog}>
              <LuFolderOpen size={13} /> Importar (.musicxml / .gp* / .mid)
            </button>
            <button
              type="button"
              className={`ut-btn ut-btn-sm ${exerciseSourceMode === 'undertone' ? 'ut-btn-primary' : ''}`}
              onClick={handleLoadFromUndertone}
            >
              <LuSparkles size={13} /> Desde audio UNDERTONE
            </button>
            <button
              type="button"
              className={`ut-btn ut-btn-sm ${exerciseSourceMode === 'demo' ? 'ut-btn-primary' : ''}`}
              onClick={handleLoadDemo}
            >
              <LuFileMusic size={13} /> Demo
            </button>
            {exercise.tracks && exercise.tracks.length > 1 && (
              <select
                className="ut-play-track-select"
                value={exercise.selectedTrackIndex ?? 0}
                onChange={(e) => handleSwitchTrack(Number(e.target.value))}
                aria-label="Seleccionar pista de la partitura"
              >
                {exercise.tracks.map((tr) => (
                  <option key={tr.index} value={tr.index}>
                    Pista {tr.index + 1}: {tr.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* Transport & Special Practice Features */}
        <div className="ut-play-toolbar-row">
          <div className="ut-play-transport">
            <button
              type="button"
              className={`ut-btn ${localSessionRunning ? '' : 'ut-btn-primary'}`}
              onClick={() => (localSessionRunning ? void stopLiveSession() : void startLiveSession())}
            >
              {localSessionRunning ? <LuPause size={14} /> : <LuPlay size={14} />}
              <span>
                {localSessionRunning ? 'Detener y evaluar' : 'Iniciar escucha / Práctica'}
              </span>
            </button>

            <button
              type="button"
              className="ut-btn ut-btn-sm"
              disabled={!activeEvent}
              onClick={() => activeEvent && handleInteractiveStageNote(activeEvent.midiNotes[0] || 60, activeEvent.drumPieces?.[0])}
              title="Prueba o practica tocando el evento esperado actual"
            >
              <LuCheck size={13} /> Marcar pulso actual
            </button>

            <label className="ut-play-speed-ctrl">
              <span>Vel. {Math.round((practice.speed || 1) * 100)}%</span>
              <input
                type="range"
                min={0.5}
                max={1.25}
                step={0.05}
                value={practice.speed || 1}
                onChange={(e) => onPracticeChange({ speed: Number(e.target.value) })}
              />
            </label>
          </div>

          <div className="ut-play-feature-flags">
            {mode === 'learn' && (
              <button
                type="button"
                className={`ut-btn ut-btn-sm ${followMe ? 'ut-btn-primary' : ''}`}
                onClick={() => {
                  setFollowMe((v) => !v);
                  setWaitingFollowMe(false);
                }}
              >
                Follow Me {followMe ? 'ON' : 'OFF'}
              </button>
            )}
            <button
              type="button"
              className={`ut-btn ut-btn-sm ${rhythmOnly ? 'ut-btn-primary' : ''}`}
              onClick={() => setRhythmOnly((v) => !v)}
            >
              <LuActivity size={13} /> Solo ritmo
            </button>
            <button
              type="button"
              className={`ut-btn ut-btn-sm ${ghostInstrumentEnabled ? 'ut-btn-primary' : ''}`}
              onClick={() => onGhostInstrumentChange(instrument, !ghostInstrumentEnabled)}
              title="Silencia o atenúa el stem de este instrumento en la reproducción real para tocar encima"
            >
              {ghostInstrumentEnabled ? <LuVolumeX size={13} /> : <LuVolume2 size={13} />}
              Ghost Instrument
            </button>
            <button type="button" className="ut-btn ut-btn-sm" onClick={() => setCalibrationOpen(true)}>
              <LuSlidersHorizontal size={13} /> Calibrar / Afinador
            </button>
          </div>
        </div>
      </div>

      {/* Main Split Workspace: Interactive Stage + AlphaTab Score (left) | Live Evaluation & Review (right) */}
      <div className="ut-play-workspace-grid">
        <div className="ut-play-left-col">
          <InstrumentStage
            instrument={instrument}
            activeEvent={activeEvent}
            nextEvent={nextEvent}
            detectedMidis={detectedMidis}
            detectedDrumPiece={detectedDrumPiece}
            lastStatus={lastStatus}
            bassStringsCount={bassStringsCount}
            onChangeBassStringsCount={setBassStringsCount}
            strumPattern={exercise.strumPattern}
            activeStrumIdx={Math.max(0, activeIdx)}
            rhythmOnly={rhythmOnly}
            onInteractivePlayNote={handleInteractiveStageNote}
          />

          <AlphaTabScoreView
            exercise={exercise}
            currentTimeSec={effectiveTimeSec}
            speed={practice.speed || 1}
            isPlaying={localSessionRunning || isPlaying}
            loopEnabled={practice.loopEnabled}
            selectedTrackIndex={exercise.selectedTrackIndex}
            onBeatTimeSelect={(sec) => {
              setPlayCursorSec(sec);
              if (exerciseSourceMode === 'undertone') onSeek(sec);
            }}
          />
        </div>

        <aside className="ut-play-right-col">
          {/* Live Evaluation Box */}
          <div className="ut-card ut-play-coach-card">
            <div className="ut-section-label">EVALUACIÓN DE INTERPRETACIÓN</div>
            <div className={`ut-play-status-box is-${currentConceptFeedback.status}`}>
              <div className="ut-play-status-head">
                <strong>
                  {currentConceptFeedback.chordSymbol || activeEvent?.label || '--'}
                </strong>
                <span className="ut-badge">
                  {currentConceptFeedback.status === 'correct'
                    ? 'CORRECTO'
                    : currentConceptFeedback.status === 'early'
                      ? 'ADELANTADO'
                      : currentConceptFeedback.status === 'late'
                        ? 'ATRASADO'
                        : currentConceptFeedback.status === 'uncertain'
                          ? 'INCIERTO (RUIDO)'
                          : 'CORREGIR NOTA'}
                </span>
              </div>
              <p>{currentConceptFeedback.message}</p>
            </div>

            {/* Live Mic / MIDI telemetry */}
            <div className="ut-play-telemetry-row">
              <div>
                <span>Nota en vivo</span>
                <strong>{liveFrame?.noteName && liveFrame.noteName !== '--' ? liveFrame.noteName : diagnosticFeed[0]?.noteLabel || '--'}</strong>
              </div>
              <div>
                <span>Desviación</span>
                <strong>
                  {liveFrame && liveFrame.frequencyHz > 0
                    ? `${liveFrame.centsOff >= 0 ? '+' : ''}${liveFrame.centsOff} cents`
                    : `${currentConceptFeedback.pitchErrorCents >= 0 ? '+' : ''}${currentConceptFeedback.pitchErrorCents} c`}
                </strong>
              </div>
              <div>
                <span>Pulso</span>
                <strong>
                  {currentConceptFeedback.timingErrorMs >= 0 ? '+' : ''}
                  {currentConceptFeedback.timingErrorMs} ms
                </strong>
              </div>
              <div>
                <span>Capturas</span>
                <strong>{recordedCount}</strong>
              </div>
            </div>

            {waitingFollowMe && mode === 'learn' && followMe && (
              <div className="ut-play-followme-wait">
                <LuMic size={14} />
                <span>
                  Follow Me esperando: toca <strong>{activeEvent?.chordSymbol || activeEvent?.label}</strong> para avanzar.
                </span>
              </div>
            )}

            {/* Diagnostic Feed */}
            {diagnosticFeed.length > 0 && (
              <div className="ut-play-feed-list">
                {diagnosticFeed.slice(0, 5).map((item) => (
                  <div key={item.id} className={`ut-play-feed-row is-${item.status}`}>
                    <strong>{item.noteLabel}</strong>
                    <span>{item.timingErrorMs >= 0 ? `+${item.timingErrorMs}` : item.timingErrorMs} ms</span>
                    <span className="ut-muted" style={{ flex: 1 }}>
                      {item.hint}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Post-Session Review & Smart Loops */}
          {sessionSummary && (
            <div className="ut-card ut-play-review-card">
              <div className="ut-section-label">RESUMEN DTW DE LA SESIÓN</div>
              <div className="ut-play-summary-scores">
                <div>
                  <span>Global</span>
                  <strong>{sessionSummary.scorePct}%</strong>
                </div>
                <div>
                  <span>Notas / Afin.</span>
                  <strong>{sessionSummary.pitchAccuracyPct}%</strong>
                </div>
                <div>
                  <span>Ritmo</span>
                  <strong>{sessionSummary.rhythmAccuracyPct}%</strong>
                </div>
              </div>
              <div className="ut-muted" style={{ fontSize: 11.5, marginTop: 6 }}>
                Adelantadas: {sessionSummary.earlyCount} · Atrasadas: {sessionSummary.lateCount} · Incorrectas: {sessionSummary.wrongPitchCount} · Omitidas: {sessionSummary.missingCount} · Inciertas: {sessionSummary.uncertainCount}
              </div>

              {sessionSummary.smartLoops.length > 0 && (
                <div className="ut-play-smart-loops">
                  <div className="ut-section-label" style={{ marginTop: 10 }}>
                    SMART PRACTICE · BUCLES SUGERIDOS
                  </div>
                  {sessionSummary.smartLoops.map((loop) => (
                    <button
                      key={loop.id}
                      type="button"
                      className="ut-play-loop-btn"
                      onClick={() => handleApplySmartLoop(loop)}
                    >
                      <div>
                        <LuRepeat size={13} /> <strong>{loop.label}</strong>
                      </div>
                      <span>
                        Practicar al {Math.round(loop.recommendedTempoScale * 100)}% ({loop.reason})
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Practice Replay History + Milestones */}
          <div className="ut-card ut-play-history-card">
            <div className="ut-section-label">
              <LuHistory size={12} /> PRACTICE REPLAY · PROGRESO GUARDADO
            </div>
            {historySessions.length === 0 ? (
              <div className="ut-muted" style={{ fontSize: 11.5 }}>
                Completa una sesión de práctica para guardar tu historial, repetición y logros locales.
              </div>
            ) : (
              <div className="ut-play-history-list">
                {historySessions.slice(0, 4).map((s, idx) => (
                  <div key={s.id || idx} className="ut-play-history-row">
                    <div>
                      <strong>{s.instrument.toUpperCase()} · {s.scorePct}%</strong>
                      <div className="ut-muted" style={{ fontSize: 10.5 }}>
                        {s.mode} · {Math.round(s.tempoScale * 100)}% vel · {s.durationPracticedSec}s
                      </div>
                    </div>
                    <span className="ut-badge">{s.inputSource}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="ut-section-label" style={{ marginTop: 10 }}>
              <LuDisc size={12} /> HITOS UNDERTONE PLAY
            </div>
            <div className="ut-play-milestones">
              {milestones.map((m) => (
                <div key={m.id} className={`ut-play-milestone ${m.unlocked ? 'is-unlocked' : ''}`}>
                  <span>{m.title}</span>
                  <small>{m.unlocked ? 'Completado' : m.progressText}</small>
                </div>
              ))}
            </div>
          </div>

          <div className="ut-play-catalog-disclosure">
            <LuHeadphones size={13} />
            <span>
              Nota sobre catálogos: Moodm respeta derechos de autor y no realiza scraping de sitios comerciales. Usa tus partituras locales MusicXML, Guitar Pro, AlphaTex y MIDI o la guía provisional de tu propia música.
            </span>
          </div>
        </aside>
      </div>

      <CalibrationModal
        open={calibrationOpen}
        config={calibration}
        audioDevices={audioDevices}
        midiDevices={midiDevices}
        liveFrame={liveFrame}
        onMeasureNoiseFloor={async (devId) => {
          if (!audioEngineRef.current) audioEngineRef.current = new LiveAudioCaptureEngine();
          return audioEngineRef.current.sampleNoiseFloorDb(devId);
        }}
        onSave={async (next) => {
          setCalibration(next);
          audioEngineRef.current?.setConfig({
            instrument,
            noiseFloorDb: next.noiseFloorDb,
            latencyMs: next.latencyMs,
            referenceHz: next.referenceHz,
          });
          await window.moodmElectron?.undertonePlaySaveCalibration?.(next).catch(() => {});
        }}
        onClose={() => setCalibrationOpen(false)}
      />
    </div>
  );
};
