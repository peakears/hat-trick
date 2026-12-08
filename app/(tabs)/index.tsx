import { useState } from "react";
import { SectionList, StyleSheet, Text, View } from "react-native";
import { PullToRefresh } from "../../src/ui/components/PullToRefresh";
import { WeekStrip } from "../../src/ui/components/WeekStrip";
import { GameCard } from "../../src/ui/components/GameCard";
import { TournamentCard } from "../../src/ui/components/TournamentCard";
import { LeagueBar } from "../../src/ui/components/LeagueBar";
import { Empty, ErrorView, OfflineBanner, UpdatedAt } from "../../src/ui/components/States";
import { ScoresSkeleton } from "../../src/ui/components/Skeleton";
import { ShieldBanner } from "../../src/ui/components/ShieldBanner";
import { UpdateBanner } from "../../src/ui/components/UpdateBanner";
import { addDays, groupGamesForScores } from "../../src/ui/common/format";
import { useSettings } from "../../src/ui/settings/settings-context";
import { useSportsData } from "../../src/ui/data/sports-data-context";
import { useLeague, useShownLeagues } from "../../src/ui/data/use-league";
import { favoritesFor } from "../../src/ui/team/favorites";
import { useColors, useScheme, DIVIDER } from "../../src/ui/theme/theme";
import type { Game, LeagueId, Tournament } from "../../src/domain";
import { showLeagueRow, dayCount } from "../../src/ui/leagues/league-row";
import { allLeaguesSections } from "../../src/ui/scores/all-leagues";
import { useLeagueDays, type LeagueDayPolled } from "../../src/ui/scores/use-league-days";
import { leagueTint } from "../../src/ui/theme/palette";

import { useDebounced } from "../../src/ui/common/use-debounced";
import { eventWeekStart, withSpecialEvents } from "../../src/ui/scores/special-events";
import { useDaySwipe } from "../../src/ui/scores/use-swipe";
import { useHaptic } from "../../src/ui/haptics/use-haptic";
import { useScoresToday } from "../../src/ui/scores/use-today";

/** How long the date must stay put before its scores are loaded. */
const DAY_SETTLE_MS = 250;

export default function ScoresScreen() {
  const sports = useSportsData();
  const league = useLeague();
  const colors = useColors();
  const scheme = useScheme();
  const { settings, update } = useSettings();
  const today = useScoresToday();
  // null means "follow today", so the list moves on to the new day instead of staying on yesterday.
  const [picked, setPicked] = useState<string | null>(null);
  const date = picked ?? today;
  const go = (d: string) => setPicked(d === today ? null : d);
  // Swiping or tapping through days quickly only loads the day you stop on, not every one passed.
  const settledDate = useDebounced(date, DAY_SETTLE_MS);
  const switching = settledDate !== date;
  const leagues = useShownLeagues();
  // Every shown league's day: the All view lists them, and the league row counts each one's games. Special event tags come
  // from a separate week lookup (the scores do not carry them); best effort, so if it fails the cards have no tag.
  const days = useLeagueDays(leagues, settledDate, eventWeekStart(settledDate));
  const allView = showLeagueRow(leagues) && settings.scoresAllLeagues;
  // The single-league view's day, and what the banners and the footer describe in the All view (the first league
  // that loaded, or an offline one).
  const day = days.find((d) => d.league === league) ?? days[0];
  const shownDays = allView ? days : [day];
  // What decides whether a league's day loaded: its games, or its tournaments for a league of them (golf).
  const main = (d: LeagueDayPolled) => (d.hasTournaments ? d.tournaments : d.scores);
  const haptic = useHaptic();
  // One light tap per swipe that changes the day (none while dragging, none for the week strip's taps).
  const swipe = useDaySwipe((step) => {
    haptic("day");
    go(addDays(date, step));
  });

  // Rebuilt on each render: `days` is new each time, and the lists are a day's games, so this is cheap.
  const sections: ListSection[] | undefined = (() => {
    const withEvents = (d: LeagueDayPolled) => d.scores.data && withSpecialEvents(d.scores.data, d.events.data);
    if (allView) {
      if (days.every((d) => main(d).loading)) return undefined;
      return allLeaguesSections(
        days.map((d) => ({
          league: d.league,
          games: withEvents(d),
          failed: main(d).error !== undefined,
          hasTournaments: d.hasTournaments,
          tournaments: d.hasTournaments ? d.tournaments.data : undefined,
        })),
        settings.favoriteTeams,
      ).map((s) => ({ ...s, mixed: s.key === "favorites" }));
    }
    // Favourite teams' games first, then live games on top and finished ones below, each group under its own
    // header; regrouped on each poll as games start and end.
    const games = withEvents(day);
    return games && groupGamesForScores(games, favoritesFor(day.league, settings.favoriteTeams));
  })();
  const games = sections?.flatMap((s) => s.data);
  // The single league's tournaments, drawn above its (empty) list of games.
  const tournaments: Tournament[] = !allView && day.hasTournaments ? (day.tournaments.data ?? []) : [];
  const loading = switching || (allView ? sections === undefined : main(day).loading);
  const failedAll = shownDays.every((d) => !main(d).data && main(d).error);
  const offline = shownDays.find((d) => main(d).meta?.error);
  const footer = shownDays.find((d) => main(d).meta);
  const refresh = () =>
    shownDays.forEach((d) => {
      d.scores.refresh();
      if (d.hasTournaments) d.tournaments.refresh();
    });
  // Each league's probable starters, for its cards (best effort: if they fail, the cards just leave them out).
  const probables = Object.fromEntries(days.map((d) => [d.league, d.probables.data]));
  const counts = Object.fromEntries(
    days.map((d) => [d.league, dayCount(d.scores.data, d.hasTournaments ? d.tournaments.data : undefined)]),
  );

  return (
    <View style={styles.screen} {...swipe.panHandlers}>
      <LeagueBar counts={counts} all={{ selected: allView, onPress: () => update({ scoresAllLeagues: true }) }} />
      <WeekStrip date={date} today={today} onPick={go} onToday={() => setPicked(null)} />
      <UpdateBanner />
      <ShieldBanner games={games} />
      <OfflineBanner meta={offline && main(offline).meta} />

      {loading ? (
        <ScoresSkeleton />
      ) : failedAll ? (
        <ErrorView
          title="Couldn't load scores"
          error={shownDays.map((d) => main(d).error).find((e) => e) ?? new Error("Unknown error")}
          onRetry={refresh}
        />
      ) : (
        <SectionList<Game, ListSection>
          sections={sections ?? []}
          keyExtractor={(g) => `${g.league}:${g.id}`}
          renderItem={({ item, section }) => (
            <GameCard game={item} showLeague={section.mixed === true} probables={probables[item.league]} />
          )}
          renderSectionHeader={({ section }) =>
            section.league ? (
              <View style={styles.leagueHeader} accessible accessibilityRole="header">
                <Text style={[styles.leagueTitle, { color: leagueTint(section.league, scheme) }]}>{section.title}</Text>
                {section.summary && (
                  <Text style={[styles.leagueTitle, { color: colors.muted }]}>{section.summary.toUpperCase()}</Text>
                )}
              </View>
            ) : (
              <Text
                style={[styles.sectionTitle, { color: section.key === "live" ? colors.live : colors.muted }]}
                accessibilityRole="header"
              >
                {section.title.toUpperCase()}
              </Text>
            )
          }
          renderSectionFooter={({ section }) => (
            <>
              {section.tournaments?.map((t) => (
                <TournamentCard key={`${t.league}:${t.id}`} tournament={t} />
              ))}
              {section.note ? <Text style={[styles.note, { color: colors.muted }]}>{section.note}</Text> : null}
            </>
          )}
          stickySectionHeadersEnabled={false}
          contentContainerStyle={styles.list}
          refreshControl={
            <PullToRefresh
              refreshing={shownDays.some((d) => d.scores.refreshing || d.tournaments.refreshing)}
              onRefresh={refresh}
            />
          }
          ListHeaderComponent={
            tournaments.length > 0 ? (
              <>
                {tournaments.map((t) => (
                  <TournamentCard key={t.id} tournament={t} />
                ))}
              </>
            ) : undefined
          }
          ListEmptyComponent={
            tournaments.length > 0 ? undefined : (
              <Empty message={day.hasTournaments && !allView ? "No tournament this week." : "No games on this date."} />
            )
          }
          ListFooterComponent={<UpdatedAt meta={footer && main(footer).meta} />}
        />
      )}
    </View>
  );
}

/** A section of either view: the single league's status groups, or the All view's leagues. */
type ListSection = {
  key: string;
  title: string;
  data: Game[];
  league?: LeagueId;
  /** A league of tournaments' cards (All view), under its heading. */
  tournaments?: Tournament[];
  summary?: string;
  note?: string;
  /** Games from more than one league: each card names its league. */
  mixed?: boolean;
};

const styles = StyleSheet.create({
  screen: { flex: 1 },
  list: { paddingVertical: 3 },
  leagueHeader: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 8,
    marginHorizontal: 16,
    marginTop: 16,
    marginBottom: 2,
  },
  leagueTitle: { fontSize: 12, fontWeight: "700", letterSpacing: 0.5 },
  note: { fontSize: 14, marginHorizontal: 16, marginVertical: 8 },
  sectionTitle: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.5,
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 2,
  },
});
