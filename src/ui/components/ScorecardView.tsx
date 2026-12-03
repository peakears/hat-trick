import { useState } from "react";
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
 * A player's hole-by-hole card, under their row on the tournament page: a round at a time, front and back nine, each
 * score marked as on a paper card (a circle under par, a square over it). Loaded only once opened, under its own key.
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

  return (
    <View style={styles.card}>
      {rounds.length > 1 && (
        <Segmented
          options={rounds.map((r) => ({ value: String(r.round), label: `R${r.round}` }))}
          value={String(round.round)}
          onChange={(v) => setPicked(Number(v))}
        />
      )}
      {nines.map((nine) => (
        <NineRow key={nine.label} nine={nine} />
      ))}
      <Text style={[styles.note, { color: colors.muted }]}>
        Round {round.round}: {round.strokes ?? "–"} strokes{round.toPar ? `, ${round.toPar}` : ""}
      </Text>
    </View>
  );
}

function NineRow({ nine }: { nine: Nine }) {
  const colors = useColors();
  const cell = (key: string, text: string, style?: object) => (
    <Text key={key} style={[styles.cell, tabular, { color: colors.muted }, style]}>
      {text}
    </Text>
  );
  const played = nine.holes.some((h) => h.score);
  return (
    <View style={styles.nine}>
      <View style={styles.line}>
        {cell("label", "Hole", styles.labelCell)}
        {nine.holes.map((h) => cell(String(h.hole), String(h.hole)))}
        {cell("total", nine.label, styles.totalCell)}
      </View>
      <View style={styles.line}>
        {cell("label", "Par", styles.labelCell)}
        {nine.holes.map((h) => cell(String(h.hole), h.par === undefined ? "" : String(h.par)))}
        {cell("total", nine.par ? String(nine.par) : "", styles.totalCell)}
      </View>
      <View style={styles.line}>
        {cell("label", "Score", styles.labelCell)}
        {nine.holes.map((h) => (
          <View key={h.hole} style={styles.scoreCell}>
            {h.score ? <HoleMark score={h.score} /> : null}
          </View>
        ))}
        <Text style={[styles.cell, styles.totalCell, scoreFont, { color: colors.text }]}>
          {played ? String(nine.strokes) : ""}
        </Text>
      </View>
    </View>
  );
}

/** One hole's strokes: circled under par (twice for an eagle or better), boxed over par (twice for a double or worse). */
function HoleMark({ score }: { score: HoleScore }) {
  const colors = useColors();
  const under = score.strokes < score.par;
  const over = score.strokes > score.par;
  const double =
    score.result === "eagle" ||
    score.result === "albatross" ||
    score.result === "doubleBogey" ||
    score.result === "worse";
  const border = under ? colors.live : colors.muted;
  const shape = under ? styles.circle : styles.square;
  const mark = (
    <Text
      style={[styles.strokes, scoreFont, { color: under ? colors.live : colors.text }]}
      accessibilityLabel={`Hole ${score.hole}, ${score.strokes}, ${HOLE_RESULT_LABELS[score.result]}`}
    >
      {score.strokes}
    </Text>
  );
  if (!under && !over) return <View style={styles.mark}>{mark}</View>;
  return (
    <View style={[styles.mark, shape, { borderColor: border }]}>
      {double ? <View style={[styles.inner, shape, { borderColor: border }]}>{mark}</View> : mark}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10, paddingTop: 4, paddingBottom: 8 },
  note: { fontSize: 13 },
  nine: { gap: 4 },
  line: { flexDirection: "row", alignItems: "center" },
  cell: { flex: 1, fontSize: 12, textAlign: "center" },
  labelCell: { flex: 1.6, textAlign: "left", fontWeight: "600" },
  totalCell: { flex: 1.3, fontWeight: "700" },
  scoreCell: { flex: 1, alignItems: "center" },
  mark: {
    width: 24,
    height: 24,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: "transparent",
  },
  inner: { width: 18, height: 18, alignItems: "center", justifyContent: "center", borderWidth: 1 },
  circle: { borderRadius: 12 },
  square: { borderRadius: 2 },
  strokes: { fontSize: 13 },
});
