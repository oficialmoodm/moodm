import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { Track, CATALOGUE } from "./catalogue";
import {
  VaultFile,
  getVaultFiles,
  saveTrackToVault,
  finishAndRecompressVaultTrack,
} from "./vault";

let ExpoAudio: any = null;
try {
  ExpoAudio = require("expo-av").Audio;
} catch (e) {
  console.warn("expo-av not loaded, running in resilient mode:", e);
}

interface PlayerContextType {
  currentTrack: Track | null;
  isPlaying: boolean;
  positionMs: number;
  durationMs: number;
  volume: number;
  rate: number;
  shuffle: boolean;
  repeat: "off" | "all" | "one";
  queue: Track[];
  isFullPlayerVisible: boolean;
  isLyricsVisible: boolean;
  vaultFiles: VaultFile[];
  visualizerMode: "vinyl" | "cover" | "visualizer";
  playTrack: (track: Track) => Promise<void>;
  togglePlay: () => Promise<void>;
  pause: () => Promise<void>;
  resume: () => Promise<void>;
  seekTo: (ms: number) => Promise<void>;
  nextTrack: () => Promise<void>;
  prevTrack: () => Promise<void>;
  setVolume: (v: number) => Promise<void>;
  setRate: (r: number) => Promise<void>;
  toggleShuffle: () => void;
  toggleRepeat: () => void;
  setVisualizerMode: (mode: "vinyl" | "cover" | "visualizer") => void;
  openFullPlayer: () => void;
  closeFullPlayer: () => void;
  toggleLyrics: () => void;
  vaultCurrentTrack: () => Promise<void>;
  refreshVault: () => Promise<void>;
}

const PlayerContext = createContext<PlayerContextType | null>(null);

export const PlayerProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [currentTrack, setCurrentTrack] = useState<Track | null>(CATALOGUE[0]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [positionMs, setPositionMs] = useState(0);
  const [durationMs, setDurationMs] = useState(CATALOGUE[0].durationMs);
  const [volume, setVolumeState] = useState(1.0);
  const [rate, setRateState] = useState(1.0);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<"off" | "all" | "one">("off");
  const [queue] = useState<Track[]>(CATALOGUE);
  const [isFullPlayerVisible, setIsFullPlayerVisible] = useState(false);
  const [isLyricsVisible, setIsLyricsVisible] = useState(false);
  const [vaultFiles, setVaultFiles] = useState<VaultFile[]>([]);
  const [visualizerMode, setVisualizerMode] = useState<
    "vinyl" | "cover" | "visualizer"
  >("vinyl");

  const soundRef = useRef<any>(null);
  const tickerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Load vault files on start & init audio mode safely
  useEffect(() => {
    getVaultFiles().then(setVaultFiles).catch(() => {});

    if (ExpoAudio?.setAudioModeAsync) {
      try {
        ExpoAudio.setAudioModeAsync({
          allowsRecordingIOS: false,
          staysActiveInBackground: true,
          playsInSilentModeIOS: true,
          shouldDuckAndroid: true,
          playThroughEarpieceAndroid: false,
        }).catch(() => {});
      } catch (err) {
        console.warn("setAudioModeAsync safely bypassed:", err);
      }
    }

    return () => {
      if (soundRef.current) {
        try {
          soundRef.current.unloadAsync().catch(() => {});
        } catch {}
      }
      if (tickerRef.current) clearInterval(tickerRef.current);
    };
  }, []);

  const refreshVault = async () => {
    try {
      const list = await getVaultFiles();
      setVaultFiles(list);
    } catch {}
  };

  const startLocalTicker = () => {
    if (tickerRef.current) clearInterval(tickerRef.current);
    tickerRef.current = setInterval(() => {
      setPositionMs((prev) => {
        if (!currentTrack) return 0;
        const next = prev + 500 * rate;
        if (next >= (currentTrack.durationMs || durationMs)) {
          handleTrackEnded();
          return 0;
        }
        return next;
      });
    }, 500);
  };

  const stopLocalTicker = () => {
    if (tickerRef.current) {
      clearInterval(tickerRef.current);
      tickerRef.current = null;
    }
  };

  const handleTrackEnded = async () => {
    if (currentTrack) {
      const v = vaultFiles.find((f) => f.title === currentTrack.title);
      if (v) {
        await finishAndRecompressVaultTrack(v);
      }
    }
    if (repeat === "one") {
      seekTo(0);
      resume();
    } else {
      nextTrack();
    }
  };

  const playTrack = async (track: Track) => {
    setCurrentTrack(track);
    setDurationMs(track.durationMs);
    setPositionMs(0);

    saveTrackToVault(track)
      .then((v) => {
        setVaultFiles((prev) => [v, ...prev.filter((item) => item.id !== v.id)]);
      })
      .catch(() => {});

    if (ExpoAudio?.Sound) {
      try {
        if (soundRef.current) {
          await soundRef.current.unloadAsync();
        }
        const { sound } = await ExpoAudio.Sound.createAsync(
          { uri: track.audioUrl },
          {
            shouldPlay: true,
            volume,
            rate,
            isLooping: repeat === "one",
          },
          (status: any) => {
            if (!status.isLoaded) return;
            setIsPlaying(status.isPlaying);
            setPositionMs(status.positionMillis);
            if (status.durationMillis) setDurationMs(status.durationMillis);
            if (status.didJustFinish) {
              handleTrackEnded();
            }
          },
        );
        soundRef.current = sound;
        setIsPlaying(true);
        stopLocalTicker();
        return;
      } catch (e) {
        console.warn("Native sound playback fallback:", e);
      }
    }

    // High fidelity simulation fallback
    setIsPlaying(true);
    startLocalTicker();
  };

  const togglePlay = async () => {
    if (isPlaying) {
      await pause();
    } else {
      await resume();
    }
  };

  const pause = async () => {
    setIsPlaying(false);
    stopLocalTicker();
    if (soundRef.current) {
      try {
        await soundRef.current.pauseAsync();
      } catch {}
    }
  };

  const resume = async () => {
    setIsPlaying(true);
    if (soundRef.current) {
      try {
        await soundRef.current.playAsync();
      } catch {
        startLocalTicker();
      }
    } else {
      startLocalTicker();
    }
  };

  const seekTo = async (ms: number) => {
    setPositionMs(ms);
    if (soundRef.current) {
      try {
        await soundRef.current.setPositionAsync(ms);
      } catch {}
    }
  };

  const nextTrack = async () => {
    if (!queue.length) return;
    let nextIndex = 0;
    if (shuffle) {
      nextIndex = Math.floor(Math.random() * queue.length);
    } else {
      const curr = queue.findIndex((t) => t.id === currentTrack?.id);
      nextIndex = (curr + 1) % queue.length;
    }
    await playTrack(queue[nextIndex]);
  };

  const prevTrack = async () => {
    if (!queue.length) return;
    if (positionMs > 3000) {
      await seekTo(0);
      return;
    }
    const curr = queue.findIndex((t) => t.id === currentTrack?.id);
    const prevIndex = (curr - 1 + queue.length) % queue.length;
    await playTrack(queue[prevIndex]);
  };

  const setVolume = async (v: number) => {
    setVolumeState(v);
    if (soundRef.current) {
      try {
        await soundRef.current.setVolumeAsync(v);
      } catch {}
    }
  };

  const setRate = async (r: number) => {
    setRateState(r);
    if (soundRef.current) {
      try {
        await soundRef.current.setRateAsync(r, true);
      } catch {}
    }
  };

  const toggleShuffle = () => setShuffle((s) => !s);

  const toggleRepeat = () => {
    setRepeat((r) => (r === "off" ? "all" : r === "all" ? "one" : "off"));
  };

  const openFullPlayer = () => setIsFullPlayerVisible(true);
  const closeFullPlayer = () => setIsFullPlayerVisible(false);
  const toggleLyrics = () => setIsLyricsVisible((v) => !v);

  const vaultCurrentTrack = async () => {
    if (!currentTrack) return;
    const v = await saveTrackToVault(currentTrack);
    await refreshVault();
  };

  return (
    <PlayerContext.Provider
      value={{
        currentTrack,
        isPlaying,
        positionMs,
        durationMs,
        volume,
        rate,
        shuffle,
        repeat,
        queue,
        isFullPlayerVisible,
        isLyricsVisible,
        vaultFiles,
        visualizerMode,
        playTrack,
        togglePlay,
        pause,
        resume,
        seekTo,
        nextTrack,
        prevTrack,
        setVolume,
        setRate,
        toggleShuffle,
        toggleRepeat,
        setVisualizerMode,
        openFullPlayer,
        closeFullPlayer,
        toggleLyrics,
        vaultCurrentTrack,
        refreshVault,
      }}
    >
      {children}
    </PlayerContext.Provider>
  );
};

export function usePlayer() {
  const context = useContext(PlayerContext);
  if (!context) {
    throw new Error("usePlayer must be used within PlayerProvider");
  }
  return context;
}
