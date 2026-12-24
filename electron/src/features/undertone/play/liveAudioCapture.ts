import { midiDrumToPiece, midiToNoteName } from './playInstruments';
import {
  computeRmsDb,
  detectChordFromSamples,
  detectOnset,
  detectPitchYin,
  freqToMidiFloat,
} from './performanceEngine';
import type { PlayDetectedFrame, PlayedNote, PlayInstrumentId } from './playTypes';

export interface AudioInputDeviceOption {
  deviceId: string;
  label: string;
}

export interface MidiInputDeviceOption {
  id: string;
  name: string;
  manufacturer: string;
}

export async function enumerateAudioInputs(): Promise<AudioInputDeviceOption[]> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
    return [];
  }
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices
      .filter((d) => d.kind === 'audioinput')
      .map((d, idx) => ({
        deviceId: d.deviceId || `audio-${idx}`,
        label: d.label || `Entrada de audio ${idx + 1}`,
      }));
  } catch {
    return [];
  }
}

export class LiveAudioCaptureEngine {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private rafId = 0;
  private prevRmsLinear = 0;
  private lastOnsetMs = 0;
  private timeBuf: Float32Array = new Float32Array(2048);

  private config = {
    instrument: 'guitar' as PlayInstrumentId,
    noiseFloorDb: -52,
    latencyMs: 25,
    referenceHz: 440,
  };

  setConfig(partial: Partial<typeof this.config>) {
    Object.assign(this.config, partial);
  }

  async start(
    deviceId: string | undefined,
    onFrame: (frame: PlayDetectedFrame, onsetNote?: PlayedNote) => void,
    getSongTimeSec: () => number,
  ): Promise<void> {
    this.stop();
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('Captura de micrófono no disponible en este entorno.');
    }

    const audioConstraint: MediaTrackConstraints = {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: 1,
      ...(deviceId && deviceId !== 'default' ? { deviceId: { exact: deviceId } } : {}),
    };

    this.stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraint, video: false });
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new AudioCtx({ latencyHint: 'interactive' });
    this.source = this.ctx.createMediaStreamSource(this.stream);
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 4096;
    this.analyser.smoothingTimeConstant = 0;
    this.timeBuf = new Float32Array(this.analyser.fftSize);
    this.source.connect(this.analyser);

    const tick = () => {
      if (!this.analyser || !this.ctx) return;
      this.analyser.getFloatTimeDomainData(this.timeBuf as Float32Array<ArrayBuffer>);

      const { onsetDetected, rmsLinear, rmsDb } = detectOnset(
        this.timeBuf,
        this.prevRmsLinear,
        this.config.noiseFloorDb,
      );
      this.prevRmsLinear = rmsLinear;

      const minFreq = this.config.instrument === 'bass' ? 35 : 65;
      const maxFreq = this.config.instrument === 'bass' ? 420 : 1400;
      const yin =
        rmsDb > this.config.noiseFloorDb + 4
          ? detectPitchYin(this.timeBuf, this.ctx.sampleRate, { minFreqHz: minFreq, maxFreqHz: maxFreq })
          : { frequencyHz: 0, confidence: 0 };

      const midiFloat = yin.frequencyHz > 0 ? freqToMidiFloat(yin.frequencyHz, this.config.referenceHz) : 0;
      const midiRounded = midiFloat > 0 ? Math.round(midiFloat) : 0;
      const centsOff = midiFloat > 0 ? Math.round((midiFloat - midiRounded) * 100) : 0;
      const noteName = midiRounded > 0 ? midiToNoteName(midiRounded) : '--';

      // Run chroma detection on guitar/piano when energy is above threshold or on onset
      const shouldRunChroma =
        (this.config.instrument === 'guitar' || this.config.instrument === 'piano') &&
        (onsetDetected || rmsDb > this.config.noiseFloorDb + 8);
      const chordAnalysis = shouldRunChroma
        ? detectChordFromSamples(this.timeBuf, this.ctx.sampleRate, this.config.referenceHz)
        : null;

      const nowMs = performance.now();
      const compensatedSongSec = Math.max(0, getSongTimeSec() - this.config.latencyMs / 1000);

      let onsetNote: PlayedNote | undefined;
      if (onsetDetected && nowMs - this.lastOnsetMs > 95) {
        this.lastOnsetMs = nowMs;
        onsetNote = {
          timestampMs: nowMs,
          songTimeSec: compensatedSongSec,
          midiNote: midiRounded || 0,
          frequencyHz: yin.frequencyHz,
          velocity: Math.min(1, Math.max(0.15, rmsLinear * 4)),
          confidence:
            this.config.instrument === 'guitar' && chordAnalysis
              ? Math.max(yin.confidence, chordAnalysis.confidence)
              : yin.confidence,
          inputSource: 'microphone',
          chroma: chordAnalysis?.chroma,
          drumPiece:
            this.config.instrument === 'drums'
              ? rmsLinear > 0.22
                ? 'kick'
                : yin.frequencyHz > 180
                  ? 'snare'
                  : 'hihat'
              : undefined,
        };
      }

      onFrame(
        {
          timeSec: compensatedSongSec,
          frequencyHz: Number(yin.frequencyHz.toFixed(1)),
          midiFloat,
          midiRounded,
          noteName,
          centsOff,
          rmsDb: Number(rmsDb.toFixed(1)),
          confidence: yin.confidence,
          onsetDetected,
          chordGuess: chordAnalysis && chordAnalysis.confidence >= 0.45 ? chordAnalysis.chord : undefined,
          activePitchClasses: chordAnalysis?.activePitchClasses ?? (midiRounded > 0 ? [((midiRounded % 12) + 12) % 12] : []),
          drumPiece: onsetNote?.drumPiece,
        },
        onsetNote,
      );

      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  /** Samples 1.1 seconds of silence from the active stream to estimate noise floor in dBFS */
  async sampleNoiseFloorDb(deviceId?: string): Promise<number> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      return -52;
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        ...(deviceId && deviceId !== 'default' ? { deviceId: { exact: deviceId } } : {}),
      },
    });
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const src = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    src.connect(analyser);
    const buf = new Float32Array(2048);
    const samples: number[] = [];

    for (let i = 0; i < 14; i++) {
      await new Promise((r) => setTimeout(r, 65));
      analyser.getFloatTimeDomainData(buf);
      samples.push(computeRmsDb(buf));
    }

    stream.getTracks().forEach((t) => t.stop());
    await ctx.close().catch(() => {});
    const avg = samples.reduce((a, b) => a + b, 0) / Math.max(1, samples.length);
    return Math.round(Math.max(-78, Math.min(-24, avg)));
  }

  stop() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    try {
      this.source?.disconnect();
    } catch {}
    try {
      this.stream?.getTracks().forEach((t) => t.stop());
    } catch {}
    try {
      void this.ctx?.close();
    } catch {}
    this.source = null;
    this.analyser = null;
    this.stream = null;
    this.ctx = null;
  }
}

export class WebMidiInputManager {
  private midiAccess: MIDIAccess | null = null;
  private activeInput: MIDIInput | null = null;
  private openNotes = new Map<number, { startMs: number; songTimeSec: number; velocity: number; isDrum: boolean }>();

  async listDevices(): Promise<MidiInputDeviceOption[]> {
    if (typeof navigator === 'undefined' || typeof navigator.requestMIDIAccess !== 'function') {
      return [];
    }
    try {
      this.midiAccess = await navigator.requestMIDIAccess({ sysex: false });
      const list: MidiInputDeviceOption[] = [];
      this.midiAccess.inputs.forEach((inp) => {
        list.push({
          id: inp.id,
          name: inp.name || 'Dispositivo MIDI',
          manufacturer: inp.manufacturer || 'USB MIDI',
        });
      });
      return list;
    } catch {
      return [];
    }
  }

  async connect(
    deviceId: string | undefined,
    onNote: (note: PlayedNote) => void,
    getSongTimeSec: () => number,
    referenceHz = 440,
  ): Promise<boolean> {
    const devices = await this.listDevices();
    if (!this.midiAccess || devices.length === 0) return false;

    this.disconnect();
    const target = deviceId
      ? this.midiAccess.inputs.get(deviceId) ?? this.midiAccess.inputs.values().next().value
      : this.midiAccess.inputs.values().next().value;
    if (!target) return false;

    this.activeInput = target;
    target.onmidimessage = (evt: MIDIMessageEvent) => {
      const data = evt.data;
      if (!data || data.length < 2) return;
      const status = data[0] & 0xf0;
      const channel = data[0] & 0x0f;
      const noteNumber = data[1];
      const velocityRaw = data.length > 2 ? data[2] : 100;
      const nowMs = performance.now();
      const songSec = getSongTimeSec();
      const isDrum = channel === 9; // GM Channel 10 (0-indexed 9)

      if (status === 0x90 && velocityRaw > 0) {
        const velocity = Number((velocityRaw / 127).toFixed(3));
        this.openNotes.set(noteNumber, { startMs: nowMs, songTimeSec: songSec, velocity, isDrum });
        onNote({
          timestampMs: nowMs,
          songTimeSec: songSec,
          midiNote: noteNumber,
          frequencyHz: Number((referenceHz * Math.pow(2, (noteNumber - 69) / 12)).toFixed(2)),
          velocity,
          confidence: 1,
          drumPiece: isDrum ? midiDrumToPiece(noteNumber) : undefined,
          inputSource: 'midi',
        });
      } else if (status === 0x80 || (status === 0x90 && velocityRaw === 0)) {
        const open = this.openNotes.get(noteNumber);
        if (open) {
          this.openNotes.delete(noteNumber);
        }
      }
    };
    return true;
  }

  disconnect() {
    if (this.activeInput) {
      this.activeInput.onmidimessage = null;
      this.activeInput = null;
    }
    this.openNotes.clear();
  }
}
