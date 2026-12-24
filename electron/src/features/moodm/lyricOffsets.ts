import { create } from 'zustand';
import { persist } from 'zustand/middleware';

type OffsetState = {
  offsets: Record<string, number>;
  setOffset: (trackId: string, value: number) => void;
};

/** Only calibration values are persisted; lyrics and account data are not stored here. */
export const useMoodmLyricOffsets = create<OffsetState>()(
  persist(
    (set) => ({
      offsets: {},
      setOffset: (trackId, value) =>
        set((state) => {
          if (!trackId || !Number.isFinite(value)) return state;
          const offsets = { ...state.offsets };
          const next = Math.max(-30000, Math.min(30000, Math.round(value)));
          if (next === 0) delete offsets[trackId];
          else offsets[trackId] = next;
          return { offsets };
        }),
    }),
    {
      name: 'moodm-lyric-offsets-v1',
      partialize: (state) => ({ offsets: state.offsets }),
    },
  ),
);

export interface PlaybackClockSettingsState {
  /** Feature flag: master PLL clock + output latency compensation. */
  enabled: boolean;
  /** Feature flag: live vocal formant / onset alignment & delay detection. */
  voiceSyncEnabled: boolean;
  /** Optional guard: clamp automatic vocal offset to ±120 ms when manual latency calibration is active. */
  limitVocalWhenCalibrated: boolean;
  /** Current audio output deviceId (defaults to 'default'). */
  activeDeviceId: string;
  /** Manual global output latency calibration in ms keyed by deviceId (-1000..1000). */
  deviceLatenciesMs: Record<string, number>;
  setEnabled: (enabled: boolean) => void;
  setVoiceSyncEnabled: (enabled: boolean) => void;
  setLimitVocalWhenCalibrated: (limit: boolean) => void;
  setActiveDeviceId: (deviceId: string) => void;
  setDeviceLatencyMs: (deviceId: string, ms: number) => void;
}

export const usePlaybackClockSettings = create<PlaybackClockSettingsState>()(
  persist(
    (set) => ({
      enabled: true,
      voiceSyncEnabled: false,
      limitVocalWhenCalibrated: false,
      activeDeviceId: 'default',
      deviceLatenciesMs: {},
      setEnabled: (enabled) => set({ enabled }),
      setVoiceSyncEnabled: (voiceSyncEnabled) => set({ voiceSyncEnabled }),
      setLimitVocalWhenCalibrated: (limitVocalWhenCalibrated) => set({ limitVocalWhenCalibrated }),
      setActiveDeviceId: (deviceId) =>
        set({ activeDeviceId: deviceId || 'default' }),
      setDeviceLatencyMs: (deviceId, ms) =>
        set((state) => {
          const key = deviceId || 'default';
          if (!Number.isFinite(ms)) return state;
          const clamped = Math.max(-1000, Math.min(1000, Math.round(ms)));
          const next = { ...state.deviceLatenciesMs };
          if (clamped === 0) delete next[key];
          else next[key] = clamped;
          return { deviceLatenciesMs: next };
        }),
    }),
    {
      name: 'moodm-playback-clock-v1',
      partialize: (state) => ({
        enabled: state.enabled,
        voiceSyncEnabled: state.voiceSyncEnabled,
        limitVocalWhenCalibrated: state.limitVocalWhenCalibrated,
        activeDeviceId: state.activeDeviceId,
        deviceLatenciesMs: state.deviceLatenciesMs,
      }),
    },
  ),
);

export async function detectActiveAudioOutputDeviceId(): Promise<string> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices?.enumerateDevices
  ) {
    return 'default';
  }
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const out = devices.find((d) => d.kind === 'audiooutput');
    return out?.deviceId || 'default';
  } catch {
    return 'default';
  }
}
