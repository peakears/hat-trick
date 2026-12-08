import { StyleSheet, Text, View } from "react-native";
import type { Game, GameSide, ProbableStarter } from "../../domain";
import { localDate } from "../common/format";
import { useSportsData } from "../data/sports-data-context";
import { usePolled } from "../data/use-polled";
import { probablesFor, starterStatus } from "../probables/probables";
import { DIVIDER, tabular, useColors } from "../theme/theme";
import { TeamLogo } from "./TeamLogo";

/**
 * A game's probable starters (hockey's goalies), before it starts: away first, each with their number and whether the
 * start is confirmed. From the day's lookup the Scores cards share (`{league}:probables:{date}`); renders nothing
 * while it loads, if it fails, or when neither starter is named yet. Plain text: the source's players are not the
 * league's, so a row opens no player page.
 */
export function ProbablesCard({ game }: { game: Game }) {
  const sports = useSportsData();
  const colors = useColors();
  // The game's local date, as the Scores day that lists it for nearly every viewer.
  const date = localDate(new Date(game.startTime));
  const probables = usePolled(`${game.league}:probables:${date}`, (o) => sports.getProbables(game.league, date, o));
  const starters = probablesFor(game, probables.data);
  if (!starters || !probables.data) return null;

  const row = (side: GameSide, starter: ProbableStarter | undefined, first: boolean) => (
    <View
      style={[styles.row, !first && { borderTopColor: colors.border, borderTopWidth: DIVIDER }]}
      accessible
      accessibilityLabel={
        starter
          ? `${side.team.name}: ${starter.name}${starter.sweaterNumber !== undefined ? `, number ${starter.sweaterNumber}` : ""}, ${starterStatus(starter).toLowerCase()}`
          : `${side.team.name}: not named yet`
      }
    >
      <TeamLogo team={side.team} size={24} />
      <Text style={[styles.abbrev, { color: colors.muted }]}>{side.team.abbrev}</Text>
      <Text style={[styles.name, { color: starter ? colors.text : colors.muted }]} numberOfLines={1}>
        {starter ? (
          <>
            {starter.sweaterNumber !== undefined && (
              <Text style={[tabular, { color: colors.muted }]}>#{starter.sweaterNumber} </Text>
            )}
            {starter.name}
          </>
        ) : (
          "Not named yet"
        )}
      </Text>
      {starter && (
        <Text style={[styles.status, { color: starter.confirmed ? colors.text : colors.muted }]}>
          {starterStatus(starter)}
        </Text>
      )}
    </View>
  );

  return (
    <View style={[styles.card, { backgroundColor: colors.card }]}>
      <Text style={[styles.title, { color: colors.muted }]} accessibilityRole="header">
        {probables.data.title}
      </Text>
      {row(game.away, starters.away, true)}
      {row(game.home, starters.home, false)}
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
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10 },
  abbrev: { width: 40, fontSize: 13, fontWeight: "700" },
  name: { flex: 1, fontSize: 15, fontWeight: "600" },
  status: { fontSize: 12, fontWeight: "600" },
});
