// Real Windows Data Engine & Local SQLite Bridge for Moodm
import userSeedData from "../data/userRealData.json";

export interface LivePlaybackState {
  is_active: boolean;
  is_playing: boolean;
  track_title: string;
  track_artist: string;
  track_album: string;
  source_app: string;
  duration_ms: number;
  base_position_ms: number;
  listened_ms: number;
  updated_at: number;
  is_favorite: boolean;
}

export interface DayStat {
  day: string;
  total_ms: number;
}

export interface TopTrackStat {
  id: string;
  title: string;
  artist: string;
  album: string;
  play_count: number;
  total_listened_ms: number;
}

export interface GenreStat {
  genre: string;
  percentage: number;
  total_ms: number;
}

export interface DashboardStats {
  total_listened_ms: number;
  song_count: number;
  artist_count: number;
  album_count: number;
  top_tracks: TopTrackStat[];
  genres: GenreStat[];
  sessions_count: number;
  weekly_days: DayStat[];
}

export interface SessionRecord {
  id: string;
  track_id: string;
  track_title: string;
  artist_name: string;
  album_title: string;
  app_id: string;
  started_at: string;
  ended_at: string;
  listened_ms: number;
  duration_ms: number;
  qualified_play: boolean;
  repeated: boolean;
}

export interface FavoriteTrack {
  id: string;
  title: string;
  artist_name: string;
  album_title: string;
  duration_ms: number;
  created_at: string;
}

export interface ArtistStats {
  artist_name: string;
  total_listened_ms: number;
  play_count: number;
  song_count: number;
  album_count: number;
  albums: string[];
  is_followed: boolean;
}

export interface TrackerStatus {
  status: string;
  source: string;
  current_app: string;
  is_playing: boolean;
  current_track: string;
  current_artist: string;
  listened_seconds: number;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  avatarUrl: string;
  joinedDate: string;
  isLoggedIn: boolean;
}

export const INITIAL_USER: UserProfile = {
  id: "user-alex",
  name: "Alex Rivera",
  email: "alex.rivera@gmail.com",
  avatarUrl: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&q=80",
  joinedDate: "Septiembre 2026",
  isLoggedIn: true,
};

export const isTauriAvailable = (): boolean => {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
};

// Web / LocalStorage Engine Storage Keys
const STORAGE_FAVORITES_KEY = "moodm_favorites_v1";
const STORAGE_FOLLOWS_KEY = "moodm_followed_artists_v1";

const getStoredFavorites = (): FavoriteTrack[] => {
  try {
    const raw = localStorage.getItem(STORAGE_FAVORITES_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {
    console.warn("Error reading favorites from localStorage", e);
  }
  // Initial favorites from user's top tracks
  const initFavs: FavoriteTrack[] = [
    {
      id: "soda_stereo___en_la_ciudad_de_la_furia",
      title: "En la Ciudad de la Furia",
      artist_name: "Soda Stereo",
      album_title: "Obras Cumbres",
      duration_ms: 345533,
      created_at: new Date().toISOString(),
    },
    {
      id: "frank_ocean___nights",
      title: "Nights",
      artist_name: "Frank Ocean",
      album_title: "Blonde",
      duration_ms: 307000,
      created_at: new Date().toISOString(),
    },
    {
      id: "caifanes___mátenme_porque_me_muero",
      title: "Mátenme Porque Me Muero",
      artist_name: "Caifanes",
      album_title: "Caifanes",
      duration_ms: 213000,
      created_at: new Date().toISOString(),
    }
  ];
  return initFavs;
};

const saveStoredFavorites = (favs: FavoriteTrack[]) => {
  try {
    localStorage.setItem(STORAGE_FAVORITES_KEY, JSON.stringify(favs));
  } catch (e) {
    console.warn("Error saving favorites to localStorage", e);
  }
};

const getStoredFollows = (): string[] => {
  try {
    const raw = localStorage.getItem(STORAGE_FOLLOWS_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {
    console.warn("Error reading follows from localStorage", e);
  }
  return ["Frank Ocean"];
};

const saveStoredFollows = (follows: string[]) => {
  try {
    localStorage.setItem(STORAGE_FOLLOWS_KEY, JSON.stringify(follows));
  } catch (e) {
    console.warn("Error saving follows to localStorage", e);
  }
};

export class MoodmDataBridge {
  public static async getPlaybackState(): Promise<LivePlaybackState> {
    if (isTauriAvailable()) {
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        const state = await invoke<LivePlaybackState>("get_live_state");
        if (state && (state.track_title || state.is_active)) {
          return state;
        }
      } catch (err) {
        console.warn("Tauri get_live_state error:", err);
      }
    }

    // Web / Fallback state
    const favs = getStoredFavorites();
    const isFav = favs.some(f => f.title.toLowerCase() === "en la ciudad de la furia");

    return {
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
      is_favorite: isFav,
    };
  }

  public static async getDashboardStats(): Promise<DashboardStats> {
    if (isTauriAvailable()) {
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        const stats = await invoke<DashboardStats>("get_dashboard_stats");
        if (stats && stats.total_listened_ms > 0) {
          return stats;
        }
      } catch (err) {
        console.warn("Tauri get_dashboard_stats error:", err);
      }
    }

    // Return Real User Seed Data
    const defaultWeeklyDays: DayStat[] = [
      { day: "L", total_ms: 10800000 }, // 3h
      { day: "M", total_ms: 7200000 },  // 2h
      { day: "X", total_ms: 5400000 },  // 1.5h
      { day: "J", total_ms: 18000000 }, // 5h
      { day: "V", total_ms: 21600000 }, // 6h
      { day: "S", total_ms: 9000000 },  // 2.5h
      { day: "D", total_ms: 7200000 },  // 2h
    ];

    const defaultGenres: GenreStat[] = [
      { genre: "Alternative", percentage: 31, total_ms: 11000000 },
      { genre: "Indie", percentage: 24, total_ms: 8500000 },
      { genre: "R&B", percentage: 19, total_ms: 6700000 },
      { genre: "Hip-Hop", percentage: 14, total_ms: 5000000 },
      { genre: "Pop", percentage: 7, total_ms: 2500000 },
      { genre: "Otros", percentage: 5, total_ms: 1800000 },
    ];

    return {
      total_listened_ms: userSeedData.total_listened_ms || 32100000, // ~8h 55min
      song_count: userSeedData.song_count || 50,
      artist_count: userSeedData.artist_count || 40,
      album_count: userSeedData.album_count || 47,
      sessions_count: userSeedData.sessions_count || 194,
      top_tracks: (userSeedData.top_tracks as TopTrackStat[]) || [],
      genres: defaultGenres,
      weekly_days: defaultWeeklyDays,
    };
  }

  public static async getRecentSessions(limit: number = 50): Promise<SessionRecord[]> {
    if (isTauriAvailable()) {
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        const sessions = await invoke<SessionRecord[]>("get_recent_sessions", { limit });
        if (sessions && sessions.length > 0) {
          return sessions;
        }
      } catch (err) {
        console.warn("Tauri get_recent_sessions error:", err);
      }
    }

    return (userSeedData.recent_sessions as SessionRecord[]) || [];
  }

  public static async toggleFavorite(
    title: string,
    artist: string,
    album?: string,
    duration_ms?: number
  ): Promise<boolean> {
    if (isTauriAvailable()) {
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        return await invoke<boolean>("toggle_favorite", {
          title,
          artist,
          album: album || "",
          durationMs: duration_ms || 0,
        });
      } catch (err) {
        console.warn("Tauri toggle_favorite error:", err);
      }
    }

    // Web LocalStorage handler
    const favs = getStoredFavorites();
    const cleanId = `${artist.toLowerCase().trim()}___${title.toLowerCase().trim()}`;
    const idx = favs.findIndex(f => f.id === cleanId || (f.title.toLowerCase() === title.toLowerCase() && f.artist_name.toLowerCase() === artist.toLowerCase()));
    
    if (idx >= 0) {
      favs.splice(idx, 1);
      saveStoredFavorites(favs);
      return false;
    } else {
      favs.unshift({
        id: cleanId,
        title,
        artist_name: artist,
        album_title: album || "",
        duration_ms: duration_ms || 0,
        created_at: new Date().toISOString(),
      });
      saveStoredFavorites(favs);
      return true;
    }
  }

  public static async getFavorites(): Promise<FavoriteTrack[]> {
    if (isTauriAvailable()) {
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        return await invoke<FavoriteTrack[]>("get_favorites");
      } catch (err) {
        console.warn("Tauri get_favorites error:", err);
      }
    }
    return getStoredFavorites();
  }

  public static async toggleFollowArtist(artist: string): Promise<boolean> {
    if (isTauriAvailable()) {
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        return await invoke<boolean>("toggle_follow_artist", { artist });
      } catch (err) {
        console.warn("Tauri toggle_follow_artist error:", err);
      }
    }

    const follows = getStoredFollows();
    const idx = follows.findIndex(f => f.toLowerCase() === artist.toLowerCase());
    if (idx >= 0) {
      follows.splice(idx, 1);
      saveStoredFollows(follows);
      return false;
    } else {
      follows.push(artist);
      saveStoredFollows(follows);
      return true;
    }
  }

  public static async getArtistStats(artist: string): Promise<ArtistStats> {
    if (isTauriAvailable()) {
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        return await invoke<ArtistStats>("get_artist_stats", { artist });
      } catch (err) {
        console.warn("Tauri get_artist_stats error:", err);
      }
    }

    const follows = getStoredFollows();
    const isFollowed = follows.some(f => f.toLowerCase() === artist.toLowerCase());

    return {
      artist_name: artist,
      total_listened_ms: 33240000, // 9 h 14 min
      play_count: 312,
      song_count: 42,
      album_count: 4,
      albums: ["Blonde", "Channel ORANGE", "nostalgia, ULTRA", "Endless", "Singles"],
      is_followed: isFollowed,
    };
  }

  public static async togglePlayback(): Promise<boolean> {
    if (isTauriAvailable()) {
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        return await invoke<boolean>("toggle_playback");
      } catch (err) {
        console.warn("Tauri toggle_playback error:", err);
      }
    }
    return true;
  }

  public static async deleteAllData(): Promise<boolean> {
    if (isTauriAvailable()) {
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        await invoke("delete_all_data");
        return true;
      } catch (err) {
        console.error("Tauri delete_all_data error:", err);
        return false;
      }
    }
    localStorage.removeItem(STORAGE_FAVORITES_KEY);
    localStorage.removeItem(STORAGE_FOLLOWS_KEY);
    return true;
  }
}
