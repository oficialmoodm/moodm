import React, { useEffect, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
} from "react-native";
import { LyricLine } from "../catalogue";
import { Theme } from "../theme";

interface Props {
  lyrics: LyricLine[];
  currentPositionMs: number;
  theme: Theme;
  onSeek: (timeMs: number) => void;
}

export const SyncedLyricsView: React.FC<Props> = ({
  lyrics,
  currentPositionMs,
  theme,
  onSeek,
}) => {
  const scrollRef = useRef<ScrollView | null>(null);

  // Find active line index
  let activeIndex = -1;
  for (let i = 0; i < lyrics.length; i++) {
    if (currentPositionMs >= lyrics[i].timeMs) {
      activeIndex = i;
    } else {
      break;
    }
  }

  // Auto-scroll to active line
  useEffect(() => {
    if (activeIndex >= 0 && scrollRef.current) {
      const ESTIMATED_LINE_HEIGHT = 56;
      const targetY = Math.max(0, activeIndex * ESTIMATED_LINE_HEIGHT - 120);
      scrollRef.current.scrollTo({ y: targetY, animated: true });
    }
  }, [activeIndex]);

  if (!lyrics || lyrics.length === 0) {
    return (
      <View style={styles.emptyContainer}>
        <Text style={[styles.emptyText, { color: theme.muted }]}>
          Letra instrumental o no disponible para esta pista.
        </Text>
      </View>
    );
  }

  return (
    <ScrollView
      ref={scrollRef}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.topSpacer} />
      {lyrics.map((line, index) => {
        const isActive = index === activeIndex;
        const isPast = index < activeIndex;

        return (
          <Pressable
            key={`${line.timeMs}-${index}`}
            onPress={() => onSeek(line.timeMs)}
            style={({ pressed }) => [
              styles.lineWrapper,
              isActive && styles.activeLineWrapper,
              { opacity: pressed ? 0.7 : 1 },
            ]}
          >
            <Text
              style={[
                styles.lineText,
                {
                  color: isActive
                    ? theme.accent
                    : isPast
                      ? theme.textSecondary
                      : theme.muted,
                  fontSize: isActive ? 22 : 18,
                  fontWeight: isActive ? "800" : "500",
                  transform: [{ scale: isActive ? 1.03 : 1 }],
                },
              ]}
            >
              {line.text}
            </Text>
            {isActive && (
              <View
                style={[
                  styles.activeGlowBar,
                  { backgroundColor: theme.accent },
                ]}
              />
            )}
          </Pressable>
        );
      })}
      <View style={styles.bottomSpacer} />
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  topSpacer: {
    height: 30,
  },
  bottomSpacer: {
    height: 120,
  },
  lineWrapper: {
    paddingVertical: 14,
    paddingHorizontal: 8,
    borderRadius: 8,
    marginVertical: 2,
    position: "relative",
  },
  activeLineWrapper: {
    backgroundColor: "rgba(255, 255, 255, 0.04)",
  },
  lineText: {
    lineHeight: 30,
    letterSpacing: -0.3,
  },
  activeGlowBar: {
    position: "absolute",
    left: 0,
    top: 14,
    bottom: 14,
    width: 3.5,
    borderRadius: 2,
  },
  emptyContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 30,
  },
  emptyText: {
    fontSize: 15,
    textAlign: "center",
  },
});
