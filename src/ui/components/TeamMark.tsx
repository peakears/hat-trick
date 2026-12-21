import { StyleSheet, View } from "react-native";
import type { Team } from "../../domain";
import { teamAccent } from "../theme/team-colors";
import { useColors } from "../theme/theme";
import { TeamLogo } from "./TeamLogo";

/**
 * A team's logo in a ring of its colour: what a list row shows for a team where there is no player photo to ring (the
 * penalty list). The ring is a mark only, the logo says which team; without a colour the ring is the faint outline.
 * With logos off, the logo is the team's code in a circle (TeamLogo's fallback).
 */
export function TeamMark({ team, size = 28 }: { team: Team; size?: number }) {
  const colors = useColors();
  const ring = teamAccent(team.league, team.id, colors.card);
  const inner = size - 2 * RING_WIDTH - 2;
  return (
    <View
      style={[styles.ring, { width: size, height: size, borderRadius: size / 2, borderColor: ring ?? colors.border }]}
      accessible={false}
    >
      <TeamLogo team={team} size={inner} />
    </View>
  );
}

const RING_WIDTH = 2;

const styles = StyleSheet.create({
  ring: { alignItems: "center", justifyContent: "center", borderWidth: RING_WIDTH },
});
