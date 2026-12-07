import Ionicons from "@expo/vector-icons/Ionicons";
import { Stack, useLocalSearchParams, useRouter, type ErrorBoundaryProps } from "expo-router";
import { useState } from "react";
import { Pressable, SectionList, StyleSheet, Text, View } from "react-native";
import type { LeaderboardEntry, Tournament } from "../../src/domain";
import { Flag } from "../../src/ui/components/Flag";
import { PullToRefresh } from "../../src/ui/components/PullToRefresh";
import { ScorecardView } from "../../src/ui/components/ScorecardView";
import { RevealButton } from "../../src/ui/components/ShieldUi";
import { ListSkeleton } from "../../src/ui/components/Skeleton";
import { CrashScreen, ErrorView, OfflineBanner, UpdatedAt } from "../../src/ui/components/States";
import { useSportsData } from "../../src/ui/data/sports-data-context";
import { playerRoute } from "../../src/ui/common/routes";
import { usePageLeague } from "../../src/ui/data/use-page-league";
import { usePolled } from "../../src/ui/data/use-polled";
import { favoritePlayerIds } from "../../src/ui/player/favorite-players";
import { useSettings } from "../../src/ui/settings/settings-context";
import { useSpoilers } from "../../src/ui/spoilers/spoiler-context";
import { scoreFont } from "../../src/ui/theme/fonts";
import { DIVIDER, tabular, useColors } from "../../src/ui/theme/theme";
import {
  entrySpoken,
  leaderboardSections,
  positionLabel,
  progressColumnWidth,
  progressLabel,
  toParLabel,
  tournamentInfo,
  isTournamentLive,
  tournamentStatusLabel,
  type LeaderboardSection,
} from "../../src/ui/tournament/tournament";

/** A tournament page that fails to render keeps the header, so Back still returns to Scores. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return <CrashScreen error={error} retry={retry} />;
}

/**
 * A tournament (golf): its facts, then the whole leaderboard, players out of it last. Tap a player for their
 * hole-by-hole card, loaded only then.
 */
export default function TournamentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const sports = useSportsData();
  const colors = useColors();
  const league = usePageLeague();
  const spoilers = useSpoilers();
  const tournament = usePolled(`${league}:tournament:${id}`, (o) => sports.getTournament(league, id, o));
  const [open, setOpen] = useState<string | undefined>(undefined);
  const hasScorecards = sports.supports(league, "scorecard");
  const hasPlayers = sports.supports(league, "player");
  const router = useRouter();
  const { settings } = useSettings();
  const favorite = new Set(favoritePlayerIds(league, settings.favoritePlayers));

  if (tournament.loading) return <ListSkeleton rows={12} />;
  if (!tournament.data) {
    return (
      <ErrorView
        title="Couldn't load this tournament"
        error={tournament.error ?? new Error("Unknown error")}
        onRetry={tournament.refresh}
      />
    );
  }
  const t = tournament.data;
  const hidden = spoilers.isTournamentHidden(t);
  const sections: LeaderboardSection[] = hidden ? [] : leaderboardSections(t);
  // Before the start, the progress column holds tee times, so it is called that.
  const progressHeading = t.status === "scheduled" ? "Tee time" : "Thru";
  // Wide enough for a tee time only while one is shown: once all have teed off, "17" and "F" sit by the scores.
  const progress = [styles.progress, { width: t.status === "scheduled" ? 70 : progressColumnWidth(t.leaderboard) }];

  const row = (e: LeaderboardEntry) => {
    const expanded = open === e.player.id;
    // A player not started has no card to show yet, but still a link to their page.
    const hasCard = hasScorecards && e.toPar !== undefined;
    const opens = hasCard || hasPlayers;
    return (
      <View style={[styles.rowWrap, { borderBottomColor: colors.border }]}>
        <Pressable
          onPress={opens ? () => setOpen(expanded ? undefined : e.player.id) : undefined}
          disabled={!opens}
          style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
          accessibilityRole={opens ? "button" : undefined}
          accessibilityState={opens ? { expanded } : undefined}
          accessibilityLabel={entrySpoken(e)}
          accessibilityHint={
            opens
              ? `${expanded ? "Hides" : "Shows"} ${hasCard ? "the scorecard" : "a link to the player's page"}`
              : undefined
          }
        >
          <Text style={[styles.position, tabular, { color: colors.muted }]}>{positionLabel(e)}</Text>
          <Flag player={e.player} />
          <Text
            numberOfLines={1}
            style={[styles.name, favorite.has(e.player.id) && styles.favorite, { color: colors.text }]}
          >
            {e.player.name}
          </Text>
          {favorite.has(e.player.id) && (
            <Ionicons name="star" size={12} color={colors.accent} accessibilityLabel="Favourite" />
          )}
          <Text style={[styles.toPar, scoreFont, { color: (e.toPar ?? 0) < 0 ? colors.live : colors.text }]}>
            {e.toPar === undefined ? "" : toParLabel(e.toPar)}
          </Text>
          <Text style={[styles.today, tabular, { color: colors.muted }]}>{e.today ?? ""}</Text>
          <Text style={[progress, tabular, { color: colors.muted }]}>{progressLabel(e)}</Text>
        </Pressable>
        {expanded && (
          <View style={styles.scorecard}>
            <View style={styles.expandedTop}>
              <Earnings entry={e} />
              {hasPlayers && (
                <Pressable
                  onPress={() => router.push(playerRoute(e.player))}
                  accessibilityRole="link"
                  accessibilityLabel={`${e.player.name}, open player page`}
                  hitSlop={8}
                  style={styles.playerLink}
                >
                  <Text style={[styles.info, styles.linkText, { color: colors.accent }]}>Player page ›</Text>
                </Pressable>
              )}
            </View>
            {hasCard && <ScorecardView league={league} tournamentId={t.id} entry={e} />}
          </View>
        )}
      </View>
    );
  };

  return (
    <>
      <Stack.Screen options={{ title: t.name }} />
      <OfflineBanner meta={tournament.meta} />
      <SectionList<LeaderboardEntry, LeaderboardSection>
        sections={sections}
        keyExtractor={(e) => e.player.id}
        renderItem={({ item }) => row(item)}
        renderSectionHeader={({ section }) =>
          section.title ? (
            <Text style={[styles.sectionTitle, { color: colors.muted }]} accessibilityRole="header">
              {section.title.toUpperCase()}
            </Text>
          ) : null
        }
        stickySectionHeadersEnabled={false}
        extraData={open}
        ListHeaderComponent={
          <>
            <Header tournament={t} />
            {hidden ? (
              <View style={[styles.card, styles.hidden, { backgroundColor: colors.card }]}>
                <Text style={[styles.info, { color: colors.muted }]}>Leaderboard hidden by the spoiler shield.</Text>
                <RevealButton label="Show leaderboard" onPress={() => spoilers.revealTournament(t.id)} />
              </View>
            ) : (
              <View style={[styles.row, styles.headings, { borderBottomColor: colors.border }]} accessible={false}>
                <Text style={[styles.position, styles.heading, { color: colors.muted }]}>POS</Text>
                {/* Where the flags are. */}
                <View style={styles.flagSpace} />
                <Text style={[styles.name, styles.heading, { color: colors.muted }]}>PLAYER</Text>
                <Text style={[styles.toPar, styles.heading, { color: colors.muted }]}>TOT</Text>
                <Text style={[styles.today, styles.heading, { color: colors.muted }]}>RND</Text>
                <Text style={[progress, styles.heading, { color: colors.muted }]}>{progressHeading.toUpperCase()}</Text>
              </View>
            )}
          </>
        }
        ListEmptyComponent={
          hidden ? undefined : <Text style={[styles.info, styles.empty, { color: colors.muted }]}>No field yet.</Text>
        }
        ListFooterComponent={<UpdatedAt meta={tournament.meta} />}
        refreshControl={<PullToRefresh refreshing={tournament.refreshing} onRefresh={tournament.refresh} />}
        contentContainerStyle={styles.list}
      />
    </>
  );
}

function Header({ tournament: t }: { tournament: Tournament }) {
  const colors = useColors();
  const live = isTournamentLive(t);
  return (
    <View style={[styles.card, { backgroundColor: colors.card }]}>
      <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
        {t.name}
      </Text>
      <Text style={[styles.status, { color: live ? colors.live : colors.muted }]}>
        {live ? "● " : ""}
        {tournamentStatusLabel(t)}
      </Text>
      <View style={[styles.facts, { borderTopColor: colors.border }]}>
        {tournamentInfo(t).map((row) => (
          <View key={row.label} style={styles.fact} accessible accessibilityLabel={`${row.label}: ${row.value}`}>
            <Text style={[styles.factLabel, { color: colors.muted }]}>{row.label}</Text>
            <Text style={[styles.factValue, { color: colors.text }]}>{row.value}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** The player's prize money above their card, once final (each round's strokes are on the card's round switch). */
function Earnings({ entry }: { entry: LeaderboardEntry }) {
  const colors = useColors();
  if (!entry.earnings) return null;
  return <Text style={[styles.info, tabular, { color: colors.muted }]}>Earnings: {entry.earnings}</Text>;
}

const styles = StyleSheet.create({
  list: { paddingBottom: 12 },
  card: { marginHorizontal: 12, marginTop: 12, marginBottom: 8, borderRadius: 12, padding: 14, gap: 4 },
  title: { fontSize: 22, fontWeight: "800" },
  status: { fontSize: 14, fontWeight: "600" },
  facts: { borderTopWidth: DIVIDER, marginTop: 8, paddingTop: 8, gap: 6 },
  fact: { flexDirection: "row", gap: 12 },
  factLabel: { width: 96, fontSize: 13, fontWeight: "600" },
  factValue: { flex: 1, fontSize: 14 },
  hidden: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  info: { fontSize: 13 },
  empty: { marginHorizontal: 16, marginVertical: 12 },
  sectionTitle: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.5,
    marginHorizontal: 16,
    marginTop: 16,
    marginBottom: 4,
  },
  headings: { borderBottomWidth: DIVIDER, marginHorizontal: 16, paddingVertical: 6 },
  heading: { fontSize: 11, fontWeight: "700", letterSpacing: 0.5 },
  rowWrap: { borderBottomWidth: DIVIDER, marginHorizontal: 16 },
  row: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 10 },
  position: { width: 32, fontSize: 13, fontWeight: "600" },
  name: { flex: 1, fontSize: 15 },
  favorite: { fontWeight: "700" },
  toPar: { width: 40, fontSize: 17, textAlign: "right" },
  today: { width: 34, fontSize: 13, textAlign: "right" },
  progress: { width: 70, fontSize: 13, textAlign: "right" },
  scorecard: { paddingBottom: 8, gap: 6 },
  flagSpace: { width: 24 },
  expandedTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 20 },
  playerLink: { marginLeft: "auto" },
  linkText: { fontWeight: "600" },
});
