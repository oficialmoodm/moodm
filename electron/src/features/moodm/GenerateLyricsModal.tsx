import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  LuCheck,
  LuFileAudio,
  LuFolderOpen,
  LuMic,
  LuPencil,
  LuPlus,
  LuRefreshCw,
  LuSparkles,
  LuSquare,
  LuTrash2,
  LuX,
} from 'react-icons/lu';

export type AsrEngineId = 'whisper-turbo' | 'whisper-small' | 'whisper-cpp' | 'qwen3-asr';

export interface GeneratedLyricsMetaUI {
  canonicalKey?: string;
  trackKey: string;
  title: string;
  artist: string;
  engine: AsrEngineId;
  model: string;
  useDemucs: boolean;
  language: string;
  generated: true;
  edited: boolean;
  cloudSynced?: boolean;
  hasCachedAudio: boolean;
  updatedAt: string;
  lrcPath: string;
}

interface EditableLrcRow {
  id: string;
  timeSec: number;
  text: string;
}

interface GenerateLyricsModalProps {
  trackKey: string;
  title: string;
  artist: string;
  getCurrentPosSec: () => number;
  initialTab?: 'capture' | 'edit';
  initialLrc?: string;
  initialMeta?: GeneratedLyricsMetaUI | null;
  onClose: () => void;
  onApplied: (lrc: string, meta: GeneratedLyricsMetaUI) => void;
  onDeleted: () => void;
}

function fmtTs(sec: number): string {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const rem = s - m * 60;
  return `${String(m).padStart(2, '0')}:${rem.toFixed(2).padStart(5, '0')}`;
}

function parseTs(str: string): number {
  const m = str.trim().match(/^(\d{1,2}):(\d{1,2}(?:\.\d+)?)$/);
  if (!m) return 0;
  return Math.max(0, parseInt(m[1], 10) * 60 + parseFloat(m[2]));
}

function lrcToRows(raw: string): EditableLrcRow[] {
  const rows: EditableLrcRow[] = [];
  let idx = 0;
  for (const line of raw.split(/\r?\n/)) {
    const m = line.trim().match(/^\[(\d{1,2}):(\d{2}(?:\.\d{1,3})?)\](.*)$/);
    if (!m) continue;
    const text = m[3].replace(/<\d{1,2}:\d{2}(?:\.\d{1,3})?>/g, '').replace(/\s+/g, ' ').trim();
    if (!text) continue;
    rows.push({
      id: `r-${idx++}`,
      timeSec: parseInt(m[1], 10) * 60 + parseFloat(m[2]),
      text,
    });
  }
  return rows.sort((a, b) => a.timeSec - b.timeSec);
}

function rowsToLrc(rows: EditableLrcRow[], title: string, artist: string): string {
  const out: string[] = [];
  if (title) out.push(`[ti:${title}]`);
  if (artist) out.push(`[ar:${artist}]`);
  out.push('[by:Generada y editada localmente en Moodm]');
  out.push('');
  for (const r of [...rows].sort((a, b) => a.timeSec - b.timeSec)) {
    const txt = r.text.trim();
    if (!txt) continue;
    out.push(`[${fmtTs(r.timeSec)}]${txt}`);
  }
  return out.join('\n') + '\n';
}

function shiftRawLrc(raw: string, deltaSec: number): string {
  return raw.replace(/([\[<])(\d{1,2}):(\d{2}(?:\.\d{1,3})?)([\]>])/g, (_all, open, min, sec, close) => {
    const next = Math.max(0, parseInt(min, 10) * 60 + parseFloat(sec) + deltaSec);
    return `${open}${fmtTs(next)}${close}`;
  });
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function GenerateLyricsModal({
  trackKey,
  title,
  artist,
  getCurrentPosSec,
  initialTab = 'capture',
  initialLrc = '',
  initialMeta = null,
  onClose,
  onApplied,
  onDeleted,
}: GenerateLyricsModalProps) {
  const asrApi = (window as any).moodmElectron?.moodmLyricsAsr;

  // Lock the target song at modal open so if playback advances to the next track
  // during capture/transcription/editing, we ALWAYS save strictly under the original song!
  const [lockedTrack] = useState(() => ({
    trackKey: initialMeta?.trackKey || trackKey,
    title: initialMeta?.title || title,
    artist: initialMeta?.artist || artist,
  }));
  const targetTrackKey = lockedTrack.trackKey;
  const targetTitle = lockedTrack.title;
  const targetArtist = lockedTrack.artist;

  const [tab, setTab] = useState<'capture' | 'edit'>(initialLrc ? initialTab : 'capture');
  const [status, setStatus] = useState<any>(null);
  const [engine, setEngine] = useState<AsrEngineId>(initialMeta?.engine || 'whisper-turbo');
  const [useDemucs, setUseDemucs] = useState<boolean>(initialMeta ? initialMeta.useDemucs : true);
  const [language, setLanguage] = useState<string>(initialMeta?.language || 'auto');

  const [isRecording, setIsRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const [captureStartSec, setCaptureStartSec] = useState(0);
  const [audioLevel, setAudioLevel] = useState(0);
  const [pickedFile, setPickedFile] = useState<{ filePath: string; fileName: string } | null>(null);

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ stage: string; percent: number; detail: string }>({
    stage: '',
    percent: 0,
    detail: '',
  });
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  // Editor state
  const [meta, setMeta] = useState<GeneratedLyricsMetaUI | null>(initialMeta);
  const [rawLrc, setRawLrc] = useState<string>(initialLrc);
  const [editMode, setEditMode] = useState<'rows' | 'raw'>('rows');
  const [rows, setRows] = useState<EditableLrcRow[]>(() => lrcToRows(initialLrc));

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const analyserRef = useRef<{ ctx: AudioContext; raf: number } | null>(null);

  useEffect(() => {
    if (!asrApi) return;
    void asrApi.getStatus(true).then((st: any) => {
      setStatus(st);
    });
    const off = asrApi.onProgress?.((p: { stage: string; percent: number; detail: string }) => {
      setProgress(p);
    });
    return () => {
      off?.();
    };
  }, [asrApi]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy && !isRecording) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, busy, isRecording]);

  const cleanupRecording = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (analyserRef.current) {
      cancelAnimationFrame(analyserRef.current.raf);
      void analyserRef.current.ctx.close().catch(() => {});
      analyserRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    recorderRef.current = null;
    setIsRecording(false);
    setAudioLevel(0);
  };

  useEffect(() => () => cleanupRecording(), []);

  const startSystemCapture = async () => {
    setErrorMsg('');
    setInfoMsg('');
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: true,
      });
      // Drop video immediately — we only want system loopback audio
      stream.getVideoTracks().forEach((t) => t.stop());
      const audioTracks = stream.getAudioTracks();
      if (!audioTracks.length) {
        stream.getTracks().forEach((t) => t.stop());
        setErrorMsg('No se pudo capturar audio del sistema. Asegúrate de que haya reproducción activa.');
        return;
      }

      const audioOnlyStream = new MediaStream(audioTracks);
      streamRef.current = audioOnlyStream;
      chunksRef.current = [];

      // Live audio VU meter
      try {
        const ctx = new AudioContext();
        const src = ctx.createMediaStreamSource(audioOnlyStream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          analyser.getByteTimeDomainData(data);
          let peak = 0;
          for (let i = 0; i < data.length; i++) {
            const v = Math.abs((data[i] - 128) / 128);
            if (v > peak) peak = v;
          }
          setAudioLevel(Math.min(1, peak * 2.4));
          analyserRef.current && (analyserRef.current.raf = requestAnimationFrame(tick));
        };
        analyserRef.current = { ctx, raf: requestAnimationFrame(tick) };
      } catch {
        // optional meter
      }

      const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : 'audio/webm';
      const rec = new MediaRecorder(audioOnlyStream, { mimeType: mime });
      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorderRef.current = rec;
      const startPos = Math.max(0, getCurrentPosSec());
      setCaptureStartSec(startPos);
      setRecordSec(0);
      setPickedFile(null);
      setIsRecording(true);
      rec.start(500);

      timerRef.current = window.setInterval(() => {
        setRecordSec((s) => s + 1);
      }, 1000);
    } catch (err) {
      cleanupRecording();
      setErrorMsg(
        err instanceof Error
          ? `No se pudo iniciar la captura del sistema: ${err.message}`
          : 'No se pudo iniciar la captura de audio del sistema.',
      );
    }
  };

  const runTranscription = async (payload: {
    audioBase64?: string;
    audioExt?: string;
    audioFilePath?: string;
    useCachedAudio?: boolean;
    startOffsetSec?: number;
  }) => {
    if (!asrApi) {
      setErrorMsg('El motor local ASR solo está disponible en Moodm Desktop.');
      return;
    }
    setBusy(true);
    setErrorMsg('');
    setInfoMsg('');
    setProgress({ stage: 'Iniciando transcripción local...', percent: 5, detail: '' });
    try {
      const res = await asrApi.transcribe({
        trackKey: targetTrackKey,
        title: targetTitle,
        artist: targetArtist,
        engine,
        useDemucs,
        language,
        ...payload,
      });
      if (!res?.ok || !res.lrc) {
        setErrorMsg(res?.error || 'No se pudo generar la letra.');
        return;
      }
      setRawLrc(res.lrc);
      setRows(lrcToRows(res.lrc));
      if (res.meta) {
        setMeta(res.meta);
        onApplied(res.lrc, res.meta);
      }
      setInfoMsg(
        `Letra generada para «${targetTitle}» (${res.segmentsCount || 0} versos · ${useDemucs ? 'con Demucs' : 'sin Demucs'}${res.meta?.cloudSynced ? ' · guardada en la nube' : ' · guardada en tu PC'}).`,
      );
      setTab('edit');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al transcribir.');
    } finally {
      setBusy(false);
    }
  };

  const stopCaptureAndTranscribe = async () => {
    const rec = recorderRef.current;
    if (!rec) return;
    const blob = await new Promise<Blob>((resolve) => {
      rec.onstop = () => {
        resolve(new Blob(chunksRef.current, { type: rec.mimeType || 'audio/webm' }));
      };
      rec.stop();
    });
    cleanupRecording();
    if (blob.size < 1024) {
      setErrorMsg('La captura es demasiado corta. Graba al menos unos segundos con la canción sonando.');
      return;
    }
    const base64 = await blobToBase64(blob);
    await runTranscription({
      audioBase64: base64,
      audioExt: 'webm',
      startOffsetSec: captureStartSec,
    });
  };

  const handlePickAudioFile = async () => {
    if (!asrApi) return;
    const res = await asrApi.pickAudioFile();
    if (res?.ok && res.filePath) {
      setPickedFile({ filePath: res.filePath, fileName: res.fileName });
      setCaptureStartSec(0);
      setErrorMsg('');
    }
  };

  const handleSaveEdits = async () => {
    if (!asrApi) return;
    const finalLrc = editMode === 'rows' ? rowsToLrc(rows, targetTitle, targetArtist) : rawLrc;
    setRawLrc(finalLrc);
    if (editMode === 'raw') setRows(lrcToRows(finalLrc));
    const res = await asrApi.saveGenerated({
      trackKey: targetTrackKey,
      title: targetTitle,
      artist: targetArtist,
      lrc: finalLrc,
      engine: meta?.engine || engine,
      model: meta?.model || engine,
      useDemucs: meta ? meta.useDemucs : useDemucs,
      language: meta?.language || language,
      edited: true,
    });
    if (res?.ok && res.meta) {
      setMeta(res.meta);
      onApplied(finalLrc, res.meta);
      setInfoMsg(
        res.meta.cloudSynced
          ? `Cambios guardados en la nube y en tu PC para «${targetTitle}».`
          : `Cambios guardados en tu PC para «${targetTitle}».`,
      );
    } else {
      setErrorMsg(res?.error || 'No se pudieron guardar los cambios.');
    }
  };

  const handleShiftAll = (deltaSec: number) => {
    if (editMode === 'rows') {
      setRows((prev) => prev.map((r) => ({ ...r, timeSec: Math.max(0, r.timeSec + deltaSec) })));
    } else {
      const shifted = shiftRawLrc(rawLrc, deltaSec);
      setRawLrc(shifted);
      setRows(lrcToRows(shifted));
    }
  };

  const handleDeleteGenerated = async () => {
    if (!asrApi) return;
    await asrApi.deleteGenerated(targetTrackKey, targetTitle, targetArtist);
    setMeta(null);
    setRawLrc('');
    setRows([]);
    onDeleted();
    onClose();
  };

  const engineNote = useMemo(() => {
    if (!status) return 'Comprobando motores locales...';
    const gpu = status.cudaAvailable ? `GPU ${status.gpuName || 'CUDA'}` : 'CPU';
    const readyList = [
      status.engines?.whisperTurbo ? 'Whisper large-v3-turbo' : null,
      status.engines?.whisperSmall ? 'Whisper small' : null,
      status.demucsAvailable ? 'Demucs' : null,
      status.engines?.whisperCpp ? 'whisper.cpp' : null,
      status.engines?.qwen3Asr ? 'Qwen3-ASR' : null,
    ].filter(Boolean);
    return readyList.length
      ? `Listos en tu PC (${gpu}): ${readyList.join(' · ')}`
      : 'Instalando o preparando entorno local en %LOCALAPPDATA%\\Moodm\\asr-venv...';
  }, [status]);

  const modal = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Generar y editar letra localmente"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99999,
        background: 'rgba(6, 8, 12, 0.85)',
        backdropFilter: 'blur(20px)',
        WebkitBackdropFilter: 'blur(20px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px 20px',
      }}
      onClick={() => {
        if (!busy && !isRecording) onClose();
      }}
    >
      <div
        style={{
          width: 'min(880px, 100%)',
          maxHeight: 'min(760px, calc(100vh - 48px))',
          borderRadius: 20,
          background: '#10131b',
          border: '1px solid rgba(255,255,255,0.14)',
          color: '#f5f6f8',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: '0 28px 72px rgba(0,0,0,0.75)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            flexShrink: 0,
            padding: '16px 22px',
            borderBottom: '1px solid rgba(255,255,255,0.09)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 11, minWidth: 0 }}>
            <LuSparkles size={19} style={{ color: '#e5e7eb', flexShrink: 0 }} />
            <div style={{ minWidth: 0 }}>
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                Letra generada · {targetTitle || 'Pista actual'}
              </h2>
              <small style={{ color: 'rgba(255,255,255,0.62)' }}>
                {targetArtist || 'Artista'} · {meta?.cloudSynced ? 'Guardada en la nube · ' : ''}{engineNote}
              </small>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              onClick={() => setTab('capture')}
              style={{
                padding: '6px 12px',
                borderRadius: 999,
                border: '1px solid rgba(255,255,255,0.16)',
                background: tab === 'capture' ? '#ffffff' : 'transparent',
                color: tab === 'capture' ? '#08090c' : '#d6dae4',
                fontSize: 12.5,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Generar
            </button>
            <button
              type="button"
              onClick={() => setTab('edit')}
              disabled={!rawLrc && rows.length === 0}
              style={{
                padding: '6px 12px',
                borderRadius: 999,
                border: '1px solid rgba(255,255,255,0.16)',
                background: tab === 'edit' ? '#ffffff' : 'transparent',
                color: tab === 'edit' ? '#08090c' : '#d6dae4',
                fontSize: 12.5,
                fontWeight: 600,
                cursor: !rawLrc && rows.length === 0 ? 'not-allowed' : 'pointer',
                opacity: !rawLrc && rows.length === 0 ? 0.45 : 1,
              }}
            >
              <LuPencil size={12} style={{ marginRight: 5, verticalAlign: '-1px' }} />
              Editar LRC
            </button>
            <button
              type="button"
              onClick={() => {
                if (!busy && !isRecording) onClose();
              }}
              aria-label="Cerrar"
              style={{
                padding: '6px 8px',
                borderRadius: 10,
                border: '1px solid rgba(255,255,255,0.12)',
                background: 'rgba(255,255,255,0.05)',
                color: '#f5f6f8',
                cursor: 'pointer',
              }}
            >
              <LuX size={16} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 16 }}>
          {errorMsg && (
            <div style={{ padding: '10px 14px', borderRadius: 10, background: 'rgba(239, 68, 68, 0.14)', border: '1px solid rgba(239, 68, 68, 0.35)', color: '#fecaca', fontSize: 13.5 }}>
              {errorMsg}
            </div>
          )}
          {infoMsg && (
            <div style={{ padding: '10px 14px', borderRadius: 10, background: 'rgba(34, 197, 94, 0.13)', border: '1px solid rgba(34, 197, 94, 0.32)', color: '#bbf7d0', fontSize: 13.5 }}>
              {infoMsg}
            </div>
          )}

          {tab === 'capture' ? (
            <>
              {/* Engine & Demucs Configuration */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
                  <span style={{ color: 'rgba(255,255,255,0.72)', fontWeight: 600 }}>Motor local de transcripción</span>
                  <select
                    value={engine}
                    disabled={busy || isRecording}
                    onChange={(e) => setEngine(e.target.value as AsrEngineId)}
                    style={{
                      background: '#171b25',
                      border: '1px solid rgba(255,255,255,0.14)',
                      borderRadius: 10,
                      padding: '9px 12px',
                      color: '#f5f6f8',
                      fontSize: 13.5,
                    }}
                  >
                    <option value="whisper-turbo">Whisper large-v3-turbo (Recomendado)</option>
                    <option value="whisper-small">Whisper small (Rápido / ligero)</option>
                    <option value="whisper-cpp">whisper.cpp (small · CLI local)</option>
                    <option value="qwen3-asr">Qwen3-ASR (alternativa abierta)</option>
                  </select>
                </label>

                <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
                  <span style={{ color: 'rgba(255,255,255,0.72)', fontWeight: 600 }}>Idioma de la canción</span>
                  <select
                    value={language}
                    disabled={busy || isRecording}
                    onChange={(e) => setLanguage(e.target.value)}
                    style={{
                      background: '#171b25',
                      border: '1px solid rgba(255,255,255,0.14)',
                      borderRadius: 10,
                      padding: '9px 12px',
                      color: '#f5f6f8',
                      fontSize: 13.5,
                    }}
                  >
                    <option value="auto">Auto-detectar</option>
                    <option value="es">Español</option>
                    <option value="en">Inglés</option>
                    <option value="ja">Japonés</option>
                    <option value="ko">Coreano</option>
                    <option value="fr">Francés</option>
                    <option value="pt">Portugués</option>
                  </select>
                </label>
              </div>

              {/* Demucs Toggle */}
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 16,
                  padding: '12px 15px',
                  borderRadius: 12,
                  background: 'rgba(255,255,255,0.04)',
                  border: '1px solid rgba(255,255,255,0.1)',
                  cursor: busy || isRecording ? 'not-allowed' : 'pointer',
                }}
              >
                <div>
                  <strong style={{ display: 'block', fontSize: 14 }}>Separar voz con Demucs (htdemucs)</strong>
                  <small style={{ color: 'rgba(255,255,255,0.62)' }}>
                    Actívalo para aislar la voz de los instrumentos. Si una canción empeora al separar voz, desactívalo y vuelve a transcribir con el mismo audio capturado.
                  </small>
                </div>
                <input
                  type="checkbox"
                  checked={useDemucs}
                  disabled={busy || isRecording || engine === 'whisper-cpp'}
                  onChange={(e) => setUseDemucs(e.target.checked)}
                  style={{ width: 18, height: 18, accentColor: '#22c55e', cursor: 'pointer', flexShrink: 0 }}
                />
              </label>

              {/* Capture System Audio Box */}
              <div
                style={{
                  padding: '16px 18px',
                  borderRadius: 14,
                  background: isRecording ? 'rgba(239, 68, 68, 0.08)' : 'rgba(255,255,255,0.03)',
                  border: isRecording ? '1px solid rgba(239, 68, 68, 0.4)' : '1px solid rgba(255,255,255,0.1)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                  <div>
                    <strong style={{ display: 'block', fontSize: 14.5 }}>1. Capturar audio del sistema en vivo</strong>
                    <small style={{ color: 'rgba(255,255,255,0.62)' }}>
                      Pon la canción desde el principio (o cualquier punto) y pulsa capturar. Moodm alineará los tiempos del LRC con la posición real.
                    </small>
                  </div>
                  {!isRecording ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void startSystemCapture()}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 8,
                        padding: '10px 16px',
                        borderRadius: 999,
                        border: 'none',
                        background: '#ffffff',
                        color: '#08090c',
                        fontWeight: 700,
                        fontSize: 13.5,
                        cursor: busy ? 'not-allowed' : 'pointer',
                      }}
                    >
                      <LuMic size={15} /> Capturar audio
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void stopCaptureAndTranscribe()}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 8,
                        padding: '10px 16px',
                        borderRadius: 999,
                        border: 'none',
                        background: '#ef4444',
                        color: '#ffffff',
                        fontWeight: 700,
                        fontSize: 13.5,
                        cursor: 'pointer',
                      }}
                    >
                      <LuSquare size={14} fill="currentColor" /> Detener y transcribir ({Math.floor(recordSec / 60)}:{String(recordSec % 60).padStart(2, '0')})
                    </button>
                  )}
                </div>

                {isRecording && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <span style={{ fontSize: 12, color: '#fca5a5', minWidth: 130 }}>
                      Inicio en {fmtTs(captureStartSec)} · Grabando
                    </span>
                    <div style={{ flex: 1, height: 6, borderRadius: 999, background: 'rgba(255,255,255,0.1)', overflow: 'hidden' }}>
                      <div
                        style={{
                          width: `${Math.max(6, Math.round(audioLevel * 100))}%`,
                          height: '100%',
                          background: '#22c55e',
                          transition: 'width 80ms linear',
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Pick Local Audio File OR Re-transcribe Cached Capture */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
                <div
                  style={{
                    padding: '14px 16px',
                    borderRadius: 14,
                    background: 'rgba(255,255,255,0.03)',
                    border: '1px solid rgba(255,255,255,0.09)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  <strong style={{ fontSize: 14 }}>2. O usar un archivo de audio local</strong>
                  <small style={{ color: 'rgba(255,255,255,0.6)' }}>
                    {pickedFile ? `Archivo: ${pickedFile.fileName}` : 'Transcribe un .mp3, .wav, .flac o .m4a al instante sin esperar en tiempo real.'}
                  </small>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      disabled={busy || isRecording}
                      onClick={() => void handlePickAudioFile()}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '8px 13px',
                        borderRadius: 10,
                        border: '1px solid rgba(255,255,255,0.16)',
                        background: 'rgba(255,255,255,0.06)',
                        color: '#f5f6f8',
                        fontSize: 13,
                        cursor: 'pointer',
                      }}
                    >
                      <LuFileAudio size={14} /> Elegir archivo
                    </button>
                    {pickedFile && (
                      <button
                        type="button"
                        disabled={busy || isRecording}
                        onClick={() => void runTranscription({ audioFilePath: pickedFile.filePath, startOffsetSec: 0 })}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: '8px 14px',
                          borderRadius: 10,
                          border: 'none',
                          background: '#22c55e',
                          color: '#08120c',
                          fontWeight: 700,
                          fontSize: 13,
                          cursor: 'pointer',
                        }}
                      >
                        Transcribir archivo
                      </button>
                    )}
                  </div>
                </div>

                {meta?.hasCachedAudio && (
                  <div
                    style={{
                      padding: '14px 16px',
                      borderRadius: 14,
                      background: 'rgba(255,255,255,0.03)',
                      border: '1px solid rgba(255,255,255,0.09)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                    }}
                  >
                    <strong style={{ fontSize: 14 }}>Audio ya capturado para esta pista</strong>
                    <small style={{ color: 'rgba(255,255,255,0.6)' }}>
                      Prueba comparar con/sin Demucs o con otro modelo sin volver a grabar.
                    </small>
                    <button
                      type="button"
                      disabled={busy || isRecording}
                      onClick={() => void runTranscription({ useCachedAudio: true, startOffsetSec: captureStartSec })}
                      style={{
                        alignSelf: 'flex-start',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '8px 14px',
                        borderRadius: 10,
                        border: '1px solid rgba(255,255,255,0.18)',
                        background: 'rgba(255,255,255,0.09)',
                        color: '#ffffff',
                        fontWeight: 600,
                        fontSize: 13,
                        cursor: 'pointer',
                      }}
                    >
                      <LuRefreshCw size={13} /> Re-transcribir ({useDemucs ? 'con Demucs' : 'sin Demucs'})
                    </button>
                  </div>
                )}
              </div>

              {/* Live Progress Bar */}
              {busy && (
                <div
                  style={{
                    padding: '14px 16px',
                    borderRadius: 12,
                    background: 'rgba(255,255,255,0.05)',
                    border: '1px solid rgba(255,255,255,0.12)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                    <strong>{progress.stage || 'Procesando...'}</strong>
                    <span>{progress.percent}%</span>
                  </div>
                  <div style={{ height: 6, borderRadius: 999, background: 'rgba(255,255,255,0.1)', overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${Math.max(4, progress.percent)}%`,
                        height: '100%',
                        background: '#ffffff',
                        transition: 'width 250ms ease',
                      }}
                    />
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: 'rgba(255,255,255,0.65)' }}>
                    <span>{progress.detail}</span>
                    <button
                      type="button"
                      onClick={() => void asrApi?.cancel?.()}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#fca5a5',
                        cursor: 'pointer',
                        fontSize: 12,
                      }}
                    >
                      Cancelar proceso
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            /* TAB 2: LRC EDITOR */
            <>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => {
                      if (editMode === 'raw') setRows(lrcToRows(rawLrc));
                      setEditMode('rows');
                    }}
                    style={{
                      padding: '6px 12px',
                      borderRadius: 8,
                      border: '1px solid rgba(255,255,255,0.16)',
                      background: editMode === 'rows' ? 'rgba(255,255,255,0.15)' : 'transparent',
                      color: '#f5f6f8',
                      fontSize: 12.5,
                      cursor: 'pointer',
                    }}
                  >
                    Por líneas ({rows.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (editMode === 'rows') setRawLrc(rowsToLrc(rows, targetTitle, targetArtist));
                      setEditMode('raw');
                    }}
                    style={{
                      padding: '6px 12px',
                      borderRadius: 8,
                      border: '1px solid rgba(255,255,255,0.16)',
                      background: editMode === 'raw' ? 'rgba(255,255,255,0.15)' : 'transparent',
                      color: '#f5f6f8',
                      fontSize: 12.5,
                      cursor: 'pointer',
                    }}
                  >
                    LRC completo
                  </button>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: 12 }}>
                  <span style={{ color: 'rgba(255,255,255,0.6)' }}>Mover todo:</span>
                  {[-0.5, -0.1, 0.1, 0.5].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => handleShiftAll(d)}
                      style={{
                        padding: '5px 9px',
                        borderRadius: 8,
                        border: '1px solid rgba(255,255,255,0.14)',
                        background: 'rgba(255,255,255,0.05)',
                        color: '#f5f6f8',
                        fontSize: 12,
                        cursor: 'pointer',
                      }}
                    >
                      {d > 0 ? `+${d}s` : `${d}s`}
                    </button>
                  ))}
                </div>
              </div>

              {editMode === 'rows' ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                  {rows.map((row, idx) => (
                    <div
                      key={row.id}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '94px 1fr auto',
                        gap: 8,
                        alignItems: 'center',
                      }}
                    >
                      <input
                        defaultValue={fmtTs(row.timeSec)}
                        key={`${row.id}-${row.timeSec.toFixed(2)}`}
                        onBlur={(e) => {
                          const nextSec = parseTs(e.target.value);
                          setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, timeSec: nextSec } : r)));
                        }}
                        style={{
                          background: '#171b25',
                          border: '1px solid rgba(255,255,255,0.14)',
                          borderRadius: 8,
                          padding: '7px 8px',
                          color: '#cbd5e1',
                          fontFamily: 'monospace',
                          fontSize: 12.5,
                        }}
                      />
                      <input
                        value={row.text}
                        onChange={(e) =>
                          setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, text: e.target.value } : r)))
                        }
                        style={{
                          background: '#171b25',
                          border: '1px solid rgba(255,255,255,0.14)',
                          borderRadius: 8,
                          padding: '7px 11px',
                          color: '#f5f6f8',
                          fontSize: 13.5,
                        }}
                      />
                      <button
                        type="button"
                        aria-label="Eliminar línea"
                        onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                        style={{
                          padding: '7px 8px',
                          borderRadius: 8,
                          border: '1px solid rgba(255,255,255,0.1)',
                          background: 'rgba(255,255,255,0.04)',
                          color: 'rgba(255,255,255,0.6)',
                          cursor: 'pointer',
                        }}
                      >
                        <LuTrash2 size={14} />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      setRows((prev) => [
                        ...prev,
                        {
                          id: `r-new-${Date.now()}`,
                          timeSec: prev.length ? prev[prev.length - 1].timeSec + 3 : 0,
                          text: '',
                        },
                      ])
                    }
                    style={{
                      alignSelf: 'flex-start',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '7px 12px',
                      borderRadius: 9,
                      border: '1px dashed rgba(255,255,255,0.2)',
                      background: 'transparent',
                      color: '#d6dae4',
                      fontSize: 12.5,
                      cursor: 'pointer',
                      marginTop: 4,
                    }}
                  >
                    <LuPlus size={13} /> Añadir línea
                  </button>
                </div>
              ) : (
                <textarea
                  value={rawLrc}
                  onChange={(e) => setRawLrc(e.target.value)}
                  style={{
                    minHeight: 340,
                    background: '#141822',
                    border: '1px solid rgba(255,255,255,0.14)',
                    borderRadius: 12,
                    padding: 14,
                    color: '#f5f6f8',
                    fontFamily: 'monospace',
                    fontSize: 13,
                    lineHeight: 1.6,
                    resize: 'vertical',
                  }}
                />
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            flexShrink: 0,
            padding: '13px 22px',
            borderTop: '1px solid rgba(255,255,255,0.09)',
            background: '#0c0f16',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              onClick={() => void asrApi?.openFolder?.()}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '7px 12px',
                borderRadius: 9,
                border: '1px solid rgba(255,255,255,0.14)',
                background: 'transparent',
                color: '#cbd5e1',
                fontSize: 12.5,
                cursor: 'pointer',
              }}
            >
              <LuFolderOpen size={13} /> Carpeta LRC
            </button>
            {meta && (
              <button
                type="button"
                onClick={() => void handleDeleteGenerated()}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '7px 12px',
                  borderRadius: 9,
                  border: '1px solid rgba(239, 68, 68, 0.3)',
                  background: 'rgba(239, 68, 68, 0.1)',
                  color: '#fca5a5',
                  fontSize: 12.5,
                  cursor: 'pointer',
                }}
              >
                <LuTrash2 size={13} /> Eliminar generada
              </button>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              type="button"
              disabled={busy || isRecording}
              onClick={onClose}
              style={{
                padding: '8px 15px',
                borderRadius: 999,
                border: '1px solid rgba(255,255,255,0.16)',
                background: 'transparent',
                color: '#f5f6f8',
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              Cerrar
            </button>
            {tab === 'edit' && (
              <button
                type="button"
                onClick={() => void handleSaveEdits()}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '8px 18px',
                  borderRadius: 999,
                  border: 'none',
                  background: '#ffffff',
                  color: '#08090c',
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: 'pointer',
                }}
              >
                <LuCheck size={14} /> Guardar cambios
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
}
