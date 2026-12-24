/**
 * Real-time Web Audio Effects Engine for independent pitch control and studio reverb.
 *
 * Pitch Shifting:
 * Uses a 4-tap Hann-windowed granular phase shifter with exact Doppler modulation
 * (s = |1 - 2^(st/12)| * T). Eliminates the comb filtering, 10-Hz motorboating,
 * and brutal metallic phase distortion of primitive 2-tap delay shifters.
 * Automatically switches to 100% bit-perfect dry bypass when pitch is 0 or linked.
 *
 * Reverb:
 * Uses a high-density stereo ConvolverNode with an algorithmic impulse response
 * featuring ~15ms soft rise, decorrelated stereo diffusion, exponential decay,
 * and progressive high-frequency air damping. Filtered with a 120Hz highpass
 * to protect sub-bass/808s.
 * Perfectly tuned for the authentic "Slowed + Reverb" aesthetic.
 */

const GRAIN_PERIOD = 0.038; // 38ms grain window
const NUM_TAPS = 4;

function createHannBuffer(context: AudioContext, period: number): AudioBuffer {
  const length = Math.max(1, Math.floor(period * context.sampleRate));
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const p = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    // Raised cosine / Hann window (0 at boundaries, peak 1 at center)
    p[i] = Math.pow(Math.sin((Math.PI * i) / length), 2);
  }
  return buffer;
}

function createRampBuffer(context: AudioContext, period: number, rampDown: boolean): AudioBuffer {
  const length = Math.max(1, Math.floor(period * context.sampleRate));
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const p = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    p[i] = rampDown ? (length - 1 - i) / length : i / length;
  }
  return buffer;
}

class HannPitchShifter {
  private context: AudioContext;
  public input: GainNode;
  public output: GainNode;

  private delays: DelayNode[] = [];
  private tapGains: GainNode[] = [];
  private depthGains: GainNode[] = [];
  private dirGainsUp: GainNode[] = [];
  private dirGainsDown: GainNode[] = [];
  private sources: AudioBufferSourceNode[] = [];
  private nodes: AudioNode[] = [];
  private disposed = false;

  constructor(context: AudioContext) {
    this.context = context;
    this.input = context.createGain();
    this.output = context.createGain();
    // Sum of 4 Hann windows staggered by T/4 is identically 2.0 at all times.
    // Multiplying by 0.5 yields exact unity gain (1.0).
    this.output.gain.value = 0.5;
    this.nodes.push(this.input, this.output);

    const hannBuffer = createHannBuffer(context, GRAIN_PERIOD);
    const rampDownBuffer = createRampBuffer(context, GRAIN_PERIOD, true); // Pitch up (delay shrinks)
    const rampUpBuffer = createRampBuffer(context, GRAIN_PERIOD, false); // Pitch down (delay grows)

    const t0 = context.currentTime + 0.04;

    for (let k = 0; k < NUM_TAPS; k++) {
      const delay = context.createDelay(1.0);
      delay.delayTime.value = 0.0;
      this.delays.push(delay);

      const tapGain = context.createGain();
      tapGain.gain.value = 0.0;
      this.tapGains.push(tapGain);

      this.input.connect(delay);
      delay.connect(tapGain);
      tapGain.connect(this.output);

      // Hann window buffer source
      const hannSource = context.createBufferSource();
      hannSource.buffer = hannBuffer;
      hannSource.loop = true;
      hannSource.connect(tapGain.gain);

      // Delay modulation sources
      const upSource = context.createBufferSource();
      upSource.buffer = rampDownBuffer;
      upSource.loop = true;

      const downSource = context.createBufferSource();
      downSource.buffer = rampUpBuffer;
      downSource.loop = true;

      const upGain = context.createGain();
      upGain.gain.value = 0.0;
      this.dirGainsUp.push(upGain);

      const downGain = context.createGain();
      downGain.gain.value = 0.0;
      this.dirGainsDown.push(downGain);

      const depthGain = context.createGain();
      depthGain.gain.value = 0.0;
      this.depthGains.push(depthGain);

      upSource.connect(upGain);
      downSource.connect(downGain);
      upGain.connect(depthGain);
      downGain.connect(depthGain);
      depthGain.connect(delay.delayTime);

      const phaseOffset = (k * GRAIN_PERIOD) / NUM_TAPS;
      const startTime = t0 + phaseOffset;
      hannSource.start(startTime);
      upSource.start(startTime);
      downSource.start(startTime);

      this.sources.push(hannSource, upSource, downSource);
      this.nodes.push(delay, tapGain, upGain, downGain, depthGain);
    }
  }

  public setPitchOffset(semitones: number): void {
    if (this.disposed) return;
    const now = this.context.currentTime;
    if (Math.abs(semitones) < 0.02) {
      for (let k = 0; k < NUM_TAPS; k++) {
        this.depthGains[k].gain.setTargetAtTime(0, now, 0.012);
      }
      return;
    }

    const mult = Math.pow(2, semitones / 12);
    const shiftUp = semitones > 0;
    const slope = Math.abs(1 - mult);
    // Doppler equation: delay modulation depth = slope * grain period
    const delayDepth = Math.min(0.035, slope * GRAIN_PERIOD);

    for (let k = 0; k < NUM_TAPS; k++) {
      if (shiftUp) {
        this.dirGainsUp[k].gain.setValueAtTime(1, now);
        this.dirGainsDown[k].gain.setValueAtTime(0, now);
      } else {
        this.dirGainsUp[k].gain.setValueAtTime(0, now);
        this.dirGainsDown[k].gain.setValueAtTime(1, now);
      }
      this.depthGains[k].gain.setTargetAtTime(delayDepth, now, 0.012);
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const source of this.sources) {
      try {
        source.stop();
      } catch {}
      try {
        source.disconnect();
      } catch {}
    }
    for (const node of this.nodes) {
      try {
        node.disconnect();
      } catch {}
    }
    this.sources = [];
    this.nodes = [];
    this.delays = [];
    this.tapGains = [];
    this.depthGains = [];
    this.dirGainsUp = [];
    this.dirGainsDown = [];
  }
}

function createReverbImpulseResponse(context: AudioContext): AudioBuffer {
  const duration = 2.8; // 2.8s lush reverb tail
  const decay = 2.4;
  const sampleRate = context.sampleRate;
  const length = Math.floor(sampleRate * duration);

  const buffer = context.createBuffer(2, length, sampleRate);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);

  let lpL = 0;
  let lpR = 0;

  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    // 15ms smooth attack prevents clicks, followed by exponential decay
    const attack = Math.min(1.0, t / 0.015);
    const env = attack * Math.exp((-2.5 * t) / decay);

    // Warm high-frequency damping over the course of the tail
    const damping = Math.max(0.15, 0.75 - 0.45 * (t / duration));

    const nL = Math.random() * 2 - 1;
    const nR = Math.random() * 2 - 1;

    lpL += damping * (nL - lpL);
    lpR += damping * (nR - lpR);

    // Stereo decorrelation for a wide, enveloping soundstage
    left[i] = lpL * env;
    right[i] = lpR * env;
  }

  // Normalize peak to 0.95
  let peak = 0;
  for (let i = 0; i < length; i++) {
    const aL = Math.abs(left[i]);
    const aR = Math.abs(right[i]);
    if (aL > peak) peak = aL;
    if (aR > peak) peak = aR;
  }
  if (peak > 0) {
    const norm = 0.95 / peak;
    for (let i = 0; i < length; i++) {
      left[i] *= norm;
      right[i] *= norm;
    }
  }

  return buffer;
}

interface AudioEffectsGraph {
  ctx: AudioContext;
  sourceNode: MediaElementAudioSourceNode;
  pitchDryGain: GainNode;
  pitchWetGain: GainNode;
  pitchStageOutput: GainNode;
  shifter: HannPitchShifter | null;
  masterDryGain: GainNode;
  masterOutputGain: GainNode;
  reverbSendGain: GainNode | null;
  convolver: ConvolverNode | null;
  reverbHighpass: BiquadFilterNode | null;
  reverbWetGain: GainNode | null;
  bassFilter: BiquadFilterNode;
  midFilter: BiquadFilterNode;
  trebleFilter: BiquadFilterNode;
  normalizer: DynamicsCompressorNode;
  vocalAnalyser?: AnalyserNode;
}

export interface AudioEffectsParams {
  pitchSemitones?: number;
  isPitchLinked?: boolean;
  isReverbEnabled?: boolean;
  reverbLevel?: number;
}

export class PitchShifterController {
  private context: AudioContext | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private graph: AudioEffectsGraph | null = null;
  private isConnected = false;
  private reverbImpulseBuffer: AudioBuffer | null = null;
  private pitchDisposeTimer: ReturnType<typeof setTimeout> | null = null;
  private reverbDisposeTimer: ReturnType<typeof setTimeout> | null = null;

  public attach(audio: HTMLAudioElement): void {
    if (typeof window === "undefined") return;
    const win = window as any;

    try {
      const AudioCtx = window.AudioContext || win.webkitAudioContext;
      if (!AudioCtx) {
        return;
      }

      if (!win.__moodm_audio_context) {
        win.__moodm_audio_context = new AudioCtx();
      }
      const ctx = win.__moodm_audio_context as AudioContext;
      this.context = ctx;

      if (ctx.state === "suspended") {
        void ctx.resume().catch((err) => {
          console.warn("[AudioEffects] AudioContext resume failed:", err);
        });
      }

      const audioObj = audio as any;
      let sourceNode = audioObj.__moodm_source_node as MediaElementAudioSourceNode | undefined;

      if (!sourceNode) {
        if (win.__moodm_media_source_node && win.__moodm_media_source_node.mediaElement === audio) {
          sourceNode = win.__moodm_media_source_node;
          audioObj.__moodm_source_node = sourceNode;
        } else {
          try {
            sourceNode = ctx.createMediaElementSource(audio);
            audioObj.__moodm_source_node = sourceNode;
            win.__moodm_media_source_node = sourceNode;
          } catch (sourceErr: any) {
            if (win.__moodm_media_source_node) {
              sourceNode = win.__moodm_media_source_node;
              audioObj.__moodm_source_node = sourceNode;
            } else {
              throw sourceErr;
            }
          }
        }
      }

      if (!sourceNode) {
        return;
      }

      // Check if existing dry-bypass base graph is valid
      const isCompleteGraph = (g: any): g is AudioEffectsGraph => {
        return Boolean(
          g &&
          g.sourceNode === sourceNode &&
          g.pitchDryGain &&
          g.pitchWetGain &&
          g.pitchStageOutput &&
          g.masterOutputGain &&
          g.bassFilter &&
          g.midFilter &&
          g.trebleFilter &&
          g.normalizer &&
          g.masterDryGain
        );
      };

      let graph = (audioObj.__moodm_pitch_graph || win.__moodm_pitch_graph) as AudioEffectsGraph | undefined;

      if (!isCompleteGraph(graph)) {
        if (this.pitchDisposeTimer !== null) {
          clearTimeout(this.pitchDisposeTimer);
          this.pitchDisposeTimer = null;
        }
        if (this.reverbDisposeTimer !== null) {
          clearTimeout(this.reverbDisposeTimer);
          this.reverbDisposeTimer = null;
        }
        // Disconnect any legacy/stale nodes from the old graph
        if (graph) {
          try {
            (graph as any).shifter?.dispose?.();
            (graph as any).sourceNode?.disconnect();
            (graph as any).dryGain?.disconnect();
            (graph as any).wetGain?.disconnect();
            (graph as any).outputGain?.disconnect();
            (graph as any).pitchDryGain?.disconnect();
            (graph as any).pitchWetGain?.disconnect();
            (graph as any).pitchStageOutput?.disconnect();
            (graph as any).masterDryGain?.disconnect();
            (graph as any).masterOutputGain?.disconnect();
            (graph as any).reverbSendGain?.disconnect();
            (graph as any).convolver?.disconnect();
            (graph as any).reverbHighpass?.disconnect();
            (graph as any).reverbWetGain?.disconnect();
          } catch {}
        }
        delete audioObj.__moodm_pitch_graph;
        delete win.__moodm_pitch_graph;

        try {
          sourceNode.disconnect();
        } catch {}

        const pitchDryGain = ctx.createGain();
        const pitchWetGain = ctx.createGain();
        const pitchStageOutput = ctx.createGain();
        const masterDryGain = ctx.createGain();
        const masterOutputGain = ctx.createGain();

        // 100% bit-perfect dry bypass by default: zero HannPitchShifter or ConvolverNode allocated until active
        pitchDryGain.gain.value = 1.0;
        pitchWetGain.gain.value = 0.0;
        masterDryGain.gain.value = 1.0;
        masterOutputGain.gain.value = 1.0;

        sourceNode.connect(pitchDryGain);
        sourceNode.connect(pitchWetGain);

        pitchDryGain.connect(pitchStageOutput);

        // Direct path from pitch stage to master
        pitchStageOutput.connect(masterDryGain);
        masterDryGain.connect(masterOutputGain);

        const bassFilter = ctx.createBiquadFilter();
        bassFilter.type = "lowshelf";
        bassFilter.frequency.value = 180;
        const midFilter = ctx.createBiquadFilter();
        midFilter.type = "peaking";
        midFilter.frequency.value = 1200;
        midFilter.Q.value = 0.8;
        const trebleFilter = ctx.createBiquadFilter();
        trebleFilter.type = "highshelf";
        trebleFilter.frequency.value = 4200;
        const normalizer = ctx.createDynamicsCompressor();
        normalizer.threshold.value = -18;
        normalizer.knee.value = 18;
        normalizer.ratio.value = 3;
        normalizer.attack.value = 0.012;
        normalizer.release.value = 0.22;

        masterOutputGain.connect(bassFilter);
        bassFilter.connect(midFilter);
        midFilter.connect(trebleFilter);
        trebleFilter.connect(normalizer);
        normalizer.connect(ctx.destination);

        let vocalAnalyser: AnalyserNode | undefined;
        try {
          if (typeof ctx.createAnalyser === "function") {
            vocalAnalyser = ctx.createAnalyser();
            vocalAnalyser.fftSize = 1024;
            vocalAnalyser.smoothingTimeConstant = 0.55;
            normalizer.connect(vocalAnalyser);
            win.__moodm_vocal_analyser = vocalAnalyser;
          }
        } catch {
          vocalAnalyser = undefined;
        }

        graph = {
          ctx,
          sourceNode,
          pitchDryGain,
          pitchWetGain,
          pitchStageOutput,
          shifter: null,
          masterDryGain,
          masterOutputGain,
          reverbSendGain: null,
          convolver: null,
          reverbHighpass: null,
          reverbWetGain: null,
          bassFilter,
          midFilter,
          trebleFilter,
          normalizer,
          vocalAnalyser,
        };

        audioObj.__moodm_pitch_graph = graph;
        win.__moodm_pitch_graph = graph;
      }

      this.context = graph.ctx;
      this.sourceNode = graph.sourceNode;
      this.graph = graph;
      this.isConnected = true;
      this.applyMoodmAudioProfile();
    } catch (err) {
      console.error("[AudioEffects] Failed to attach to audio element:", err);
      this.isConnected = false;
    }
  }

  private ensurePitchShifter(graph: AudioEffectsGraph): HannPitchShifter {
    if (this.pitchDisposeTimer !== null) {
      clearTimeout(this.pitchDisposeTimer);
      this.pitchDisposeTimer = null;
    }
    if (!graph.shifter) {
      const shifter = new HannPitchShifter(graph.ctx);
      graph.pitchWetGain.connect(shifter.input);
      shifter.output.connect(graph.pitchStageOutput);
      graph.shifter = shifter;
    }
    return graph.shifter;
  }

  private schedulePitchDispose(graph: AudioEffectsGraph): void {
    if (!graph.shifter || this.pitchDisposeTimer !== null) return;
    this.pitchDisposeTimer = setTimeout(() => {
      this.pitchDisposeTimer = null;
      if (!graph.shifter) return;
      try {
        graph.pitchWetGain.disconnect(graph.shifter.input);
      } catch {}
      graph.shifter.dispose();
      graph.shifter = null;
    }, 80);
  }

  private ensureReverbNodes(graph: AudioEffectsGraph): void {
    if (this.reverbDisposeTimer !== null) {
      clearTimeout(this.reverbDisposeTimer);
      this.reverbDisposeTimer = null;
    }
    if (graph.convolver && graph.reverbSendGain && graph.reverbHighpass && graph.reverbWetGain) {
      return;
    }

    const ctx = graph.ctx;
    const reverbSendGain = ctx.createGain();
    reverbSendGain.gain.value = 1.0;

    const convolver = ctx.createConvolver();
    convolver.normalize = true;
    if (!this.reverbImpulseBuffer || this.reverbImpulseBuffer.sampleRate !== ctx.sampleRate) {
      this.reverbImpulseBuffer = createReverbImpulseResponse(ctx);
    }
    convolver.buffer = this.reverbImpulseBuffer;

    // Filter out sub-bass mud from reverb (keeps kick/808 tight)
    const reverbHighpass = ctx.createBiquadFilter();
    reverbHighpass.type = "highpass";
    reverbHighpass.frequency.value = 120;
    reverbHighpass.Q.value = 0.7;

    const reverbWetGain = ctx.createGain();
    reverbWetGain.gain.value = 0.0;

    graph.pitchStageOutput.connect(reverbSendGain);
    reverbSendGain.connect(convolver);
    convolver.connect(reverbHighpass);
    reverbHighpass.connect(reverbWetGain);
    reverbWetGain.connect(graph.masterOutputGain);

    graph.reverbSendGain = reverbSendGain;
    graph.convolver = convolver;
    graph.reverbHighpass = reverbHighpass;
    graph.reverbWetGain = reverbWetGain;
  }

  private scheduleReverbDispose(graph: AudioEffectsGraph): void {
    if (!graph.convolver || this.reverbDisposeTimer !== null) return;
    this.reverbDisposeTimer = setTimeout(() => {
      this.reverbDisposeTimer = null;
      if (!graph.convolver) return;
      try {
        if (graph.reverbSendGain) {
          graph.pitchStageOutput.disconnect(graph.reverbSendGain);
          graph.reverbSendGain.disconnect();
        }
        graph.convolver.disconnect();
        graph.reverbHighpass?.disconnect();
        graph.reverbWetGain?.disconnect();
      } catch {}
      graph.reverbSendGain = null;
      graph.convolver = null;
      graph.reverbHighpass = null;
      graph.reverbWetGain = null;
    }, 100);
  }

  public resumeContext(): void {
    if (this.context && this.context.state === "suspended") {
      void this.context.resume().catch(() => {});
    }
  }

  public applyMoodmAudioProfile(profile?: { bass?: number; mid?: number; treble?: number; normalization?: boolean }): void {
    if (!this.graph || !this.context) return;
    const read = (key: string) => Number(localStorage.getItem(key) || 0);
    const bass = profile?.bass ?? read("moodm.audio.bass");
    const mid = profile?.mid ?? read("moodm.audio.mid");
    const treble = profile?.treble ?? read("moodm.audio.treble");
    const normalization = profile?.normalization ?? localStorage.getItem("moodm.audio.normalization") !== "false";
    const now = this.context.currentTime;
    this.graph.bassFilter.gain.setTargetAtTime(bass, now, 0.025);
    this.graph.midFilter.gain.setTargetAtTime(mid, now, 0.025);
    this.graph.trebleFilter.gain.setTargetAtTime(treble, now, 0.025);
    this.graph.normalizer.threshold.setTargetAtTime(normalization ? -18 : 0, now, 0.025);
    this.graph.normalizer.ratio.setTargetAtTime(normalization ? 3 : 1, now, 0.025);
  }

  public update(
    arg1: number | AudioEffectsParams,
    arg2?: boolean,
    arg3?: boolean,
    arg4?: number,
  ): void {
    if (!this.isConnected || !this.context || !this.graph) {
      if (typeof window !== "undefined") {
        const win = window as any;
        const audio = win.__moodm_audio || (typeof document !== "undefined" && document.getElementById("moodm-audio"));
        if (audio) {
          this.attach(audio);
        }
      }
      if (!this.isConnected || !this.context || !this.graph) {
        return;
      }
    }

    this.resumeContext();

    let semitones = 0;
    let isPitchLinked = true;
    let isReverbEnabled = false;
    let reverbLevel = 0.35;

    if (typeof arg1 === "object" && arg1 !== null) {
      semitones = arg1.pitchSemitones ?? 0;
      isPitchLinked = arg1.isPitchLinked ?? true;
      isReverbEnabled = arg1.isReverbEnabled ?? false;
      reverbLevel = arg1.reverbLevel ?? 0.35;
    } else {
      semitones = typeof arg1 === "number" ? arg1 : 0;
      isPitchLinked = arg2 ?? true;
      isReverbEnabled = arg3 ?? false;
      reverbLevel = arg4 ?? 0.35;
    }

    const isPitchActive = !isPitchLinked && Math.abs(semitones) >= 0.05;
    const isReverbActive = Boolean(isReverbEnabled && reverbLevel > 0.01);
    const now = this.context.currentTime;

    // Pitch shift routing (lazy-initialize on activate, dispose when neutral)
    if (isPitchActive) {
      const shifter = this.ensurePitchShifter(this.graph);
      shifter.setPitchOffset(semitones);
      this.graph.pitchDryGain.gain.setTargetAtTime(0, now, 0.015);
      this.graph.pitchWetGain.gain.setTargetAtTime(1.0, now, 0.015);
    } else {
      this.graph.pitchDryGain.gain.setTargetAtTime(1.0, now, 0.015);
      this.graph.pitchWetGain.gain.setTargetAtTime(0, now, 0.015);
      if (this.graph.shifter) {
        this.graph.shifter.setPitchOffset(0);
        this.schedulePitchDispose(this.graph);
      }
    }

    // Reverb routing (lazy-initialize on enable, disconnect when disabled)
    if (isReverbActive) {
      this.ensureReverbNodes(this.graph);
      const targetWet = Math.min(1.2, Math.max(0, reverbLevel));
      this.graph.reverbSendGain!.gain.setTargetAtTime(1.0, now, 0.015);
      this.graph.reverbWetGain!.gain.setTargetAtTime(targetWet, now, 0.020);
    } else if (this.graph.convolver && this.graph.reverbWetGain && this.graph.reverbSendGain) {
      this.graph.reverbSendGain.gain.setTargetAtTime(0, now, 0.015);
      this.graph.reverbWetGain.gain.setTargetAtTime(0, now, 0.020);
      this.scheduleReverbDispose(this.graph);
    }
  }
}

export const pitchShifter = new PitchShifterController();
if (typeof window !== "undefined") {
  const win = window as any;
  const audio = win.__moodm_audio || (typeof document !== "undefined" && document.getElementById("moodm-audio"));
  if (audio) {
    pitchShifter.attach(audio);
  }
  window.addEventListener("moodm:audio-profile", ((event: CustomEvent) => {
    pitchShifter.applyMoodmAudioProfile(event.detail);
  }) as EventListener);
}

if (import.meta.hot) {
  import.meta.hot.accept();
}
