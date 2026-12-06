import { useState, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { HoleScore, LeaderboardEntry, LeagueId } from "../../domain";
import { useSportsData } from "../data/sports-data-context";
import { usePolled } from "../data/use-polled";
import { scoreFont } from "../theme/fonts";
import { tabular, useColors } from "../theme/theme";
import { courseParsFrom, defaultRound, HOLE_RESULT_LABELS, roundNines, type Nine } from "../tournament/tournament";
import { Segmented } from "./Segmented";
import { ScorecardSkeleton } from "./Skeleton";

/**
 * A player's hole-by-hole card, under their row on the tournament page: a round at a time (the switch shows each
 * round's strokes), front and back nine, each score marked as on a paper card (a circle under par, a square over it),
 * with a key below. Loaded only once opened, under its own key.
 */
export function ScorecardView({
  league,
  tournamentId,
  entry,
}: {
  league: LeagueId;
  tournamentId: string;
  entry: LeaderboardEntry;
}) {
  const sports = useSportsData();
  const colors = useColors();
  const playerId = entry.player.id;
  const card = usePolled(`${league}:scorecard:${tournamentId}:${playerId}`, (o) =>
    sports.getScorecard(league, tournamentId, playerId, o),
  );
  const [picked, setPicked] = useState<number | undefined>(undefined);

  if (card.loading) return <ScorecardSkeleton />;
  if (!card.data) {
    return <Text style={[styles.note, { color: colors.muted }]}>Couldn't load the scorecard.</Text>;
  }
  const rounds = card.data.rounds.filter((r) => r.holes.length > 0);
  if (rounds.length === 0) return <Text style={[styles.note, { color: colors.muted }]}>No holes played yet.</Text>;
  const round = rounds.find((r) => r.round === picked) ?? rounds.find((r) => r.round === defaultRound(card.data!))!;
  const nines = roundNines(round, courseParsFrom(card.data));

  const total = [round.strokes !== undefined ? `${round.strokes} strokes` : undefined, round.toPar]
    .filter(Boolean)
    .join(" · ");

  return (
    <View style={styles.card}>
      {rounds.length > 1 && (
        <Segmented
          options={rounds.map((r) => ({
            value: String(r.round),
            label: r.strokes !== undefined ? `R${r.round} · ${r.strokes}` : `R${r.round}`,
          }))}
          value={String(round.round)}
          onChange={(v) => setPicked(Number(v))}
        />
      )}
      <View style={styles.summary}>
        <Text style={[styles.summaryRound, { color: colors.text }]}>Round {round.round}</Text>
        <Text style={[styles.summaryTotal, tabular, { color: colors.muted }]}>{total}</Text>
      </View>
      {nines.map((nine) => (
        <NineGrid key={nine.label} nine={nine} />
      ))}
      <Legend />
    </View>
  );
}

/**
 * One nine as a small grid: hole numbers on a sunken band, par in small grey type, and the player's score largest, with
 * pars greyed so birdies and bogeys stand out. The totals column is sunken too, framing the holes.
 */
function NineGrid({ nine }: { nine: Nine }) {
  const colors = useColors();
  const sunken = { backgroundColor: colors.surfaceSunken };
  const played = nine.holes.some((h) => h.score);
  const label = (text: string) => (
    <Text style={[styles.labelCell, styles.small, { color: colors.muted }]} numberOfLines={1}>
      {text}
    </Text>
  );
  return (
    <View style={[styles.grid, { borderColor: colors.border }]}>
      <View style={[styles.line, styles.holeLine, sunken]}>
        {label("Hole")}
        {nine.holes.map((h) => (
          <Text key={h.hole} style={[styles.cell, styles.small, styles.bold, tabular, { color: colors.muted }]}>
            {h.hole}
          </Text>
        ))}
        <Text style={[styles.totalCell, styles.small, styles.bold, { color: colors.muted }]}>
          {nine.label.toUpperCase()}
        </Text>
      </View>
      <View style={[styles.line, styles.parLine]}>
        {label("Par")}
        {nine.holes.map((h) => (
          <Text key={h.hole} style={[styles.cell, styles.small, tabular, { color: colors.muted }]}>
            {h.par ?? ""}
          </Text>
        ))}
        <Text style={[styles.totalCell, styles.small, tabular, sunken, { color: colors.muted }]}>{nine.par || ""}</Text>
      </View>
      <View style={[styles.line, styles.scoreLine, { borderTopColor: colors.border }]}>
        {label("Score")}
        {nine.holes.map((h) => (
          <View key={h.hole} style={styles.scoreCell}>
            {h.score ? <HoleMark score={h.score} /> : null}
          </View>
        ))}
        <View style={[styles.totalCell, styles.scoreTotal, sunken]}>
          <Text style={[styles.strokes, scoreFont, { color: colors.text }]}>{played ? nine.strokes : ""}</Text>
        </View>
      </View>
    </View>
  );
}

function isDouble(result: HoleScore["result"]): boolean {
  return result === "eagle" || result === "albatross" || result === "doubleBogey" || result === "worse";
}

/** The shape around a hole's strokes: circled under par (twice for an eagle or better), boxed over (twice for a double or worse). */
function Mark({
  under,
  over,
  double,
  size,
  children,
}: {
  under: boolean;
  over: boolean;
  double: boolean;
  size: number;
  children?: ReactNode;
}) {
  const colors = useColors();
  const box = { width: size, height: size };
  if (!under && !over) return <View style={[styles.mark, box]}>{children}</View>;
  const border = under ? colors.live : colors.text;
  const shape = under ? { borderRadius: size / 2 } : styles.square;
  const inner = size - 6;
  return (
    <View style={[styles.mark, box, shape, { borderColor: border }]}>
      {double ? (
        <View
          style={[
            styles.mark,
            styles.innerMark,
            { width: inner, height: inner },
            under ? { borderRadius: inner / 2 } : styles.square,
            { borderColor: border },
          ]}
        >
          {children}
        </View>
      ) : (
        children
      )}
    </View>
  );
}

/** One hole's strokes; a par is greyed so the holes that moved the score stand out. */
function HoleMark({ score }: { score: HoleScore }) {
  const colors = useColors();
  const under = score.strokes < score.par;
  const over = score.strokes > score.par;
  return (
    <Mark under={under} over={over} double={isDouble(score.result)} size={26}>
      <Text
        style={[styles.strokes, scoreFont, { color: under ? colors.live : over ? colors.text : colors.muted }]}
        accessibilityLabel={`Hole ${score.hole}, ${score.strokes}, ${HOLE_RESULT_LABELS[score.result]}`}
      >
        {score.strokes}
      </Text>
    </Mark>
  );
}

/** What the marks mean, under the card. */
function Legend() {
  const colors = useColors();
  const items: { label: string; under: boolean; double: boolean }[] = [
    { label: "Eagle", under: true, double: true },
    { label: "Birdie", under: true, double: false },
    { label: "Bogey", under: false, double: false },
    { label: "Double+", under: false, double: true },
  ];
  return (
    <View style={styles.legend} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {items.map((i) => (
        <View key={i.label} style={styles.legendItem}>
          <Mark under={i.under} over={!i.under} double={i.double} size={14} />
          <Text style={[styles.small, { color: colors.muted }]}>{i.label}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 8, paddingTop: 4, paddingBottom: 8 },
  note: { fontSize: 13 },
  summary: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" },
  summaryRound: { fontSize: 14, fontWeight: "700" },
  summaryTotal: { fontSize: 13 },
  grid: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, overflow: "hidden" },
  line: { flexDirection: "row", alignItems: "center" },
  holeLine: { paddingVertical: 4 },
  parLine: { paddingVertical: 3 },
  scoreLine: { borderTopWidth: StyleSheet.hairlineWidth, minHeight: 36 },
  cell: { flex: 1, textAlign: "center" },
  small: { fontSize: 11 },
  bold: { fontWeight: "700" },
  labelCell: { flex: 1.5, paddingLeft: 8, fontWeight: "600" },
  totalCell: { flex: 1.4, textAlign: "center", alignSelf: "stretch", textAlignVertical: "center" },
  scoreTotal: { alignItems: "center", justifyContent: "center" },
  scoreCell: { flex: 1, alignItems: "center" },
  mark: { alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: "transparent" },
  innerMark: { borderWidth: 1 },
  square: { borderRadius: 2 },
  strokes: { fontSize: 14 },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: 14, paddingTop: 2 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 5 },
});
