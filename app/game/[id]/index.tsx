import Ionicons from "@expo/vector-icons/Ionicons";
import { Stack, useLocalSearchParams, useRouter, type ErrorBoundaryProps } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { PullToRefresh } from "../../../src/ui/components/PullToRefresh";
import type { Game, GameSide } from "../../../src/domain";
import { RevealButton } from "../../../src/ui/components/ShieldUi";
import { SpecialEventTag } from "../../../src/ui/components/SpecialEventTag";
import { CrashScreen, Empty, ErrorView, OfflineBanner, UpdatedAt } from "../../../src/ui/components/States";
import { PageSkeleton } from "../../../src/ui/components/Skeleton";
import { TeamLogo } from "../../../src/ui/components/TeamLogo";
import { FlashScore } from "../../../src/ui/components/FlashScore";
import { GoalSummary } from "../../../src/ui/components/GoalSummary";
import { ScoringPlays } from "../../../src/ui/components/ScoringPlays";
import { ShootoutCard } from "../../../src/ui/components/ShootoutCard";
import { PlayByPlayCard } from "../../../src/ui/components/PlayByPlayCard";
import { PenaltySummary } from "../../../src/ui/components/PenaltySummary";
import { GameInfoLines } from "../../../src/ui/components/GameInfoLines";
import { PeriodTable } from "../../../src/ui/components/PeriodTable";
import { PeriodTallies } from "../../../src/ui/components/PeriodTallies";
import { GameTeamStats } from "../../../src/ui/components/TeamStatsCard";
import { TopPerformers } from "../../../src/ui/components/TopPerformers";
import { GameVideos } from "../../../src/ui/components/GameVideos";
import { ThreeStars } from "../../../src/ui/components/ThreeStars";
import { ProbablesCard } from "../../../src/ui/components/ProbablesCard";
import { localDate, teamRecord } from "../../../src/ui/common/format";
import { eventWeekStart, withSpecialEvents } from "../../../src/ui/scores/special-events";
import { useSpoilers } from "../../../src/ui/spoilers/spoiler-context";
import { useSportsData } from "../../../src/ui/data/sports-data-context";
import { usePageLeague } from "../../../src/ui/data/use-page-league";
import { boxScoreRoute, teamRoute } from "../../../src/ui/common/routes";
import { DIVIDER, tabular, useColors } from "../../../src/ui/theme/theme";
import { situationText } from "../../../src/ui/scores/game-card";
import { SituationLine } from "../../../src/ui/components/SituationLine";
import { scoreFont } from "../../../src/ui/theme/fonts";
import { usePolled } from "../../../src/ui/data/use-polled";
import { useSettings } from "../../../src/ui/settings/settings-context";
import { favoritesFor, isFavorite } from "../../../src/ui/team/favorites";

/** A game page that fails to render keeps the header, so Back still returns to the scores. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return <CrashScreen error={error} retry={retry} />;
}

export default function GameScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const sports = useSportsData();
  const colors = useColors();
  const { settings } = useSettings();
  const spoilers = useSpoilers();
  const router = useRouter();
  const league = usePageLeague();
  const detail = usePolled(`${league}:game:${id}`, (o) => sports.getGameDetail(league, id, o));
  // Season records come from the standings (shared with the Standings tab's cache). Optional:
  // if standings fail to load, the records are just left out.
  const standings = usePolled(`${league}:standings`, (o) => sports.getStandings(league, o));
  // Only leagues with a team page link to one.
  const opensTeam = sports.supports(league, "team");

  if (detail.loading) return <PageSkeleton />;
  if (!detail.data) {
    return (
      <ErrorView
        title="Couldn't load this game"
        error={detail.error ?? new Error("Unknown error")}
        onRetry={detail.refresh}
      />
    );
  }

  const { game, goals, scoringPlays, threeStars, penalties, shootout, videos, teamStats, performers, attendance } =
    detail.data;
  const live = game.status === "live";
  // While hidden: no score, shots, goals, shootout, three stars, penalties, box score, and no records (the standings
  // already count a finished game).
  const hidden = spoilers.isHidden(game);

  const team = (s: GameSide) => {
    const record = hidden && game.status === "final" ? undefined : teamRecord(standings.data, s.team);
    // A favourite team: its name in the accent colour with a star, as on the Scores card.
    const favorite = isFavorite(favoritesFor(game.league, settings.favoriteTeams), s.team.id);
    return (
      <View style={styles.team}>
        <Pressable
          onPress={opensTeam ? () => router.push(teamRoute(s.team)) : undefined}
          disabled={!opensTeam}
          accessibilityRole={opensTeam ? "button" : undefined}
          accessibilityLabel={`${s.team.name}${favorite ? ", favourite" : ""}${opensTeam ? ", open team page" : ""}`}
          style={styles.teamLink}
        >
          <TeamLogo team={s.team} size={56} />
          <View style={styles.nameRow}>
            {favorite && <Ionicons name="star" size={12} color={colors.accent} />}
            <Text
              style={[
                styles.teamName,
                { color: favorite ? colors.accent : colors.text },
                favorite && styles.favoriteName,
              ]}
              numberOfLines={1}
            >
              {/* "Commanders", not "Washington Commanders", which is cut off; the team page keeps the full name. */}
              {s.team.shortName ?? s.team.name}
            </Text>
          </View>
        </Pressable>
        {record && (
          <Text
            style={[styles.record, tabular, { color: colors.muted }]}
            accessibilityLabel={`Season record ${record}`}
          >
            {record}
          </Text>
        )}
        {s.shotsOnGoal !== undefined && !hidden && (
          // A pill, so shots read as a live game stat rather than another line of team info.
          <View
            style={[styles.sogPill, { backgroundColor: colors.background, borderColor: colors.border }]}
            accessibilityLabel={`${s.shotsOnGoal} shots on goal`}
          >
            <Text style={[styles.sogValue, tabular, { color: colors.text }]}>{s.shotsOnGoal}</Text>
            <Text style={[styles.sogLabel, { color: colors.muted }]}>SOG</Text>
          </View>
        )}
      </View>
    );
  };

  return (
    <>
      <Stack.Screen options={{ title: `${game.away.team.abbrev} @ ${game.home.team.abbrev}` }} />
      <OfflineBanner meta={detail.meta} />
      <ScrollView refreshControl={<PullToRefresh refreshing={detail.refreshing} onRefresh={detail.refresh} />}>
        <View style={[styles.summaryCard, { backgroundColor: colors.card }]}>
          <View style={styles.summary}>
            {team(game.away)}
            <View style={styles.middle}>
              {hidden ? (
                <Text style={[styles.hiddenScore, { color: colors.muted }]}>Score hidden</Text>
              ) : (
                <View style={styles.scoreRow}>
                  <FlashScore
                    value={game.away.score}
                    live={live}
                    style={[styles.score, scoreFont, { color: colors.text }]}
                  >
                    {game.away.score ?? "-"}
                  </FlashScore>
                  <Text style={[styles.score, scoreFont, { color: colors.muted }]}>–</Text>
                  <FlashScore
                    value={game.home.score}
                    live={live}
                    style={[styles.score, scoreFont, { color: colors.text }]}
                  >
                    {game.home.score ?? "-"}
                  </FlashScore>
                </View>
              )}
              <Text style={[styles.status, tabular, { color: live ? colors.live : colors.muted }]}>
                {spoilers.statusLabel(game)}
              </Text>
              {hidden && <RevealButton label="Show score" onPress={() => spoilers.reveal(game.id)} />}
            </View>
            {team(game.home)}
          </View>
          {/* Football's down and distance while live (shielded: who has the ball, near whose goal). */}
          {!hidden && live && game.situation && (
            <View
              style={[styles.situation, { borderTopColor: colors.border }]}
              accessible
              accessibilityLabel={situationText(game.situation, game).spoken}
            >
              <SituationLine situation={situationText(game.situation, game)} style={styles.situationText} />
            </View>
          )}
          {/* Arena and TV channels, one compact line each, instead of a line and a card of their own. */}
          <GameInfoLines game={game} attendance={attendance} />
        </View>

        <GameEvent game={game} />

        {/* Who is expected in net, before puck drop only (a league with probable starters). */}
        {game.status === "scheduled" && sports.supports(league, "probables") && <ProbablesCard game={game} />}

        {/* Each period's score, the top performers and the team stats all give the score away: shielded. */}
        {!hidden && <PeriodTable game={game} />}
        {!hidden && performers && <TopPerformers performers={performers} />}
        {!hidden && teamStats && <GameTeamStats game={game} stats={teamStats} />}

        {/* Not shielded: the rows name no score or player, and opening a video is the user's choice. */}
        <GameVideos videos={videos} />

        {!hidden && threeStars && <ThreeStars stars={threeStars} />}

        {/* Plays give the score away, so the shield hides the card. Only for a league with a play-by-play. */}
        {!hidden && (live || game.status === "final") && sports.supports(league, "plays") && (
          <PlayByPlayCard game={game} />
        )}

        {!hidden && goals && <GoalSummary goals={goals} teams={[game.away.team, game.home.team]} />}
        {!hidden && shootout && <ShootoutCard shootout={shootout} game={game} />}
        {/* Shots by period, worked out from the play-by-play (same cache entry as the card above). */}
        {!hidden && (live || game.status === "final") && sports.supports(league, "plays") && (
          <PeriodTallies game={game} />
        )}
        {!hidden && scoringPlays && <ScoringPlays plays={scoringPlays} game={game} />}

        {!hidden && penalties && (
          <PenaltySummary
            penalties={penalties}
            goals={goals}
            teamIds={[game.away.team.id, game.home.team.id]}
            teams={[game.away.team, game.home.team]}
          />
        )}

        {game.status === "scheduled" ? (
          <Empty message="Box score starts when the game does." />
        ) : (
          <Pressable
            onPress={() => router.push(boxScoreRoute(game))}
            accessibilityRole="button"
            accessibilityLabel="Open box score"
            style={[styles.boxScoreRow, { backgroundColor: colors.card }]}
          >
            <Text style={[styles.boxScoreLabel, { color: colors.text }]}>Box score</Text>
            <Text style={[styles.boxScoreHint, { color: colors.muted }]}>Player stats ›</Text>
          </Pressable>
        )}
        <UpdatedAt meta={detail.meta} />
      </ScrollView>
    </>
  );
}

/**
 * The game's special event. A final game's landing names it; otherwise it comes from the week lookup the Scores tab
 * shares (cached for hours), so a live game's 20-second polls never ask for it again.
 */
function GameEvent({ game }: { game: Game }) {
  const sports = useSportsData();
  // The league's calendar day is the game's local date for nearly every viewer; the week lookup covers Monday to Sunday.
  const weekStart = eventWeekStart(localDate(new Date(game.startTime)));
  // Leagues without special events answer empty with no request.
  const events = usePolled(`${game.league}:events:${weekStart}`, (o) =>
    sports.getSpecialEvents(game.league, weekStart, o),
  );
  const [withEvent] = withSpecialEvents([game], events.data);
  return <SpecialEventTag name={withEvent.specialEvent} style={styles.event} />;
}

const styles = StyleSheet.create({
  situation: { alignItems: "center", borderTopWidth: DIVIDER, marginTop: 12, paddingTop: 10 },
  situationText: { fontSize: 14 },
  event: { textAlign: "center", marginTop: 12, marginHorizontal: 12 },
  boxScoreRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginHorizontal: 12,
    marginTop: 8,
    marginBottom: 12,
    padding: 14,
    borderRadius: 12,
  },
  boxScoreLabel: { fontSize: 15, fontWeight: "700" },
  boxScoreHint: { fontSize: 13 },
  summaryCard: { margin: 12, marginBottom: 0, padding: 16, borderRadius: 12 },
  summary: { flexDirection: "row", alignItems: "center" },
  team: { flex: 1, alignItems: "center", gap: 6 },
  teamLink: { alignItems: "center", gap: 6, maxWidth: "100%" },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 4, maxWidth: "100%" },
  teamName: { flexShrink: 1, fontSize: 14, fontWeight: "600" },
  favoriteName: { fontWeight: "700" },
  record: { fontSize: 12, fontWeight: "600" },
  sogPill: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 4,
    marginTop: 2,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  sogValue: { fontSize: 14, fontWeight: "700" },
  sogLabel: { fontSize: 10, fontWeight: "600", letterSpacing: 0.5 },
  middle: { alignItems: "center", paddingHorizontal: 8, gap: 4 },
  scoreRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  score: { fontSize: 34 },
  hiddenScore: { fontSize: 16, fontWeight: "600" },
  status: { fontSize: 13, fontWeight: "600" },
});
