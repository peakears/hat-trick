import { Image } from "expo-image";
import { StyleSheet, View } from "react-native";
import type { Player } from "../../domain";
import { useSettings } from "../settings/settings-context";
import { useColors } from "../theme/theme";

/**
 * A player's country flag, where a team sport shows a logo (golf). Loaded from the league's image server at runtime,
 * never bundled; a plain swatch when there is none or "Show logos and photos" is off. The country is said with the
 * player's line, so the flag itself is not read out.
 *
 * ESPN's flags are 500 px squares with the flag (about 460 by 315) in the middle and transparent space above and
 * below, so `cover` crops the square to the 3:2 box: fitted whole, the flag would fill only two thirds of its width.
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
      contentFit="cover"
      cachePolicy="disk"
      accessible={false}
      importantForAccessibility="no"
    />
  );
}

const styles = StyleSheet.create({
  fallback: { borderRadius: 2 },
});
