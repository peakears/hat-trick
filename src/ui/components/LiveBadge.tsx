import { useEffect, useRef } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";
import { useColors } from "../theme/theme";
import { useReduceMotion } from "../theme/use-reduce-motion";

/** How long the dot takes to fade out and back in. */
const PULSE_MS = 1400;

/**
 * "● LIVE": a red dot that pulses gently beside the word. The pulse is a fade only, so with "Remove animations" on it
 * stands still; the word says it either way.
 */
export function LiveBadge() {
  const colors = useColors();
  const reduceMotion = useReduceMotion();
  const opacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (reduceMotion) {
      opacity.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.25, duration: PULSE_MS / 2, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: PULSE_MS / 2, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [reduceMotion, opacity]);

  return (
    <View style={styles.row} accessible={false}>
      <Animated.View style={[styles.dot, { backgroundColor: colors.live, opacity }]} />
      <Text style={[styles.text, { color: colors.live }]}>LIVE</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 4 },
  dot: { width: 7, height: 7, borderRadius: 3.5 },
  text: { fontSize: 11, fontWeight: "700" },
});
