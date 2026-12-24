import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LuActivity,
  LuAudioLines,
  LuDatabase,
  LuLock,
  LuPanelRight,
  LuSparkles,
  LuUpload,
} from 'react-icons/lu';
import { useMoodm } from '../moodm/state';
import { usePlayerStore } from '@/features/player/store/playerStore';
import { analyzeAudioArrayBuffer } from './dspAnalyzer';
import {
  createDemoUndertoneAnalysis,
  createMetadataPendingAnalysis,
} from './demoDataset';
import { applyNonDestructiveCorrections } from './musicTheory';
import type { SpectrogramMode } from './SpectrogramCanvas';
import {
  UndertoneStudioAudioEngine,
  defaultStemsState,
  type StemsControlMap,
} from './studioAudioEngine';
import { OverviewModule } from './modules/OverviewModule';
import { HarmonyModule } from './modules/HarmonyModule';
import { RhythmModule } from './modules/RhythmModule';
import { StudioModule } from './modules/StudioModule';
import { SpectrumModule } from './modules/SpectrumModule';
import { IntelligenceModule } from './modules/IntelligenceModule';
import { PlayModule } from './play/PlayModule';
import type { PlayInstrumentId } from './play/playTypes';
import { RightInspectorDrawer, TimelineDock } from './modules/TimelineDockAndInspector';
import { PulseUndertoneInsight } from '../pulse/PulseWidgets';
import {
  normalizeUndertoneIdentity,
  useUndertoneBridgeStore,
  type UndertoneRequestedTrack,
} from './undertoneStore';
import type {
  UndertoneAnalysis,
  UndertoneChordCorrection,
  UndertoneChordEvent,
  UndertoneCorrectionsRecord,
  UndertoneCreditsData,
  UndertoneExplanationTopic,
  UndertoneMixSnapshot,
  UndertoneModuleId,
  UndertoneOverrides,
  UndertonePipelineStage,
  UndertonePracticeConfig,
  UndertoneSavedSummary,
  UndertoneSessionNote,
  UndertoneStemId,
  UndertoneViewMode,
  WorkspacePresetId,
} from './types';
import './undertone.css';

function fmtTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const binary = atob(b64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

const MODULE_TABS: Array<{ id: UndertoneModuleId; num: string; label: string }> = [
  { id: 'overview', num: '01', label: 'Overview' },
  { id: 'harmony', num: '02', label: 'Harmony' },
  { id: 'rhythm', num: '03', label: 'Rhythm' },
  { id: 'studio', num: '04', label: 'Studio' },
  { id: 'spectrum', num: '05', label: 'Spectrum' },
  { id: 'intelligence', num: '06', label: 'Intelligence' },
  { id: 'play', num: '07', label: 'Play' },
];

const STAGE_LABELS: Record<UndertonePipelineStage, string> = {
  metadata: 'Metadatos',
  waveform: 'Decodificando PCM',
  rhythm: 'Ritmo & Pulsos',
  harmony: 'Armonía & Acordes',
  spectrum: 'Espectro & Forensics',
  credits: 'Créditos externos',
  ready: 'Análisis finalizado',
};

export function UndertonePage({ initialModule }: { initialModule?: UndertoneModuleId }) {
  const { snapshot } = useMoodm();
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const native = snapshot?.Observed || snapshot?.Current;

  const pendingTrack = useUndertoneBridgeStore((s) => s.pendingTrack);
  const clearPendingTrack = useUndertoneBridgeStore((s) => s.clearPendingTrack);
  const setTrackLiveInfo = useUndertoneBridgeStore((s) => s.setTrackLiveInfo);

  // Core session state
  const [rawAnalysis, setRawAnalysis] = useState<UndertoneAnalysis>(() => createDemoUndertoneAnalysis());
  const [corrections, setCorrections] = useState<UndertoneCorrectionsRecord | null>(null);
  const [notes, setNotes] = useState<UndertoneSessionNote[]>([]);
  const [snapshots, setSnapshots] = useState<UndertoneMixSnapshot[]>([]);
  const [practicePresets, setPracticePresets] = useState<UndertonePracticeConfig[]>([]);

  const analysis = useMemo(
    () => applyNonDestructiveCorrections(rawAnalysis, corrections),
    [rawAnalysis, corrections],
  );

  // Workspace layout state
  const [activeModule, setActiveModule] = useState<UndertoneModuleId>(initialModule || 'overview');
  const [ghostInstrumentEnabled, setGhostInstrumentEnabled] = useState(false);
  const [ghostActiveInstrument, setGhostActiveInstrument] = useState<PlayInstrumentId | null>(null);

  useEffect(() => {
    if (initialModule) setActiveModule(initialModule);
  }, [initialModule]);
  const [viewMode, setViewMode] = useState<UndertoneViewMode>('studio');
  const [activePreset, setActivePreset] = useState<WorkspacePresetId>('producer');
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [topic, setTopic] = useState<UndertoneExplanationTopic>({ kind: 'key' });
  const [specMode, setSpecMode] = useState<SpectrogramMode>('spectrogram');
  const [pipelineStage, setPipelineStage] = useState<UndertonePipelineStage>('ready');

  // Playback, stems & Practice Lab state
  const [stems, setStems] = useState<StemsControlMap>(() => defaultStemsState());
  const [abOriginalMix, setAbOriginalMix] = useState(false);
  const [stemLevels, setStemLevels] = useState<Record<UndertoneStemId, number>>({
    vocals: 0,
    drums: 0,
    bass: 0,
    other: 0,
  });
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [loopEnabled, setLoopEnabled] = useState(false);
  const [loopStartSec, setLoopStartSec] = useState(16);
  const [loopEndSec, setLoopEndSec] = useState(48);
  const [snapToBeat, setSnapToBeat] = useState(true);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [transposeSt, setTransposeSt] = useState(0);
  const [metronomeEnabled, setMetronomeEnabled] = useState(false);
  const [countInBars, setCountInBars] = useState(0);
  const [countInRemainingBeats, setCountInRemainingBeats] = useState(0);

  // Contextual Intelligence & Reference state
  const [fragStartSec, setFragStartSec] = useState(0);
  const [fragEndSec, setFragEndSec] = useState(32);
  const [busyMessage, setBusyMessage] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [dragging, setDragging] = useState(false);

  const [vaultTracks, setVaultTracks] = useState<Array<{
    trackId: string;
    title: string;
    artist: string;
    album: string;
    coverData?: string;
  }>>([]);
  const [showVaultPicker, setShowVaultPicker] = useState(false);
  const [showDropZone, setShowDropZone] = useState(false);
  const [savedList, setSavedList] = useState<UndertoneSavedSummary[]>([]);
  const [compareTrackKey, setCompareTrackKey] = useState('');
  const [compareTarget, setCompareTarget] = useState<UndertoneAnalysis | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const engineRef = useRef<UndertoneStudioAudioEngine | null>(null);
  if (!engineRef.current) engineRef.current = new UndertoneStudioAudioEngine();
  const lastMetronomeBeatRef = useRef<number>(-1);
  const countInTimerRef = useRef<number | null>(null);

  const refreshSavedList = useCallback(async () => {
    try {
      const items = await window.moodmElectron?.undertoneListAnalyses?.();
      if (Array.isArray(items)) setSavedList(items);
    } catch {}
  }, []);

  useEffect(() => {
    void refreshSavedList();
    if (window.moodmElectron?.vaultListTracks) {
      void window.moodmElectron
        .vaultListTracks()
        .then((rows) => {
          if (Array.isArray(rows)) setVaultTracks(rows);
        })
        .catch(() => {});
    }
    return () => {
      if (countInTimerRef.current !== null) {
        window.clearInterval(countInTimerRef.current);
        countInTimerRef.current = null;
      }
      engineRef.current?.dispose();
      engineRef.current = null;
    };
  }, [refreshSavedList]);

  // Sync audio engine controls
  useEffect(() => {
    engineRef.current?.updateStems(stems);
  }, [stems]);

  useEffect(() => {
    engineRef.current?.setAbOriginalMix(abOriginalMix);
  }, [abOriginalMix]);

  useEffect(() => {
    engineRef.current?.setPlaybackRate(playbackSpeed);
  }, [playbackSpeed]);

  useEffect(() => {
    engineRef.current?.setTransposeSemitones(transposeSt);
  }, [transposeSt]);

  useEffect(() => {
    engineRef.current?.setLoopRegion(loopEnabled, loopStartSec, loopEndSec);
  }, [loopEnabled, loopStartSec, loopEndSec]);

  const effBpm = analysis.overrides?.bpm || analysis.rhythm.bpm;
  const effKey = analysis.overrides?.keyLabel || analysis.theory.keyLabel;
  const effMeter = analysis.overrides?.timeSignature || analysis.rhythm.timeSignature;

  // Transport clock, loop clamp, metronome clicks & VU metering
  useEffect(() => {
    if (!isPlaying) {
      setStemLevels({ vocals: 0, drums: 0, bass: 0, other: 0 });
      lastMetronomeBeatRef.current = -1;
      return;
    }
    let rafId = 0;
    let lastTick = performance.now();
    const tick = (now: number) => {
      const eng = engineRef.current;
      let nextTime = currentTimeSec;
      if (eng?.hasAudio()) {
        nextTime = eng.getCurrentTime();
        setCurrentTimeSec(nextTime);
        setStemLevels(eng.getStemLevels());
      } else {
        const dt = ((now - lastTick) / 1000) * playbackSpeed;
        lastTick = now;
        setCurrentTimeSec((prev) => {
          let candidate = prev + dt;
          if (loopEnabled && loopEndSec > loopStartSec + 0.5 && candidate >= loopEndSec) {
            candidate = loopStartSec;
          } else if (candidate >= analysis.audio.durationSec) {
            setIsPlaying(false);
            return 0;
          }
          nextTime = candidate;
          return candidate;
        });
        const t = now * 0.004;
        setStemLevels({
          vocals: stems.vocals.muted ? 0 : Math.round(45 + 35 * Math.abs(Math.sin(t * 1.3))),
          drums: stems.drums.muted ? 0 : Math.round(50 + 40 * Math.abs(Math.sin(t * 2.1))),
          bass: stems.bass.muted ? 0 : Math.round(48 + 38 * Math.abs(Math.cos(t * 1.1))),
          other: stems.other.muted ? 0 : Math.round(35 + 35 * Math.abs(Math.sin(t * 0.9 + 1))),
        });
      }

      if (metronomeEnabled && effBpm > 20) {
        const beatDur = 60 / effBpm;
        const beatIdx = Math.floor(nextTime / beatDur);
        if (beatIdx !== lastMetronomeBeatRef.current) {
          lastMetronomeBeatRef.current = beatIdx;
          const beatsPerBar = Math.max(2, parseInt(effMeter.split('/')[0] || '4', 10) || 4);
          engineRef.current?.playMetronomeClick(beatIdx % beatsPerBar === 0);
        }
      }

      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [
    isPlaying,
    analysis.audio.durationSec,
    stems,
    playbackSpeed,
    loopEnabled,
    loopStartSec,
    loopEndSec,
    metronomeEnabled,
    effBpm,
    effMeter,
    currentTimeSec,
  ]);

  const activeChord = useMemo(() => {
    const timeline = analysis.theory.chordsTimeline;
    return (
      timeline.find((c) => currentTimeSec >= c.timeSec && currentTimeSec < c.endSec) ||
      timeline[0] ||
      null
    );
  }, [analysis.theory.chordsTimeline, currentTimeSec]);

  // Publish live UNDERTONE telemetry to PlayerDock & NOVA HUD bridge
  useEffect(() => {
    const identity = normalizeUndertoneIdentity(analysis.title, analysis.artist);
    setTrackLiveInfo(identity, {
      trackKey: analysis.trackKey,
      bpm: effBpm,
      keyLabel: effKey,
      meter: effMeter,
      activeChord: activeChord?.chord || '',
      energyPct: analysis.production.energyPct,
    });
  }, [analysis.trackKey, analysis.title, analysis.artist, analysis.production.energyPct, effBpm, effKey, effMeter, activeChord?.chord, setTrackLiveInfo]);

  const loadPersistenceIntoSession = useCallback(
    (row: {
      corrections?: Record<string, any> | null;
      notes?: Array<Record<string, any>>;
      snapshots?: Array<Record<string, any>>;
      practicePresets?: Array<Record<string, any>>;
    } | null | undefined) => {
      setCorrections((row?.corrections as UndertoneCorrectionsRecord | null) || null);
      setNotes(Array.isArray(row?.notes) ? (row.notes as UndertoneSessionNote[]) : []);
      setSnapshots(Array.isArray(row?.snapshots) ? (row.snapshots as UndertoneMixSnapshot[]) : []);
      setPracticePresets(Array.isArray(row?.practicePresets) ? (row.practicePresets as UndertonePracticeConfig[]) : []);
    },
    [],
  );

  const runPcmAnalysis = useCallback(
    async (
      buffer: ArrayBuffer,
      meta: {
        trackKey: string;
        title: string;
        artist: string;
        album?: string;
        coverUrl?: string;
        format?: string;
        sourceKind: 'local-file' | 'vault-audio' | 'live-stream';
      },
    ) => {
      setErrorMsg('');
      setBusyMessage(`Analizando "${meta.title}"…`);
      setPipelineStage('waveform');
      try {
        const [{ analysis: dsp, audioBuffer }, cachedRow, credits] = await Promise.all([
          analyzeAudioArrayBuffer(buffer, {
            ...meta,
            onStage: (st) => setPipelineStage(st),
          }),
          window.moodmElectron?.undertoneGetAnalysis?.(meta.trackKey).catch(() => null),
          window.moodmElectron
            ?.undertoneFetchCredits?.(meta.title, meta.artist, meta.album)
            .catch(() => null),
        ]);

        const merged: UndertoneAnalysis = {
          ...dsp,
          credits: (credits as UndertoneCreditsData) || dsp.credits,
          overrides: (cachedRow?.overrides as UndertoneOverrides | null) || undefined,
        };

        engineRef.current?.setAudioBuffer(audioBuffer, () => setIsPlaying(false));
        setIsPlaying(false);
        setCurrentTimeSec(0);
        setRawAnalysis(merged);
        loadPersistenceIntoSession(cachedRow);
        setTopic({ kind: 'key' });
        setPipelineStage('ready');

        const firstSeg = merged.structure[0];
        if (firstSeg) {
          setLoopStartSec(Math.round(firstSeg.startSec));
          setLoopEndSec(Math.round(firstSeg.endSec));
          setFragStartSec(Math.round(firstSeg.startSec));
          setFragEndSec(Math.round(firstSeg.endSec));
        }

        await window.moodmElectron
          ?.undertoneSaveAnalysis?.({
            trackKey: merged.trackKey,
            title: merged.title,
            artist: merged.artist,
            album: merged.album,
            durationSec: merged.audio.durationSec,
            bpm: merged.rhythm.bpm,
            keyLabel: merged.theory.keyLabel,
            energyPct: merged.production.energyPct,
            analysis: merged as unknown as Record<string, unknown>,
            overrides: merged.overrides || null,
          })
          .catch(() => {});
        void refreshSavedList();
      } catch (err: any) {
        setPipelineStage('ready');
        setErrorMsg(
          err?.message ||
            'No se pudo decodificar la señal de audio de este archivo. Prueba con MP3, WAV, FLAC, M4A u OGG.',
        );
      } finally {
        setBusyMessage('');
      }
    },
    [refreshSavedList, loadPersistenceIntoSession],
  );

  const handleFileObject = useCallback(
    async (file: File) => {
      const rawName = file.name.replace(/\.[^.]+$/, '');
      const parts = rawName.split(/\s[-–—]\s/);
      const artist = parts.length > 1 ? parts[0].trim() : 'Archivo local';
      const title = parts.length > 1 ? parts.slice(1).join(' - ').trim() : rawName.trim();
      const format = (file.name.split('.').pop() || 'AUDIO').toUpperCase();
      const trackKey = `file:${file.name.toLowerCase()}:${file.size}`;
      const buf = await file.arrayBuffer();
      await runPcmAnalysis(buf, {
        trackKey,
        title: title || 'Pista local',
        artist,
        format,
        sourceKind: 'local-file',
      });
    },
    [runPcmAnalysis],
  );

  const handleNativePick = useCallback(async () => {
    if (!window.moodmElectron?.pickMediaFiles || !window.moodmElectron?.undertoneReadLocalAudio) {
      fileInputRef.current?.click();
      return;
    }
    try {
      const picked = await window.moodmElectron.pickMediaFiles();
      const first = picked?.[0];
      if (!first?.path) return;
      setBusyMessage('Leyendo archivo de audio…');
      const res = await window.moodmElectron.undertoneReadLocalAudio(first.path);
      if (!res?.ok || !res.base64) {
        setErrorMsg(res?.error || 'No se pudo leer el archivo seleccionado.');
        setBusyMessage('');
        return;
      }
      const rawName = (res.fileName || first.name || 'Pista').replace(/\.[^.]+$/, '');
      const parts = rawName.split(/\s[-–—]\s/);
      const artist = parts.length > 1 ? parts[0].trim() : 'Archivo local';
      const title = parts.length > 1 ? parts.slice(1).join(' - ').trim() : rawName.trim();
      await runPcmAnalysis(base64ToArrayBuffer(res.base64), {
        trackKey: `file:${rawName.toLowerCase()}:${res.sizeBytes || 0}`,
        title,
        artist,
        format: res.format || 'AUDIO',
        sourceKind: 'local-file',
      });
    } catch {
      setBusyMessage('');
      fileInputRef.current?.click();
    }
  }, [runPcmAnalysis]);

  const handleAnalyzeVaultTrack = useCallback(
    async (item: { trackId: string; title: string; artist: string; album: string; coverData?: string }) => {
      setShowVaultPicker(false);
      if (!window.moodmElectron?.vaultUnpackForPlay) return;
      setBusyMessage(`Desempaquetando "${item.title}" desde tu Bóveda .moodm…`);
      try {
        const res = await window.moodmElectron.vaultUnpackForPlay(item.trackId);
        if (!res.ok || !res.track?.localPlayUrl) {
          setErrorMsg(res.error || 'No se pudo abrir la pista desde la Bóveda.');
          setBusyMessage('');
          return;
        }
        const fetched = await fetch(res.track.localPlayUrl);
        const buf = await fetched.arrayBuffer();
        await runPcmAnalysis(buf, {
          trackKey: `vault:${item.trackId}`,
          title: res.track.title || item.title,
          artist: res.track.artist || item.artist,
          album: res.track.album || item.album,
          coverUrl: item.coverData,
          format: res.track.mimeType?.replace('audio/', '').toUpperCase() || 'VAULT AUDIO',
          sourceKind: 'vault-audio',
        });
      } catch {
        setErrorMsg('No se pudo cargar el audio de Bóveda.');
        setBusyMessage('');
      }
    },
    [runPcmAnalysis],
  );

  const inspectTrackInfo = useCallback(
    async (req: UndertoneRequestedTrack) => {
      setErrorMsg('');
      const { title, artist, album = '', coverUrl, durationSec = 200 } = req;
      const matchVault = vaultTracks.find(
        (v) =>
          v.title.toLowerCase() === title.toLowerCase() &&
          (!artist || v.artist.toLowerCase().includes(artist.split(',')[0].toLowerCase().trim())),
      );
      if (matchVault) {
        await handleAnalyzeVaultTrack(matchVault);
        return;
      }

      if (currentTrack?.title === title && currentTrack?.sourceUrl && (currentTrack.sourceUrl.startsWith('blob:') || currentTrack.sourceUrl.startsWith('file:'))) {
        try {
          const res = await fetch(currentTrack.sourceUrl);
          const buf = await res.arrayBuffer();
          await runPcmAnalysis(buf, {
            trackKey: `track:${artist.toLowerCase()}::${title.toLowerCase()}`,
            title,
            artist,
            album,
            coverUrl: coverUrl || currentTrack.coverUrl,
            format: 'STREAM / LOCAL',
            sourceKind: 'live-stream',
          });
          return;
        } catch {}
      }

      setBusyMessage(`Consultando caché y créditos de MusicBrainz para "${title}"…`);
      setPipelineStage('credits');
      try {
        const trackKey = `meta:${artist.toLowerCase()}::${title.toLowerCase()}`;
        const [cached, credits] = await Promise.all([
          window.moodmElectron?.undertoneGetAnalysis?.(trackKey).catch(() => null),
          window.moodmElectron?.undertoneFetchCredits?.(title, artist, album).catch(() => null),
        ]);
        engineRef.current?.setAudioBuffer(null);
        setIsPlaying(false);
        setCurrentTimeSec(0);
        if (cached?.analysis) {
          const parsed = cached.analysis as unknown as UndertoneAnalysis;
          setRawAnalysis({
            ...parsed,
            credits: (credits as UndertoneCreditsData) || parsed.credits,
            overrides: (cached.overrides as UndertoneOverrides | null) || undefined,
          });
          loadPersistenceIntoSession(cached);
        } else {
          setRawAnalysis(
            createMetadataPendingAnalysis({
              trackKey,
              title,
              artist,
              album,
              durationSec: Math.max(30, Math.round(durationSec)),
              coverUrl,
              credits: (credits as UndertoneCreditsData) || undefined,
            }),
          );
          loadPersistenceIntoSession(null);
        }
        setPipelineStage('ready');
      } finally {
        setBusyMessage('');
      }
    },
    [vaultTracks, currentTrack, handleAnalyzeVaultTrack, runPcmAnalysis, loadPersistenceIntoSession],
  );

  // Consume navigation requests from song menus / PlayerDock
  useEffect(() => {
    if (!pendingTrack) return;
    const req = pendingTrack;
    clearPendingTrack();
    void inspectTrackInfo(req);
  }, [pendingTrack, clearPendingTrack, inspectTrackInfo]);

  const handleInspectCurrentTrack = useCallback(async () => {
    const title = currentTrack?.title || native?.Title;
    const artist =
      (Array.isArray(currentTrack?.artists)
        ? currentTrack.artists.map((a: any) => a?.name || a).join(', ')
        : typeof currentTrack?.artists === 'string'
          ? currentTrack.artists
          : native?.Artist) || 'Artista';
    const album = currentTrack?.album?.title || native?.Album || '';
    if (!title) {
      setErrorMsg('No hay una pista sonando ahora. Selecciona un archivo local, de Bóveda o usa el modo Demo.');
      return;
    }
    await inspectTrackInfo({
      title,
      artist,
      album,
      coverUrl: currentTrack?.coverUrl || native?.ArtworkPath,
      durationSec: Math.round((currentTrack?.durationMs || native?.DurationMs || 200000) / 1000),
    });
  }, [currentTrack, native, inspectTrackInfo]);

  // Helper: snap seek/loop boundaries to nearest beat if enabled
  const maybeSnapToBeat = useCallback(
    (sec: number) => {
      if (!snapToBeat) return sec;
      const beats = analysis.rhythm.beatTimesSec;
      if (!beats || beats.length === 0) return sec;
      let best = sec;
      let minD = Infinity;
      for (const b of beats) {
        const d = Math.abs(b - sec);
        if (d < minD) {
          minD = d;
          best = b;
        }
      }
      return Math.round(best * 10) / 10;
    },
    [snapToBeat, analysis.rhythm.beatTimesSec],
  );

  const handleSeek = useCallback(
    (sec: number) => {
      const clamped = Math.max(0, Math.min(analysis.audio.durationSec || 1, sec));
      setCurrentTimeSec(clamped);
      if (engineRef.current?.hasAudio()) {
        engineRef.current.seek(clamped);
      }
    },
    [analysis.audio.durationSec],
  );

  const startPlaybackNow = useCallback(async () => {
    const eng = engineRef.current;
    if (eng?.hasAudio()) {
      const ok = await eng.play(currentTimeSec);
      if (ok) setIsPlaying(true);
    } else {
      setIsPlaying(true);
    }
  }, [currentTimeSec]);

  const togglePlay = async () => {
    const eng = engineRef.current;
    if (isPlaying) {
      eng?.pause();
      setIsPlaying(false);
      return;
    }

    if (countInBars > 0 && effBpm > 20) {
      const beatsPerBar = Math.max(2, parseInt(effMeter.split('/')[0] || '4', 10) || 4);
      let rem = beatsPerBar * countInBars;
      setCountInRemainingBeats(rem);
      engineRef.current?.playMetronomeClick(true);
      const intervalMs = Math.max(180, Math.round((60 / (effBpm * playbackSpeed)) * 1000));
      countInTimerRef.current = window.setInterval(() => {
        rem -= 1;
        if (rem <= 0) {
          if (countInTimerRef.current !== null) {
            window.clearInterval(countInTimerRef.current);
            countInTimerRef.current = null;
          }
          setCountInRemainingBeats(0);
          void startPlaybackNow();
        } else {
          setCountInRemainingBeats(rem);
          engineRef.current?.playMetronomeClick(rem % beatsPerBar === 0);
        }
      }, intervalMs);
      return;
    }

    await startPlaybackNow();
  };

  // Non-destructive corrections helpers
  const persistCorrections = async (nextRec: UndertoneCorrectionsRecord) => {
    setCorrections(nextRec);
    await window.moodmElectron?.undertoneSaveCorrections?.(nextRec as unknown as Record<string, any>).catch(() => {});
  };

  const handleSaveChordCorrection = (edit: UndertoneChordCorrection | null, targetChord?: UndertoneChordEvent) => {
    const base: UndertoneCorrectionsRecord = corrections || {
      trackKey: analysis.trackKey,
      chordEdits: [],
    };
    if (!edit && targetChord) {
      void persistCorrections({
        ...base,
        chordEdits: base.chordEdits.filter((e) => Math.abs(e.timeSec - targetChord.timeSec) > 0.25),
      });
      return;
    }
    if (!edit) return;
    const filtered = base.chordEdits.filter((e) => Math.abs(e.timeSec - edit.timeSec) > 0.25);
    void persistCorrections({
      ...base,
      chordEdits: [...filtered, edit],
    });
  };

  const handleSaveKeyCorrection = (keyLabel: string, tuningHz?: number) => {
    const base: UndertoneCorrectionsRecord = corrections || {
      trackKey: analysis.trackKey,
      chordEdits: [],
    };
    void persistCorrections({ ...base, keyLabel, tuningHz });
  };

  const handleSaveBpmMeterCorrection = (bpm: number, meter: string) => {
    const base: UndertoneCorrectionsRecord = corrections || {
      trackKey: analysis.trackKey,
      chordEdits: [],
    };
    void persistCorrections({ ...base, bpm, meter });
  };

  // Workspace Presets
  const applyWorkspacePreset = (preset: WorkspacePresetId) => {
    setActivePreset(preset);
    if (preset === 'student') {
      setViewMode('studio');
      setActiveModule('harmony');
      setInspectorOpen(true);
    } else if (preset === 'producer') {
      setViewMode('studio');
      setActiveModule('studio');
      setInspectorOpen(true);
    } else {
      setViewMode('listener');
      setActiveModule('overview');
      setInspectorOpen(false);
    }
  };

  // Notes, Snapshots & Practice Presets CRUD
  const handleSaveNote = (input: { timeSec: number; endSec?: number; category: UndertoneSessionNote['category']; text: string }) => {
    const item: UndertoneSessionNote = {
      id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      trackKey: analysis.trackKey,
      timeSec: input.timeSec,
      endSec: input.endSec,
      category: input.category,
      text: input.text,
      createdAt: new Date().toISOString(),
    };
    setNotes((prev) => [...prev, item].sort((a, b) => a.timeSec - b.timeSec));
    void window.moodmElectron?.undertoneSaveNote?.(item as unknown as Record<string, any>).catch(() => {});
  };

  const handleDeleteNote = (id: string) => {
    setNotes((prev) => prev.filter((n) => n.id !== id));
    void window.moodmElectron?.undertoneDeleteNote?.(id).catch(() => {});
  };

  const handleSaveSnapshot = (name: string) => {
    const snap: UndertoneMixSnapshot = {
      id: `snap-${Date.now()}`,
      trackKey: analysis.trackKey,
      name,
      abOriginal: abOriginalMix,
      stems: {
        vocals: { ...stems.vocals, pan: stems.vocals.pan ?? 0 },
        drums: { ...stems.drums, pan: stems.drums.pan ?? 0 },
        bass: { ...stems.bass, pan: stems.bass.pan ?? 0 },
        other: { ...stems.other, pan: stems.other.pan ?? 0 },
      },
      createdAt: new Date().toISOString(),
    };
    setSnapshots((prev) => [snap, ...prev]);
    void window.moodmElectron?.undertoneSaveSnapshot?.(snap as unknown as Record<string, any>).catch(() => {});
  };

  const handleDeleteSnapshot = (id: string) => {
    setSnapshots((prev) => prev.filter((s) => s.id !== id));
    void window.moodmElectron?.undertoneDeleteSnapshot?.(id).catch(() => {});
  };

  const handleSavePracticePreset = (name: string) => {
    const cfg: UndertonePracticeConfig = {
      id: `prac-${Date.now()}`,
      trackKey: analysis.trackKey,
      name,
      speed: playbackSpeed,
      transposeSt,
      loopEnabled,
      loopStartSec,
      loopEndSec,
      countInBars,
      metronomeEnabled,
      createdAt: new Date().toISOString(),
    };
    setPracticePresets((prev) => [cfg, ...prev]);
    void window.moodmElectron?.undertoneSavePracticePreset?.(cfg as unknown as Record<string, any>).catch(() => {});
  };

  const handleDeletePracticePreset = (id: string) => {
    setPracticePresets((prev) => prev.filter((p) => p.id !== id));
    void window.moodmElectron?.undertoneDeletePracticePreset?.(id).catch(() => {});
  };

  const handleGhostInstrumentChange = useCallback(
    (instrument: PlayInstrumentId, enabled: boolean) => {
      setGhostInstrumentEnabled(enabled);
      setGhostActiveInstrument(enabled ? instrument : null);
      const targetStem: UndertoneStemId =
        instrument === 'bass' ? 'bass' : instrument === 'drums' ? 'drums' : 'other';
      setStems((prev) => ({
        ...prev,
        vocals: { ...prev.vocals, muted: false },
        drums: { ...prev.drums, muted: enabled && targetStem === 'drums' },
        bass: { ...prev.bass, muted: enabled && targetStem === 'bass' },
        other: { ...prev.other, muted: enabled && targetStem === 'other' },
      }));
    },
    [],
  );

  const visibleTabs =
    viewMode === 'listener'
      ? MODULE_TABS.filter(
          (t) =>
            t.id === 'overview' ||
            t.id === 'harmony' ||
            t.id === 'intelligence' ||
            t.id === 'play',
        )
      : MODULE_TABS;

  return (
    <div
      className="ut-page"
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const f = e.dataTransfer.files?.[0];
        if (f) void handleFileObject(f);
      }}
    >
      <input
        ref={fileInputRef}
        hidden
        type="file"
        accept="audio/*"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void handleFileObject(f);
        }}
      />

      {/* 1. Top Editorial Studio Bar */}
      <header className="ut-topbar">
        <div>
          <div className="ut-brand-line">
            <span className="ut-brand-badge">MOODM / UNDERTONE</span>
            <span>UT / 02 — 2026</span>
            <span>·</span>
            <span>{STAGE_LABELS[pipelineStage]}</span>
          </div>
          <h1 className="ut-title ut-serif">{analysis.title}</h1>
          <div className="ut-artist-line">
            <span>{analysis.artist}</span>
            {analysis.album && <span>· {analysis.album}</span>}
            <span className="ut-mono">· {fmtTime(analysis.audio.durationSec)}</span>
            <span className="ut-tag">{analysis.isDemo ? 'Demo conceptual' : analysis.sourceKind}</span>
          </div>
          <div className="ut-metric-strip ut-mono">
            <strong>{effBpm} BPM</strong>
            <span className="ut-metric-sep">·</span>
            <span>{effKey}</span>
            <span className="ut-metric-sep">·</span>
            <span>{effMeter}</span>
            <span className="ut-metric-sep">·</span>
            <span>{analysis.production.lufsIntegrated ?? analysis.production.rmsDb} LUFS</span>
          </div>
        </div>

        <div className="ut-controls-wrap">
          <div className="ut-actions-row">
            <button type="button" className="ut-btn is-active" onClick={() => void handleNativePick()}>
              <LuUpload size={13} /> Analizar audio local
            </button>
            <button type="button" className="ut-btn" onClick={() => setShowVaultPicker((v) => !v)}>
              <LuLock size={13} /> Bóveda ({vaultTracks.length})
            </button>
            <button type="button" className="ut-btn" onClick={() => void handleInspectCurrentTrack()}>
              <LuActivity size={13} /> Pista actual
            </button>
            <button
              type="button"
              className="ut-btn"
              onClick={() => {
                engineRef.current?.setAudioBuffer(null);
                setIsPlaying(false);
                setCurrentTimeSec(0);
                setRawAnalysis(createDemoUndertoneAnalysis());
                loadPersistenceIntoSession(null);
                setTopic({ kind: 'key' });
              }}
            >
              <LuSparkles size={13} /> Demo conceptual
            </button>
            <button
              type="button"
              className="ut-btn"
              onClick={() => setShowDropZone((v) => !v)}
            >
              Arrastrar archivo
            </button>
            <button
              type="button"
              className={`ut-btn ${activeModule === 'play' ? 'is-active' : ''}`}
              onClick={() => setActiveModule('play')}
            >
              <LuAudioLines size={13} /> Practicar en Play
            </button>
            <button
              type="button"
              className={`ut-btn ${inspectorOpen ? 'is-ochre' : ''}`}
              onClick={() => setInspectorOpen((v) => !v)}
            >
              <LuPanelRight size={13} /> Inspector
            </button>
          </div>

          <div className="ut-actions-row">
            <span style={{ fontSize: 11, color: 'var(--ut-stone)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <LuDatabase size={12} /> Sesión local:
            </span>
            <select
              className="ut-select"
              aria-label="Cargar análisis previo local"
              value={analysis.trackKey}
              onChange={(e) => {
                const key = e.target.value;
                if (!key || !window.moodmElectron?.undertoneGetAnalysis) return;
                void window.moodmElectron.undertoneGetAnalysis(key).then((row) => {
                  if (row?.analysis) {
                    engineRef.current?.setAudioBuffer(null);
                    setIsPlaying(false);
                    setCurrentTimeSec(0);
                    setRawAnalysis({
                      ...(row.analysis as unknown as UndertoneAnalysis),
                      overrides: (row.overrides as UndertoneOverrides | null) || undefined,
                    });
                    loadPersistenceIntoSession(row);
                  }
                });
              }}
            >
              <option value={analysis.trackKey}>
                {analysis.title} — {analysis.artist}
              </option>
              {savedList
                .filter((s) => s.trackKey !== analysis.trackKey)
                .map((s) => (
                  <option key={s.trackKey} value={s.trackKey}>
                    {s.title} — {s.artist} ({s.bpm} BPM)
                  </option>
                ))}
            </select>

            <span style={{ fontSize: 11, color: 'var(--ut-stone)', marginLeft: 4 }}>Preset:</span>
            {(
              [
                { id: 'listener', label: 'Oyente' },
                { id: 'student', label: 'Estudiante' },
                { id: 'producer', label: 'Productor' },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                className={`ut-btn ${activePreset === p.id ? 'is-active' : ''}`}
                style={{ padding: '4px 9px', fontSize: 11.5 }}
                onClick={() => applyWorkspacePreset(p.id)}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* Optional Drag & Drop Surface */}
      {(showDropZone || dragging) && (
        <div
          className="ut-surface"
          role="button"
          tabIndex={0}
          onClick={() => fileInputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
          }}
          style={{
            borderColor: dragging ? 'var(--ut-paper)' : 'var(--ut-ochre)',
            borderStyle: 'dashed',
            cursor: 'pointer',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <div>
            <strong>Arrastra un archivo musical aquí o haz clic para seleccionar</strong>
            <div style={{ fontSize: 12, color: 'var(--ut-stone)', marginTop: 2 }}>
              MP3 · FLAC · WAV · AAC · M4A · OGG — Análisis DSP local con caché persistente
            </div>
          </div>
          <LuAudioLines size={22} />
        </div>
      )}

      {/* Vault Picker */}
      {showVaultPicker && (
        <section className="ut-surface">
          <div className="ut-surface-header">
            <div className="ut-section-label">Elegir pista cifrada de Bóveda (.moodm)</div>
            <button type="button" className="ut-btn" onClick={() => setShowVaultPicker(false)}>
              Cerrar
            </button>
          </div>
          {vaultTracks.length > 0 ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {vaultTracks.map((v) => (
                <button key={v.trackId} type="button" className="ut-btn" onClick={() => void handleAnalyzeVaultTrack(v)}>
                  {v.title} — {v.artist}
                </button>
              ))}
            </div>
          ) : (
            <div style={{ fontSize: 12.5, color: 'var(--ut-stone)' }}>
              No hay canciones guardadas en la Bóveda todavía. Usa "Analizar audio local" para estudiar cualquier archivo.
            </div>
          )}
        </section>
      )}

      {/* Honest Signal Provenance Notice */}
      <div className={`ut-notice ${analysis.isDemo || analysis.isEstimatedOnly ? 'is-demo' : ''}`} role="status">
        <span>
          {busyMessage ||
            errorMsg ||
            (analysis.isDemo
              ? 'Demostración conceptual con datos ficticios. No corresponde al análisis de una canción real.'
              : analysis.isEstimatedOnly
                ? 'Vista basada únicamente en metadatos públicos y MusicBrainz. Carga audio local o desde Bóveda para calcular espectro, BPM, acordes y stems reales.'
                : `Señal DSP real decodificada (${analysis.audio.format} · ${analysis.audio.sampleRateHz} Hz) — Confianza global ${analysis.overallConfidence}%.`)}
        </span>
        <span className="ut-tag">
          {viewMode === 'listener' ? 'Modo Oyente' : 'Modo Estudio completo'}
        </span>
      </div>

      {/* 2. 6-Module Navigation Rail */}
      <nav className="ut-nav-rail" aria-label="Módulos de UNDERTONE 2.0">
        <div className="ut-tabs" role="tablist">
          {visibleTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeModule === tab.id}
              className={`ut-tab-btn ${activeModule === tab.id ? 'is-active' : ''}`}
              onClick={() => setActiveModule(tab.id)}
            >
              <span className="ut-tab-num">{tab.num}</span>
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 4 }}>
          <button
            type="button"
            className={`ut-btn ${viewMode === 'listener' ? 'is-active' : ''}`}
            style={{ padding: '5px 10px', fontSize: 11.5 }}
            onClick={() => {
              setViewMode('listener');
              if (activeModule === 'rhythm' || activeModule === 'studio' || activeModule === 'spectrum') {
                setActiveModule('overview');
              }
            }}
          >
            Oyente
          </button>
          <button
            type="button"
            className={`ut-btn ${viewMode === 'studio' ? 'is-active' : ''}`}
            style={{ padding: '5px 10px', fontSize: 11.5 }}
            onClick={() => setViewMode('studio')}
          >
            Estudio
          </button>
        </div>
      </nav>

      {/* 3. Persistent Central Timeline & Loop/Practice Dock */}
      <TimelineDock
        analysis={analysis}
        isPlaying={isPlaying}
        hasRealAudio={Boolean(engineRef.current?.hasAudio())}
        currentTimeSec={currentTimeSec}
        effBpm={effBpm}
        effMeter={effMeter}
        loopEnabled={loopEnabled}
        loopStartSec={loopStartSec}
        loopEndSec={loopEndSec}
        snapToBeat={snapToBeat}
        playbackSpeed={playbackSpeed}
        transposeSt={transposeSt}
        metronomeEnabled={metronomeEnabled}
        countInBars={countInBars}
        countInRemainingBeats={countInRemainingBeats}
        onTogglePlay={() => void togglePlay()}
        onSeek={handleSeek}
        onSelectSegment={(seg) => {
          handleSeek(seg.startSec);
          setFragStartSec(Math.round(seg.startSec));
          setFragEndSec(Math.round(seg.endSec));
          setTopic({ kind: 'section', segment: seg });
          setInspectorOpen(true);
        }}
        onToggleLoop={() => setLoopEnabled((v) => !v)}
        onChangeLoopBounds={(s0, s1) => {
          const snapped0 = maybeSnapToBeat(Math.max(0, s0));
          const snapped1 = maybeSnapToBeat(Math.max(snapped0 + 1, s1));
          setLoopStartSec(snapped0);
          setLoopEndSec(snapped1);
        }}
        onToggleSnapToBeat={() => setSnapToBeat((v) => !v)}
        onChangeSpeed={(sp) => setPlaybackSpeed(sp)}
        onChangeTranspose={(st) => setTransposeSt(st)}
        onToggleMetronome={() => setMetronomeEnabled((v) => !v)}
        onChangeCountIn={(bars) => setCountInBars(bars)}
      />

      {/* 4. Main Workspace Split: Active Module + Collapsible Right Inspector */}
      <div className={`ut-workspace-split ${inspectorOpen ? 'with-inspector' : ''}`}>
        <div>
          {activeModule === 'overview' && (
            <OverviewModule
              analysis={analysis}
              viewMode={viewMode}
              currentTimeSec={currentTimeSec}
              effBpm={effBpm}
              effKey={effKey}
              effMeter={effMeter}
              onJumpToTime={(sec, seg) => {
                handleSeek(sec);
                if (seg) {
                  setLoopStartSec(maybeSnapToBeat(seg.startSec));
                  setLoopEndSec(maybeSnapToBeat(seg.endSec));
                  setLoopEnabled(true);
                }
              }}
              onInspect={(nextTopic) => {
                setTopic(nextTopic);
                setInspectorOpen(true);
              }}
              onSwitchModule={(mod) => setActiveModule(mod)}
            />
          )}

          {activeModule === 'harmony' && (
            <HarmonyModule
              analysis={analysis}
              currentTimeSec={currentTimeSec}
              effKey={effKey}
              corrections={corrections}
              onJumpToTime={handleSeek}
              onInspect={(nextTopic) => {
                setTopic(nextTopic);
                setInspectorOpen(true);
              }}
              onSaveChordCorrection={handleSaveChordCorrection}
              onSaveKeyCorrection={handleSaveKeyCorrection}
            />
          )}

          {activeModule === 'rhythm' && (
            <RhythmModule
              analysis={analysis}
              currentTimeSec={currentTimeSec}
              effBpm={effBpm}
              effMeter={effMeter}
              playbackSpeed={playbackSpeed}
              metronomeEnabled={metronomeEnabled}
              countInBars={countInBars}
              practicePresets={practicePresets}
              onToggleMetronome={() => setMetronomeEnabled((v) => !v)}
              onSetCountInBars={(bars) => setCountInBars(bars)}
              onPlayClick={(downbeat) => engineRef.current?.playMetronomeClick(downbeat)}
              onJumpToTime={handleSeek}
              onSaveBpmMeterCorrection={handleSaveBpmMeterCorrection}
              onSavePracticePreset={handleSavePracticePreset}
              onApplyPracticePreset={(preset) => {
                setPlaybackSpeed(preset.speed);
                setTransposeSt(preset.transposeSt);
                setLoopEnabled(preset.loopEnabled);
                setLoopStartSec(preset.loopStartSec);
                setLoopEndSec(preset.loopEndSec);
                setCountInBars(preset.countInBars);
                setMetronomeEnabled(preset.metronomeEnabled);
                handleSeek(preset.loopStartSec);
              }}
              onDeletePracticePreset={handleDeletePracticePreset}
            />
          )}

          {activeModule === 'studio' && (
            <StudioModule
              analysis={analysis}
              stemsState={stems}
              stemLevels={stemLevels}
              abOriginalMix={abOriginalMix}
              hasRealAudio={Boolean(engineRef.current?.hasAudio())}
              snapshots={snapshots}
              onToggleMute={(id) =>
                setStems((prev) => ({ ...prev, [id]: { ...prev[id], muted: !prev[id].muted } }))
              }
              onToggleSolo={(id) =>
                setStems((prev) => ({ ...prev, [id]: { ...prev[id], solo: !prev[id].solo } }))
              }
              onGainChange={(id, gain) =>
                setStems((prev) => ({ ...prev, [id]: { ...prev[id], gain } }))
              }
              onPanChange={(id, pan) =>
                setStems((prev) => ({ ...prev, [id]: { ...prev[id], pan } }))
              }
              onResetMixer={() => {
                setStems(defaultStemsState());
                setAbOriginalMix(false);
              }}
              onToggleAbOriginal={() => setAbOriginalMix((v) => !v)}
              onSaveSnapshot={handleSaveSnapshot}
              onLoadSnapshot={(snap) => {
                setStems({
                  vocals: { ...snap.stems.vocals },
                  drums: { ...snap.stems.drums },
                  bass: { ...snap.stems.bass },
                  other: { ...snap.stems.other },
                });
                setAbOriginalMix(snap.abOriginal);
              }}
              onDeleteSnapshot={handleDeleteSnapshot}
              onInspect={(nextTopic) => {
                setTopic(nextTopic);
                setInspectorOpen(true);
              }}
            />
          )}

          {activeModule === 'spectrum' && (
            <SpectrumModule
              analysis={analysis}
              specMode={specMode}
              onChangeSpecMode={setSpecMode}
              currentTimeSec={currentTimeSec}
              loopEnabled={loopEnabled}
              loopStartSec={loopStartSec}
              loopEndSec={loopEndSec}
              isPlaying={isPlaying}
              getMasterFrequencyData={() => engineRef.current?.getMasterFrequencyData() ?? []}
              onSeek={handleSeek}
            />
          )}

          {activeModule === 'intelligence' && (
            <IntelligenceModule
              analysis={analysis}
              currentTimeSec={currentTimeSec}
              fragStartSec={fragStartSec}
              fragEndSec={fragEndSec}
              onChangeFragRange={(s0, s1) => {
                setFragStartSec(s0);
                setFragEndSec(s1);
              }}
              notes={notes}
              onSaveNote={handleSaveNote}
              onDeleteNote={handleDeleteNote}
              savedList={savedList}
              compareAnalysis={compareTarget}
              compareTrackKey={compareTrackKey}
              onSelectCompareTrack={(trackKey) => {
                setCompareTrackKey(trackKey);
                if (!trackKey || !window.moodmElectron?.undertoneGetAnalysis) {
                  setCompareTarget(null);
                  return;
                }
                void window.moodmElectron.undertoneGetAnalysis(trackKey).then((res) => {
                  if (res?.analysis) {
                    setCompareTarget({
                      ...(res.analysis as unknown as UndertoneAnalysis),
                      overrides: (res.overrides as UndertoneOverrides | null) || undefined,
                    });
                  }
                });
              }}
              onJumpToTime={(sec, loopRange) => {
                handleSeek(sec);
                if (loopRange) {
                  setLoopStartSec(maybeSnapToBeat(loopRange.startSec));
                  setLoopEndSec(maybeSnapToBeat(loopRange.endSec));
                  setLoopEnabled(true);
                }
              }}
            />
          )}

          {activeModule === 'play' && (
            <PlayModule
              analysis={analysis}
              currentTimeSec={currentTimeSec}
              isPlaying={isPlaying}
              practice={{
                name: 'Play Activo',
                speed: playbackSpeed,
                transposeSt,
                loopEnabled,
                loopStartSec,
                loopEndSec,
                countInBars,
                metronomeEnabled,
              }}
              ghostInstrumentEnabled={ghostInstrumentEnabled}
              ghostActiveInstrument={ghostActiveInstrument}
              onSeek={handleSeek}
              onTogglePlay={() => void togglePlay()}
              onPracticeChange={(partial) => {
                if (partial.speed !== undefined) setPlaybackSpeed(partial.speed);
                if (partial.transposeSt !== undefined) setTransposeSt(partial.transposeSt);
                if (partial.loopEnabled !== undefined) setLoopEnabled(partial.loopEnabled);
                if (partial.loopStartSec !== undefined) setLoopStartSec(partial.loopStartSec);
                if (partial.loopEndSec !== undefined) setLoopEndSec(partial.loopEndSec);
                if (partial.countInBars !== undefined) setCountInBars(partial.countInBars);
                if (partial.metronomeEnabled !== undefined) setMetronomeEnabled(partial.metronomeEnabled);
              }}
              onGhostInstrumentChange={handleGhostInstrumentChange}
            />
          )}
        </div>

        <RightInspectorDrawer
          analysis={analysis}
          topic={topic}
          isOpen={inspectorOpen}
          currentTimeSec={currentTimeSec}
          onClose={() => setInspectorOpen(false)}
          onJumpToTime={handleSeek}
          onLoopRange={(s0, s1) => {
            setLoopStartSec(maybeSnapToBeat(s0));
            setLoopEndSec(maybeSnapToBeat(s1));
            setLoopEnabled(true);
            handleSeek(s0);
          }}
          onSendToIntelligence={(s0, s1) => {
            setFragStartSec(Math.round(s0));
            setFragEndSec(Math.round(s1));
            setViewMode('studio');
            setActiveModule('intelligence');
          }}
          onQuickAddNote={(t, text) => {
            handleSaveNote({ timeSec: t, category: 'general', text });
            setActiveModule('intelligence');
          }}
        />
      </div>

      {/* Moodm Pulse acoustic affinity summary (solid container, preserves Pulse telemetry integration) */}
      <PulseUndertoneInsight
        title={analysis.title}
        artist={analysis.artist}
        album={analysis.album}
        bpm={effBpm}
        keyLabel={effKey}
        energyPct={analysis.production.energyPct}
        brightnessPct={analysis.production.brightnessPct}
        dynamicRangeDb={analysis.production.dynamicRangeDb}
        spectralCentroidHz={analysis.production.spectralCentroidHz}
      />

      <footer className="undertone-footer-note">
        MOODM / UNDERTONE 2.0 · Procesamiento DSP local no destructivo · Los cambios armónicos y notas se guardan localmente sin alterar el archivo original.
      </footer>
    </div>
  );
}
