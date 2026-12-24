import { useEffect, useRef, useState, useCallback } from 'react';

export interface UseWrappedAudioOptions {
  trackUrl?: string;
  preloadNextUrl?: string;
  isPaused: boolean;
  isDucked?: boolean;
  slideIndex?: number;
  crossfadeMs?: number;
}

const AMBIENT_CHORDS: number[][] = [
  [130.81, 196.0, 246.94, 293.66], // Cmaj9 warm
  [110.0, 164.81, 220.0, 261.63],  // Am7 deep
  [146.83, 220.0, 261.63, 329.63], // Dm9 cinema
  [98.0, 146.83, 196.0, 246.94],   // Gmaj7/B
];

export function useWrappedAudio({
  trackUrl,
  preloadNextUrl,
  isPaused,
  isDucked = false,
  slideIndex = 0,
  crossfadeMs = 460,
}: UseWrappedAudioOptions) {
  const [isMuted, setIsMuted] = useState(false);

  const ctxRef = useRef<AudioContext | null>(null);
  const decksRef = useRef<{
    a: { audio: HTMLAudioElement; gain: GainNode };
    b: { audio: HTMLAudioElement; gain: GainNode };
  } | null>(null);
  const ambientPadRef = useRef<{
    oscillators: OscillatorNode[];
    filter: BiquadFilterNode;
    gain: GainNode;
  } | null>(null);
  const activeDeckRef = useRef<'a' | 'b'>('a');
  const currentUrlRef = useRef<string | undefined>(undefined);
  const preloadAudioRef = useRef<HTMLAudioElement | null>(null);
  const hasRealTrackPlayingRef = useRef(false);

  const getTargetDeckGain = useCallback(
    (muted: boolean, ducked: boolean) => {
      if (muted) return 0;
      return ducked ? 0.24 : 0.85;
    },
    [],
  );

  const getTargetPadGain = useCallback(
    (muted: boolean, paused: boolean, hasTrack: boolean, ducked: boolean) => {
      if (muted || paused) return 0;
      if (hasTrack) return 0.018; // Subtle sub-harmonic bed beneath track crossfades
      return ducked ? 0.038 : 0.088;
    },
    [],
  );

  const initAudio = useCallback(() => {
    if (ctxRef.current || typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      const createDeck = () => {
        const audio = new Audio();
        audio.crossOrigin = 'anonymous';
        audio.loop = true;
        audio.preload = 'auto';
        const source = ctx.createMediaElementSource(audio);
        const gain = ctx.createGain();
        gain.gain.value = 0;
        source.connect(gain);
        gain.connect(ctx.destination);
        return { audio, gain };
      };

      // Warm generative ambient synth pad so Wrapped always has rich musical scoring
      const padFilter = ctx.createBiquadFilter();
      padFilter.type = 'lowpass';
      padFilter.frequency.value = 540;
      padFilter.Q.value = 0.7;

      const padGain = ctx.createGain();
      padGain.gain.value = 0;
      padFilter.connect(padGain);
      padGain.connect(ctx.destination);

      const chord = AMBIENT_CHORDS[0];
      const oscillators = chord.map((freq, idx) => {
        const osc = ctx.createOscillator();
        osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
        osc.frequency.value = freq;
        osc.detune.value = (idx - 1.5) * 4.5;
        const voiceGain = ctx.createGain();
        voiceGain.gain.value = 0.25;
        osc.connect(voiceGain);
        voiceGain.connect(padFilter);
        osc.start();
        return osc;
      });

      decksRef.current = { a: createDeck(), b: createDeck() };
      ambientPadRef.current = { oscillators, filter: padFilter, gain: padGain };
      ctxRef.current = ctx;
    } catch {
      // Ignore if Web Audio API is unavailable in test environment
    }
  }, []);

  // Evolve ambient chord harmonic voicings across chapters
  useEffect(() => {
    initAudio();
    const ctx = ctxRef.current;
    const pad = ambientPadRef.current;
    if (!ctx || !pad) return;

    const chord = AMBIENT_CHORDS[Math.abs(slideIndex) % AMBIENT_CHORDS.length];
    const now = ctx.currentTime;
    pad.oscillators.forEach((osc, idx) => {
      const nextFreq = chord[idx % chord.length];
      osc.frequency.setTargetAtTime(nextFreq, now, 0.35);
    });
  }, [slideIndex, initAudio]);

  // Preload next slide's 15-30s audio preview silently
  useEffect(() => {
    if (!preloadNextUrl || typeof Audio === 'undefined') return;
    try {
      const pre = preloadAudioRef.current || new Audio();
      pre.crossOrigin = 'anonymous';
      pre.preload = 'auto';
      if (pre.src !== preloadNextUrl) {
        pre.src = preloadNextUrl;
        pre.load();
      }
      preloadAudioRef.current = pre;
    } catch {}
  }, [preloadNextUrl]);

  // Crossfade between Deck A and Deck B on slide track change
  useEffect(() => {
    initAudio();
    const ctx = ctxRef.current;
    const decks = decksRef.current;
    if (!ctx || !decks) return;

    if (!trackUrl) {
      hasRealTrackPlayingRef.current = false;
      const pad = ambientPadRef.current;
      if (pad) {
        pad.gain.gain.setTargetAtTime(
          getTargetPadGain(isMuted, isPaused, false, isDucked),
          ctx.currentTime,
          0.25,
        );
      }
      return;
    }

    if (trackUrl === currentUrlRef.current) return;

    if (ctx.state === 'suspended' && !isPaused) {
      ctx.resume().catch(() => {});
    }

    const outgoingKey = activeDeckRef.current;
    const incomingKey = outgoingKey === 'a' ? 'b' : 'a';
    const outgoing = decks[outgoingKey];
    const incoming = decks[incomingKey];

    const now = ctx.currentTime;
    const fadeSec = crossfadeMs / 1000;

    outgoing.gain.gain.cancelScheduledValues(now);
    outgoing.gain.gain.setValueAtTime(outgoing.gain.gain.value, now);
    outgoing.gain.gain.linearRampToValueAtTime(0, now + fadeSec);
    const pauseTimer = window.setTimeout(() => {
      outgoing.audio.pause();
    }, crossfadeMs + 60);

    incoming.audio.src = trackUrl;
    incoming.audio.currentTime = 0;
    if (!isPaused) {
      incoming.audio
        .play()
        .then(() => {
          hasRealTrackPlayingRef.current = true;
        })
        .catch(() => {
          hasRealTrackPlayingRef.current = false;
        });
    } else {
      hasRealTrackPlayingRef.current = true;
    }

    const targetGain = getTargetDeckGain(isMuted, isDucked);
    incoming.gain.gain.cancelScheduledValues(now);
    incoming.gain.gain.setValueAtTime(0, now);
    incoming.gain.gain.linearRampToValueAtTime(targetGain, now + fadeSec);

    ambientPadRef.current?.gain.gain.setTargetAtTime(
      getTargetPadGain(isMuted, isPaused, true, isDucked),
      now,
      0.2,
    );

    activeDeckRef.current = incomingKey;
    currentUrlRef.current = trackUrl;

    return () => window.clearTimeout(pauseTimer);
  }, [
    trackUrl,
    crossfadeMs,
    isMuted,
    isPaused,
    isDucked,
    initAudio,
    getTargetDeckGain,
    getTargetPadGain,
  ]);

  // Smooth audio ducking when Spanish voiceover narrator speaks
  useEffect(() => {
    const ctx = ctxRef.current;
    const decks = decksRef.current;
    if (!ctx || !decks) return;

    const active = decks[activeDeckRef.current];
    const now = ctx.currentTime;
    active.gain.gain.setTargetAtTime(getTargetDeckGain(isMuted, isDucked), now, 0.14);
    ambientPadRef.current?.gain.gain.setTargetAtTime(
      getTargetPadGain(isMuted, isPaused, hasRealTrackPlayingRef.current, isDucked),
      now,
      0.16,
    );
  }, [isDucked, isMuted, isPaused, getTargetDeckGain, getTargetPadGain]);

  // Synchronized pause / resume with press-and-hold
  useEffect(() => {
    const ctx = ctxRef.current;
    const decks = decksRef.current;
    if (!decks) return;
    const active = decks[activeDeckRef.current];

    if (isPaused) {
      active.audio.pause();
      if (ctx && ambientPadRef.current) {
        ambientPadRef.current.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
      }
    } else {
      ctx?.resume().catch(() => {});
      if (active.audio.src) {
        active.audio.play().catch(() => {});
      }
      if (ctx && ambientPadRef.current) {
        ambientPadRef.current.gain.gain.setTargetAtTime(
          getTargetPadGain(isMuted, false, hasRealTrackPlayingRef.current, isDucked),
          ctx.currentTime,
          0.16,
        );
      }
    }
  }, [isPaused, isMuted, isDucked, getTargetPadGain]);

  // Subtle cinematic transition chime/whoosh on chapter change
  const playTransitionSfx = useCallback(
    (style: string = 'tunnel') => {
      if (isMuted) return;
      initAudio();
      const ctx = ctxRef.current;
      if (!ctx) return;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }

      try {
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const sub = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const sfxGain = ctx.createGain();

        const baseFreq =
          style === 'cube' ? 293.66 : style === 'prism' ? 392.0 : style === 'editorial' ? 329.63 : 261.63;

        osc.type = 'sine';
        osc.frequency.setValueAtTime(baseFreq * 0.85, now);
        osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.5, now + 0.26);

        sub.type = 'triangle';
        sub.frequency.setValueAtTime(baseFreq * 0.5, now);
        sub.frequency.exponentialRampToValueAtTime(baseFreq, now + 0.28);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1400, now);
        filter.frequency.exponentialRampToValueAtTime(420, now + 0.34);

        sfxGain.gain.setValueAtTime(0.0001, now);
        sfxGain.gain.linearRampToValueAtTime(0.065, now + 0.045);
        sfxGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);

        osc.connect(filter);
        sub.connect(filter);
        filter.connect(sfxGain);
        sfxGain.connect(ctx.destination);

        osc.start(now);
        sub.start(now);
        osc.stop(now + 0.38);
        sub.stop(now + 0.38);
      } catch {}
    },
    [isMuted, initAudio],
  );

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      const ctx = ctxRef.current;
      const decks = decksRef.current;
      if (ctx && decks) {
        const active = decks[activeDeckRef.current];
        active.gain.gain.setTargetAtTime(getTargetDeckGain(next, isDucked), ctx.currentTime, 0.05);
        ambientPadRef.current?.gain.gain.setTargetAtTime(
          getTargetPadGain(next, isPaused, hasRealTrackPlayingRef.current, isDucked),
          ctx.currentTime,
          0.08,
        );
      }
      return next;
    });
  }, [isDucked, isPaused, getTargetDeckGain, getTargetPadGain]);

  useEffect(() => {
    return () => {
      decksRef.current?.a.audio.pause();
      decksRef.current?.b.audio.pause();
      ambientPadRef.current?.oscillators.forEach((osc) => {
        try {
          osc.stop();
        } catch {}
      });
      ctxRef.current?.close().catch(() => {});
    };
  }, []);

  return { isMuted, toggleMute, playTransitionSfx };
}
