import React, { useEffect, useRef } from "react";
import { View, StyleSheet, Animated } from "react-native";
import { Theme } from "../theme";

interface Props {
  isPlaying: boolean;
  theme: Theme;
  barCount?: number;
  height?: number;
}

export const AudioVisualizer: React.FC<Props> = ({
  isPlaying,
  theme,
  barCount = 6,
  height = 36,
}) => {
  const anims = useRef(
    Array.from({ length: barCount }, () => new Animated.Value(0.2)),
  ).current;

  useEffect(() => {
    let isCancelled = false;

    const animateBar = (anim: Animated.Value, index: number) => {
      if (isCancelled) return;
      if (!isPlaying) {
        Animated.timing(anim, {
          toValue: 0.15,
          duration: 300,
          useNativeDriver: false,
        }).start();
        return;
      }

      // Random target scale with phase offset
      const target = 0.3 + Math.random() * 0.7;
      const duration = 250 + ((index * 70) % 200);

      Animated.sequence([
        Animated.timing(anim, {
          toValue: target,
          duration,
          useNativeDriver: false,
        }),
        Animated.timing(anim, {
          toValue: 0.2 + Math.random() * 0.3,
          duration: duration * 0.8,
          useNativeDriver: false,
        }),
      ]).start(() => {
        if (!isCancelled && isPlaying) {
          animateBar(anim, index);
        }
      });
    };

    anims.forEach((anim, i) => animateBar(anim, i));

    return () => {
      isCancelled = true;
    };
  }, [isPlaying]);

  return (
    <View style={[styles.container, { height }]}>
      {anims.map((anim, i) => {
        const barHeight = anim.interpolate({
          inputRange: [0, 1],
          outputRange: [4, height],
        });

        return (
          <Animated.View
            key={i}
            style={[
              styles.bar,
              {
                height: barHeight,
                backgroundColor: theme.accent,
                shadowColor: theme.accent,
              },
            ]}
          />
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  bar: {
    width: 3.5,
    borderRadius: 2,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 4,
  },
});
