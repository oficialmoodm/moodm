import React from "react";
import {
  Modal,
  View,
  Text,
  StyleSheet,
  Pressable,
  Image,
  Dimensions,
  ScrollView,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { Theme } from "../theme";
import { usePlayer } from "../playerContext";
import { SpinningVinyl } from "./SpinningVinyl";
import { AudioVisualizer } from "./AudioVisualizer";
import { SyncedLyricsView } from "./SyncedLyricsView";

const { width: SCREEN_WIDTH } = Dimensions.get("window");

interface Props {
  theme: Theme;
}

function formatTime(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes.toString().padStart(2, "0")}:${seconds
    .toString()
    .padStart(2, "0")}`;
}

export const NowPlayingModal: React.FC<Props> = ({ theme }) => {
  const {
    currentTrack,
    isPlaying,
    positionMs,
    durationMs,
    rate,
    shuffle,
    repeat,
    isFullPlayerVisible,
    isLyricsVisible,
    visualizerMode,
    vaultFiles,
    togglePlay,
    seekTo,
    nextTrack,
    prevTrack,
    setRate,
    toggleShuffle,
    toggleRepeat,
    setVisualizerMode,
    closeFullPlayer,
    toggleLyrics,
    vaultCurrentTrack,
  } = usePlayer();

  if (!currentTrack) return null;

  const isVaulted = vaultFiles.some((v) => v.title === currentTrack.title);
  const progressRatio = durationMs > 0 ? Math.min(1, positionMs / durationMs) : 0;
  const remainingMs = Math.max(0, durationMs - positionMs);

  const handleSliderPress = (e: any) => {
    const { locationX } = e.nativeEvent;
    const trackWidth = SCREEN_WIDTH - 48;
    const ratio = Math.max(0, Math.min(1, locationX / trackWidth));
    seekTo(ratio * durationMs);
  };

  return (
    <Modal
      visible={isFullPlayerVisible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={closeFullPlayer}
    >
      <LinearGradient
        colors={theme.gradientPlayer}
        style={styles.container}
      >
        <SafeAreaView style={styles.safeArea}>
          {/* Grab Handle */}
          <View style={styles.handleWrap}>
            <View style={[styles.grabHandle, { backgroundColor: theme.border }]} />
          </View>

          {/* Header */}
          <View style={styles.header}>
            <Pressable
              hitSlop={14}
              onPress={closeFullPlayer}
              accessibilityRole="button"
              accessibilityLabel="Minimizar reproductor"
              style={styles.iconBtn}
            >
              <Ionicons name="chevron-down" size={26} color={theme.text} />
            </Pressable>

            <View style={styles.headerTitleWrap}>
              <Text style={[styles.headerSubtitle, { color: theme.muted }]}>
                REPRODUCIENDO DESDE CATÁLOGO
              </Text>
              <Text
                numberOfLines={1}
                style={[styles.headerMainTitle, { color: theme.text }]}
              >
                {currentTrack.album}
              </Text>
            </View>

            <Pressable
              hitSlop={14}
              onPress={vaultCurrentTrack}
              accessibilityRole="button"
              accessibilityLabel="Cifrar en Bóveda .moodm"
              style={styles.iconBtn}
            >
              <Ionicons
                name={isVaulted ? "shield-checkmark" : "shield-outline"}
                size={22}
                color={isVaulted ? theme.accent : theme.textSecondary}
              />
            </Pressable>
          </View>

          {/* Main Visualizer or Lyrics Body */}
          {isLyricsVisible ? (
            <View style={styles.lyricsContainer}>
              <View style={styles.lyricsHeader}>
                <Text style={[styles.lyricsTitle, { color: theme.accent }]}>
                  Letra sincronizada en vivo
                </Text>
                <Pressable onPress={toggleLyrics}>
                  <Text style={[styles.closeLyricsText, { color: theme.muted }]}>
                    Cerrar letra
                  </Text>
                </Pressable>
              </View>
              <SyncedLyricsView
                lyrics={currentTrack.lyrics}
                currentPositionMs={positionMs}
                theme={theme}
                onSeek={seekTo}
              />
            </View>
          ) : (
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.centerArtScroll}
            >
              {/* Visualizer Mode Selector */}
              <View
                style={[
                  styles.modeSelector,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                {(
                  [
                    ["vinyl", "Vinilo 33 RPM"],
                    ["cover", "Portada HD"],
                    ["visualizer", "Ecualizador"],
                  ] as const
                ).map(([mode, label]) => {
                  const active = visualizerMode === mode;
                  return (
                    <Pressable
                      key={mode}
                      onPress={() => setVisualizerMode(mode)}
                      style={[
                        styles.modeBtn,
                        active && {
                          backgroundColor: theme.accentMuted,
                          borderColor: theme.accent,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.modeBtnText,
                          { color: active ? theme.accent : theme.muted },
                        ]}
                      >
                        {label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {/* Artwork Representation */}
              <View style={styles.artworkArea}>
                {visualizerMode === "vinyl" ? (
                  <SpinningVinyl
                    isPlaying={isPlaying}
                    coverUrl={currentTrack.coverUrl}
                    theme={theme}
                    size={Math.min(SCREEN_WIDTH - 64, 300)}
                  />
                ) : visualizerMode === "cover" ? (
                  <View style={styles.coverLargeWrap}>
                    <Image
                      source={{ uri: currentTrack.coverUrl }}
                      style={[
                        styles.coverLarge,
                        {
                          borderColor: theme.border,
                          shadowColor: theme.accent,
                        },
                      ]}
                    />
                  </View>
                ) : (
                  <View style={styles.equalizerBigWrap}>
                    <AudioVisualizer
                      isPlaying={isPlaying}
                      theme={theme}
                      barCount={14}
                      height={90}
                    />
                    <Text style={[styles.freqLabel, { color: theme.muted }]}>
                      Visualización espectral · audio en curso
                    </Text>
                  </View>
                )}
              </View>

              {/* Song Meta */}
              <View style={styles.metaRow}>
                <View style={styles.metaTextWrap}>
                  <Text
                    numberOfLines={1}
                    style={[styles.trackTitle, { color: theme.text }]}
                  >
                    {currentTrack.title}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[styles.trackArtist, { color: theme.textSecondary }]}
                  >
                    {currentTrack.artist}
                  </Text>
                </View>

                {/* Vault Badge */}
                <View
                  style={[
                    styles.vaultBadge,
                    {
                      borderColor: theme.border,
                      backgroundColor: theme.surfaceElevated,
                    },
                  ]}
                >
                  <Ionicons
                    name="lock-closed"
                    size={11}
                    color={theme.accent}
                  />
                  <Text style={[styles.badgeText, { color: theme.accent }]}>
                    {currentTrack.bitrate || "AES-256"}
                  </Text>
                </View>
              </View>

              {/* Scrubber Progress Slider */}
              <View style={styles.scrubberContainer}>
                <Pressable
                  onPress={handleSliderPress}
                  style={styles.scrubberHitArea}
                >
                  <View
                    style={[
                      styles.sliderTrack,
                      { backgroundColor: theme.border },
                    ]}
                  >
                    <View
                      style={[
                        styles.sliderFill,
                        {
                          width: `${progressRatio * 100}%`,
                          backgroundColor: theme.accent,
                        },
                      ]}
                    />
                    <View
                      style={[
                        styles.sliderThumb,
                        {
                          left: `${progressRatio * 100}%`,
                          backgroundColor: theme.text,
                          borderColor: theme.accent,
                        },
                      ]}
                    />
                  </View>
                </Pressable>

                <View style={styles.timeRow}>
                  <Text style={[styles.timeText, { color: theme.muted }]}>
                    {formatTime(positionMs)}
                  </Text>
                  <Text style={[styles.timeText, { color: theme.muted }]}>
                    -{formatTime(remainingMs)}
                  </Text>
                </View>
              </View>

              {/* Main Controls Deck */}
              <View style={styles.controlsDeck}>
                <Pressable
                  hitSlop={12}
                  onPress={toggleShuffle}
                  accessibilityRole="button"
                  accessibilityLabel="Modo aleatorio"
                  style={styles.controlSubBtn}
                >
                  <Ionicons
                    name="shuffle"
                    size={22}
                    color={shuffle ? theme.accent : theme.muted}
                  />
                </Pressable>

                <Pressable
                  hitSlop={14}
                  onPress={prevTrack}
                  accessibilityRole="button"
                  accessibilityLabel="Pista anterior"
                  style={styles.controlMainBtn}
                >
                  <Ionicons
                    name="play-skip-back"
                    size={28}
                    color={theme.text}
                  />
                </Pressable>

                <Pressable
                  onPress={togglePlay}
                  accessibilityRole="button"
                  accessibilityLabel={isPlaying ? "Pausar" : "Reproducir"}
                  style={({ pressed }) => [
                    styles.playPauseLarge,
                    {
                      backgroundColor: theme.accent,
                      shadowColor: theme.accent,
                      transform: [{ scale: pressed ? 0.94 : 1 }],
                    },
                  ]}
                >
                  <Ionicons
                    name={isPlaying ? "pause" : "play"}
                    size={32}
                    color={theme.background}
                    style={{ marginLeft: isPlaying ? 0 : 3 }}
                  />
                </Pressable>

                <Pressable
                  hitSlop={14}
                  onPress={nextTrack}
                  accessibilityRole="button"
                  accessibilityLabel="Siguiente pista"
                  style={styles.controlMainBtn}
                >
                  <Ionicons
                    name="play-skip-forward"
                    size={28}
                    color={theme.text}
                  />
                </Pressable>

                <Pressable
                  hitSlop={12}
                  onPress={toggleRepeat}
                  accessibilityRole="button"
                  accessibilityLabel="Modo repetir"
                  style={styles.controlSubBtn}
                >
                  <Ionicons
                    name={repeat === "one" ? "repeat-outline" : "repeat"}
                    size={22}
                    color={repeat !== "off" ? theme.accent : theme.muted}
                  />
                  {repeat === "one" && (
                    <Text style={[styles.repeatOneBadge, { color: theme.accent }]}>
                      1
                    </Text>
                  )}
                </Pressable>
              </View>

              {/* Extra Tools: Speed, Lyrics Button */}
              <View style={styles.extraDeck}>
                <Pressable
                  onPress={toggleLyrics}
                  style={[
                    styles.lyricsPill,
                    {
                      backgroundColor: theme.surfaceElevated,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Ionicons
                    name="chatbubble-ellipses-outline"
                    size={16}
                    color={theme.accent}
                  />
                  <Text style={[styles.lyricsPillText, { color: theme.text }]}>
                    Ver Letra en Tiempo Real
                  </Text>
                </Pressable>

                {/* Speed Multipliers */}
                <View style={styles.speedRow}>
                  {[1.0, 1.25, 1.5].map((s) => (
                    <Pressable
                      key={s}
                      onPress={() => setRate(s)}
                      style={[
                        styles.speedPill,
                        rate === s && {
                          backgroundColor: theme.accent,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.speedText,
                          {
                            color: rate === s ? theme.background : theme.muted,
                            fontWeight: rate === s ? "700" : "500",
                          },
                        ]}
                      >
                        {s}x
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            </ScrollView>
          )}
        </SafeAreaView>
      </LinearGradient>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
  },
  handleWrap: {
    alignItems: "center",
    paddingTop: 8,
    paddingBottom: 4,
  },
  grabHandle: {
    width: 38,
    height: 4.5,
    borderRadius: 3,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  iconBtn: {
    padding: 6,
  },
  headerTitleWrap: {
    alignItems: "center",
    flex: 1,
    marginHorizontal: 10,
  },
  headerSubtitle: {
    fontSize: 10.5,
    fontWeight: "700",
    letterSpacing: 1.2,
    textTransform: "uppercase",
  },
  headerMainTitle: {
    fontSize: 13,
    fontWeight: "600",
    marginTop: 2,
  },
  centerArtScroll: {
    alignItems: "center",
    paddingHorizontal: 24,
    paddingBottom: 32,
  },
  modeSelector: {
    flexDirection: "row",
    borderRadius: 20,
    borderWidth: 1,
    padding: 3,
    marginTop: 8,
    marginBottom: 16,
    gap: 4,
  },
  modeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "transparent",
  },
  modeBtnText: {
    fontSize: 11.5,
    fontWeight: "600",
  },
  artworkArea: {
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
    minHeight: 280,
  },
  coverLargeWrap: {
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.45,
    shadowRadius: 28,
    elevation: 20,
  },
  coverLarge: {
    width: SCREEN_WIDTH - 80,
    height: SCREEN_WIDTH - 80,
    maxWidth: 290,
    maxHeight: 290,
    borderRadius: 16,
    borderWidth: 1,
  },
  equalizerBigWrap: {
    alignItems: "center",
    justifyContent: "center",
    height: 240,
    width: "100%",
  },
  freqLabel: {
    fontSize: 12,
    marginTop: 18,
    letterSpacing: 0.8,
  },
  metaRow: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 18,
    marginBottom: 12,
  },
  metaTextWrap: {
    flex: 1,
    marginRight: 12,
  },
  trackTitle: {
    fontSize: 22,
    fontWeight: "800",
    letterSpacing: -0.5,
  },
  trackArtist: {
    fontSize: 15,
    fontWeight: "500",
    marginTop: 4,
  },
  vaultBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.5,
  },
  scrubberContainer: {
    width: "100%",
    marginVertical: 10,
  },
  scrubberHitArea: {
    paddingVertical: 10,
  },
  sliderTrack: {
    height: 4.5,
    borderRadius: 3,
    position: "relative",
  },
  sliderFill: {
    height: "100%",
    borderRadius: 3,
  },
  sliderThumb: {
    position: "absolute",
    top: -5,
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
    marginLeft: -7,
  },
  timeRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 4,
  },
  timeText: {
    fontSize: 12,
    fontWeight: "500",
    fontVariant: ["tabular-nums"],
  },
  controlsDeck: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 12,
    marginBottom: 16,
    paddingHorizontal: 8,
  },
  controlSubBtn: {
    padding: 8,
    position: "relative",
  },
  repeatOneBadge: {
    position: "absolute",
    top: 2,
    right: 4,
    fontSize: 9,
    fontWeight: "900",
  },
  controlMainBtn: {
    padding: 10,
  },
  playPauseLarge: {
    width: 66,
    height: 66,
    borderRadius: 33,
    alignItems: "center",
    justifyContent: "center",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 8,
  },
  extraDeck: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 6,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "rgba(255, 255, 255, 0.05)",
  },
  lyricsPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 20,
    borderWidth: 1,
  },
  lyricsPillText: {
    fontSize: 12.5,
    fontWeight: "600",
  },
  speedRow: {
    flexDirection: "row",
    gap: 6,
  },
  speedPill: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: "rgba(255, 255, 255, 0.05)",
  },
  speedText: {
    fontSize: 11.5,
  },
  lyricsContainer: {
    flex: 1,
  },
  lyricsHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  lyricsTitle: {
    fontSize: 15,
    fontWeight: "700",
  },
  closeLyricsText: {
    fontSize: 13,
    fontWeight: "600",
  },
});
