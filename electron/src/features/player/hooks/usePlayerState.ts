import { useCallback, useRef, useSyncExternalStore } from "react";
import { playerEngine, type PlayerState } from "../engine/playerEngine";
import { usePlayerStore, type PlayerStore } from "../store/playerStore";

const EMPTY_STATE: PlayerState = {
  status: "idle",
  queue: [],
  currentIndex: -1,
  currentTrack: null,
  positionMs: 0,
  durationMs: 0,
  volume: 1,
  repeat: "off",
  shuffle: false,
  error: null,
  playbackMode: null,
  playbackContext: null,
  playbackContextCover: null,
  audioQuality: "high",
  miniPlayerStyle: "default",
  accentVariant: "default",
  pauseOnDeviceChange: true,
  autoplaySimilar: true,
  trackDoubleClickBehavior: "play",
  defaultPlaybackContext: "resume",
  fullscreen: false,
  playbackRate: 1,
  pitchSemitones: 0,
  isPitchLinked: true,
  keepSpeedAcrossTracks: true,
  isReverbEnabled: false,
  reverbLevel: 0.35,
};

export function usePlayerState(): PlayerState {
  const accessedKeysRef = useRef<Set<keyof PlayerState>>(new Set());
  const snapshotRef = useRef<PlayerState>(playerEngine.getSnapshot());
  const proxyRef = useRef<PlayerState | null>(null);

  const subscribe = useCallback((onStoreChange: () => void) => {
    return playerEngine.subscribe(() => {
      const nextState = playerEngine.getSnapshot();
      const prevState = snapshotRef.current;
      const keys = accessedKeysRef.current;
      if (keys.size === 0) {
        snapshotRef.current = nextState;
        return;
      }
      for (const key of keys) {
        if (!Object.is(prevState[key], nextState[key])) {
          snapshotRef.current = nextState;
          proxyRef.current = null;
          onStoreChange();
          return;
        }
      }
    });
  }, []);

  const getSnapshot = useCallback(() => {
    const latest = playerEngine.getSnapshot();
    const prev = snapshotRef.current;
    const keys = accessedKeysRef.current;
    if (proxyRef.current) {
      let changed = false;
      for (const key of keys) {
        if (!Object.is(prev[key], latest[key])) {
          changed = true;
          break;
        }
      }
      if (!changed) {
        return proxyRef.current;
      }
    }
    snapshotRef.current = latest;
    const nextKeys = new Set<keyof PlayerState>();
    accessedKeysRef.current = nextKeys;
    const proxy = new Proxy(latest, {
      get(target, prop, receiver) {
        if (typeof prop === "string") {
          nextKeys.add(prop as keyof PlayerState);
        }
        return Reflect.get(target, prop, receiver);
      },
      ownKeys(target) {
        for (const k of Reflect.ownKeys(target)) {
          if (typeof k === "string") {
            nextKeys.add(k as keyof PlayerState);
          }
        }
        return Reflect.ownKeys(target);
      },
    });
    proxyRef.current = proxy;
    return proxy;
  }, []);

  return useSyncExternalStore(subscribe, getSnapshot, () => EMPTY_STATE);
}

export function usePlayerSelector<T>(selector: (state: PlayerStore) => T): T {
  return usePlayerStore(selector);
}
