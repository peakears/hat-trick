import { StyleSheet, Text, type TextStyle } from "react-native";
import type { situationText } from "../scores/game-card";
import { useColors } from "../theme/theme";

/**
 * Where play stands, on a live card and the game page: "CHI ball · 2nd & 8 at DET 22", and the red zone in the live
 * colour. The screen reader text is the caller's (a card says it with the rest of the card).
 */
export function SituationLine({
  situation,
  style,
}: {
  situation: ReturnType<typeof situationText>;
  style?: TextStyle;
}) {
  const colors = useColors();
  return (
    <Text numberOfLines={1} style={[styles.line, { color: colors.text }, style]}>
      {situation.possession && <Text style={styles.bold}>{situation.possession} ball · </Text>}
      {situation.text}
      {situation.redZone && <Text style={[styles.bold, { color: colors.live }]}> · Red zone</Text>}
    </Text>
  );
}

const styles = StyleSheet.create({
  line: { fontSize: 13 },
  bold: { fontWeight: "700" },
});
