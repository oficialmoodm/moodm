import { getItunesStoreCountry } from '@/shared/utils/localeRegion';

export interface ReplaySongCue {
  title: string;
  artist: string;
  query?: string;
  /** Distinguish companion anthems vs user's own Replay tracks/artists */
  origin: 'user-track' | 'user-artist' | 'companion';
}

export const COMPANION_ANTHEMS: ReplaySongCue[] = [
  {
    title: 'Adventure of a Lifetime',
    artist: 'Coldplay',
    query: 'Adventure of a Lifetime Coldplay',
    origin: 'companion',
  },
  {
    title: 'Love Me Harder',
    artist: 'Ariana Grande & The Weeknd',
    query: 'Love Me Harder Ariana Grande The Weeknd',
    origin: 'companion',
  },
  {
    title: 'Midnight City',
    artist: 'M83',
    query: 'Midnight City M83',
    origin: 'companion',
  },
  {
    title: 'Instant Crush',
    artist: 'Daft Punk',
    query: 'Instant Crush Daft Punk',
    origin: 'companion',
  },
  {
    title: 'Blinding Lights',
    artist: 'The Weeknd',
    query: 'Blinding Lights The Weeknd',
    origin: 'companion',
  },
  {
    title: 'Electric Feel',
    artist: 'MGMT',
    query: 'Electric Feel MGMT',
    origin: 'companion',
  },
];

const previewUrlCache = new Map<string, string | null>();
const inFlightLookups = new Map<string, Promise<string | null>>();

function cleanSearchTerm(raw: string): string {
  return raw
    .replace(/\((?:feat\.|ft\.|with|remaster|deluxe|version|live|radio|edit)[^)]*\)/gi, '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function resolveReplaySongPreview(cue: ReplaySongCue): Promise<string | null> {
  const searchStr = cleanSearchTerm(cue.query || `${cue.title} ${cue.artist}`);
  const cacheKey = searchStr.toLowerCase();
  if (!cacheKey) return null;
  if (previewUrlCache.has(cacheKey)) return previewUrlCache.get(cacheKey) ?? null;
  const existing = inFlightLookups.get(cacheKey);
  if (existing) return existing;

  const task = (async () => {
    const country = getItunesStoreCountry();
    const candidates = [searchStr];
    // If title+artist fails (e.g. long feature credits), also try artist-only or shorter title+first artist
    const shortTitle = cleanSearchTerm(cue.title);
    const shortArtist = cleanSearchTerm(cue.artist.split(/[,&x×]/i)[0] || cue.artist);
    if (shortTitle && shortArtist && `${shortTitle} ${shortArtist}`.toLowerCase() !== cacheKey) {
      candidates.push(`${shortTitle} ${shortArtist}`);
    }
    if (cue.origin === 'user-artist' && shortArtist && shortArtist.toLowerCase() !== cacheKey) {
      candidates.push(shortArtist);
    }

    for (const term of candidates) {
      try {
        const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=music&entity=song&limit=5&country=${country}`;
        const ac = new AbortController();
        const timer = window.setTimeout(() => ac.abort(), 4500);
        const res = await fetch(url, { signal: ac.signal });
        window.clearTimeout(timer);
        if (!res.ok) continue;
        const json = (await res.json()) as {
          results?: Array<{ previewUrl?: string; trackName?: string; artistName?: string }>;
        };
        const items = (json.results ?? []).filter((r) => Boolean(r.previewUrl));
        if (!items.length) continue;

        const lowTitle = shortTitle.toLowerCase().slice(0, 12);
        const lowArtist = shortArtist.toLowerCase().slice(0, 10);
        const best =
          items.find(
            (r) =>
              (!lowTitle || r.trackName?.toLowerCase().includes(lowTitle)) &&
              (!lowArtist || r.artistName?.toLowerCase().includes(lowArtist)),
          ) ??
          items.find((r) => lowTitle && r.trackName?.toLowerCase().includes(lowTitle)) ??
          items[0];
        if (best?.previewUrl) {
          previewUrlCache.set(cacheKey, best.previewUrl);
          return best.previewUrl;
        }
      } catch {
        // try next candidate
      }
    }
    previewUrlCache.set(cacheKey, null);
    return null;
  })();

  inFlightLookups.set(cacheKey, task);
  try {
    return await task;
  } finally {
    inFlightLookups.delete(cacheKey);
  }
}

function makeRng(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface ReplayDeckController {
  ctx: AudioContext;
  beat: number;
  stream: MediaStream;
  setIntensity: (v: number) => void;
  setChapterSong: (cue: ReplaySongCue | null) => void;
  preloadSongs: (cues: ReplaySongCue[]) => void;
  getNowPlaying: () => { title: string; artist: string; origin: ReplaySongCue['origin'] | 'score'; live: boolean };
  readPulse: (running: boolean) => { pulse: number; bins: number[] };
  sparkle: (normX: number) => void;
  ding: (ok: boolean) => void;
  pause: () => void;
  resume: () => void;
  mute: (m: boolean) => void;
  restart: () => void;
  close: () => void;
}

/**
 * Dual-deck real-song DJ engine + adaptive procedural Web Audio score:
 * - Crossfades real songs (curated anthems like "Love Me Harder" & "Adventure of a Lifetime"
 *   plus the user's actual Replay Top Songs & Top Artists) smoothly on every chapter transition.
 * - Ducks the warm procedural synth score seamlessly whenever a real preview is playing,
 *   and brings it up gently during loading or offline fallback so there is never dead air.
 */
export function createGeoReplayMusicEngine(seed: number): ReplayDeckController {
  const r = makeRng(seed + 99);
  const ctx = new AudioContext();
  const master = ctx.createGain();
  const synthBus = ctx.createGain();
  const dryBus = ctx.createGain();
  const wetFilter = ctx.createBiquadFilter();
  const delay = ctx.createDelay(1.0);
  const delayFb = ctx.createGain();
  const wetGain = ctx.createGain();
  const limiter = ctx.createDynamicsCompressor();
  const analyser = ctx.createAnalyser();
  const tape = ctx.createMediaStreamDestination();

  analyser.fftSize = 128;
  analyser.smoothingTimeConstant = 0.8;
  const rawBins = new Uint8Array(analyser.frequencyBinCount);

  const bpm = 104 + Math.floor(r() * 18); // Energetic Replay tempo (104-121 BPM)
  const beat = 60 / bpm;

  wetFilter.type = 'lowpass';
  wetFilter.frequency.value = 2300;
  delay.delayTime.value = Math.min(0.6, beat * 0.75);
  delayFb.gain.value = 0.3;
  wetGain.gain.value = 0.26;
  dryBus.gain.value = 0.9;
  synthBus.gain.value = 0.85;
  master.gain.value = 0.85;

  synthBus.connect(master);
  master.connect(dryBus).connect(limiter);
  master.connect(delay);
  delay.connect(wetFilter);
  wetFilter.connect(delayFb).connect(delay);
  wetFilter.connect(wetGain).connect(limiter);

  limiter.connect(analyser);
  analyser.connect(ctx.destination);
  limiter.connect(tape);

  const root = 46 + Math.floor(r() * 9);
  const scales = [
    [0, 2, 3, 5, 7, 8, 10],
    [0, 2, 4, 5, 7, 9, 11],
    [0, 2, 3, 5, 7, 9, 10],
    [0, 2, 4, 6, 7, 9, 11],
  ];
  const scale = scales[Math.floor(r() * scales.length)];
  const progs = [
    [0, 5, 3, 4],
    [0, 3, 5, 4],
    [0, 2, 5, 3],
    [0, 4, 5, 3],
  ];
  const prog = progs[Math.floor(r() * progs.length)];
  const melody = Array.from({ length: 16 }, () => (r() < 0.3 ? -1 : Math.floor(r() * 7)));
  const padWave: OscillatorType = r() < 0.5 ? 'triangle' : 'sine';

  const noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.22), ctx.sampleRate);
  noise.getChannelData(0).forEach((_, i, data) => {
    data[i] = r() * 2 - 1;
  });

  const freq = (degree: number, octave = 0) =>
    440 *
    Math.pow(
      2,
      (root + scale[((degree % 7) + 7) % 7] + 12 * (Math.floor(degree / 7) + octave) - 69) / 12,
    );

  const tone = (
    f: number,
    at: number,
    len: number,
    vol: number,
    type: OscillatorType,
    attack = 0.015,
    cutoff = 3400,
    toSfx = false,
  ) => {
    const o = ctx.createOscillator();
    const flt = ctx.createBiquadFilter();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = f;
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(cutoff, at);
    flt.frequency.exponentialRampToValueAtTime(Math.max(400, cutoff * 0.45), at + len);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(flt).connect(g).connect(toSfx ? master : synthBus);
    o.start(at);
    o.stop(at + len + 0.06);
  };

  const kick = (at: number, vol = 0.34) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(126, at);
    o.frequency.exponentialRampToValueAtTime(42, at + 0.14);
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.24);
    o.connect(g).connect(synthBus);
    o.start(at);
    o.stop(at + 0.26);
  };

  const hat = (at: number, vol = 0.045) => {
    const s = ctx.createBufferSource();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    s.buffer = noise;
    f.type = 'highpass';
    f.frequency.value = 7200;
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.05);
    s.connect(f).connect(g).connect(synthBus);
    s.start(at);
    s.stop(at + 0.07);
  };

  // Dual HTMLAudioElement decks (no crossOrigin so Apple AAC CDN previews always play cleanly!)
  const makeDeck = () => {
    const a = new Audio();
    a.preload = 'auto';
    a.loop = true;
    a.volume = 0;
    return a;
  };
  const deckA = makeDeck();
  const deckB = makeDeck();
  let activeDeck: 'A' | 'B' = 'A';
  let fadeRaf = 0;
  let realSongPlaying = false;
  let isMuted = false;
  let isPaused = false;
  let closed = false;
  let cueEpoch = 0;
  let currentCueKey = '';
  let nowPlaying: {
    title: string;
    artist: string;
    origin: ReplaySongCue['origin'] | 'score';
    live: boolean;
  } = {
    title: 'Moodm Replay Score',
    artist: 'Banda sonora generativa',
    origin: 'score',
    live: false,
  };

  const setSynthDuck = (ducked: boolean) => {
    try {
      const target = ducked ? 0.04 : 0.85;
      synthBus.gain.cancelScheduledValues(ctx.currentTime);
      synthBus.gain.setTargetAtTime(target, ctx.currentTime, 0.35);
    } catch {
      // ignore if closed
    }
  };

  const crossfadeDecks = (incoming: HTMLAudioElement, outgoing: HTMLAudioElement, durationMs = 1100) => {
    cancelAnimationFrame(fadeRaf);
    const start = performance.now();
    const outStartVol = outgoing.volume;
    const stepFade = (ts: number) => {
      if (closed) return;
      const p = Math.min(1, (ts - start) / durationMs);
      const easeIn = Math.sin((p * Math.PI) / 2);
      const easeOut = Math.cos((p * Math.PI) / 2);
      const targetPeak = isMuted ? 0 : 0.72;
      incoming.volume = Math.max(0, Math.min(1, targetPeak * easeIn));
      outgoing.volume = Math.max(0, Math.min(1, outStartVol * easeOut));
      if (p < 1) {
        fadeRaf = requestAnimationFrame(stepFade);
      } else {
        outgoing.pause();
        outgoing.volume = 0;
      }
    };
    fadeRaf = requestAnimationFrame(stepFade);
  };

  const playUrlOnNextDeck = async (url: string, cue: ReplaySongCue, epoch: number) => {
    if (closed || epoch !== cueEpoch) return;
    const incoming = activeDeck === 'A' ? deckB : deckA;
    const outgoing = activeDeck === 'A' ? deckA : deckB;
    activeDeck = activeDeck === 'A' ? 'B' : 'A';

    incoming.src = url;
    incoming.currentTime = 0;
    incoming.volume = 0;
    incoming.muted = isMuted;

    if (isPaused) {
      nowPlaying = { title: cue.title, artist: cue.artist, origin: cue.origin, live: true };
      realSongPlaying = true;
      setSynthDuck(true);
      return;
    }

    try {
      await incoming.play();
      if (closed || epoch !== cueEpoch) {
        incoming.pause();
        return;
      }
      realSongPlaying = true;
      nowPlaying = { title: cue.title, artist: cue.artist, origin: cue.origin, live: true };
      setSynthDuck(true);
      crossfadeDecks(incoming, outgoing, 1150);
    } catch {
      // Autoplay blocked or preview load failed — gracefully keep synth bed audible
      realSongPlaying = false;
      setSynthDuck(false);
    }
  };

  let step = 0;
  let next = 0;
  let intensity = 0.65;
  const schedule = () => {
    if (ctx.state !== 'running' || closed) return;
    if (next < ctx.currentTime) next = ctx.currentTime + 0.05;
    while (next < ctx.currentTime + 0.25) {
      const bar = Math.floor(step / 8);
      const chord = prog[bar % 4];
      const part = Math.floor(bar / 8) % 4;
      const energy = Math.max(0.28, Math.min(1, intensity));
      if (step % 8 === 0) {
        [0, 2, 4, 6].forEach((n, idx) =>
          tone(freq(chord + n, 1), next, beat * 4.1, idx === 3 ? 0.022 : 0.044, padWave, 0.4, 2100),
        );
      }
      if (step % 4 === 0) {
        tone(freq(chord, -1), next, beat * 0.9, 0.16 * energy, 'sine', 0.02, 650);
      }
      if (bar >= 1 && energy > 0.42) {
        if (step % 2 === 0) kick(next, 0.34 * energy);
        if (step % 2 === 1) hat(next, 0.045 * energy);
        const m = melody[(step + part * 3) % 16];
        if (m >= 0) tone(freq(chord + m, 2), next, beat * 0.44, 0.04 * energy, 'triangle', 0.014, 3000);
      }
      step++;
      next += beat / 2;
    }
  };
  const timer = window.setInterval(schedule, 60);

  const syntheticBins = new Array<number>(40).fill(0);

  return {
    ctx,
    beat,
    stream: tape.stream,
    setIntensity(v: number) {
      intensity = v;
    },
    preloadSongs(cues: ReplaySongCue[]) {
      const seen = new Set<string>();
      for (const cue of cues) {
        const key = `${cue.title}::${cue.artist}`.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        void resolveReplaySongPreview(cue);
      }
    },
    setChapterSong(cue: ReplaySongCue | null) {
      if (closed) return;
      if (!cue) {
        if (currentCueKey === '__score__') return;
        currentCueKey = '__score__';
        cueEpoch++;
        realSongPlaying = false;
        setSynthDuck(false);
        deckA.pause();
        deckB.pause();
        nowPlaying = {
          title: 'Moodm Replay Score',
          artist: 'Banda sonora generativa',
          origin: 'score',
          live: false,
        };
        return;
      }

      const key = `${cue.title}::${cue.artist}`.toLowerCase();
      if (key === currentCueKey) return;
      currentCueKey = key;
      const myEpoch = ++cueEpoch;

      void (async () => {
        const url = await resolveReplaySongPreview(cue);
        if (closed || myEpoch !== cueEpoch) return;
        if (url) {
          await playUrlOnNextDeck(url, cue, myEpoch);
        } else {
          // Fallback to a companion anthem so a real song STILL plays on this chapter!
          const fallback = COMPANION_ANTHEMS[myEpoch % COMPANION_ANTHEMS.length];
          const fbUrl = await resolveReplaySongPreview(fallback);
          if (closed || myEpoch !== cueEpoch) return;
          if (fbUrl) {
            await playUrlOnNextDeck(fbUrl, fallback, myEpoch);
          } else {
            realSongPlaying = false;
            setSynthDuck(false);
          }
        }
      })();
    },
    getNowPlaying() {
      return nowPlaying;
    },
    readPulse(running: boolean) {
      if (!running) {
        for (let i = 0; i < syntheticBins.length; i++) syntheticBins[i] *= 0.88;
        return { pulse: 0, bins: syntheticBins };
      }
      const curDeck = activeDeck === 'A' ? deckA : deckB;
      const songTime = realSongPlaying && !curDeck.paused ? curDeck.currentTime : ctx.currentTime;
      const phase = (songTime / beat) % 1;
      const beatPulse = Math.pow(1 - phase, 2.8);

      analyser.getByteFrequencyData(rawBins);
      let fftBass = 0;
      for (let i = 0; i < 8; i++) fftBass += rawBins[i];
      fftBass /= 8 * 255;

      const combined = realSongPlaying
        ? Math.min(1, beatPulse * 0.72 + Math.abs(Math.sin(songTime * 5.2)) * 0.25)
        : Math.min(1, beatPulse * 0.55 + fftBass * 0.85);

      for (let i = 0; i < syntheticBins.length; i++) {
        const target = realSongPlaying
          ? Math.max(
              0.08,
              (0.35 + 0.65 * Math.abs(Math.sin(songTime * (3.1 + (i % 7) * 0.65) + i * 0.42))) *
                (0.45 + beatPulse * 0.65) *
                (1 - (i / syntheticBins.length) * 0.35),
            )
          : (rawBins[i % rawBins.length] || 0) / 255;
        syntheticBins[i] = syntheticBins[i] * 0.68 + target * 0.32;
      }
      return { pulse: combined, bins: syntheticBins };
    },
    sparkle(normX: number) {
      const deg = Math.floor(Math.min(1, Math.max(0, normX)) * 7);
      tone(freq(deg, 2), ctx.currentTime + 0.005, 0.42, 0.08, 'sine', 0.008, 4200, true);
    },
    ding(ok: boolean) {
      [0, ok ? 4 : 1, ok ? 7 : 0].forEach((n, i) =>
        tone(freq(n, 2), ctx.currentTime + i * 0.085, 0.44, 0.12, 'triangle', 0.01, 4000, true),
      );
    },
    pause() {
      isPaused = true;
      deckA.pause();
      deckB.pause();
      void ctx.suspend();
    },
    resume() {
      isPaused = false;
      void ctx.resume();
      const curDeck = activeDeck === 'A' ? deckA : deckB;
      if (realSongPlaying && curDeck.src) {
        curDeck.volume = isMuted ? 0 : 0.72;
        void curDeck.play().catch(() => undefined);
      }
    },
    mute(m: boolean) {
      isMuted = m;
      master.gain.value = m ? 0 : 0.85;
      deckA.muted = m;
      deckB.muted = m;
      const curDeck = activeDeck === 'A' ? deckA : deckB;
      if (!m && realSongPlaying && !isPaused) {
        curDeck.volume = 0.72;
      }
    },
    restart() {
      step = 0;
      next = 0;
      currentCueKey = '';
      deckA.currentTime = 0;
      deckB.currentTime = 0;
    },
    close() {
      closed = true;
      cancelAnimationFrame(fadeRaf);
      window.clearInterval(timer);
      deckA.pause();
      deckB.pause();
      deckA.src = '';
      deckB.src = '';
      void ctx.close();
    },
  };
}
