import React from "react";
import { View, Text, StyleSheet, Pressable, Image } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Theme } from "../theme";
import { usePlayer } from "../playerContext";
import { AudioVisualizer } from "./AudioVisualizer";

interface Props {
  theme: Theme;
}

export const MiniPlayer: React.FC<Props> = ({ theme }) => {
  const {
    currentTrack,
    isPlaying,
    positionMs,
    durationMs,
    togglePlay,
    nextTrack,
    openFullPlayer,
  } = usePlayer();

  if (!currentTrack) return null;

  const progressPct =
    durationMs > 0 ? Math.min(100, (positionMs / durationMs) * 100) : 0;

  return (
    <View style={[styles.wrapper, { backgroundColor: theme.surfaceElevated }]}>
      {/* Top Edge Progress Bar */}
      <View style={[styles.progressTrack, { backgroundColor: theme.border }]}>
        <View
          style={[
            styles.progressBar,
            { width: `${progressPct}%`, backgroundColor: theme.accent },
          ]}
        />
      </View>

      <Pressable
        style={styles.inner}
        onPress={openFullPlayer}
        accessibilityRole="button"
        accessibilityLabel={`Reproduciendo ${currentTrack.title} por ${currentTrack.artist}. Toca para abrir reproductor completo.`}
      >
        {/* Album Art with Vinyl Edge */}
        <View style={styles.coverWrapper}>
          <Image
            source={{ uri: currentTrack.coverUrl }}
            style={[styles.cover, { borderColor: theme.border }]}
          />
        </View>

        {/* Track Info */}
        <View style={styles.textContainer}>
          <Text
            numberOfLines={1}
            style={[styles.title, { color: theme.text }]}
          >
            {currentTrack.title}
          </Text>
          <Text
            numberOfLines={1}
            style={[styles.artist, { color: theme.textSecondary }]}
          >
            {currentTrack.artist} · {currentTrack.album}
          </Text>
        </View>

        {/* Mini Wave Visualizer */}
        <View style={styles.visualizerWrap}>
          <AudioVisualizer isPlaying={isPlaying} theme={theme} barCount={4} height={18} />
        </View>

        {/* Quick Transport Buttons */}
        <Pressable
          hitSlop={12}
          onPress={(e) => {
            e.stopPropagation();
            togglePlay();
          }}
          accessibilityRole="button"
          accessibilityLabel={isPlaying ? "Pausar" : "Reproducir"}
          style={({ pressed }) => [
            styles.playButton,
            {
              backgroundColor: theme.accent,
              opacity: pressed ? 0.75 : 1,
            },
          ]}
        >
          <Ionicons
            name={isPlaying ? "pause" : "play"}
            size={18}
            color={theme.background}
          />
        </Pressable>

        <Pressable
          hitSlop={12}
          onPress={(e) => {
            e.stopPropagation();
            nextTrack();
          }}
          accessibilityRole="button"
          accessibilityLabel="Siguiente canción"
          style={({ pressed }) => [
            styles.nextButton,
            { opacity: pressed ? 0.6 : 1 },
          ]}
        >
          <Ionicons
            name="play-skip-forward"
            size={20}
            color={theme.textSecondary}
          />
        </Pressable>
      </Pressable>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    marginHorizontal: 12,
    marginBottom: 8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 8,
    overflow: "hidden",
  },
  progressTrack: {
    height: 2.5,
    width: "100%",
  },
  progressBar: {
    height: "100%",
  },
  inner: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 12,
  },
  coverWrapper: {
    position: "relative",
  },
  cover: {
    width: 44,
    height: 44,
    borderRadius: 8,
    borderWidth: 1,
  },
  textContainer: {
    flex: 1,
    justifyContent: "center",
  },
  title: {
    fontSize: 14,
    fontWeight: "700",
    letterSpacing: -0.2,
  },
  artist: {
    fontSize: 12,
    fontWeight: "400",
    marginTop: 2,
  },
  visualizerWrap: {
    paddingHorizontal: 4,
  },
  playButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  nextButton: {
    padding: 4,
  },
});
