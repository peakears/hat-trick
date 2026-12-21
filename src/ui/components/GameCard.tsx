import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Game, GameSide, Probables } from "../../domain";
import { useSportsData } from "../data/sports-data-context";
import { favoritesFor, isFavorite } from "../team/favorites";
import { winner } from "../common/format";
import { gameRoute } from "../common/routes";
import { channelsFor, channelsLabel, showsChannelsOnCard } from "../game/broadcasts";
import { useSettings } from "../settings/settings-context";
import { useSpoilers } from "../spoilers/spoiler-context";
import { DIVIDER, tabular, useColors, useScheme } from "../theme/theme";
import { leagueTint } from "../theme/palette";
import { matchupAccents } from "../theme/team-colors";
import { scoreFont } from "../theme/fonts";
import { useTvRegion } from "../game/use-tv-region";
import { showLiveDetail, situationText, standoutText } from "../scores/game-card";
import { probablesFor, probablesLine } from "../probables/probables";
import { ChannelLine } from "./ChannelLine";
import { FlashScore } from "./FlashScore";
import { LiveBadge } from "./LiveBadge";
import { PeriodTable } from "./PeriodTable";
import { RevealButton } from "./ShieldUi";
import { SituationLine } from "./SituationLine";
import { SpecialEventTag } from "./SpecialEventTag";
import { TeamLogo } from "./TeamLogo";

/**
 * One game in the scores list: away team on top, home below, status on the right. `showLeague` names the league
 * above the teams, for a list that mixes leagues ("Your teams" in the All view). `probables`, the day's probable
 * starters for the game's league, adds a line naming them before the game.
 */
export function GameCard({
  game,
  showLeague = false,
  probables,
}: {
  game: Game;
  showLeague?: boolean;
  probables?: Probables;
}) {
  const colors = useColors();
  const scheme = useScheme();
  const router = useRouter();
  const { settings } = useSettings();
  const sports = useSportsData();
  const favorites = favoritesFor(game.league, settings.favoriteTeams);
  // Only leagues with a game page open one.
  const opens = sports.supports(game.league, "gameDetail");
  const spoilers = useSpoilers();
  const hidden = spoilers.isHidden(game);
  const statusLabel = spoilers.statusLabel(game);
  // A hidden game must not give the winner away through bold or dimmed names either.
  const won = hidden ? undefined : winner(game);
  const live = game.status === "live";
  // The colour alone says "favourite", so say it in words for screen readers too.
  const favoriteNames = [game.away, game.home]
    .filter((side) => isFavorite(favorites, side.team.id))
    .map((side) => side.team.name);
  const favoriteNote = favoriteNames.length > 0 ? `. Favourite: ${favoriteNames.join(", ")}` : "";
  const region = useTvRegion();
  const channels = showsChannelsOnCard(game.status) ? channelsFor(game, region) : [];
  const showScores = game.status !== "scheduled" && game.status !== "postponed";
  const detail = showLiveDetail(game, hidden);
  const standout = detail && game.standout ? standoutText(game.standout) : undefined;
  const situation = detail && game.situation ? situationText(game.situation, game) : undefined;
  const starters = probablesFor(game, probables);
  const startersLine = starters && probables ? probablesLine(game, starters, probables.title) : undefined;

  // The two teams' colours, moved apart when they share one (two blue teams).
  const accents = matchupAccents([game.away.team, game.home.team], colors.card);
  const row = (side: GameSide, which: "home" | "away") => {
    const dim = won !== undefined && won !== which;
    const favorite = isFavorite(favorites, side.team.id);
    // The team's colour as a bar beside its logo: a mark only, the logo and name still say which team it is.
    const accent = accents[side.team.id];
    return (
      <View style={styles.teamRow}>
        <View style={[styles.accent, accent !== undefined && { backgroundColor: accent }]} />
        <TeamLogo team={side.team} size={28} />
        <Text
          numberOfLines={1}
          // A favourite team's name is drawn in the accent colour, even when it lost and the rest is dimmed.
          style={[
            styles.teamName,
            { color: favorite ? colors.accent : dim ? colors.muted : colors.text },
            (favorite || (!dim && won)) && styles.bold,
          ]}
        >
          {/* The nickname ("Rams"), as the NHL's scores give it; screen readers get the full name below. */}
          {side.team.shortName ?? side.team.name}
        </Text>
        {!showScores && side.record && (
          // Before puck drop there is no score, so the season record takes that spot.
          <Text style={[styles.record, tabular, { color: colors.muted }]} accessibilityLabel={`Record ${side.record}`}>
            {side.record}
          </Text>
        )}
        {showScores && (
          <FlashScore
            value={side.score}
            live={live && !hidden}
            containerStyle={styles.scoreBox}
            style={[styles.score, scoreFont, { color: dim || hidden ? colors.muted : colors.text }]}
          >
            {hidden ? "•" : (side.score ?? "-")}
          </FlashScore>
        )}
        {showScores && (
          // A marker beside the winner of a finished game. `won` is undefined while the shield hides the game, so it
          // never gives the result away; the slot is kept for both rows so the scores stay lined up.
          <View style={styles.winnerMark} accessible={false}>
            {game.status === "final" && won === which && <Ionicons name="caret-back" size={14} color={colors.text} />}
          </View>
        )}
      </View>
    );
  };

  return (
    // Not <Link asChild>: its Slot merges styles by spreading them, which drops a style function
    // like the one below (pressed state), so the card would lose all of its styling.
    <Pressable
      onPress={opens ? () => router.push(gameRoute(game)) : undefined}
      disabled={!opens}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: colors.card, borderColor: colors.cardBorder, opacity: pressed ? 0.7 : 1 },
      ]}
      accessibilityRole={opens ? "button" : undefined}
      accessibilityLabel={`${game.specialEvent ? `${game.specialEvent}. ` : ""}${game.away.team.name} at ${game.home.team.name}, ${statusLabel}${hidden ? ". Score hidden" : ""}${favoriteNote}${situation ? `. ${situation.spoken}` : ""}${standout ? `. ${standout.spoken}` : ""}${startersLine ? `. ${startersLine.spoken}` : ""}${channels.length > 0 ? `. On TV: ${channelsLabel(channels)}` : ""}`}
    >
      <View style={styles.main}>
        <View style={styles.teams}>
          {showLeague && (
            <Text style={[styles.league, { color: leagueTint(game.league, scheme) }]}>{game.league.toUpperCase()}</Text>
          )}
          <SpecialEventTag name={game.specialEvent} />
          {row(game.away, "away")}
          {row(game.home, "home")}
        </View>
        <View style={[styles.status, { borderLeftColor: colors.border }]}>
          {live && <LiveBadge />}
          <Text style={[styles.statusText, tabular, { color: live ? colors.text : colors.muted }]}>{statusLabel}</Text>
          {hidden && <RevealButton label="Show score" onPress={() => spoilers.reveal(game.id)} />}
        </View>
      </View>
      {detail && (
        // Each period's score, where play stands and the standout, live only. Part of the card's spoken label, so hidden from readers.
        <View style={styles.detail} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <PeriodTable game={game} compact />
          {situation && <SituationLine situation={situation} />}
          {standout && (
            <Text numberOfLines={1} style={[styles.standout, { color: colors.text }]}>
              <Text style={{ color: colors.muted }}>Top performer · </Text>
              {standout.shown}
            </Text>
          )}
        </View>
      )}
      {startersLine && probables && (
        // Styled as the TV line under it. Part of the card's spoken label, so hidden from readers.
        <View
          style={[styles.starters, { borderTopColor: colors.border }]}
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
        >
          <Text numberOfLines={1} style={[styles.startersText, { color: colors.text }]}>
            <Text style={{ color: colors.muted }}>{probables.title} · </Text>
            {startersLine.shown}
          </Text>
        </View>
      )}
      <ChannelLine channels={channels} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 12,
    overflow: "hidden",
    // A visible outline plus a wide gap keeps each game apart, even when the card is close to the
    // background (dark mode).
    borderWidth: 1,
    marginHorizontal: 12,
    marginVertical: 9,
  },
  main: { flexDirection: "row", paddingVertical: 12, paddingLeft: 14 },
  teams: { flex: 1, gap: 8 },
  teamRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  // Always there, so the logos line up when one team has no colour.
  accent: { width: 4, height: 28, borderRadius: 2, marginRight: -2 },
  teamName: { flex: 1, fontSize: 16 },
  bold: { fontWeight: "700" },
  record: { fontSize: 13, fontWeight: "600", marginRight: 12 },
  // Room for two digits keeps the scores lined up; the number sits at the right and the flash glow hugs it.
  scoreBox: { marginRight: 2, minWidth: 28, alignItems: "flex-end" },
  winnerMark: { width: 14, marginRight: 10, alignItems: "center" },
  score: { fontSize: 22, textAlign: "right" },
  status: {
    width: 96,
    alignItems: "center",
    justifyContent: "center",
    borderLeftWidth: StyleSheet.hairlineWidth,
    gap: 2,
  },
  league: { fontSize: 11, fontWeight: "700", letterSpacing: 0.5, marginBottom: -4 },
  detail: { gap: 8, paddingHorizontal: 14, paddingBottom: 12 },
  standout: { fontSize: 13 },
  starters: { borderTopWidth: DIVIDER, paddingHorizontal: 14, paddingVertical: 7 },
  startersText: { fontSize: 12 },
  statusText: { fontSize: 13, fontWeight: "600", textAlign: "center" },
});
