import { getItunesStoreCountry } from '@/shared/utils/localeRegion';

export interface ReplayAudioCue {
  id: string;
  title: string;
  artist: string;
  previewUrl?: string;
}

export interface ReplayAudioState {
  isPlaying: boolean;
  muted: boolean;
  mode: 'preview' | 'score' | 'idle';
  nowPlayingTitle: string;
  nowPlayingArtist: string;
  energy: number; // 0..1 beat energy for visual reactivity
}

const previewCache = new Map<string, string | null>();

async function resolveItunesPreview(title: string, artist: string): Promise<string | null> {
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
      results?: Array<{ previewUrl?: string; trackName?: string; artistName?: string }>;
    };
    const list = json.results ?? [];
    const exact =
      list.find(
        (r) =>
          r.previewUrl &&
          r.trackName?.toLowerCase().includes(title.toLowerCase().slice(0, 10)),
      ) ?? list.find((r) => Boolean(r.previewUrl));
    const found = exact?.previewUrl ?? null;
    previewCache.set(key, found);
    return found;
  } catch {
    previewCache.set(key, null);
    return null;
  }
}

/**
 * Dual-Deck Apple Music Replay Soundtrack Engine:
 * 1) Plays real song previews of the user's top tracks with smooth crossfades.
 * 2) Seamlessly blends a lush 60 FPS Web Audio ambient cinema score whenever a
 *    preview is loading or unavailable, and exposes live beat energy (0..1)
 *    to drive aurora shaders, pulsing album rings, and floating light bokeh.
 */
export class ReplaySoundtrackEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private scoreTimer: number | null = null;
  private energyRaf = 0;
  private deckA: HTMLAudioElement | null = null;
  private deckB: HTMLAudioElement | null = null;
  private activeDeck: 'A' | 'B' = 'A';
  private fadeTimer: number | null = null;
  private chordStep = 0;
  private beatPhase = 0;
  private listeners = new Set<(state: ReplayAudioState) => void>();

  private state: ReplayAudioState = {
    isPlaying: false,
    muted: false,
    mode: 'idle',
    nowPlayingTitle: '',
    nowPlayingArtist: '',
    energy: 0,
  };

  subscribe(fn: (state: ReplayAudioState) => void): () => void {
    this.listeners.add(fn);
    fn(this.state);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private emit(patch: Partial<ReplayAudioState>) {
    this.state = { ...this.state, ...patch };
    for (const fn of this.listeners) {
      fn(this.state);
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      this.ctx = new Ctor();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.state.muted ? 0 : 0.42;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private startEnergyLoop() {
    cancelAnimationFrame(this.energyRaf);
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!this.state.isPlaying) {
        if (this.state.energy > 0.01) {
          this.emit({ energy: Math.max(0, this.state.energy - dt * 2.5) });
          this.energyRaf = requestAnimationFrame(tick);
        }
        return;
      }
      // Smooth rhythmic 114 BPM envelope (Apple Music Replay pulse)
      this.beatPhase += dt * (114 / 60) * Math.PI * 2;
      const kick = Math.pow(0.5 + 0.5 * Math.cos(this.beatPhase), 4);
      const swell = 0.25 + 0.2 * Math.sin(this.beatPhase * 0.25);
      const nextEnergy = this.state.muted ? 0.12 : Math.min(1, kick * 0.65 + swell);
      this.state = { ...this.state, energy: nextEnergy };
      // Notify subscribers at ~24 fps for UI equalizer bars without excess React churn
      if (Math.floor(now / 42) !== Math.floor((now - dt * 1000) / 42)) {
        for (const fn of this.listeners) fn(this.state);
      }
      this.energyRaf = requestAnimationFrame(tick);
    };
    this.energyRaf = requestAnimationFrame(tick);
  }

  private startAmbientScore() {
    this.stopAmbientScore();
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    // Lush Apple-style dreamy synth progression (Fmaj7 -> Em7 -> Dm9 -> Cmaj9)
    const chords = [
      [174.61, 220.0, 261.63, 329.63, 440.0],
      [164.81, 196.0, 246.94, 293.66, 392.0],
      [146.83, 174.61, 220.0, 261.63, 329.63],
      [130.81, 164.81, 196.0, 246.94, 293.66],
    ];

    const playBar = () => {
      if (!this.ctx || !this.masterGain || !this.state.isPlaying || this.state.mode !== 'score') return;
      const now = this.ctx.currentTime;
      const chord = chords[this.chordStep % chords.length];
      this.chordStep += 1;

      chord.forEach((freq, idx) => {
        const osc = this.ctx!.createOscillator();
        const filter = this.ctx!.createBiquadFilter();
        const g = this.ctx!.createGain();

        osc.type = idx === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq, now);
        osc.detune.setValueAtTime((idx - 2) * 4.5, now);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(idx === 0 ? 420 : 1250, now);
        filter.frequency.exponentialRampToValueAtTime(idx === 0 ? 280 : 720, now + 2.3);

        const peak = idx === 0 ? 0.16 : 0.06;
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(peak, now + 0.45);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 2.55);

        osc.connect(filter).connect(g).connect(this.masterGain!);
        osc.start(now);
        osc.stop(now + 2.65);
      });

      // Soft crystalline bell sparkle on top
      const bellFreq = chord[chord.length - 1] * 2;
      const bell = this.ctx.createOscillator();
      const bGain = this.ctx.createGain();
      bell.type = 'sine';
      bell.frequency.setValueAtTime(bellFreq, now + 0.55);
      bGain.gain.setValueAtTime(0.0001, now + 0.55);
      bGain.gain.linearRampToValueAtTime(0.045, now + 0.62);
      bGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.85);
      bell.connect(bGain).connect(this.masterGain);
      bell.start(now + 0.55);
      bell.stop(now + 1.9);
    };

    playBar();
    this.scoreTimer = window.setInterval(playBar, 2100);
  }

  private stopAmbientScore() {
    if (this.scoreTimer !== null) {
      window.clearInterval(this.scoreTimer);
      this.scoreTimer = null;
    }
  }

  private crossfadeToPreview(url: string, title: string, artist: string) {
    if (typeof Audio === 'undefined') return;
    if (this.fadeTimer !== null) {
      window.clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }

    const incoming = new Audio(url);
    incoming.crossOrigin = 'anonymous';
    incoming.loop = true;
    incoming.volume = 0;

    const outgoing = this.activeDeck === 'A' ? this.deckA : this.deckB;
    if (this.activeDeck === 'A') {
      this.deckB = incoming;
      this.activeDeck = 'B';
    } else {
      this.deckA = incoming;
      this.activeDeck = 'A';
    }

    const targetVol = this.state.muted ? 0 : 0.62;
    incoming
      .play()
      .then(() => {
        this.stopAmbientScore();
        this.emit({
          isPlaying: true,
          mode: 'preview',
          nowPlayingTitle: title,
          nowPlayingArtist: artist,
        });

        let step = 0;
        const steps = 16;
        const startOutVol = outgoing ? outgoing.volume : 0;
        this.fadeTimer = window.setInterval(() => {
          step += 1;
          const p = Math.min(1, step / steps);
          incoming.volume = this.state.muted ? 0 : targetVol * p;
          if (outgoing) {
            outgoing.volume = Math.max(0, startOutVol * (1 - p));
          }
          if (p >= 1) {
            if (this.fadeTimer !== null) {
              window.clearInterval(this.fadeTimer);
              this.fadeTimer = null;
            }
            if (outgoing) {
              outgoing.pause();
              outgoing.src = '';
            }
          }
        }, 38);
      })
      .catch(() => {
        // Fallback to ambient cinema score if browser blocks or preview fails
        this.emit({
          isPlaying: true,
          mode: 'score',
          nowPlayingTitle: title || 'Replay Original Score',
          nowPlayingArtist: artist || 'Moodm Cinema Audio',
        });
        this.startAmbientScore();
      });
  }

  async playCue(cue: ReplayAudioCue | null): Promise<void> {
    this.ensureContext();
    this.emit({
      isPlaying: true,
      mode: 'score',
      nowPlayingTitle: cue?.title || 'Replay Original Score',
      nowPlayingArtist: cue?.artist || 'Moodm Cinema Audio',
    });
    this.startEnergyLoop();
    this.startAmbientScore();

    if (!cue || !cue.title) return;
    const url = cue.previewUrl || (await resolveItunesPreview(cue.title, cue.artist));
    if (!this.state.isPlaying) return;
    if (url) {
      this.crossfadeToPreview(url, cue.title, cue.artist);
    }
  }

  setMuted(muted: boolean) {
    this.emit({ muted });
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.42, this.ctx.currentTime, 0.08);
    }
    const active = this.activeDeck === 'A' ? this.deckA : this.deckB;
    if (active) {
      active.volume = muted ? 0 : 0.62;
    }
  }

  stop() {
    this.stopAmbientScore();
    cancelAnimationFrame(this.energyRaf);
    if (this.fadeTimer !== null) {
      window.clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }
    for (const d of [this.deckA, this.deckB]) {
      if (d) {
        d.pause();
        d.src = '';
      }
    }
    this.deckA = null;
    this.deckB = null;
    this.emit({ isPlaying: false, mode: 'idle', energy: 0 });
  }
}
