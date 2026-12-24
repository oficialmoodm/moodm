import { create } from "zustand";
import type { Track } from "@/shared/types";

const CUSTOM_TRACKS_KEY = "moodm_imported_tracks_v10";
const OVERRIDES_KEY = "moodm_track_overrides_v10";

export interface TrackOverride {
  trackId: string;
  title?: string;
  artists?: string;
  coverUrl?: string;
  lyricsText?: string;
}

interface CustomTracksState {
  tracks: Track[];
  customTracks: Track[];
  overrides: Record<string, TrackOverride>;
  modalOpen: boolean;
  editingTrack: Track | null;
  openModal: (trackToEdit?: Track | null) => void;
  closeModal: () => void;
  addOrUpdateCustomTrack: (track: Track, override?: TrackOverride) => void;
  setTrackOverride: (trackId: string, override: Partial<TrackOverride>) => void;
  removeCustomTrack: (trackId: string) => void;
}

function loadCustomTracks(): Track[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(CUSTOM_TRACKS_KEY);
    return raw ? (JSON.parse(raw) as Track[]) : [];
  } catch {
    return [];
  }
}

function loadOverrides(): Record<string, TrackOverride> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(OVERRIDES_KEY);
    return raw ? (JSON.parse(raw) as Record<string, TrackOverride>) : {};
  } catch {
    return {};
  }
}

const initialTracks = loadCustomTracks();

export const useCustomTracksStore = create<CustomTracksState>((set, get) => ({
  tracks: initialTracks,
  customTracks: initialTracks,
  overrides: loadOverrides(),
  modalOpen: false,
  editingTrack: null,
  openModal: (trackToEdit = null) =>
    set({ modalOpen: true, editingTrack: trackToEdit }),
  closeModal: () => set({ modalOpen: false, editingTrack: null }),
  addOrUpdateCustomTrack: (track, override) => {
    const existing = get().customTracks.filter((t) => t.id !== track.id);
    const nextTracks = [track, ...existing];
    const nextOverrides = { ...get().overrides };
    if (override) {
      nextOverrides[track.id] = {
        ...nextOverrides[track.id],
        ...override,
        trackId: track.id,
      };
    }
    if (typeof window !== "undefined") {
      localStorage.setItem(CUSTOM_TRACKS_KEY, JSON.stringify(nextTracks));
      localStorage.setItem(OVERRIDES_KEY, JSON.stringify(nextOverrides));
    }
    set({
      tracks: nextTracks,
      customTracks: nextTracks,
      overrides: nextOverrides,
    });
  },
  setTrackOverride: (trackId, patch) => {
    const current = get().overrides[trackId] || { trackId };
    const updated: TrackOverride = { ...current, ...patch, trackId };
    const nextOverrides = { ...get().overrides, [trackId]: updated };
    const nextTracks = get().customTracks.map((t) =>
      t.id === trackId
        ? {
            ...t,
            title: updated.title || t.title,
            artists: updated.artists || t.artists,
            coverUrl: updated.coverUrl || t.coverUrl,
            lyricsText: updated.lyricsText ?? t.lyricsText,
          }
        : t,
    );
    if (typeof window !== "undefined") {
      localStorage.setItem(OVERRIDES_KEY, JSON.stringify(nextOverrides));
      localStorage.setItem(CUSTOM_TRACKS_KEY, JSON.stringify(nextTracks));
    }
    set({
      overrides: nextOverrides,
      tracks: nextTracks,
      customTracks: nextTracks,
    });
  },
  removeCustomTrack: (trackId) => {
    const nextTracks = get().customTracks.filter((t) => t.id !== trackId);
    if (typeof window !== "undefined") {
      localStorage.setItem(CUSTOM_TRACKS_KEY, JSON.stringify(nextTracks));
    }
    set({ tracks: nextTracks, customTracks: nextTracks });
  },
}));
