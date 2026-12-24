import { useCallback, useEffect, useRef, useState } from 'react';

export interface UseWrappedVoiceoverOptions {
  script?: string;
  slideKey: string;
  isPaused: boolean;
  isMuted: boolean;
}

function pickBestSpanishVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  if (!voices || voices.length === 0) return null;
  const spanishVoices = voices.filter((v) => /^es([-_]|$)/i.test(v.lang));
  if (spanishVoices.length === 0) return voices[0] || null;

  // Prefer natural / neural / online high-definition voices available on Windows 10/11 & Chromium
  const scored = spanishVoices
    .map((voice) => {
      const name = voice.name.toLowerCase();
      let score = 0;
      if (name.includes('natural') || name.includes('neural') || name.includes('online')) score += 50;
      if (name.includes('dalia') || name.includes('jorge') || name.includes('elvira') || name.includes('alvaro')) score += 30;
      if (/es[-_]mx/i.test(voice.lang)) score += 16;
      if (/es[-_]es/i.test(voice.lang) || /es[-_]us/i.test(voice.lang)) score += 12;
      if (!voice.localService) score += 8;
      return { voice, score };
    })
    .sort((a, b) => b.score - a.score);

  return scored[0]?.voice || spanishVoices[0];
}

export function useWrappedVoiceover({
  script,
  slideKey,
  isPaused,
  isMuted,
}: UseWrappedVoiceoverOptions) {
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const lastSpokenKeyRef = useRef<string>('');

  const isSupported =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance !== 'undefined';

  useEffect(() => {
    if (!isSupported) return;
    const synth = window.speechSynthesis;
    const updateVoices = () => {
      try {
        voicesRef.current = synth.getVoices();
      } catch {}
    };
    updateVoices();
    synth.addEventListener?.('voiceschanged', updateVoices);
    return () => {
      synth.removeEventListener?.('voiceschanged', updateVoices);
    };
  }, [isSupported]);

  const cancelSpeech = useCallback(() => {
    if (!isSupported) return;
    try {
      window.speechSynthesis.cancel();
    } catch {}
    setIsSpeaking(false);
  }, [isSupported]);

  // Speak chapter narration whenever slideKey changes
  useEffect(() => {
    if (!isSupported) return;

    if (!voiceEnabled || isMuted || !script?.trim()) {
      cancelSpeech();
      return;
    }

    if (isPaused) {
      try {
        if (window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
          window.speechSynthesis.pause();
          setIsSpeaking(false);
        }
      } catch {}
      return;
    }

    // Resume if already mid-utterance for the same slide
    if (lastSpokenKeyRef.current === slideKey) {
      try {
        if (window.speechSynthesis.paused) {
          window.speechSynthesis.resume();
          setIsSpeaking(true);
        }
      } catch {}
      return;
    }

    lastSpokenKeyRef.current = slideKey;
    let startTimer: number | null = null;

    try {
      window.speechSynthesis.cancel();
      startTimer = window.setTimeout(() => {
        try {
          const utterance = new window.SpeechSynthesisUtterance(script.trim());
          const chosen = pickBestSpanishVoice(
            voicesRef.current.length ? voicesRef.current : window.speechSynthesis.getVoices(),
          );
          if (chosen) {
            utterance.voice = chosen;
            utterance.lang = chosen.lang;
          } else {
            utterance.lang = 'es-MX';
          }
          utterance.rate = 1.02;
          utterance.pitch = 0.98;
          utterance.volume = 0.96;

          utterance.onstart = () => setIsSpeaking(true);
          utterance.onend = () => setIsSpeaking(false);
          utterance.onerror = () => setIsSpeaking(false);

          window.speechSynthesis.speak(utterance);
        } catch {
          setIsSpeaking(false);
        }
      }, 140);
    } catch {
      setIsSpeaking(false);
    }

    return () => {
      if (startTimer !== null) window.clearTimeout(startTimer);
    };
  }, [isSupported, script, slideKey, voiceEnabled, isMuted, isPaused, cancelSpeech]);

  const toggleVoice = useCallback(() => {
    setVoiceEnabled((prev) => {
      const next = !prev;
      if (!next) {
        cancelSpeech();
      } else {
        // Allow current slide script to speak immediately when re-enabled
        lastSpokenKeyRef.current = '';
      }
      return next;
    });
  }, [cancelSpeech]);

  useEffect(() => {
    return () => {
      cancelSpeech();
    };
  }, [cancelSpeech]);

  return {
    voiceEnabled,
    isSpeaking,
    isVoiceSupported: isSupported,
    toggleVoice,
  };
}
