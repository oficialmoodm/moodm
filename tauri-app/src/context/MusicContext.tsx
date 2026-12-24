import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import {
  MoodmDataBridge,
  LivePlaybackState,
  DashboardStats,
  SessionRecord,
  FavoriteTrack,
  TrackerStatus,
  UserProfile,
  INITIAL_USER,
} from "../services/dataStore";

interface MusicContextType {
  livePlayback: LivePlaybackState;
  currentPositionMs: number;
  stats: DashboardStats;
  recentSessions: SessionRecord[];
  favorites: FavoriteTrack[];
  trackerStatus: TrackerStatus | null;
  user: UserProfile;
  isAuthOpen: boolean;
  isProfileOpen: boolean;
  setIsAuthOpen: (open: boolean) => void;
  setIsProfileOpen: (open: boolean) => void;
  refreshData: () => Promise<void>;
  clearAllData: () => Promise<void>;
  toggleFavorite: (title?: string, artist?: string, album?: string, duration_ms?: number) => Promise<boolean>;
  togglePlayback: () => Promise<void>;
  seekTo: (ms: number) => void;
  toggleFollowArtist: (artist: string) => Promise<boolean>;
  login: (email: string, name: string) => void;
  logout: () => void;
  formatDuration: (ms: number) => string;
  formatMinutesSeconds: (ms: number) => string;
}

const MusicContext = createContext<MusicContextType | undefined>(undefined);

export const MusicProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [livePlayback, setLivePlayback] = useState<LivePlaybackState>({
    is_active: true,
    is_playing: true,
    track_title: "En la Ciudad de la Furia",
    track_artist: "Soda Stereo",
    track_album: "Obras Cumbres",
    source_app: "Spotify.exe",
    duration_ms: 345000, // 05:45
    base_position_ms: 283000, // 04:43
    listened_ms: 283000,
    updated_at: Date.now(),
    is_favorite: true,
  });

  const [currentPositionMs, setCurrentPositionMs] = useState<number>(283000);
  const [stats, setStats] = useState<DashboardStats>({
    total_listened_ms: 32100000,
    song_count: 50,
    artist_count: 40,
    album_count: 47,
    top_tracks: [],
    genres: [],
    sessions_count: 194,
    weekly_days: [],
  });
  const [recentSessions, setRecentSessions] = useState<SessionRecord[]>([]);
  const [favorites, setFavorites] = useState<FavoriteTrack[]>([]);
  const [trackerStatus] = useState<TrackerStatus | null>(null);
  const [user, setUser] = useState<UserProfile>(INITIAL_USER);
  const [isAuthOpen, setIsAuthOpen] = useState<boolean>(false);
  const [isProfileOpen, setIsProfileOpen] = useState<boolean>(false);

  const refreshData = useCallback(async () => {
    try {
      const [newStats, sessions, favs, pb] = await Promise.all([
        MoodmDataBridge.getDashboardStats(),
        MoodmDataBridge.getRecentSessions(50),
        MoodmDataBridge.getFavorites(),
        MoodmDataBridge.getPlaybackState(),
      ]);
      setStats(newStats);
      setRecentSessions(sessions);
      setFavorites(favs);
      if (pb && pb.track_title) {
        setLivePlayback(pb);
      }
    } catch (err) {
      console.error("Error refreshing Moodm data:", err);
    }
  }, []);

  // Real-time smooth playback tick (100ms interval for precision)
  useEffect(() => {
    const timer = setInterval(() => {
      if (livePlayback.is_playing && livePlayback.duration_ms > 0) {
        const elapsed = Date.now() - (livePlayback.updated_at || Date.now());
        const nextPos = Math.min(
          livePlayback.duration_ms,
          livePlayback.base_position_ms + elapsed
        );
        setCurrentPositionMs(nextPos);
      } else {
        setCurrentPositionMs(livePlayback.base_position_ms);
      }
    }, 100);

    return () => clearInterval(timer);
  }, [
    livePlayback.is_playing,
    livePlayback.base_position_ms,
    livePlayback.updated_at,
    livePlayback.duration_ms,
  ]);

  const toggleFavorite = async (
    title?: string,
    artist?: string,
    album?: string,
    duration_ms?: number
  ): Promise<boolean> => {
    const targetTitle = title || livePlayback.track_title;
    const targetArtist = artist || livePlayback.track_artist;
    const targetAlbum = album || livePlayback.track_album;
    const targetDur = duration_ms || livePlayback.duration_ms;

    if (!targetTitle) return false;

    const newFavState = await MoodmDataBridge.toggleFavorite(
      targetTitle,
      targetArtist,
      targetAlbum,
      targetDur
    );

    if (
      targetTitle.toLowerCase() === livePlayback.track_title.toLowerCase() &&
      targetArtist.toLowerCase() === livePlayback.track_artist.toLowerCase()
    ) {
      setLivePlayback((prev) => ({ ...prev, is_favorite: newFavState }));
    }

    const updatedFavs = await MoodmDataBridge.getFavorites();
    setFavorites(updatedFavs);
    return newFavState;
  };

  const togglePlayback = async () => {
    const nextPlaying = !livePlayback.is_playing;
    setLivePlayback((prev) => ({
      ...prev,
      is_playing: nextPlaying,
      base_position_ms: currentPositionMs,
      updated_at: Date.now(),
    }));
    await MoodmDataBridge.togglePlayback();
  };

  const seekTo = (ms: number) => {
    const clamped = Math.max(0, Math.min(livePlayback.duration_ms, ms));
    setLivePlayback((prev) => ({
      ...prev,
      base_position_ms: clamped,
      updated_at: Date.now(),
    }));
    setCurrentPositionMs(clamped);
  };

  const toggleFollowArtist = async (artist: string): Promise<boolean> => {
    return await MoodmDataBridge.toggleFollowArtist(artist);
  };

  const clearAllData = async () => {
    await MoodmDataBridge.deleteAllData();
    await refreshData();
  };

  const login = (email: string, name: string) => {
    setUser({
      id: `usr_${Date.now()}`,
      name,
      email,
      avatarUrl: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&q=80",
      joinedDate: "Septiembre 2026",
      isLoggedIn: true,
    });
    setIsAuthOpen(false);
  };

  const logout = () => {
    setUser(INITIAL_USER);
    setIsProfileOpen(false);
  };

  // Subscribe to live media changes from Tauri Rust Core
  useEffect(() => {
    let unlistenFn: (() => void) | undefined;

    const setupListener = async () => {
      if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
        try {
          const { listen } = await import("@tauri-apps/api/event");
          const unlisten = await listen<LivePlaybackState>("media-state-changed", (event) => {
            setLivePlayback(event.payload);
            setCurrentPositionMs(event.payload.base_position_ms);
          });
          unlistenFn = unlisten;
        } catch (e) {
          console.warn("Could not register media-state-changed listener:", e);
        }
      }
    };

    setupListener();
    refreshData();

    // Poll stats periodically (every 4 seconds) to reflect newly finished sessions
    const interval = setInterval(() => {
      refreshData();
    }, 4000);

    return () => {
      if (unlistenFn) unlistenFn();
      clearInterval(interval);
    };
  }, [refreshData]);

  // Format milliseconds into "X h Y min" or "Y min"
  const formatDuration = (ms: number): string => {
    const totalMinutes = Math.floor(ms / 60000);
    const hours = Math.floor(totalMinutes / 60);
    const mins = totalMinutes % 60;
    if (hours > 0) {
      return `${hours} h ${mins} min`;
    }
    if (mins > 0) {
      return `${mins} min`;
    }
    const secs = Math.floor(ms / 1000);
    return `${secs} s`;
  };

  // Format progress into "04:43"
  const formatMinutesSeconds = (ms: number): string => {
    const totalSeconds = Math.floor(ms / 1000);
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  };

  return (
    <MusicContext.Provider
      value={{
        livePlayback,
        currentPositionMs,
        stats,
        recentSessions,
        favorites,
        trackerStatus,
        user,
        isAuthOpen,
        isProfileOpen,
        setIsAuthOpen,
        setIsProfileOpen,
        refreshData,
        clearAllData,
        toggleFavorite,
        togglePlayback,
        seekTo,
        toggleFollowArtist,
        login,
        logout,
        formatDuration,
        formatMinutesSeconds,
      }}
    >
      {children}
    </MusicContext.Provider>
  );
};

export const useMusic = () => {
  const context = useContext(MusicContext);
  if (!context) {
    throw new Error("useMusic must be used within a MusicProvider");
  }
  return context;
};
