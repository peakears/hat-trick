import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Game, Shootout, ShootoutAttempt } from "../../domain";
import { attemptSpoken, shootoutRounds, shootoutScore, shootoutVideoLabel } from "../game/shootout";
import { isOpenableVideoUrl } from "../game/videos";
import { openVideo } from "../game/videos-native";
import { scoreFont } from "../theme/fonts";
import { DIVIDER, tabular, useColors } from "../theme/theme";

/**
 * A game decided by a shootout: a row per round with each team's shooter side by side, away on the left like the
 * score card, a filled check for a goal and an empty cross for a save or miss, "Winner" on the deciding goal, a play
 * button for a goal's video and, beside the title when the league has one, for the whole shootout. The caller hides it behind
 * the spoiler shield.
 */
export function ShootoutCard({ shootout, game }: { shootout: Shootout; game: Game }) {
  const colors = useColors();
  const awayId = game.away.team.id;
  const homeId = game.home.team.id;
  const rounds = shootoutRounds(shootout.attempts, awayId, homeId);
  if (rounds.length === 0) return null;
  const score = shootoutScore(shootout.attempts, awayId, homeId);

  const side = (s: "away" | "home", a: ShootoutAttempt | undefined) => {
    if (!a) return <View style={styles.side} />;
    const goal = a.result === "goal";
    return (
      <View style={styles.side}>
        {/* The shooter is one item for a screen reader; the video button stays its own. */}
        <View style={styles.shooter} accessible accessibilityLabel={`${game[s].team.name}, ${attemptSpoken(a)}`}>
          <Ionicons
            name={goal ? "checkmark-circle" : "close-circle-outline"}
            size={18}
            color={goal ? colors.accent : colors.muted}
          />
          <View style={styles.who}>
            <Text style={[styles.name, { color: goal ? colors.text : colors.muted }]} numberOfLines={1}>
              {a.player.name}
            </Text>
            {a.gameWinner && <Text style={[styles.winner, { color: colors.accent }]}>Winner</Text>}
          </View>
        </View>
        {goal && isOpenableVideoUrl(a.videoUrl) && (
          <Pressable
            onPress={() => a.videoUrl && openVideo(a.videoUrl, colors.card)}
            hitSlop={8}
            accessibilityRole="link"
            accessibilityLabel={shootoutVideoLabel(a)}
          >
            <Ionicons name="play-circle-outline" size={22} color={colors.accent} />
          </Pressable>
        )}
      </View>
    );
  };

  return (
    <View style={[styles.card, { backgroundColor: colors.card }]}>
      <View style={styles.titleRow}>
        <Text style={[styles.title, { color: colors.muted }]} accessibilityRole="header">
          Shootout
        </Text>
        {/* The whole shootout's video: a play button right after the title, like each goal's after its row. */}
        {isOpenableVideoUrl(shootout.videoUrl) && (
          <Pressable
            onPress={() => shootout.videoUrl && openVideo(shootout.videoUrl, colors.card)}
            hitSlop={8}
            accessibilityRole="link"
            accessibilityLabel="Watch the whole shootout"
          >
            <Ionicons name="play-circle-outline" size={18} color={colors.accent} />
          </Pressable>
        )}
      </View>
      <View
        style={styles.row}
        accessible
        accessibilityLabel={`Shootout goals: ${game.away.team.name} ${score.away}, ${game.home.team.name} ${score.home}`}
      >
        <Text style={styles.round} />
        {(["away", "home"] as const).map((s) => (
          <View key={s} style={[styles.side, styles.head]}>
            <Text style={[styles.team, { color: colors.text }]}>{game[s].team.abbrev}</Text>
            <Text style={[styles.goals, scoreFont, { color: colors.text }]}>{score[s]}</Text>
          </View>
        ))}
      </View>
      {rounds.map((r) => (
        <View key={r.round} style={[styles.row, styles.line, { borderTopColor: colors.border }]}>
          <Text style={[styles.round, tabular, { color: colors.muted }]} accessibilityLabel={`Round ${r.round}`}>
            {r.round}
          </Text>
          {side("away", r.away)}
          {side("home", r.home)}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  // The same spacing as the goal and penalty summaries around it.
  card: {
    borderRadius: 12,
    marginHorizontal: 12,
    marginTop: 8,
    marginBottom: 4,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  title: { fontSize: 12, fontWeight: "600", textTransform: "uppercase", paddingVertical: 6 },
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 7 },
  line: { borderTopWidth: DIVIDER },
  round: { width: 22, fontSize: 13 },
  side: { flex: 1, flexDirection: "row", alignItems: "center", gap: 6, paddingRight: 6 },
  head: { gap: 8 },
  team: { fontSize: 13, fontWeight: "700" },
  goals: { fontSize: 18 },
  shooter: { flex: 1, flexDirection: "row", alignItems: "center", gap: 6 },
  who: { flex: 1 },
  name: { fontSize: 14 },
  winner: { fontSize: 11, fontWeight: "700", marginTop: 1 },
});
