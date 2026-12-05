import { StyleSheet, Text, View } from "react-native";
import type { Game, PeriodTally } from "../../domain";
import { tallySpoken } from "../game/game-page";
import { useSportsData } from "../data/sports-data-context";
import { usePolled } from "../data/use-polled";
import { scoreFont, scoreFontSemiBold } from "../theme/fonts";
import { DIVIDER, useColors } from "../theme/theme";

/**
 * Counts per period the adapter works out from the plays (hockey's shots on goal), a small table each: periods
 * across (every regulation period, "-" until it starts, and a column per overtime played), away and home down, the
 * total at the end, like the score by period. It reads the play-by-play card's cache
 * entry, so it costs no request; while that loads or if it fails, nothing is drawn (the card says so). Nothing for a
 * league with no tallies. The caller hides it behind the spoiler shield and shows it once the game has started.
 */
export function PeriodTallies({ game }: { game: Game }) {
  const sports = useSportsData();
  const plays = usePolled(`${game.league}:plays:${game.id}`, (o) => sports.getPlays(game.league, game.id, o));
  const tallies = plays.data?.periodTallies;
  if (!tallies || tallies.length === 0) return null;
  return (
    <>
      {tallies.map((t) => (
        <TallyTable key={t.label} tally={t} game={game} />
      ))}
    </>
  );
}

function TallyTable({ tally, game }: { tally: PeriodTally; game: Game }) {
  const colors = useColors();
  const row = (side: "away" | "home") => (
    <View style={[styles.row, { borderTopColor: colors.border }]}>
      <Text style={[styles.team, { color: colors.text }]}>{game[side].team.abbrev}</Text>
      {tally.periods.map((p, i) => (
        // A period not played yet shows "-".
        <Text
          key={`${p.label}-${i}`}
          style={[styles.cell, scoreFontSemiBold, { color: p[side] === null ? colors.muted : colors.text }]}
        >
          {p[side] ?? "-"}
        </Text>
      ))}
      <Text style={[styles.cell, styles.total, scoreFont, { color: colors.text }]}>{tally[side]}</Text>
    </View>
  );
  return (
    <View
      style={[styles.card, { backgroundColor: colors.card }]}
      accessible
      accessibilityLabel={tallySpoken(tally, game)}
    >
      <Text style={[styles.title, { color: colors.muted }]}>{tally.label}</Text>
      <View style={styles.row}>
        <Text style={[styles.team, styles.head, { color: colors.muted }]}> </Text>
        {tally.periods.map((p, i) => (
          <Text key={`${p.label}-${i}`} style={[styles.cell, styles.head, { color: colors.muted }]}>
            {p.label}
          </Text>
        ))}
        <Text style={[styles.cell, styles.total, styles.head, { color: colors.muted }]}>T</Text>
      </View>
      {row("away")}
      {row("home")}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 12,
    marginHorizontal: 12,
    marginTop: 8,
    paddingTop: 12,
    paddingBottom: 6,
    paddingHorizontal: 12,
  },
  title: { fontSize: 12, fontWeight: "600", textTransform: "uppercase", paddingBottom: 2 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 6,
    borderTopWidth: DIVIDER,
    borderTopColor: "transparent",
  },
  team: { width: 48, fontSize: 13, fontWeight: "700" },
  head: { fontSize: 12, fontWeight: "600" },
  cell: { flex: 1, textAlign: "center", fontSize: 16 },
  total: { flex: 1.2, fontSize: 18 },
});
