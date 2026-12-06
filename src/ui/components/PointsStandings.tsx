import { Pressable, SectionList, StyleSheet, Text, View } from "react-native";
import type { DataMeta } from "../../data";
import type { Player, PointsList, PointsRow } from "../../domain";
import { pointsLabel, pointsSections, type PointsSection } from "../standings/points";
import { scoreFontSemiBold } from "../theme/fonts";
import { DIVIDER, tabular, useColors } from "../theme/theme";
import { Flag } from "./Flag";
import { PullToRefresh } from "./PullToRefresh";
import { UpdatedAt } from "./States";

/**
 * The Standings tab for a sport without teams: a points list of players (golf's FedEx Cup), under the bands that say
 * what a position means (the top 70 make the playoffs). Points, events, wins and top 10s.
 */
export function PointsStandings({
  list,
  meta,
  refreshing,
  onRefresh,
  onOpenPlayer,
}: {
  list: PointsList;
  meta?: DataMeta;
  refreshing: boolean;
  onRefresh: () => void;
  /** Opens a player's page; rows are not pressable without it (a league with no player pages). */
  onOpenPlayer?: (player: Player) => void;
}) {
  const colors = useColors();
  const title = list.season ? `${list.season} ${list.title}` : list.title;

  const row = (r: PointsRow) => (
    <Pressable
      onPress={onOpenPlayer ? () => onOpenPlayer(r.player) : undefined}
      disabled={!onOpenPlayer}
      style={({ pressed }) => [
        styles.row,
        styles.divided,
        { backgroundColor: colors.card, borderBottomColor: colors.border, opacity: pressed ? 0.6 : 1 },
      ]}
      accessibilityRole={onOpenPlayer ? "button" : undefined}
      accessibilityHint={onOpenPlayer ? "Opens the player's page" : undefined}
      accessibilityLabel={`${r.rank}. ${r.player.name}${r.player.country ? `, ${r.player.country}` : ""}, ${pointsLabel(r.points)} points${r.events !== undefined ? `, ${r.events} events` : ""}${r.wins ? `, ${r.wins} wins` : ""}`}
    >
      <Text style={[styles.rank, tabular, { color: colors.muted }]}>{r.rank}</Text>
      <Flag player={r.player} />
      <Text numberOfLines={1} style={[styles.name, { color: colors.text }]}>
        {r.player.name}
      </Text>
      <Text style={[styles.points, scoreFontSemiBold, { color: colors.text }]}>{pointsLabel(r.points)}</Text>
      <Text style={[styles.num, tabular, { color: colors.muted }]}>{r.events ?? ""}</Text>
      <Text style={[styles.num, tabular, { color: colors.muted }]}>{r.wins ?? ""}</Text>
      <Text style={[styles.num, tabular, { color: colors.muted }]}>{r.topTens ?? ""}</Text>
    </Pressable>
  );

  return (
    <SectionList<PointsRow, PointsSection>
      sections={pointsSections(list)}
      keyExtractor={(r) => r.player.id}
      renderItem={({ item }) => row(item)}
      stickySectionHeadersEnabled
      ListHeaderComponent={
        <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
          {title}
        </Text>
      }
      renderSectionHeader={({ section }) => (
        <View style={[styles.row, styles.header, { backgroundColor: colors.background }]}>
          <Text style={[styles.band, { color: colors.muted }]} accessibilityRole="header">
            {section.title.toUpperCase()}
          </Text>
          <Text style={[styles.points, styles.heading, { color: colors.muted }]}>PTS</Text>
          <Text style={[styles.num, styles.heading, { color: colors.muted }]}>EV</Text>
          <Text style={[styles.num, styles.heading, { color: colors.muted }]}>W</Text>
          <Text style={[styles.num, styles.heading, { color: colors.muted }]}>T10</Text>
        </View>
      )}
      refreshControl={<PullToRefresh refreshing={refreshing} onRefresh={onRefresh} />}
      ListFooterComponent={<UpdatedAt meta={meta} />}
    />
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 18, fontWeight: "800", marginHorizontal: 16, marginTop: 14, marginBottom: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingVertical: 10 },
  divided: { borderBottomWidth: DIVIDER },
  header: { paddingTop: 14, paddingBottom: 6 },
  band: { flex: 1, fontSize: 12, fontWeight: "700", letterSpacing: 0.5 },
  heading: { fontSize: 11, fontWeight: "700" },
  rank: { width: 28, fontSize: 13, fontWeight: "600" },
  name: { flex: 1, fontSize: 15 },
  points: { width: 56, fontSize: 15, textAlign: "right" },
  num: { width: 30, fontSize: 13, textAlign: "right" },
});
