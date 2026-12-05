import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { LeagueId } from "../../domain";
import { teamNewsRoute } from "../common/routes";
import { useTeamNews } from "../news/use-team-news";
import { DIVIDER, useColors } from "../theme/theme";
import { NewsRow, useNewsStories } from "./NewsRow";
import { ListSkeleton } from "./Skeleton";

/** How many stories the team page shows before See all. */
export const TEAM_NEWS_SHOWN = 5;

/**
 * The team page's News card: the latest stories naming the team, and its own site's (src/news/team.ts), with See all
 * for the rest. News is an extra on the team page: nothing shows when there is none or it fails to load.
 */
export function TeamNewsCard({ league, teamId }: { league: LeagueId; teamId: string }) {
  const colors = useColors();
  const router = useRouter();
  const news = useTeamNews(league, [teamId]);
  const { hidden, open } = useNewsStories();
  if (news.loading) {
    return (
      <View>
        <Text style={[styles.title, { color: colors.muted }]}>News</Text>
        <ListSkeleton rows={2} />
      </View>
    );
  }
  const stories = news.stories ?? [];
  if (stories.length === 0) return null;
  const now = Date.now();
  const more = stories.length - TEAM_NEWS_SHOWN;
  return (
    <View>
      <Text style={[styles.title, { color: colors.muted }]} accessibilityRole="header">
        News
      </Text>
      <View style={[styles.card, { backgroundColor: colors.card }]}>
        {stories.slice(0, TEAM_NEWS_SHOWN).map((s, i) => (
          <NewsRow
            key={s.lead.url}
            story={s}
            now={now}
            hidden={hidden(s)}
            onPress={() => open(s)}
            first={i === 0}
            photo={false}
          />
        ))}
        {more > 0 && (
          <Pressable
            onPress={() => router.push(teamNewsRoute({ id: teamId, league }))}
            hitSlop={8}
            style={[styles.more, { borderTopColor: colors.border }]}
            accessibilityRole="button"
            accessibilityLabel={`See all ${stories.length} stories`}
          >
            <Text style={[styles.moreText, { color: colors.accent }]}>See all {stories.length}</Text>
            <Ionicons name="chevron-forward" size={14} color={colors.accent} />
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  title: {
    fontSize: 12,
    fontWeight: "600",
    textTransform: "uppercase",
    marginHorizontal: 16,
    marginTop: 16,
    marginBottom: 8,
  },
  card: { marginHorizontal: 12, borderRadius: 12, overflow: "hidden" },
  more: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 10,
    borderTopWidth: DIVIDER,
  },
  moreText: { fontSize: 13, fontWeight: "600" },
});
