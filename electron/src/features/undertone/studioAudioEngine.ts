import type { UndertoneStemId } from './types';

export interface StemControlState {
  muted: boolean;
  solo: boolean;
  gain: number;
  pan?: number;
}

export type StemsControlMap = Record<UndertoneStemId, StemControlState>;

export function defaultStemsState(): StemsControlMap {
  return {
    vocals: { muted: false, solo: false, gain: 1, pan: 0 },
    drums: { muted: false, solo: false, gain: 1, pan: 0 },
    bass: { muted: false, solo: false, gain: 1, pan: 0 },
    other: { muted: false, solo: false, gain: 1, pan: 0 },
  };
}

/**
 * Real-time 4-bus Web Audio mixer performing spectral + Mid/Side stem isolation,
 * stereo panning, A/B original mix bypass, speed/transposition, loop lab, and metronome.
 */
export class UndertoneStudioAudioEngine {
  private ctx: AudioContext | null = null;
  private buffer: AudioBuffer | null = null;
  private source: AudioBufferSourceNode | null = null;
  private masterGain: GainNode | null = null;
  private masterAnalyser: AnalyserNode | null = null;
  private originalDryGain: GainNode | null = null;
  private stemsWetGain: GainNode | null = null;
  private stemGains: Partial<Record<UndertoneStemId, GainNode>> = {};
  private stemPanners: Partial<Record<UndertoneStemId, StereoPannerNode>> = {};
  private stemAnalysers: Partial<Record<UndertoneStemId, AnalyserNode>> = {};
  private meterBuffer = new Uint8Array(128);
  private fftBuffer = new Uint8Array(128);

  private controls: StemsControlMap = defaultStemsState();
  private abOriginalMix = false;
  private playbackRate = 1;
  private transposeSt = 0;
  private loopEnabled = false;
  private loopStartSec = 0;
  private loopEndSec = 0;
  private playing = false;
  private offsetSec = 0;
  private startedAtCtxSec = 0;
  private onEndedCb?: () => void;

  public setAudioBuffer(buffer: AudioBuffer | null, onEnded?: () => void): void {
    this.stop();
    this.buffer = buffer;
    this.offsetSec = 0;
    this.onEndedCb = onEnded;
  }

  public hasAudio(): boolean {
    return Boolean(this.buffer);
  }

  public getDuration(): number {
    return this.buffer?.duration || 0;
  }

  public isPlaying(): boolean {
    return this.playing;
  }

  public getCurrentTime(): number {
    if (!this.buffer) return 0;
    if (!this.playing || !this.ctx) return this.offsetSec;
    const elapsed = Math.max(0, this.ctx.currentTime - this.startedAtCtxSec) * this.getEffectiveRate();
    const pos = Math.min(this.buffer.duration, this.offsetSec + elapsed);
    if (this.loopEnabled && this.loopEndSec > this.loopStartSec + 0.25 && pos >= this.loopEndSec) {
      void this.play(this.loopStartSec);
      return this.loopStartSec;
    }
    return pos;
  }

  private getEffectiveRate(): number {
    // Keep speed & semitone transposition responsive (detune handles pitch when available; fallback compensates rate)
    return Math.max(0.4, Math.min(2.0, this.playbackRate));
  }

  public setAbOriginalMix(original: boolean): void {
    this.abOriginalMix = original;
    const now = this.ctx?.currentTime ?? 0;
    if (this.originalDryGain && this.stemsWetGain && this.ctx) {
      this.originalDryGain.gain.setTargetAtTime(original ? 1 : 0, now, 0.015);
      this.stemsWetGain.gain.setTargetAtTime(original ? 0 : 1, now, 0.015);
    }
  }

  public getAbOriginalMix(): boolean {
    return this.abOriginalMix;
  }

  public setPlaybackRate(rate: number): void {
    const clean = Math.max(0.5, Math.min(1.5, rate));
    if (this.playing) {
      this.offsetSec = this.getCurrentTime();
      this.startedAtCtxSec = this.ctx?.currentTime ?? 0;
    }
    this.playbackRate = clean;
    if (this.source) {
      this.source.playbackRate.value = clean;
    }
  }

  public setTransposeSemitones(st: number): void {
    this.transposeSt = Math.max(-12, Math.min(12, Math.round(st)));
    if (this.source && 'detune' in this.source && this.source.detune) {
      this.source.detune.value = this.transposeSt * 100;
    }
  }

  public setLoopRegion(enabled: boolean, startSec: number, endSec: number): void {
    this.loopEnabled = enabled;
    this.loopStartSec = Math.max(0, startSec);
    this.loopEndSec = Math.max(this.loopStartSec + 0.25, endSec);
  }

  public playMetronomeClick(isDownbeat = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = isDownbeat ? 1180 : 820;
      const now = ctx.currentTime;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(isDownbeat ? 0.22 : 0.12, now + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.075);
    } catch {}
  }

  public getMasterFrequencyData(): number[] {
    if (!this.playing || !this.masterAnalyser) return [];
    this.masterAnalyser.getByteFrequencyData(this.fftBuffer);
    const step = Math.max(1, Math.floor(this.fftBuffer.length / 24));
    const bars: number[] = [];
    for (let i = 0; i < 24; i++) {
      bars.push(Math.round((this.fftBuffer[Math.min(this.fftBuffer.length - 1, i * step)] / 255) * 100));
    }
    return bars;
  }

  public updateStems(next: StemsControlMap): void {
    this.controls = next;
    this.applyStemGains();
  }

  public getStemLevels(): Record<UndertoneStemId, number> {
    const out: Record<UndertoneStemId, number> = { vocals: 0, drums: 0, bass: 0, other: 0 };
    if (!this.playing) return out;
    const ids: UndertoneStemId[] = ['vocals', 'drums', 'bass', 'other'];
    for (const id of ids) {
      const analyser = this.stemAnalysers[id];
      if (!analyser) continue;
      analyser.getByteTimeDomainData(this.meterBuffer);
      let peak = 0;
      for (let i = 0; i < this.meterBuffer.length; i++) {
        const amp = Math.abs(this.meterBuffer[i] - 128) / 128;
        if (amp > peak) peak = amp;
      }
      out[id] = Math.min(100, Math.round(peak * 135));
    }
    return out;
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const AudioCtx =
      typeof window !== 'undefined'
        ? window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
        : null;
    if (!AudioCtx) return null;
    this.ctx = new AudioCtx();
    return this.ctx;
  }

  private applyStemGains(): void {
    const anySolo = (Object.values(this.controls) as StemControlState[]).some((c) => c.solo);
    const ids: UndertoneStemId[] = ['vocals', 'drums', 'bass', 'other'];
    const now = this.ctx?.currentTime ?? 0;
    for (const id of ids) {
      const node = this.stemGains[id];
      const panner = this.stemPanners[id];
      if (!this.ctx) continue;
      const st = this.controls[id];
      if (node) {
        const audible = !st.muted && (!anySolo || st.solo);
        const target = audible ? Math.max(0, Math.min(1.5, st.gain)) : 0;
        node.gain.setTargetAtTime(target, now, 0.015);
      }
      if (panner && typeof st.pan === 'number') {
        panner.pan.setTargetAtTime(Math.max(-1, Math.min(1, st.pan)), now, 0.015);
      }
    }
  }

  private disconnectSource(): void {
    if (this.source) {
      this.source.onended = null;
      try {
        this.source.stop();
      } catch {}
      try {
        this.source.disconnect();
      } catch {}
      this.source = null;
    }
  }

  public async play(fromSec?: number): Promise<boolean> {
    if (!this.buffer) return false;
    const ctx = this.ensureContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }

    const startOffset =
      typeof fromSec === 'number'
        ? Math.max(0, Math.min(this.buffer.duration - 0.05, fromSec))
        : this.offsetSec >= this.buffer.duration - 0.05
          ? 0
          : this.offsetSec;

    this.disconnectSource();

    const src = ctx.createBufferSource();
    src.buffer = this.buffer;
    src.playbackRate.value = this.playbackRate;
    if ('detune' in src && src.detune) {
      src.detune.value = this.transposeSt * 100;
    }

    const splitter = ctx.createChannelSplitter(2);
    src.connect(splitter);

    // Build Mid = 0.5*(L+R) and Side = 0.5*(L-R)
    const midSum = ctx.createGain();
    midSum.gain.value = 1;
    const lMid = ctx.createGain();
    lMid.gain.value = 0.5;
    const rMid = ctx.createGain();
    rMid.gain.value = 0.5;
    splitter.connect(lMid, 0);
    splitter.connect(rMid, this.buffer.numberOfChannels > 1 ? 1 : 0);
    lMid.connect(midSum);
    rMid.connect(midSum);

    const sideSum = ctx.createGain();
    sideSum.gain.value = 1;
    const lSide = ctx.createGain();
    lSide.gain.value = 0.7;
    const rSide = ctx.createGain();
    rSide.gain.value = -0.7;
    splitter.connect(lSide, 0);
    splitter.connect(rSide, this.buffer.numberOfChannels > 1 ? 1 : 0);
    lSide.connect(sideSum);
    rSide.connect(sideSum);

    const master = ctx.createGain();
    master.gain.value = 0.92;
    const mAnalyser = ctx.createAnalyser();
    mAnalyser.fftSize = 256;
    master.connect(mAnalyser);
    mAnalyser.connect(ctx.destination);
    this.masterGain = master;
    this.masterAnalyser = mAnalyser;

    // A/B dry vs stems routing
    const dryGain = ctx.createGain();
    dryGain.gain.value = this.abOriginalMix ? 1 : 0;
    const wetGain = ctx.createGain();
    wetGain.gain.value = this.abOriginalMix ? 0 : 1;
    src.connect(dryGain);
    dryGain.connect(master);
    wetGain.connect(master);
    this.originalDryGain = dryGain;
    this.stemsWetGain = wetGain;

    const makeBus = (id: UndertoneStemId) => {
      const g = ctx.createGain();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      const hasPan = typeof ctx.createStereoPanner === 'function';
      if (hasPan) {
        const panner = ctx.createStereoPanner();
        g.connect(panner);
        panner.connect(analyser);
        this.stemPanners[id] = panner;
      } else {
        g.connect(analyser);
      }
      analyser.connect(wetGain);
      this.stemGains[id] = g;
      this.stemAnalysers[id] = analyser;
      return g;
    };

    // 1. Vocals bus: center Mid focused in vocal formants 280 Hz - 4.6 kHz
    const vBus = makeBus('vocals');
    const vHp = ctx.createBiquadFilter();
    vHp.type = 'highpass';
    vHp.frequency.value = 280;
    const vLp = ctx.createBiquadFilter();
    vLp.type = 'lowpass';
    vLp.frequency.value = 4600;
    const vBoost = ctx.createBiquadFilter();
    vBoost.type = 'peaking';
    vBoost.frequency.value = 2200;
    vBoost.gain.value = 2.5;
    midSum.connect(vHp);
    vHp.connect(vLp);
    vLp.connect(vBoost);
    vBoost.connect(vBus);

    // 2. Bass bus: steep low-pass sub & bass fundamentals <= 210 Hz
    const bBus = makeBus('bass');
    const bLp1 = ctx.createBiquadFilter();
    bLp1.type = 'lowpass';
    bLp1.frequency.value = 210;
    const bLp2 = ctx.createBiquadFilter();
    bLp2.type = 'lowpass';
    bLp2.frequency.value = 210;
    midSum.connect(bLp1);
    bLp1.connect(bLp2);
    bLp2.connect(bBus);

    // 3. Drums bus: punch kick 78 Hz + snare/hat snap > 4.6 kHz
    const dBus = makeBus('drums');
    const dKick = ctx.createBiquadFilter();
    dKick.type = 'bandpass';
    dKick.frequency.value = 82;
    dKick.Q.value = 1.25;
    const dKickGain = ctx.createGain();
    dKickGain.gain.value = 1.25;
    const dSnap = ctx.createBiquadFilter();
    dSnap.type = 'highpass';
    dSnap.frequency.value = 4600;
    midSum.connect(dKick);
    dKick.connect(dKickGain);
    dKickGain.connect(dBus);
    midSum.connect(dSnap);
    dSnap.connect(dBus);

    // 4. Other (Instrumental): Stereo Side + warm mid harmonics
    const oBus = makeBus('other');
    const oBp = ctx.createBiquadFilter();
    oBp.type = 'bandpass';
    oBp.frequency.value = 1100;
    oBp.Q.value = 0.6;
    const oMidBlend = ctx.createGain();
    oMidBlend.gain.value = 0.38;
    sideSum.connect(oBus);
    midSum.connect(oBp);
    oBp.connect(oMidBlend);
    oMidBlend.connect(oBus);

    this.source = src;
    this.offsetSec = startOffset;
    this.startedAtCtxSec = ctx.currentTime;
    this.playing = true;
    this.applyStemGains();

    const capturedSrc = src;
    src.onended = () => {
      if (this.source !== capturedSrc) return;
      this.playing = false;
      this.offsetSec = 0;
      this.onEndedCb?.();
    };

    src.start(0, startOffset);
    return true;
  }

  public pause(): void {
    if (!this.playing) return;
    this.offsetSec = this.getCurrentTime();
    this.playing = false;
    this.disconnectSource();
  }

  public seek(sec: number): void {
    if (!this.buffer) return;
    const clamped = Math.max(0, Math.min(this.buffer.duration - 0.05, sec));
    if (this.playing) {
      void this.play(clamped);
    } else {
      this.offsetSec = clamped;
    }
  }

  public stop(): void {
    this.playing = false;
    this.offsetSec = 0;
    this.disconnectSource();
    if (this.masterGain) {
      try {
        this.masterGain.disconnect();
      } catch {}
      this.masterGain = null;
    }
    this.stemGains = {};
    this.stemPanners = {};
    this.stemAnalysers = {};
    this.masterAnalyser = null;
    this.originalDryGain = null;
    this.stemsWetGain = null;
  }

  public dispose(): void {
    this.stop();
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.buffer = null;
  }
}
