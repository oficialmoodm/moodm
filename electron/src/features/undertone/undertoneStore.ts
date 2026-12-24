import { create } from 'zustand';

export interface UndertoneRequestedTrack {
  id?: string;
  title: string;
  artist: string;
  album?: string;
  coverUrl?: string;
  durationSec?: number;
}

export interface UndertoneLivePlaybackInfo {
  trackKey: string;
  bpm: number;
  keyLabel: string;
  meter: string;
  activeChord: string;
  energyPct: number;
}

interface UndertoneBridgeState {
  pendingTrack: UndertoneRequestedTrack | null;
  liveInfoByTrack: Record<string, UndertoneLivePlaybackInfo>;
  requestTrackForUndertone: (track: UndertoneRequestedTrack) => void;
  clearPendingTrack: () => void;
  setTrackLiveInfo: (key: string, info: UndertoneLivePlaybackInfo) => void;
}

export function normalizeUndertoneIdentity(title: string, artist: string): string {
  const cleanArtist = (artist || '').split(/\s+[—–]\s+/)[0].trim().toLowerCase();
  return `${(title || '').trim().toLowerCase()}::${cleanArtist}`;
}

export const useUndertoneBridgeStore = create<UndertoneBridgeState>((set) => ({
  pendingTrack: null,
  liveInfoByTrack: {},
  requestTrackForUndertone: (track) => set({ pendingTrack: track }),
  clearPendingTrack: () => set({ pendingTrack: null }),
  setTrackLiveInfo: (key, info) =>
    set((s) => ({
      liveInfoByTrack: { ...s.liveInfoByTrack, [key]: info },
    })),
}));
