import { useState, useEffect, useRef, useCallback } from 'react';
import { ALBUM_THEMES, type TrackPreset, getAlbumById, getSelectedAlbumId } from './albums';

export interface PlayerTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  durationMs: number;
  coverUrl?: string;
  isLocalFile?: boolean;
  localFileUrl?: string;
}

class InAppPlayerCore {
  private audioCtx: AudioContext | null = null;
  private localAudio: HTMLAudioElement | null = null;
  private oscInterval: number | null = null;
  private isPlaying: boolean = false;
  private currentTrack: PlayerTrack = {
    id: 'fo-nights',
    title: 'Nights',
    artist: 'Frank Ocean',
    album: 'Blonde',
    durationMs: 307000,
  };
  private positionMs: number = 0;
  private volume: number = 0.85;
  private pitchSemitones: number = 0;
  private listeners = new Set<() => void>();
  private lastTick: number = 0;

  constructor() {
    // Attempt to restore last album's first track
    try {
      const albumId = getSelectedAlbumId();
      const theme = getAlbumById(albumId);
      if (theme.tracks.length > 0) {
        this.currentTrack = {
          id: theme.tracks[0].id,
          title: theme.tracks[0].title,
          artist: theme.tracks[0].artist,
          album: theme.tracks[0].album,
          durationMs: theme.tracks[0].durationMs,
        };
      }
    } catch {}
  }

  private notify() {
    this.listeners.forEach(cb => cb());
    try {
      window.dispatchEvent(
        new CustomEvent('moodm:player-state', {
          detail: {
            isPlaying: this.isPlaying,
            positionMs: this.positionMs,
            track: this.currentTrack,
          },
        })
      );
    } catch {}
  }

  public subscribe(cb: () => void) {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  public getState() {
    return {
      isPlaying: this.isPlaying,
      currentTrack: this.currentTrack,
      positionMs: this.positionMs,
      volume: this.volume,
      pitchSemitones: this.pitchSemitones,
    };
  }

  private initAudio() {
    if (!this.audioCtx && typeof window !== 'undefined') {
      const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtxClass) {
        this.audioCtx = new AudioCtxClass();
      }
    }
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume();
    }
  }

  private playAmbientChord(freqs: number[], durationSec = 2.4) {
    if (!this.audioCtx || this.volume <= 0.01) return;
    try {
      const now = this.audioCtx.currentTime;
      const masterGain = this.audioCtx.createGain();
      const semitoneRatio = Math.pow(2, this.pitchSemitones / 12);

      masterGain.gain.setValueAtTime(0.001, now);
      masterGain.gain.exponentialRampToValueAtTime(0.12 * this.volume, now + 0.4);
      masterGain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
      masterGain.connect(this.audioCtx.destination);

      for (const baseFreq of freqs) {
        const osc = this.audioCtx.createOscillator();
        const filter = this.audioCtx.createBiquadFilter();

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(baseFreq * semitoneRatio, now);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(650, now);

        osc.connect(filter);
        filter.connect(masterGain);

        osc.start(now);
        osc.stop(now + durationSec);
      }
    } catch {}
  }

  public play() {
    this.initAudio();
    this.isPlaying = true;
    this.lastTick = performance.now();

    if (this.currentTrack.isLocalFile && this.currentTrack.localFileUrl) {
      if (!this.localAudio) {
        this.localAudio = new Audio(this.currentTrack.localFileUrl);
        this.localAudio.volume = this.volume;
      }
      this.localAudio.currentTime = this.positionMs / 1000;
      void this.localAudio.play().catch(() => {});
    } else {
      // Ambient Frank Ocean warm chords progression: Fmaj7 -> Cmaj7 -> Dm7 -> Am7
      const chords = [
        [174.61, 220.00, 261.63, 329.63], // Fmaj7
        [130.81, 164.81, 196.00, 246.94], // Cmaj7
        [146.83, 174.61, 220.00, 261.63], // Dm7
        [110.00, 130.81, 164.81, 196.00], // Am7
      ];
      let chordIndex = 0;
      this.playAmbientChord(chords[chordIndex]);

      if (this.oscInterval) clearInterval(this.oscInterval);
      this.oscInterval = window.setInterval(() => {
        if (!this.isPlaying) return;
        chordIndex = (chordIndex + 1) % chords.length;
        this.playAmbientChord(chords[chordIndex], 2.8);
      }, 2600);
    }

    this.startTicker();
    this.notify();
  }

  private startTicker() {
    const tick = () => {
      if (!this.isPlaying) return;
      const now = performance.now();
      const delta = now - this.lastTick;
      this.lastTick = now;

      if (this.localAudio && this.currentTrack.isLocalFile) {
        this.positionMs = Math.round(this.localAudio.currentTime * 1000);
      } else {
        this.positionMs += delta;
      }

      if (this.positionMs >= this.currentTrack.durationMs) {
        this.positionMs = 0;
        this.pause();
      }

      this.notify();
      if (this.isPlaying) {
        requestAnimationFrame(tick);
      }
    };
    requestAnimationFrame(tick);
  }

  public pause() {
    this.isPlaying = false;
    if (this.oscInterval) {
      clearInterval(this.oscInterval);
      this.oscInterval = null;
    }
    if (this.localAudio) {
      this.localAudio.pause();
    }
    this.notify();
  }

  public toggle() {
    if (this.isPlaying) {
      this.pause();
    } else {
      this.play();
    }
  }

  public seek(positionMs: number) {
    this.positionMs = Math.max(0, Math.min(this.currentTrack.durationMs, positionMs));
    if (this.localAudio && this.currentTrack.isLocalFile) {
      this.localAudio.currentTime = this.positionMs / 1000;
    }
    this.notify();
  }

  public setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.localAudio) {
      this.localAudio.volume = this.volume;
    }
    this.notify();
  }

  public setPitch(semitones: number) {
    this.pitchSemitones = Math.max(-6, Math.min(6, semitones));
    if (this.localAudio) {
      // HTML5 playbackRate semitone adjustment
      this.localAudio.playbackRate = Math.pow(2, this.pitchSemitones / 12);
    }
    this.notify();
  }

  public loadTrack(track: PlayerTrack, autoplay = true) {
    const wasPlaying = this.isPlaying;
    this.pause();
    this.positionMs = 0;
    this.currentTrack = track;

    if (this.localAudio) {
      this.localAudio.pause();
      this.localAudio = null;
    }

    if (track.isLocalFile && track.localFileUrl) {
      this.localAudio = new Audio(track.localFileUrl);
      this.localAudio.volume = this.volume;
      this.localAudio.playbackRate = Math.pow(2, this.pitchSemitones / 12);
    }

    this.notify();
    if (autoplay || wasPlaying) {
      this.play();
    }
  }

  public loadLocalFile(file: File) {
    const url = URL.createObjectURL(file);
    const title = file.name.replace(/\.[^/.]+$/, '');
    const track: PlayerTrack = {
      id: `local-${Date.now()}`,
      title,
      artist: 'Archivo Local',
      album: 'Equipo',
      durationMs: 240000,
      isLocalFile: true,
      localFileUrl: url,
    };

    // Extract exact duration from HTMLAudioElement
    const tempAudio = new Audio(url);
    tempAudio.addEventListener('loadedmetadata', () => {
      if (tempAudio.duration && isFinite(tempAudio.duration)) {
        track.durationMs = Math.round(tempAudio.duration * 1000);
        this.notify();
      }
    });

    this.loadTrack(track, true);
  }
}

export const inAppPlayer = new InAppPlayerCore();

export function useInAppPlayer() {
  const [state, setState] = useState(() => inAppPlayer.getState());

  useEffect(() => {
    return inAppPlayer.subscribe(() => {
      setState(inAppPlayer.getState());
    });
  }, []);

  const play = useCallback(() => inAppPlayer.play(), []);
  const pause = useCallback(() => inAppPlayer.pause(), []);
  const toggle = useCallback(() => inAppPlayer.toggle(), []);
  const seek = useCallback((ms: number) => inAppPlayer.seek(ms), []);
  const setVolume = useCallback((v: number) => inAppPlayer.setVolume(v), []);
  const setPitch = useCallback((p: number) => inAppPlayer.setPitch(p), []);
  const loadTrack = useCallback((t: PlayerTrack, auto = true) => inAppPlayer.loadTrack(t, auto), []);
  const loadLocalFile = useCallback((f: File) => inAppPlayer.loadLocalFile(f), []);

  return {
    ...state,
    play,
    pause,
    toggle,
    seek,
    setVolume,
    setPitch,
    loadTrack,
    loadLocalFile,
  };
}
