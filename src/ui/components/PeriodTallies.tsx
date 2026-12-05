import { StyleSheet, Text, View } from "react-native";
import type { Game, PeriodTally } from "../../domain";
import { tallySpoken } from "../game/game-page";
import { useSportsData } from "../data/sports-data-context";
import { usePolled } from "../data/use-polled";
import { useColors } from "../theme/theme";
import { PeriodGrid, type GridRow } from "./PeriodGrid";

/**
 * Counts per period the adapter works out from the plays (hockey's shots on goal), a small table each: periods
 * across (every regulation period, "-" until it starts, and a column per overtime played, scrolling sideways past a
 * few), away and home down, the total at the end, like the score by period. It reads the play-by-play card's cache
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
  const row = (side: "away" | "home"): GridRow => ({
    label: game[side].team.abbrev,
    color: colors.text,
    // A period not played yet shows "-".
    cells: tally.periods.map((p) => ({
      text: String(p[side] ?? "-"),
      color: p[side] === null ? colors.muted : colors.text,
    })),
    total: { text: String(tally[side]), color: colors.text },
  });
  return (
    <View
      style={[styles.card, { backgroundColor: colors.card }]}
      accessible
      accessibilityLabel={tallySpoken(tally, game)}
    >
      <Text style={[styles.title, { color: colors.muted }]}>{tally.label}</Text>
      <PeriodGrid
        labels={tally.periods.map((p) => p.label)}
        rows={[row("away"), row("home")]}
        live={game.status === "live"}
      />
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
  title: { fontSize: 12, fontWeight: "600", textTransform: "uppercase", paddingVertical: 6 },
});
