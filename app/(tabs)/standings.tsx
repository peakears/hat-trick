import { useRouter } from "expo-router";
import { useRef } from "react";
import { Animated, Pressable, SectionList, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { PullToRefresh } from "../../src/ui/components/PullToRefresh";
import type { StandingRow } from "../../src/domain";
import { Segmented } from "../../src/ui/components/Segmented";
import { Empty, ErrorView, OfflineBanner, UpdatedAt } from "../../src/ui/components/States";
import { ListSkeleton } from "../../src/ui/components/Skeleton";
import { TeamLogo } from "../../src/ui/components/TeamLogo";
import { PointsStandings } from "../../src/ui/components/PointsStandings";
import { favoritesFor, isFavorite } from "../../src/ui/team/favorites";
import { playerRoute, teamRoute } from "../../src/ui/common/routes";
import { useSettings } from "../../src/ui/settings/settings-context";
import { useSportsData } from "../../src/ui/data/sports-data-context";
import { useLeague } from "../../src/ui/data/use-league";
import {
  availableStandingsViews,
  effectiveStandingsView,
  STANDINGS_VIEW_LABELS,
  standingsSections,
} from "../../src/ui/standings/standings";
import { COLUMN_GAP, ROW_END_PADDING, standingsColumns, standingsLayout } from "../../src/ui/standings/columns";
import { tabular, useColors, DIVIDER } from "../../src/ui/theme/theme";
import { usePolled } from "../../src/ui/data/use-polled";

/** A league whose source has no standings (golf's LPGA and DP World tours) gets a note in place of the tab. */
export default function StandingsScreen() {
  const sports = useSportsData();
  const league = useLeague();
  if (!sports.supports(league, "standings")) {
    return <Empty message={`Standings aren't available for the ${sports.leagueName(league)}.`} />;
  }
  return <StandingsTab />;
}

function StandingsTab() {
  const sports = useSportsData();
  const league = useLeague();
  const colors = useColors();
  const router = useRouter();
  const { settings, update } = useSettings();
  const standings = usePolled(`${league}:standings`, (o) => sports.getStandings(league, o));
  const favorites = favoritesFor(league, settings.favoriteTeams);
  // Only leagues with a team page open one.
  const opensTeam = sports.supports(league, "team");
  const { width: screenWidth } = useWindowDimensions();
  // How far the table is scrolled sideways: the pinned cells move by as much the other way, so they stay put.
  const scrollX = useRef(new Animated.Value(0)).current;
  const pinned = { transform: [{ translateX: scrollX }] };

  if (standings.loading) return <ListSkeleton />;
  if (!standings.data && standings.error) {
    return <ErrorView title="Couldn't load standings" error={standings.error} onRetry={standings.refresh} />;
  }

  // A sport without teams (golf): the points list of players in place of the table of teams.
  if (standings.data?.points) {
    return (
      <View style={styles.screen}>
        <OfflineBanner meta={standings.meta} />
        <PointsStandings
          list={standings.data.points}
          meta={standings.meta}
          refreshing={standings.refreshing}
          onRefresh={standings.refresh}
          onOpenPlayer={sports.supports(league, "player") ? (p) => router.push(playerRoute(p)) : undefined}
        />
      </View>
    );
  }

  const columns = standingsColumns(standings.data);
  const { teamWidth, contentWidth, scrolls } = standingsLayout(columns, screenWidth);
  const views = availableStandingsViews(standings.data);
  const view = effectiveStandingsView(standings.data, settings.standingsView);
  const sections = standingsSections(standings.data, view);

  return (
    <View style={styles.screen}>
      {views.length > 1 && (
        <Segmented
          options={views.map((v) => ({ value: v, label: STANDINGS_VIEW_LABELS[v] }))}
          value={view}
          onChange={(standingsView) => update({ standingsView })}
        />
      )}
      <OfflineBanner meta={standings.meta} />
      {/* The columns scroll sideways when they do not fit; the team, group, conference and band names stay pinned. */}
      <Animated.ScrollView
        horizontal
        scrollEnabled={scrolls}
        showsHorizontalScrollIndicator={false}
        bounces={false}
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], { useNativeDriver: true })}
      >
        <SectionList
          style={{ width: contentWidth }}
          sections={sections}
          keyExtractor={(item) => item.row.team.id}
          stickySectionHeadersEnabled
          refreshControl={<PullToRefresh refreshing={standings.refreshing} onRefresh={standings.refresh} />}
          renderSectionHeader={({ section }) => (
            <View style={{ backgroundColor: colors.background }}>
              {section.conference && (
                // As wide as the screen, not the team cell, so "American Football Conference" stays on one line.
                <Animated.Text
                  accessibilityRole="header"
                  numberOfLines={1}
                  style={[styles.conference, { color: colors.accent, width: screenWidth }, pinned]}
                >
                  {section.conference}
                </Animated.Text>
              )}
              <View style={[styles.row, styles.headerRow, section.conference && styles.underConference]}>
                <Animated.View
                  style={[
                    styles.pinned,
                    styles.groupCell,
                    { width: teamWidth, backgroundColor: colors.background },
                    pinned,
                  ]}
                >
                  <Text accessibilityRole="header" style={[styles.groupName, { color: colors.text }]}>
                    {section.title}
                  </Text>
                </Animated.View>
                {columns.map((c) => (
                  <Text key={c.label} style={[styles.num, styles.headerText, { width: c.width, color: colors.muted }]}>
                    {c.label}
                  </Text>
                ))}
              </View>
            </View>
          )}
          renderItem={({ item: { row: item, rank, band, bandStart }, index, section }) => {
            // Wild card view: a heavier line under the last team in a playoff spot.
            const lastIn = section.playoffLine === index + 1 && index + 1 < section.data.length;
            // Conference view with the league's bands (NBA: playoffs, play-in, out): the band's name, said with the seed.
            const bandLabel = band !== undefined ? standings.data?.conferenceBands?.[band]?.label : undefined;
            return (
              <View>
                {bandStart && (
                  <View
                    style={[styles.band, { backgroundColor: colors.surfaceSunken, borderTopColor: colors.cardBorder }]}
                  >
                    <Animated.Text
                      numberOfLines={1}
                      style={[styles.bandText, { color: colors.muted, width: screenWidth }, pinned]}
                      importantForAccessibility="no"
                    >
                      {bandStart.toUpperCase()}
                    </Animated.Text>
                  </View>
                )}
                <Pressable
                  onPress={opensTeam ? () => router.push(teamRoute(item.team)) : undefined}
                  disabled={!opensTeam}
                  accessibilityRole={opensTeam ? "button" : undefined}
                  accessibilityLabel={`${item.team.name}${bandLabel ? `, seed ${rank}, ${bandLabel}` : ""}${lastIn ? ", last wild card spot" : ""}${opensTeam ? ", open team page" : ""}`}
                  style={[
                    styles.row,
                    { backgroundColor: colors.card, borderBottomColor: lastIn ? colors.muted : colors.border },
                    lastIn && styles.playoffLine,
                  ]}
                >
                  <Animated.View
                    style={[
                      styles.pinned,
                      styles.teamCell,
                      {
                        width: teamWidth,
                        backgroundColor: colors.card,
                        // A favourite team gets an accent bar on the left edge.
                        borderLeftColor: isFavorite(favorites, item.team.id) ? colors.accent : "transparent",
                      },
                      pinned,
                    ]}
                  >
                    {/* The best band's seeds in the accent colour, the rest muted. */}
                    <Text
                      style={[
                        styles.rank,
                        tabular,
                        { color: band === 0 ? colors.accent : colors.muted },
                        band === 0 && styles.bold,
                      ]}
                    >
                      {rank}
                    </Text>
                    <TeamLogo team={item.team} size={24} />
                    {/* Two lines, so long names ("Golden Knights") wrap on narrow screens instead of being cut off. */}
                    <Text numberOfLines={2} style={[styles.team, { color: colors.text }]}>
                      {/* The nickname ("Raiders"), so names fit beside the columns; the team page has the full name. */}
                      {item.team.shortName ?? item.team.name}
                    </Text>
                  </Animated.View>
                  {columns.map((c) => {
                    const tone = c.tone?.(item);
                    return (
                      <Text
                        key={c.label}
                        style={[
                          styles.num,
                          tabular,
                          {
                            width: c.width,
                            color: tone === "good" ? colors.win : tone === "bad" ? colors.live : colors.text,
                          },
                          c.bold && styles.bold,
                        ]}
                      >
                        {c.value(item) ?? "-"}
                      </Text>
                    );
                  })}
                </Pressable>
              </View>
            );
          }}
          ListFooterComponent={
            <Animated.View style={[{ width: screenWidth }, pinned]}>
              <UpdatedAt meta={standings.meta} />
            </Animated.View>
          }
        />
      </Animated.ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingRight: ROW_END_PADDING,
    gap: COLUMN_GAP,
    borderBottomWidth: DIVIDER,
    borderBottomColor: "transparent",
  },
  // Drawn over the columns that scroll under it.
  pinned: { zIndex: 1, flexDirection: "row", alignItems: "center", alignSelf: "stretch", gap: 4, paddingLeft: 12 },
  teamCell: { borderLeftWidth: 3, paddingVertical: 9 },
  groupCell: { paddingRight: 4 },
  playoffLine: { borderBottomWidth: 2 },
  band: { paddingVertical: 4, borderTopWidth: 1 },
  bandText: { fontSize: 11, fontWeight: "700", letterSpacing: 0.6, paddingHorizontal: 12 },
  headerRow: { paddingTop: 16, paddingBottom: 9 },
  conference: {
    paddingHorizontal: 12,
    paddingTop: 20,
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  underConference: { paddingTop: 6 },
  groupName: { flex: 1, fontSize: 15, fontWeight: "700" },
  headerText: { fontSize: 11, fontWeight: "700" },
  rank: { width: 20, textAlign: "right", fontSize: 13 },
  team: { flex: 1, fontSize: 15, paddingLeft: 4 },
  num: { textAlign: "right", fontSize: 14 },
  bold: { fontWeight: "700" },
});
