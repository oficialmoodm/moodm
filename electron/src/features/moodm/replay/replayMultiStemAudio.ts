import { getItunesStoreCountry } from '@/shared/utils/localeRegion';

export type StemName = 'pad' | 'bass' | 'pulse' | 'keys' | 'sparkle';

export interface StemMix {
  pad: number;
  bass: number;
  pulse: number;
  keys: number;
  sparkle: number;
}

export interface MultiStemAudioState {
  enabled: boolean;
  muted: boolean;
  activeStems: StemName[];
  previewActive: boolean;
  nowPlayingTitle: string;
  nowPlayingArtist: string;
  energy: number; // 0..1 rhythmic pulse for canvas/UI reactivity
}

export const CHAPTER_STEM_MIXES: Record<string, StemMix> = {
  intro:      { pad: 0.9, bass: 0.25, pulse: 0.0, keys: 0.3, sparkle: 0.45 },
  dayone:     { pad: 0.8, bass: 0.45, pulse: 0.2, keys: 0.65, sparkle: 0.35 },
  basics:     { pad: 0.75, bass: 0.65, pulse: 0.55, keys: 0.6, sparkle: 0.4 },
  top5:       { pad: 0.65, bass: 0.8, pulse: 0.85, keys: 0.7, sparkle: 0.6 },
  genres:     { pad: 0.75, bass: 0.7, pulse: 0.65, keys: 0.85, sparkle: 0.5 },
  question:   { pad: 0.85, bass: 0.4, pulse: 0.25, keys: 0.9, sparkle: 0.3 },
  reveal:     { pad: 0.8, bass: 0.85, pulse: 0.8, keys: 0.75, sparkle: 0.85 },
  rhythm:     { pad: 0.7, bass: 0.8, pulse: 0.95, keys: 0.65, sparkle: 0.55 },
  archetype:  { pad: 0.9, bass: 0.6, pulse: 0.45, keys: 0.8, sparkle: 0.95 },
  share:      { pad: 0.85, bass: 0.55, pulse: 0.5, keys: 0.8, sparkle: 0.8 },
  stats:      { pad: 0.75, bass: 0.35, pulse: 0.2, keys: 0.5, sparkle: 0.35 },
};

const previewCache = new Map<string, string | null>();

async function lookupItunesPreview(title: string, artist: string): Promise<string | null> {
  const key = `${title.trim().toLowerCase()}::${artist.trim().toLowerCase()}`;
  if (previewCache.has(key)) return previewCache.get(key) ?? null;

  try {
    const country = getItunesStoreCountry();
    const term = encodeURIComponent(`${title} ${artist}`.trim());
    const url = `https://itunes.apple.com/search?term=${term}&media=music&entity=song&limit=4&country=${country}`;
    const ac = new AbortController();
    const timer = window.setTimeout(() => ac.abort(), 3200);
    const res = await fetch(url, { signal: ac.signal });
    window.clearTimeout(timer);
    if (!res.ok) {
      previewCache.set(key, null);
      return null;
    }
    const json = (await res.json()) as {
      results?: Array<{ previewUrl?: string; trackName?: string }>;
    };
    const items = json.results ?? [];
    const hit =
      items.find(
        (r) => r.previewUrl && r.trackName?.toLowerCase().includes(title.toLowerCase().slice(0, 10)),
      ) ?? items.find((r) => Boolean(r.previewUrl));
    const found = hit?.previewUrl ?? null;
    previewCache.set(key, found);
    return found;
  } catch {
    previewCache.set(key, null);
    return null;
  }
}

/**
 * Hydra-inspired Adaptive 5-Stem Web Audio Engine + iTunes Preview Ducking:
 * - Synchronized 84 BPM 4-bar harmonic loop split across 5 gain buses
 *   (pad, bass, pulse, keys, sparkle) that morph smoothly on every scene.
 * - Tuned musical SFX (swell, slider pitch tick, burst confetti chord, rim click).
 * - Automatic ducking & crossfade into real AAC song previews on Top #1 scenes.
 */
export class ReplayMultiStemAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private stemBusGain: GainNode | null = null;
  private stemGains: Record<StemName, GainNode | null> = {
    pad: null,
    bass: null,
    pulse: null,
    keys: null,
    sparkle: null,
  };
  private targetMix: StemMix = CHAPTER_STEM_MIXES.intro;
  private stepTimer: number | null = null;
  private energyRaf = 0;
  private stepIdx = 0;
  private beatPhase = 0;

  private previewAudio: HTMLAudioElement | null = null;
  private previewFadeTimer: number | null = null;
  private currentPreviewKey = '';

  private listeners = new Set<(s: MultiStemAudioState) => void>();
  private state: MultiStemAudioState = {
    enabled: false,
    muted: false,
    activeStems: ['pad', 'keys'],
    previewActive: false,
    nowPlayingTitle: '',
    nowPlayingArtist: '',
    energy: 0.14,
  };

  subscribe(fn: (s: MultiStemAudioState) => void): () => void {
    this.listeners.add(fn);
    fn(this.state);
    return () => this.listeners.delete(fn);
  }

  private emit(patch: Partial<MultiStemAudioState>) {
    this.state = { ...this.state, ...patch };
    for (const fn of this.listeners) fn(this.state);
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      const ctx = new Ctor();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.state.muted ? 0 : 0.48;
      master.connect(ctx.destination);
      this.masterGain = master;

      const stemBus = ctx.createGain();
      stemBus.gain.value = 1;
      stemBus.connect(master);
      this.stemBusGain = stemBus;

      (['pad', 'bass', 'pulse', 'keys', 'sparkle'] as StemName[]).forEach((name) => {
        const g = ctx.createGain();
        g.gain.value = this.targetMix[name];
        g.connect(stemBus);
        this.stemGains[name] = g;
      });
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  start(chapterKey = 'intro') {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.emit({ enabled: true });
    this.setChapterMix(chapterKey);
    this.startLoop();
    this.startEnergyLoop();
  }

  setChapterMix(chapterKey: string) {
    const mix = CHAPTER_STEM_MIXES[chapterKey] ?? CHAPTER_STEM_MIXES.intro;
    this.targetMix = mix;
    const activeStems = (Object.keys(mix) as StemName[]).filter((k) => mix[k] >= 0.35);
    this.emit({ activeStems });

    if (this.ctx) {
      const now = this.ctx.currentTime;
      (Object.keys(mix) as StemName[]).forEach((name) => {
        const g = this.stemGains[name];
        if (g) g.gain.setTargetAtTime(mix[name], now, 0.35);
      });
    }
  }

  private startLoop() {
    if (this.stepTimer !== null) return;
    // 84 BPM -> eighth note step = 357ms
    const STEP_MS = 357;
    // Fmaj7 -> Em7 -> Dm9 -> Cmaj9
    const chords = [
      { bass: 87.31, notes: [174.61, 220.0, 261.63, 329.63], sparkle: [523.25, 659.25, 880.0] },
      { bass: 82.41, notes: [164.81, 196.0, 246.94, 293.66], sparkle: [493.88, 587.33, 783.99] },
      { bass: 73.42, notes: [146.83, 174.61, 220.0, 261.63], sparkle: [440.0, 523.25, 659.25] },
      { bass: 65.41, notes: [130.81, 164.81, 196.0, 246.94], sparkle: [392.0, 493.88, 659.25] },
    ];

    const fireStep = () => {
      if (!this.ctx || !this.state.enabled) return;
      const now = this.ctx.currentTime;
      const bar = Math.floor(this.stepIdx / 8) % chords.length;
      const beatInBar = this.stepIdx % 8; // 8 eighth-notes per bar
      const chord = chords[bar];
      this.stepIdx += 1;

      // Stem 1: Lush atmospheric PAD on bar downbeat
      if (beatInBar === 0 && this.stemGains.pad) {
        chord.notes.forEach((freq, i) => {
          const osc = this.ctx!.createOscillator();
          const filter = this.ctx!.createBiquadFilter();
          const g = this.ctx!.createGain();
          osc.type = i % 2 === 0 ? 'triangle' : 'sine';
          osc.frequency.setValueAtTime(freq, now);
          osc.detune.setValueAtTime((i - 1.5) * 4, now);
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(1050, now);
          filter.frequency.exponentialRampToValueAtTime(520, now + 2.8);
          g.gain.setValueAtTime(0.0001, now);
          g.gain.linearRampToValueAtTime(0.055, now + 0.5);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 2.95);
          osc.connect(filter).connect(g).connect(this.stemGains.pad!);
          osc.start(now);
          osc.stop(now + 3.0);
        });
      }

      // Stem 2: Warm analog BASS on beats 0 and 5
      if ((beatInBar === 0 || beatInBar === 5) && this.stemGains.bass) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(chord.bass, now);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.18, now + 0.04);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.9);
        osc.connect(g).connect(this.stemGains.bass);
        osc.start(now);
        osc.stop(now + 0.95);
      }

      // Stem 3: PULSE (soft kick on 0 & 4, crisp rim on 2 & 6)
      if (this.stemGains.pulse) {
        if (beatInBar === 0 || beatInBar === 4) {
          const kick = this.ctx.createOscillator();
          const kg = this.ctx.createGain();
          kick.type = 'sine';
          kick.frequency.setValueAtTime(125, now);
          kick.frequency.exponentialRampToValueAtTime(42, now + 0.14);
          kg.gain.setValueAtTime(0.2, now);
          kg.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
          kick.connect(kg).connect(this.stemGains.pulse);
          kick.start(now);
          kick.stop(now + 0.19);
        } else if (beatInBar === 2 || beatInBar === 6) {
          const rim = this.ctx.createOscillator();
          const rg = this.ctx.createGain();
          rim.type = 'triangle';
          rim.frequency.setValueAtTime(920, now);
          rim.frequency.exponentialRampToValueAtTime(340, now + 0.03);
          rg.gain.setValueAtTime(0.055, now);
          rg.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);
          rim.connect(rg).connect(this.stemGains.pulse);
          rim.start(now);
          rim.stop(now + 0.045);
        }
      }

      // Stem 4: Electric KEYS chord stabs on beats 1 and 6
      if ((beatInBar === 1 || beatInBar === 6) && this.stemGains.keys) {
        const note = chord.notes[(beatInBar + bar) % chord.notes.length] * 2;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(note, now);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.06, now + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.65);
        osc.connect(g).connect(this.stemGains.keys);
        osc.start(now);
        osc.stop(now + 0.7);
      }

      // Stem 5: SPARKLE crystalline arpeggio on beats 3 and 7
      if ((beatInBar === 3 || beatInBar === 7) && this.stemGains.sparkle) {
        const sp = chord.sparkle[(this.stepIdx + beatInBar) % chord.sparkle.length];
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(sp, now);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.045, now + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.85);
        osc.connect(g).connect(this.stemGains.sparkle);
        osc.start(now);
        osc.stop(now + 0.9);
      }
    };

    fireStep();
    this.stepTimer = window.setInterval(fireStep, STEP_MS);
  }

  private startEnergyLoop() {
    cancelAnimationFrame(this.energyRaf);
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!this.state.enabled) return;
      this.beatPhase += dt * (84 / 60) * Math.PI * 2;
      const kick = Math.pow(0.5 + 0.5 * Math.cos(this.beatPhase), 4);
      const lift = (this.targetMix.pulse + this.targetMix.sparkle) * 0.22;
      const nextEnergy = this.state.muted ? 0.1 : Math.min(1, kick * 0.58 + lift + 0.14);
      this.state = { ...this.state, energy: nextEnergy };
      if (Math.floor(now / 45) !== Math.floor((now - dt * 1000) / 45)) {
        for (const fn of this.listeners) fn(this.state);
      }
      this.energyRaf = requestAnimationFrame(tick);
    };
    this.energyRaf = requestAnimationFrame(tick);
  }

  /** Crossfade real track preview while softly ducking the adaptive stems */
  async playTrackPreview(title: string, artist: string): Promise<void> {
    if (!this.state.enabled || !title) return;
    const key = `${title}::${artist}`;
    if (this.currentPreviewKey === key && this.previewAudio && !this.previewAudio.paused) return;
    this.currentPreviewKey = key;

    const url = await lookupItunesPreview(title, artist);
    if (!this.state.enabled || this.currentPreviewKey !== key) return;
    if (!url || typeof Audio === 'undefined') {
      this.stopPreview();
      return;
    }

    this.stopPreview(true);
    const audio = new Audio(url);
    audio.crossOrigin = 'anonymous';
    audio.loop = true;
    audio.volume = 0;
    this.previewAudio = audio;

    audio
      .play()
      .then(() => {
        if (this.stemBusGain && this.ctx) {
          this.stemBusGain.gain.setTargetAtTime(0.18, this.ctx.currentTime, 0.28);
        }
        this.emit({
          previewActive: true,
          nowPlayingTitle: title,
          nowPlayingArtist: artist,
        });
        let step = 0;
        this.previewFadeTimer = window.setInterval(() => {
          step += 1;
          const p = Math.min(1, step / 14);
          audio.volume = this.state.muted ? 0 : 0.62 * p;
          if (p >= 1 && this.previewFadeTimer !== null) {
            window.clearInterval(this.previewFadeTimer);
            this.previewFadeTimer = null;
          }
        }, 35);
      })
      .catch(() => {
        this.stopPreview();
      });
  }

  stopPreview(silent = false) {
    if (this.previewFadeTimer !== null) {
      window.clearInterval(this.previewFadeTimer);
      this.previewFadeTimer = null;
    }
    if (this.previewAudio) {
      this.previewAudio.pause();
      this.previewAudio.src = '';
      this.previewAudio = null;
    }
    if (!silent) {
      this.currentPreviewKey = '';
      if (this.stemBusGain && this.ctx) {
        this.stemBusGain.gain.setTargetAtTime(1.0, this.ctx.currentTime, 0.35);
      }
      this.emit({ previewActive: false, nowPlayingTitle: '', nowPlayingArtist: '' });
    }
  }

  /** Tuned pentatonic tick SFX for the interactive "La Gran Pregunta" slider */
  playSliderTick(ratio01: number) {
    if (!this.state.enabled || this.state.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const scale = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99];
    const freq = scale[Math.min(scale.length - 1, Math.floor(ratio01 * scale.length))];
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
    osc.connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  /** Soft harmonic swell on chapter transition */
  playSwell() {
    if (!this.state.enabled || this.state.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(329.63, now);
    osc.frequency.exponentialRampToValueAtTime(440.0, now + 0.22);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.09, now + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
    osc.connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  /** Celebration arpeggio burst for Guess Reveal & Archetype Card Flip */
  playRevealBurst() {
    if (!this.state.enabled || this.state.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    [329.63, 392.0, 523.25, 659.25, 783.99].forEach((freq, i) => {
      const t = now + i * 0.045;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.14, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
      osc.connect(g).connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.45);
    });
  }

  setMuted(muted: boolean) {
    this.emit({ muted });
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.48, this.ctx.currentTime, 0.08);
    }
    if (this.previewAudio) {
      this.previewAudio.volume = muted ? 0 : 0.62;
    }
  }

  toggleEnabled(chapterKey: string) {
    if (this.state.enabled) {
      this.stop();
    } else {
      this.start(chapterKey);
    }
  }

  stop() {
    this.stopPreview();
    if (this.stepTimer !== null) {
      window.clearInterval(this.stepTimer);
      this.stepTimer = null;
    }
    cancelAnimationFrame(this.energyRaf);
    this.emit({ enabled: false, energy: 0.12 });
  }
}
