import { Stack, useLocalSearchParams, useRouter, type ErrorBoundaryProps } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { PullToRefresh } from "../../src/ui/components/PullToRefresh";
import type { StatItem } from "../../src/domain";
import { FavoritePlayerStar } from "../../src/ui/components/FavoriteStar";
import { Flag } from "../../src/ui/components/Flag";
import { PlayerHeadshot } from "../../src/ui/components/PlayerHeadshot";
import { Segmented } from "../../src/ui/components/Segmented";
import { StatGrid } from "../../src/ui/components/StatGrid";
import { CrashScreen, ErrorView, OfflineBanner, UpdatedAt } from "../../src/ui/components/States";
import { PageSkeleton } from "../../src/ui/components/Skeleton";
import { TeamLogo } from "../../src/ui/components/TeamLogo";
import { localDate } from "../../src/ui/common/format";
import {
  bioRows,
  filterSeasons,
  gameLineLabel,
  hasOtherLeagues,
  playerSubtitle,
  seasonLineLabel,
  tileWidth,
  tournamentLineLabel,
} from "../../src/ui/player/player";
import { useSportsData } from "../../src/ui/data/sports-data-context";
import { usePageLeague } from "../../src/ui/data/use-page-league";
import { gameRoute, teamRoute, tournamentRoute } from "../../src/ui/common/routes";
import { tabular, useColors, DIVIDER } from "../../src/ui/theme/theme";
import { usePolled } from "../../src/ui/data/use-polled";

/** A player page that fails to render keeps the header, so Back still returns to where you came from. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return <CrashScreen error={error} retry={retry} />;
}

/** A row of stats, each value over its label. Nothing when empty. */
function Tiles({ items }: { items: StatItem[] }) {
  const colors = useColors();
  if (items.length === 0) return null;
  const width = tileWidth(items.length);
  return (
    <View style={styles.tiles}>
      {items.map((item) => (
        <View
          key={item.label}
          style={[styles.tile, { width }]}
          accessible
          accessibilityLabel={`${item.value} ${item.label}`}
        >
          {/* One line: a long value ("$30,937,524") shrinks rather than wrapping mid-number. */}
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.6}
            style={[styles.tileValue, tabular, { color: colors.text }]}
          >
            {item.value}
          </Text>
          <Text style={[styles.tileLabel, { color: colors.muted }]}>{item.label}</Text>
        </View>
      ))}
    </View>
  );
}

function SectionTitle({ children }: { children: string }) {
  const colors = useColors();
  return (
    <Text style={[styles.sectionTitle, { color: colors.muted }]} accessibilityRole="header">
      {children}
    </Text>
  );
}

export default function PlayerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const sports = useSportsData();
  const colors = useColors();
  const router = useRouter();
  const league = usePageLeague();
  const detail = usePolled(`${league}:player:${id}`, (o) => sports.getPlayer(league, id, o));
  const [playoffs, setPlayoffs] = useState(false);
  const [allLeagues, setAllLeagues] = useState(false);

  if (detail.loading) return <PageSkeleton avatar={88} cards={3} />;
  if (!detail.data) {
    return (
      <ErrorView
        title="Couldn't load this player"
        error={detail.error ?? new Error("Unknown error")}
        onRetry={detail.refresh}
      />
    );
  }

  const d = detail.data;
  const { team } = d;
  const bio = bioRows(d, localDate());
  const hasPlayoffs = d.seasons.rows.some((r) => r.playoffs);
  const seasons = filterSeasons(d.seasons.rows, { playoffs: playoffs && hasPlayoffs, allLeagues });

  return (
    <>
      <Stack.Screen options={{ title: d.player.name }} />
      <OfflineBanner meta={detail.meta} />
      <ScrollView refreshControl={<PullToRefresh refreshing={detail.refreshing} onRefresh={detail.refresh} />}>
        <View style={[styles.card, styles.header, { backgroundColor: colors.card }]}>
          <PlayerHeadshot player={d.player} size={88} />
          <View style={styles.headerText}>
            <View style={styles.nameRow}>
              <Text style={[styles.name, { color: colors.text }]} numberOfLines={2} accessibilityRole="header">
                {d.player.name}
              </Text>
              {/* A sport of players (golf) follows players, as team sports follow teams. */}
              {sports.supports(league, "tournaments") && <FavoritePlayerStar player={d.player} />}
            </View>
            <View style={styles.subtitleRow}>
              {!team && d.player.flagUrl && <Flag player={d.player} />}
              <Text style={[styles.subtitle, { color: colors.muted }]}>{playerSubtitle(d)}</Text>
            </View>
            {team && (
              <Pressable
                onPress={() => router.push(teamRoute(team))}
                accessibilityRole="button"
                accessibilityLabel={`${team.name}, open team page`}
                style={styles.teamLink}
                hitSlop={6}
              >
                <TeamLogo team={team} size={22} />
                <Text style={[styles.teamName, { color: colors.accent }]} numberOfLines={1}>
                  {team.name}
                </Text>
              </Pressable>
            )}
          </View>
        </View>

        {(d.season.length > 0 || (d.seasonSplits?.length ?? 0) > 0) && (
          <>
            <SectionTitle>{d.seasonLabel ? `${d.seasonLabel} season` : "This season"}</SectionTitle>
            <View style={[styles.card, { backgroundColor: colors.card }]}>
              <Tiles items={d.season} />
              {d.seasonSplits?.map((split, i) => (
                <View
                  key={split.label}
                  style={(d.season.length > 0 || i > 0) && [styles.divided, { borderTopColor: colors.border }]}
                >
                  <Text style={[styles.careerLabel, { color: colors.muted }]}>{split.label}</Text>
                  <Tiles items={split.items} />
                </View>
              ))}
            </View>
          </>
        )}

        {d.recentTournaments && d.recentTournaments.rows.length > 0 && (
          <>
            <SectionTitle>Recent tournaments</SectionTitle>
            <View style={styles.gridGap} />
            <StatGrid
              title="Tournament"
              columns={d.recentTournaments.columns}
              rows={d.recentTournaments.rows.map((t) => ({
                key: t.tournamentId,
                ...tournamentLineLabel(t),
                values: t.values,
                onPress: () => router.push(tournamentRoute({ id: t.tournamentId, league })),
                accessibilityLabel: `${t.name}, open leaderboard`,
              }))}
            />
          </>
        )}

        {d.ranks && d.ranks.length > 0 && (
          <>
            <SectionTitle>Season ranks</SectionTitle>
            <View style={[styles.card, styles.list, { backgroundColor: colors.card }]}>
              {d.ranks.map((r, i) => (
                <View
                  key={r.label}
                  style={[styles.bioRow, i > 0 && { borderTopColor: colors.border, borderTopWidth: DIVIDER }]}
                  accessible
                  accessibilityLabel={`${r.label}: ${r.value}, ranked ${r.rank}`}
                >
                  <Text style={[styles.rankLabel, { color: colors.text }]}>{r.label}</Text>
                  <Text style={[styles.rankValue, tabular, { color: colors.muted }]}>{r.value}</Text>
                  <Text style={[styles.rank, tabular, { color: colors.text }]}>{r.rank}</Text>
                </View>
              ))}
            </View>
          </>
        )}

        {d.lastGames.games.length > 0 && (
          <>
            <SectionTitle>Last games</SectionTitle>
            <View style={styles.gridGap} />
            <StatGrid
              title="Game"
              columns={d.lastGames.columns}
              rows={d.lastGames.games.map((g) => ({
                key: g.gameId,
                label: gameLineLabel(g),
                values: g.values,
                onPress: () => router.push(gameRoute({ id: g.gameId, league })),
                accessibilityLabel: `${gameLineLabel(g)}, open game`,
              }))}
            />
          </>
        )}

        {bio.length > 0 && (
          <>
            <SectionTitle>Bio</SectionTitle>
            <View style={[styles.card, styles.list, { backgroundColor: colors.card }]}>
              {bio.map((row, i) => (
                <View
                  key={row.label}
                  style={[styles.bioRow, i > 0 && { borderTopColor: colors.border, borderTopWidth: DIVIDER }]}
                >
                  <Text style={[styles.bioLabel, { color: colors.muted }]}>{row.label}</Text>
                  <Text style={[styles.bioValue, { color: colors.text }]}>{row.value}</Text>
                </View>
              ))}
            </View>
          </>
        )}

        {(d.career.regularSeason.length > 0 || d.career.playoffs.length > 0) && (
          <>
            <SectionTitle>Career</SectionTitle>
            <View style={[styles.card, { backgroundColor: colors.card }]}>
              {d.career.regularSeason.length > 0 && (
                <>
                  <Text style={[styles.careerLabel, { color: colors.muted }]}>Regular season</Text>
                  <Tiles items={d.career.regularSeason} />
                </>
              )}
              {d.career.playoffs.length > 0 && (
                <View style={d.career.regularSeason.length > 0 && [styles.divided, { borderTopColor: colors.border }]}>
                  <Text style={[styles.careerLabel, { color: colors.muted }]}>Playoffs</Text>
                  <Tiles items={d.career.playoffs} />
                </View>
              )}
            </View>
          </>
        )}

        {d.seasons.rows.length > 0 && (
          <>
            <SectionTitle>By season</SectionTitle>
            {hasPlayoffs && (
              <Segmented
                options={[
                  { value: "regular", label: "Regular season" },
                  { value: "playoffs", label: "Playoffs" },
                ]}
                value={playoffs ? "playoffs" : "regular"}
                onChange={(v) => setPlayoffs(v === "playoffs")}
              />
            )}
            {hasOtherLeagues(d.seasons.rows) && (
              <View style={styles.switchRow}>
                <Text style={[styles.switchLabel, { color: colors.text }]}>Include other leagues</Text>
                <Switch value={allLeagues} onValueChange={setAllLeagues} accessibilityLabel="Include other leagues" />
              </View>
            )}
            {seasons.length === 0 ? (
              <Text style={[styles.none, { color: colors.muted }]}>
                {playoffs ? "No playoff games." : "No seasons to show."}
              </Text>
            ) : (
              <>
                <View style={styles.gridGap} />
                <StatGrid
                  title="Season"
                  columns={d.seasons.columns}
                  rows={seasons.map((s, i) => ({
                    key: `${s.season}-${s.league}-${s.team}-${i}`,
                    ...seasonLineLabel(s),
                    values: s.values,
                  }))}
                />
              </>
            )}
          </>
        )}
        <UpdatedAt meta={detail.meta} />
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: 12, marginTop: 8, marginBottom: 4, borderRadius: 12, padding: 14 },
  header: { flexDirection: "row", alignItems: "center", gap: 16, marginTop: 12 },
  headerText: { flex: 1, gap: 4 },
  name: { flexShrink: 1, fontSize: 22, fontWeight: "800" },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  subtitle: { flexShrink: 1, fontSize: 13 },
  subtitleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  teamLink: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 },
  teamName: { flexShrink: 1, fontSize: 14, fontWeight: "600" },
  sectionTitle: { fontSize: 12, fontWeight: "600", textTransform: "uppercase", marginHorizontal: 16, marginTop: 14 },
  tiles: { flexDirection: "row", flexWrap: "wrap", rowGap: 12 },
  tile: { alignItems: "center", paddingHorizontal: 4 },
  tileValue: { fontSize: 18, fontWeight: "700" },
  tileLabel: { fontSize: 11, fontWeight: "600", marginTop: 2 },
  list: { paddingVertical: 4 },
  // A table's own card has no top margin: this matches the gap the other cards leave under a section title.
  gridGap: { height: 8 },
  bioRow: { flexDirection: "row", paddingVertical: 10, gap: 12 },
  bioLabel: { width: 82, fontSize: 13, fontWeight: "600" },
  bioValue: { flex: 1, fontSize: 14 },
  rankLabel: { flex: 1, fontSize: 14 },
  rankValue: { fontSize: 14 },
  rank: { width: 44, fontSize: 14, fontWeight: "700", textAlign: "right" },
  careerLabel: { fontSize: 12, fontWeight: "600", marginBottom: 8 },
  divided: { borderTopWidth: DIVIDER, marginTop: 12, paddingTop: 12 },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginHorizontal: 16,
    marginVertical: 4,
  },
  switchLabel: { fontSize: 14 },
  none: { fontSize: 14, marginHorizontal: 16, marginVertical: 12 },
});
