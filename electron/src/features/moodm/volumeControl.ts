import { useCallback, useEffect, useRef, useState } from 'react';
import { playerEngine } from '@/features/player/engine/playerEngine';
import { usePlayerStore } from '@/features/player/store/playerStore';

const SYNC_EVENT = 'moodm:volume-sync';

export interface ActiveVolumeState {
  volume: number;
  muted: boolean;
  targetLabel: string;
  supported: boolean;
  setVolume: (next: number) => void;
  toggleMute: () => void;
  stepVolume: (delta: number) => void;
}

function dispatchSync(volume: number, muted: boolean, targetLabel: string) {
  try {
    window.dispatchEvent(new CustomEvent(SYNC_EVENT, { detail: { volume, muted, targetLabel } }));
  } catch {}
}

interface SharedVolumeEntry {
  volume: number;
  muted: boolean;
  targetLabel: string;
  fetchedAt: number;
  inFlight: Promise<void> | null;
  timer: ReturnType<typeof setInterval> | null;
  subscribers: Set<(entry: { volume: number; muted: boolean; targetLabel: string }) => void>;
}

const sharedExternalPolls = new Map<string, SharedVolumeEntry>();
const POLL_INTERVAL_MS = 5000;
const CACHE_FRESH_MS = 2500;
let visibilityBound = false;

function isDocumentVisible(): boolean {
  return typeof document === 'undefined' || document.visibilityState !== 'hidden';
}

async function runSharedVolumeFetch(sourceKey: string, entry: SharedVolumeEntry): Promise<void> {
  if (!isDocumentVisible()) return;
  if (!window.moodmElectron?.moodmAgent) return;
  if (entry.inFlight) return entry.inFlight;

  entry.inFlight = (async () => {
    try {
      const res = await window.moodmElectron?.moodmAgent(`volume:get:${sourceKey}`);
      if (!res || typeof res !== 'object') return;
      const r = res as { ok?: boolean; volume?: number; muted?: boolean; target?: string };
      if (r.ok && typeof r.volume === 'number') {
        const clamped = Math.max(0, Math.min(1, r.volume));
        entry.volume = clamped;
        entry.muted = Boolean(r.muted || clamped <= 0.001);
        if (r.target) entry.targetLabel = r.target;
        entry.fetchedAt = Date.now();
        const snapshot = { volume: entry.volume, muted: entry.muted, targetLabel: entry.targetLabel };
        entry.subscribers.forEach((cb) => cb(snapshot));
      }
    } catch {
      // Keep last responsive slider value so UI controls remain usable
    } finally {
      entry.inFlight = null;
    }
  })();

  return entry.inFlight;
}

function ensureVisibilityHook() {
  if (visibilityBound || typeof document === 'undefined') return;
  visibilityBound = true;
  document.addEventListener('visibilitychange', () => {
    const visible = isDocumentVisible();
    for (const [key, entry] of sharedExternalPolls.entries()) {
      if (entry.subscribers.size === 0) continue;
      if (visible) {
        if (!entry.timer) {
          entry.timer = setInterval(() => {
            void runSharedVolumeFetch(key, entry);
          }, POLL_INTERVAL_MS);
        }
        if (Date.now() - entry.fetchedAt >= CACHE_FRESH_MS) {
          void runSharedVolumeFetch(key, entry);
        }
      } else if (entry.timer) {
        clearInterval(entry.timer);
        entry.timer = null;
      }
    }
  });
}

function subscribeSharedVolume(
  sourceKey: string,
  cb: (entry: { volume: number; muted: boolean; targetLabel: string }) => void,
): () => void {
  ensureVisibilityHook();
  let entry = sharedExternalPolls.get(sourceKey);
  if (!entry) {
    entry = {
      volume: 0.8,
      muted: false,
      targetLabel: sourceKey || 'App',
      fetchedAt: 0,
      inFlight: null,
      timer: null,
      subscribers: new Set(),
    };
    sharedExternalPolls.set(sourceKey, entry);
  }
  entry.subscribers.add(cb);

  if (entry.fetchedAt > 0) {
    cb({ volume: entry.volume, muted: entry.muted, targetLabel: entry.targetLabel });
  }
  if (isDocumentVisible()) {
    if (Date.now() - entry.fetchedAt >= CACHE_FRESH_MS) {
      void runSharedVolumeFetch(sourceKey, entry);
    }
    if (!entry.timer) {
      const targetEntry = entry;
      entry.timer = setInterval(() => {
        void runSharedVolumeFetch(sourceKey, targetEntry);
      }, POLL_INTERVAL_MS);
    }
  }

  return () => {
    const current = sharedExternalPolls.get(sourceKey);
    if (!current) return;
    current.subscribers.delete(cb);
    if (current.subscribers.size === 0) {
      if (current.timer) {
        clearInterval(current.timer);
        current.timer = null;
      }
      if (!current.inFlight) {
        sharedExternalPolls.delete(sourceKey);
      }
    }
  };
}

export function useAppVolume(source?: string, own?: boolean): ActiveVolumeState {
  const localVolume = usePlayerStore(s => s.volume);
  const localMuted = localVolume <= 0.001;
  const [extVolume, setExtVolume] = useState(0.8);
  const [extMuted, setExtMuted] = useState(false);
  const [targetLabel, setTargetLabel] = useState(own ? 'Moodm' : source || 'App');
  const [supported, setSupported] = useState(true);
  const lastNonZeroRef = useRef(0.8);
  const draggingUntilRef = useRef(0);
  const sendTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingLevelRef = useRef<number | null>(null);

  const sourceKey = (source || '').trim();

  useEffect(() => {
    const onSync = (ev: Event) => {
      const detail = (ev as CustomEvent<{ volume: number; muted: boolean; targetLabel: string }>).detail;
      if (!detail || own) return;
      if (Date.now() < draggingUntilRef.current) return;
      setExtVolume(detail.volume);
      setExtMuted(detail.muted);
      if (detail.targetLabel) setTargetLabel(detail.targetLabel);
    };
    window.addEventListener(SYNC_EVENT, onSync);
    return () => window.removeEventListener(SYNC_EVENT, onSync);
  }, [own]);

  useEffect(() => {
    if (own) {
      setTargetLabel('Moodm');
      setSupported(true);
      return;
    }

    return subscribeSharedVolume(sourceKey, (next) => {
      if (Date.now() < draggingUntilRef.current) return;
      if (next.volume > 0.01) lastNonZeroRef.current = next.volume;
      setExtVolume(next.volume);
      setExtMuted(next.muted);
      if (next.targetLabel) setTargetLabel(next.targetLabel);
      setSupported(true);
    });
  }, [own, sourceKey]);

  const flushExternalVolume = useCallback(
    (level: number) => {
      const clamped = Math.max(0, Math.min(1, level));
      pendingLevelRef.current = clamped;
      if (sendTimerRef.current) return;
      sendTimerRef.current = setTimeout(() => {
        sendTimerRef.current = null;
        const targetLevel = pendingLevelRef.current;
        pendingLevelRef.current = null;
        if (targetLevel === null) return;
        void window.moodmElectron
          ?.moodmAgent(`volume:set:${targetLevel.toFixed(3)}:${sourceKey}`)
          .then((res) => {
            const r = res as { ok?: boolean; target?: string } | undefined;
            if (r?.ok && r.target) setTargetLabel(r.target);
          })
          .catch(() => {});
      }, 45);
    },
    [sourceKey],
  );

  const applyOwnVolume = useCallback((value: number) => {
    if (typeof (playerEngine as { setVolume?: (v: number) => void })?.setVolume === 'function') {
      playerEngine.setVolume(value);
    }
    usePlayerStore.getState().setVolume(value);
  }, []);

  const setVolume = useCallback(
    (next: number) => {
      const clamped = Math.max(0, Math.min(1, Number.isFinite(next) ? next : 0.8));
      if (clamped > 0.01) lastNonZeroRef.current = clamped;
      if (own) {
        applyOwnVolume(clamped);
        return;
      }
      draggingUntilRef.current = Date.now() + 900;
      const shared = sharedExternalPolls.get(sourceKey);
      if (shared) {
        shared.volume = clamped;
        shared.muted = clamped <= 0.001;
        shared.fetchedAt = Date.now();
      }
      setExtVolume(clamped);
      setExtMuted(clamped <= 0.001);
      dispatchSync(clamped, clamped <= 0.001, targetLabel);
      flushExternalVolume(clamped);
    },
    [applyOwnVolume, flushExternalVolume, own, sourceKey, targetLabel],
  );

  const toggleMute = useCallback(() => {
    if (own) {
      if (localVolume > 0.01) lastNonZeroRef.current = localVolume;
      const next = localMuted ? Math.max(0.15, lastNonZeroRef.current || 0.7) : 0;
      applyOwnVolume(next);
      return;
    }
    const currentlyMuted = extMuted || extVolume <= 0.001;
    const next = currentlyMuted ? Math.max(0.15, lastNonZeroRef.current || 0.7) : 0;
    setVolume(next);
  }, [extMuted, extVolume, localMuted, localVolume, own, setVolume]);

  const stepVolume = useCallback(
    (delta: number) => {
      const current = own ? (localMuted ? 0 : localVolume) : extMuted ? 0 : extVolume;
      setVolume(Math.max(0, Math.min(1, current + delta)));
    },
    [extMuted, extVolume, localMuted, localVolume, own, setVolume],
  );

  useEffect(() => {
    return () => {
      if (sendTimerRef.current) clearTimeout(sendTimerRef.current);
    };
  }, []);

  if (own) {
    return {
      volume: localMuted ? 0 : localVolume,
      muted: localMuted || localVolume <= 0.001,
      targetLabel: 'Moodm',
      supported: true,
      setVolume,
      toggleMute,
      stepVolume,
    };
  }

  return {
    volume: extMuted ? 0 : extVolume,
    muted: extMuted || extVolume <= 0.001,
    targetLabel,
    supported,
    setVolume,
    toggleMute,
    stepVolume,
  };
}
