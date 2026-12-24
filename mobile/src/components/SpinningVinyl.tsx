import React, { useEffect, useRef } from "react";
import { View, StyleSheet, Animated, Easing, Image } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Theme } from "../theme";

interface Props {
  isPlaying: boolean;
  coverUrl?: string;
  theme: Theme;
  size?: number;
}

export const SpinningVinyl: React.FC<Props> = ({
  isPlaying,
  coverUrl,
  theme,
  size = 280,
}) => {
  const rotateAnim = useRef(new Animated.Value(0)).current;
  const loopRef = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(() => {
    if (isPlaying) {
      loopRef.current = Animated.loop(
        Animated.timing(rotateAnim, {
          toValue: 1,
          duration: 7000, // 33 RPM feel
          easing: Easing.linear,
          useNativeDriver: true,
        }),
      );
      loopRef.current.start();
    } else {
      if (loopRef.current) {
        loopRef.current.stop();
      }
    }

    return () => {
      if (loopRef.current) loopRef.current.stop();
    };
  }, [isPlaying]);

  const spin = rotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
  });

  const labelSize = size * 0.36;
  const holeSize = size * 0.06;

  return (
    <View style={[styles.container, { width: size, height: size }]}>
      {/* Vinyl Shadow Glow */}
      <View
        style={[
          styles.glow,
          {
            width: size - 10,
            height: size - 10,
            borderRadius: (size - 10) / 2,
            shadowColor: theme.accent,
          },
        ]}
      />

      {/* Rotating Vinyl Disc */}
      <Animated.View
        style={[
          styles.disc,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            transform: [{ rotate: spin }],
          },
        ]}
      >
        {/* Subtle Concentric Grooves */}
        {Array.from({ length: 9 }).map((_, i) => {
          const grooveSize = size - 24 - i * (size * 0.07);
          if (grooveSize <= labelSize + 10) return null;
          return (
            <View
              key={i}
              style={[
                styles.groove,
                {
                  width: grooveSize,
                  height: grooveSize,
                  borderRadius: grooveSize / 2,
                },
              ]}
            />
          );
        })}

        {/* Acrylic Light Reflection */}
        <LinearGradient
          colors={[
            "rgba(255, 255, 255, 0.08)",
            "transparent",
            "rgba(255, 255, 255, 0.05)",
            "transparent",
          ]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[
            styles.reflection,
            { width: size, height: size, borderRadius: size / 2 },
          ]}
        />

        {/* Center Label / Cover Art */}
        <View
          style={[
            styles.label,
            {
              width: labelSize,
              height: labelSize,
              borderRadius: labelSize / 2,
              borderColor: theme.border,
            },
          ]}
        >
          {coverUrl ? (
            <Image
              source={{ uri: coverUrl }}
              style={[
                styles.coverImage,
                {
                  width: labelSize,
                  height: labelSize,
                  borderRadius: labelSize / 2,
                },
              ]}
            />
          ) : (
            <View
              style={[
                styles.fallbackLabel,
                {
                  backgroundColor: theme.vinylLabel,
                  width: labelSize,
                  height: labelSize,
                  borderRadius: labelSize / 2,
                },
              ]}
            />
          )}

          {/* Spindle Center Hole */}
          <View
            style={[
              styles.centerHole,
              {
                width: holeSize,
                height: holeSize,
                borderRadius: holeSize / 2,
                backgroundColor: theme.background,
              },
            ]}
          />
        </View>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    marginVertical: 12,
  },
  glow: {
    position: "absolute",
    backgroundColor: "transparent",
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.35,
    shadowRadius: 28,
    elevation: 16,
  },
  disc: {
    backgroundColor: "#0d0f11",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: "#20262b",
    overflow: "hidden",
  },
  groove: {
    position: "absolute",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.04)",
  },
  reflection: {
    position: "absolute",
    top: 0,
    left: 0,
  },
  label: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    overflow: "hidden",
    zIndex: 10,
  },
  coverImage: {
    resizeMode: "cover",
  },
  fallbackLabel: {
    opacity: 0.8,
  },
  centerHole: {
    position: "absolute",
    borderWidth: 1.5,
    borderColor: "rgba(255, 255, 255, 0.2)",
  },
});
