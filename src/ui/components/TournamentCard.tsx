import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { LeaderboardEntry, Tournament } from "../../domain";
import { tournamentRoute } from "../common/routes";
import { favoritePlayerIds } from "../player/favorite-players";
import { useSettings } from "../settings/settings-context";
import { useSpoilers } from "../spoilers/spoiler-context";
import { scoreFont } from "../theme/fonts";
import { leagueTint } from "../theme/palette";
import { tabular, useColors, useScheme } from "../theme/theme";
import {
  cardEntries,
  entrySpoken,
  positionLabel,
  progressColumnWidth,
  progressLabel,
  toParLabel,
  isTournamentLive,
  tournamentStatusLabel,
} from "../tournament/tournament";
import { Flag } from "./Flag";
import { RevealButton } from "./ShieldUi";

/**
 * A tournament on Scores, in place of game cards (golf): its name, round and course, and the top of the leaderboard
 * (the first tee times before it starts), then your favourite players in it. Opens the full leaderboard. `showLeague`
 * names the league above it.
 */
export function TournamentCard({ tournament, showLeague = false }: { tournament: Tournament; showLeague?: boolean }) {
  const colors = useColors();
  const scheme = useScheme();
  const router = useRouter();
  const spoilers = useSpoilers();
  const hidden = spoilers.isTournamentHidden(tournament);
  const live = isTournamentLive(tournament);
  const { settings } = useSettings();
  const favoriteIds = favoritePlayerIds(tournament.league, settings.favoritePlayers);
  const { top, favorites } = cardEntries(tournament, undefined, favoriteIds);
  const entries = [...top, ...favorites];
  const progress = [styles.progress, { width: progressColumnWidth(entries) }];
  const favorite = new Set(favoriteIds);
  const status = tournamentStatusLabel(tournament);
  const sub = [status, tournament.course].filter(Boolean).join(" · ");

  const row = (e: LeaderboardEntry) => (
    <View key={e.player.id} style={styles.row}>
      <Text style={[styles.position, tabular, { color: colors.muted }]}>{positionLabel(e)}</Text>
      <Flag player={e.player} />
      <Text
        numberOfLines={1}
        style={[styles.name, favorite.has(e.player.id) && styles.favorite, { color: colors.text }]}
      >
        {e.player.name}
      </Text>
      {favorite.has(e.player.id) && <Ionicons name="star" size={12} color={colors.accent} />}
      {e.toPar !== undefined && (
        <Text style={[styles.toPar, scoreFont, { color: e.toPar < 0 ? colors.live : colors.text }]}>
          {toParLabel(e.toPar)}
        </Text>
      )}
      <Text style={[progress, tabular, { color: colors.muted }]}>{progressLabel(e)}</Text>
    </View>
  );

  const spokenRows = hidden ? "Leaderboard hidden" : entries.map((e) => entrySpoken(e)).join(". ");
  return (
    <Pressable
      onPress={() => router.push(tournamentRoute(tournament))}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: colors.card, borderColor: colors.cardBorder, opacity: pressed ? 0.7 : 1 },
      ]}
      accessibilityRole="button"
      accessibilityLabel={`${tournament.name}, ${sub}. ${spokenRows}`}
      accessibilityHint="Opens the leaderboard"
    >
      <View style={styles.header}>
        {showLeague && (
          <Text style={[styles.league, { color: leagueTint(tournament.league, scheme) }]}>
            {tournament.league.toUpperCase()}
          </Text>
        )}
        <View style={styles.titleRow}>
          <Text numberOfLines={2} style={[styles.title, { color: colors.text }]}>
            {tournament.name}
          </Text>
          {live && <Text style={[styles.liveDot, { color: colors.live }]}>● LIVE</Text>}
        </View>
        <Text numberOfLines={1} style={[styles.sub, { color: colors.muted }]}>
          {sub}
        </Text>
      </View>
      <View
        style={[styles.rows, { borderTopColor: colors.border }]}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
      >
        {hidden ? (
          <View style={styles.hidden}>
            <Text style={[styles.sub, { color: colors.muted }]}>Leaderboard hidden</Text>
            <RevealButton label="Show leaderboard" onPress={() => spoilers.revealTournament(tournament.id)} />
          </View>
        ) : entries.length > 0 ? (
          <>
            {tournament.status === "scheduled" ? (
              <Text style={[styles.caption, { color: colors.muted }]}>FIRST TEE TIMES</Text>
            ) : (
              // The progress column is a bare hole count ("12"), so it is headed.
              <View style={styles.row}>
                <View style={styles.name} />
                <Text style={[progress, styles.caption, { color: colors.muted }]}>THRU</Text>
              </View>
            )}
            {top.map(row)}
            {favorites.length > 0 && (
              <Text style={[styles.caption, styles.favoritesCaption, { color: colors.muted }]}>YOUR PLAYERS</Text>
            )}
            {favorites.map(row)}
          </>
        ) : (
          <Text style={[styles.sub, { color: colors.muted }]}>The field has not been posted yet.</Text>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 12, overflow: "hidden", borderWidth: 1, marginHorizontal: 12, marginVertical: 9 },
  header: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 10, gap: 2 },
  league: { fontSize: 11, fontWeight: "700", letterSpacing: 0.5 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { flex: 1, fontSize: 16, fontWeight: "700" },
  liveDot: { fontSize: 11, fontWeight: "700" },
  sub: { fontSize: 13 },
  rows: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 14, paddingVertical: 8, gap: 6 },
  caption: { fontSize: 11, fontWeight: "700", letterSpacing: 0.5 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  position: { width: 30, fontSize: 13, fontWeight: "600" },
  name: { flex: 1, fontSize: 15 },
  favorite: { fontWeight: "700" },
  favoritesCaption: { marginTop: 4 },
  toPar: { minWidth: 34, fontSize: 17, textAlign: "right" },
  progress: { width: 70, fontSize: 13, textAlign: "right" },
  hidden: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 4 },
});
