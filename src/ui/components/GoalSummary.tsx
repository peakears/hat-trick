import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Goal, Team } from "../../domain";
import {
  assistsLabel,
  gameGoalTag,
  goalTags,
  groupGoalsByPeriod,
  scoreAfterLabel,
  scorerGameGoalNumbers,
  scorerLabel,
  seasonGoalLabel,
} from "../game/goals";
import { useSettings } from "../settings/settings-context";
import { tabular, useColors, DIVIDER } from "../theme/theme";
import { PlayerHeadshot } from "./PlayerHeadshot";
import { teamAccent } from "../theme/team-colors";
import { TeamLogo } from "./TeamLogo";
import { goalVideoLabel, isOpenableVideoUrl } from "../game/videos";
import { openVideo } from "../game/videos-native";

/**
 * Goal-by-goal summary: time, the scorer's photo (initials without one) with the scoring team's logo on its corner (the
 * team's code in a column of its own when the logo is not shown), scorer with their goal of the game ("(2)") and tags ("PP", "Hat trick"), which
 * goal of the season it was ("9th goal"), assists, the score after the goal, and a play button when the league has
 * the goal's video (opened in a browser tab).
 */
export function GoalSummary({ goals, teams }: { goals: Goal[]; teams: Team[] }) {
  const colors = useColors();
  const { settings } = useSettings();
  if (goals.length === 0) return null;
  const numbers = scorerGameGoalNumbers(goals);
  const gameGoal = new Map(goals.map((g, i) => [g, numbers[i]]));
  return (
    <View style={[styles.card, { backgroundColor: colors.card }]}>
      <Text style={[styles.title, { color: colors.muted }]}>Goals</Text>
      {groupGoalsByPeriod(goals).map((period) => (
        <View key={period.label}>
          <Text style={[styles.period, { color: colors.muted, borderTopColor: colors.border }]}>{period.label}</Text>
          {period.goals.map((goal, i) => {
            const n = gameGoal.get(goal) ?? 0;
            // "PP EN · Hat trick"
            const tags = [goalTags(goal).join(" "), gameGoalTag(n)].filter(Boolean).join(" · ");
            const season = seasonGoalLabel(goal);
            const score = scoreAfterLabel(goal);
            const team = teams.find((t) => t.id === goal.teamId);
            const badge = team?.logoUrl && settings.showLogos ? team : undefined;
            return (
              <View key={`${goal.time}-${goal.scorer.id}-${i}`} style={styles.row}>
                <Text style={[styles.time, tabular, { color: colors.muted }]}>{goal.time}</Text>
                {!badge && <Text style={[styles.team, { color: colors.text }]}>{goal.teamId}</Text>}
                <View style={styles.photo}>
                  <PlayerHeadshot
                    player={goal.scorer}
                    size={36}
                    ring={team && teamAccent(team.league, team.id, colors.card)}
                  />
                  {badge && (
                    <View style={[styles.badge, { backgroundColor: colors.card }]}>
                      <TeamLogo team={badge} size={16} />
                    </View>
                  )}
                </View>
                <View style={styles.main}>
                  {/* Two lines: a long name with tags ("PP · Hat trick") can run long on narrow screens. */}
                  <Text style={[styles.scorer, { color: colors.text }]} numberOfLines={2}>
                    {scorerLabel(goal, n)}
                    {tags !== "" && <Text style={{ color: colors.accent }}>{`  ${tags}`}</Text>}
                  </Text>
                  {season && <Text style={[styles.season, { color: colors.muted }]}>{season}</Text>}
                  <Text style={[styles.assists, { color: colors.muted }]} numberOfLines={1}>
                    {assistsLabel(goal)}
                  </Text>
                </View>
                {score && <Text style={[styles.score, tabular, { color: colors.text }]}>{score}</Text>}
                {isOpenableVideoUrl(goal.videoUrl) && (
                  <Pressable
                    onPress={() => goal.videoUrl && openVideo(goal.videoUrl, colors.card)}
                    hitSlop={8}
                    accessibilityRole="link"
                    accessibilityLabel={goalVideoLabel(goal)}
                    style={styles.play}
                  >
                    <Ionicons name="play-circle-outline" size={24} color={colors.accent} />
                  </Pressable>
                )}
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 12,
    marginHorizontal: 12,
    marginTop: 8,
    marginBottom: 4,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  title: { fontSize: 12, fontWeight: "600", textTransform: "uppercase", paddingVertical: 6 },
  period: {
    fontSize: 12,
    fontWeight: "600",
    paddingTop: 8,
    paddingBottom: 2,
    borderTopWidth: DIVIDER,
  },
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 5 },
  time: { width: 46, fontSize: 13 },
  team: { width: 42, fontSize: 13, fontWeight: "700" },
  photo: { marginRight: 12 },
  // The logo sits on the photo's lower right corner, on a card-coloured disc so it reads against any photo.
  badge: {
    position: "absolute",
    right: -5,
    bottom: -3,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  main: { flex: 1 },
  scorer: { fontSize: 14 },
  season: { fontSize: 12, fontWeight: "600", marginTop: 1 },
  assists: { fontSize: 12, marginTop: 1 },
  score: { fontSize: 13, fontWeight: "600", marginLeft: 8 },
  play: { marginLeft: 10 },
});
