import { StyleSheet, Text, View } from "react-native";
import type { Game } from "../../domain";
import { periodSpoken } from "../game/game-page";
import { useColors } from "../theme/theme";
import { PeriodGrid, type GridRow } from "./PeriodGrid";

/**
 * Each period's score in a small table: periods across, away and home down, the total at the end. The labels come
 * from the adapter ("Q1", "2nd", "OT"), so it serves any league; a live game lists every regulation period, "-" for
 * those not played yet; past a few overtimes the periods scroll sideways (`PeriodGrid`). Nothing without periods. The
 * caller hides it behind the spoiler shield. `compact` is the Scores card's version: smaller, on a sunken background inside the card, and
 * silent for screen readers (the card's own label says the score).
 */
export function PeriodTable({ game, compact = false }: { game: Game; compact?: boolean }) {
  const colors = useColors();
  const periods = game.periods;
  if (!periods || periods.length === 0) return null;
  const final = game.status === "final";
  const lost = (side: "away" | "home") =>
    final &&
    (game.away.score ?? 0) !== (game.home.score ?? 0) &&
    (side === "away"
      ? (game.away.score ?? 0) < (game.home.score ?? 0)
      : (game.home.score ?? 0) < (game.away.score ?? 0));
  const row = (side: "away" | "home"): GridRow => {
    const color = lost(side) ? colors.muted : colors.text;
    return {
      label: game[side].team.abbrev,
      color,
      // A period not played yet shows "-".
      cells: periods.map((p) => ({ text: String(p[side] ?? "-"), color: p[side] === null ? colors.muted : color })),
      total: { text: String(game[side].score ?? "-"), color },
    };
  };
  return (
    <View
      style={
        compact
          ? [styles.cardCompact, { backgroundColor: colors.surfaceSunken }]
          : [styles.card, { backgroundColor: colors.card }]
      }
      accessible={!compact}
      accessibilityLabel={
        compact
          ? undefined
          : `Score by period. ${periods.map((p) => periodSpoken(p.label, p.away, p.home, game)).join(". ")}`
      }
    >
      {!compact && <Text style={[styles.title, { color: colors.muted }]}>Score by period</Text>}
      <PeriodGrid
        labels={periods.map((p) => p.label)}
        rows={[row("away"), row("home")]}
        compact={compact}
        live={game.status === "live"}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 12, marginHorizontal: 12, marginTop: 8, paddingVertical: 6, paddingHorizontal: 12 },
  cardCompact: { borderRadius: 10, paddingVertical: 2, paddingHorizontal: 10 },
  // As the game page's other cards title themselves.
  title: { fontSize: 12, fontWeight: "600", textTransform: "uppercase", paddingVertical: 6 },
});
