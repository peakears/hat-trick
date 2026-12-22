import { Image } from "expo-image";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { Player } from "../../domain";
import { useSettings } from "../settings/settings-context";
import { initials } from "../game/stars";
import { contrastRatio } from "../theme/palette";
import { useColors } from "../theme/theme";

/**
 * A player photo loaded from the league API at runtime (never bundled, like team logos). Falls back to
 * the player's initials when there is no URL, the photo fails to load, or "Show logos and photos" is off. `tint` fills
 * the circle behind the photo with that colour (a team's, for the goal list); the photos are cut-outs, so it shows round
 * the player.
 */
export function PlayerHeadshot({ player, size = 44, tint }: { player: Player; size?: number; tint?: string }) {
  const colors = useColors();
  const { settings } = useSettings();
  const [failed, setFailed] = useState(false);
  const border = StyleSheet.hairlineWidth;
  const circle = {
    width: size,
    height: size,
    borderRadius: size / 2,
    borderWidth: border,
    borderColor: colors.border,
    backgroundColor: tint ?? colors.background,
  };
  const inner = size - 2 * border;
  // Initials on a team colour: black or white, whichever reads better.
  const initialsColor = tint
    ? contrastRatio(tint, "#ffffff") >= contrastRatio(tint, "#000000")
      ? "#ffffff"
      : "#000000"
    : colors.muted;

  if (!player.headshotUrl || !settings.showLogos || failed) {
    return (
      <View style={[styles.circle, circle]} accessible={false}>
        <Text style={{ color: initialsColor, fontSize: size * 0.34, fontWeight: "600" }}>{initials(player.name)}</Text>
      </View>
    );
  }
  return (
    <View style={[styles.circle, circle]} accessible={false}>
      <Image
        source={{ uri: player.headshotUrl }}
        style={{ width: inner, height: inner }}
        contentFit="cover"
        cachePolicy="disk"
        onError={() => setFailed(true)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
});
