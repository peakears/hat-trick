import { Image } from "expo-image";
import { StyleSheet, View } from "react-native";
import type { Player } from "../../domain";
import { useSettings } from "../settings/settings-context";
import { useColors } from "../theme/theme";

/**
 * A player's country flag, where a team sport shows a logo (golf). Loaded from the league's image server at runtime,
 * never bundled; a plain swatch when there is none or "Show logos and photos" is off. The country is said with the
 * player's line, so the flag itself is not read out.
 */
export function Flag({ player, size = 16 }: { player: Player; size?: number }) {
  const colors = useColors();
  const { settings } = useSettings();
  const box = { width: Math.round(size * 1.5), height: size };
  if (!player.flagUrl || !settings.showLogos) {
    return <View style={[styles.fallback, box, { backgroundColor: colors.badge }]} />;
  }
  return (
    <Image
      source={{ uri: player.flagUrl }}
      style={box}
      contentFit="contain"
      cachePolicy="disk"
      accessible={false}
      importantForAccessibility="no"
    />
  );
}

const styles = StyleSheet.create({
  fallback: { borderRadius: 2 },
});
