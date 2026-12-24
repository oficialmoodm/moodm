import { memo, useEffect, useMemo, useState } from 'react';
import type { PronunciationPart } from '@/shared/contracts/pronunciation';
import { buildProsodicLineSyllables } from '@/features/lyrics/syllables';

interface CacheEntry {
  parts?: PronunciationPart[];
  error?: string;
  expiresAt?: number;
}

const MAX_PRONUNCIATION_CACHE = 250;
const NEGATIVE_CACHE_TTL_MS = 30_000;
const cache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<CacheEntry>>();

function readCache(key: string): CacheEntry | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (entry.expiresAt && Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  // Refresh LRU recency
  cache.delete(key);
  cache.set(key, entry);
  return entry;
}

function writeCache(key: string, entry: CacheEntry) {
  if (cache.has(key)) {
    cache.delete(key);
  } else if (cache.size >= MAX_PRONUNCIATION_CACHE) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) cache.delete(oldestKey);
  }
  cache.set(key, entry);
}

function literalPronunciation(parts: PronunciationPart[]) {
  return parts.map((part) => part.readable || part.word).join(' ');
}

export const Pronunciation = memo(function Pronunciation({
  text,
  source,
  lineIndex,
  timeMs,
  nextTimeMs,
  wordCount,
  registerSpan,
  onSyllablesReady,
}: {
  text: string;
  source: string;
  lineIndex?: number;
  timeMs?: number;
  nextTimeMs?: number;
  wordCount?: number;
  registerSpan?: (lineIndex: number, wordIndex: number, totalWords: number, el: HTMLElement | null) => void;
  onSyllablesReady?: (lineIndex: number, syls: { timeMs: number; endMs: number }[]) => void;
}) {
  const [result, setResult] = useState<{ text: string; parts?: PronunciationPart[]; error?: string } | null>(() => {
    if (source !== 'en' || !text) return null;
    const hit = readCache(text);
    return hit ? { text, parts: hit.parts, error: hit.error } : null;
  });

  useEffect(() => {
    let cancelled = false;
    if (source !== 'en' || !text) return;
    const cached = readCache(text);
    if (cached) {
      setResult({ text, parts: cached.parts, error: cached.error });
      return;
    }
    const lookup = window.moodmElectron?.moodmPronunciation;
    if (!lookup) {
      setResult({ text, error: 'La pronunciación no está disponible en esta versión.' });
      return;
    }

    let pending = inFlight.get(text);
    if (!pending) {
      pending = lookup(text)
        .then((value) => {
          if (value.parts && value.parts.length > 0) {
            const entry: CacheEntry = { parts: value.parts };
            writeCache(text, entry);
            return entry;
          }
          const negEntry: CacheEntry = {
            parts: value.parts,
            error: value.error,
            expiresAt: Date.now() + NEGATIVE_CACHE_TTL_MS,
          };
          writeCache(text, negEntry);
          return negEntry;
        })
        .catch(() => {
          const errEntry: CacheEntry = {
            error: 'No se pudo cargar la pronunciación.',
            expiresAt: Date.now() + NEGATIVE_CACHE_TTL_MS,
          };
          writeCache(text, errEntry);
          return errEntry;
        })
        .finally(() => {
          inFlight.delete(text);
        });
      inFlight.set(text, pending);
    }

    void pending.then((entry) => {
      if (!cancelled) {
        setResult({ text, parts: entry.parts, error: entry.error });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [text, source]);

  const current = result?.text === text ? result : null;
  const parts = current?.parts || [];
  const readable = useMemo(() => literalPronunciation(parts), [parts]);

  const syllableSpans = useMemo(() => {
    if (!readable || timeMs === undefined || !onSyllablesReady) return null;
    const syls = buildProsodicLineSyllables({ timeMs, text: readable }, nextTimeMs);
    return syls.length > 0 ? syls : null;
  }, [readable, timeMs, nextTimeMs, onSyllablesReady]);

  useEffect(() => {
    if (lineIndex !== undefined && syllableSpans && onSyllablesReady) {
      onSyllablesReady(lineIndex, syllableSpans);
    }
  }, [lineIndex, syllableSpans, onSyllablesReady]);

  if (source !== 'en') {
    return <small className="moodm-pronunciation-error">Selecciona Inglés como idioma original para ver la pronunciación.</small>;
  }
  if (!text) return null;
  if (!current) return <small className="moodm-pronunciation-loading" role="status">Preparando pronunciación…</small>;
  if (current.error) return <small className="moodm-pronunciation-error" role="status">{current.error}</small>;
  if (!readable) return null;

  const hasSyllableSync = Boolean(registerSpan && lineIndex !== undefined && syllableSpans && syllableSpans.length > 0);
  const hasWordSync = Boolean(registerSpan && lineIndex !== undefined && wordCount === parts.length);

  return (
    <span className="moodm-pronunciation" aria-label={`Pronunciación: ${readable}`}>
      <small>Pronunciación</small>
      <span>
        {hasSyllableSync
          ? syllableSpans!.map((syl, idx) => (
              <span
                className="moodm-pronunciation-word"
                key={`${idx}-${syl.text}`}
                ref={(el) => registerSpan!(lineIndex!, idx, syllableSpans!.length, el)}
              >
                {syl.text}
              </span>
            ))
          : hasWordSync
          ? parts.map((part, index) => (
              <span
                className="moodm-pronunciation-word"
                key={`${index}-${part.word}`}
                ref={(el) => registerSpan!(lineIndex!, index, parts.length, el)}
              >
                {part.readable || part.word}
                {index < parts.length - 1 ? ' ' : ''}
              </span>
            ))
          : readable}
      </span>
    </span>
  );
});
