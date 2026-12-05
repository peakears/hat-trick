import { useState } from "react";
import { FlatList, StyleSheet, Text, View } from "react-native";
import { newsSourcesFor, teamNewsSourcesFor } from "../../src/news/sources";
import { NewsRow, useNewsStories } from "../../src/ui/components/NewsRow";
import { PullToRefresh } from "../../src/ui/components/PullToRefresh";
import { Segmented } from "../../src/ui/components/Segmented";
import { ListSkeleton } from "../../src/ui/components/Skeleton";
import { Empty, ErrorView, OfflineBanner, UpdatedAt } from "../../src/ui/components/States";
import { useSportsData } from "../../src/ui/data/sports-data-context";
import { useLeague } from "../../src/ui/data/use-league";
import { usePolled } from "../../src/ui/data/use-polled";
import { useTeamNews } from "../../src/ui/news/use-team-news";
import { useSettings } from "../../src/ui/settings/settings-context";
import { favoritesFor } from "../../src/ui/team/favorites";
import { useColors } from "../../src/ui/theme/theme";

type Filter = "all" | "teams";

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "teams", label: "Your teams" },
];

/**
 * News: the picked league's headlines from a curated list of outlets (src/news), merged, best first. A story several
 * outlets have is one row naming the others. With favourite teams in the league, Your teams keeps the stories that
 * name them and adds their own team sites (src/news/team.ts). Tapping a row opens the article in a browser tab.
 */
export default function NewsScreen() {
  const sports = useSportsData();
  const league = useLeague();
  const colors = useColors();
  const { settings } = useSettings();
  const favorites = favoritesFor(league, settings.favoriteTeams);
  const [picked, setPicked] = useState<Filter>("all");
  // A league with team sites but no league-wide outlets has only Your teams.
  const filter: Filter = favorites.length === 0 ? "all" : sports.hasNews(league) ? picked : "teams";
  const has = sports.hasNews(league) || favorites.some((id) => sports.hasTeamNews(league, id));
  const all = usePolled(`${league}:news`, (o) => sports.getNews(league, o), sports.hasNews(league) && filter === "all");
  const teams = useTeamNews(league, favorites, filter === "teams");
  const { hidden, open } = useNewsStories();

  if (!has) return <Empty message={`No news for the ${league.toUpperCase()} yet.`} />;

  const shown =
    filter === "all"
      ? {
          stories: all.data,
          loading: all.loading,
          error: all.error,
          refreshing: all.refreshing,
          refresh: all.refresh,
          meta: all.meta,
        }
      : { ...teams };
  const now = Date.now();
  const outlets = [...newsSourcesFor(league), ...(filter === "teams" ? teamNewsSourcesFor(league, favorites) : [])].map(
    (s) => s.name,
  );

  const body = (() => {
    if (shown.loading) return <ListSkeleton />;
    if (!shown.stories && shown.error) {
      return <ErrorView title="Couldn't load the news" error={shown.error} onRetry={shown.refresh} />;
    }
    return (
      <FlatList
        data={shown.stories ?? []}
        keyExtractor={(s) => s.lead.url}
        refreshControl={<PullToRefresh refreshing={shown.refreshing} onRefresh={shown.refresh} />}
        ListEmptyComponent={
          <Empty
            message={
              filter === "teams" ? "No news about your teams in the last few days." : "No news in the last few days."
            }
          />
        }
        renderItem={({ item, index }) => (
          <NewsRow story={item} now={now} hidden={hidden(item)} onPress={() => open(item)} first={index === 0} />
        )}
        ListFooterComponent={
          <View>
            <Text style={[styles.credit, { color: colors.muted }]}>
              Headlines from {outlets.join(", ")}. Articles open on the outlet's site.
            </Text>
            <UpdatedAt meta={shown.meta} />
          </View>
        }
      />
    );
  })();

  return (
    <View style={styles.screen}>
      {favorites.length > 0 && sports.hasNews(league) && (
        <Segmented options={FILTERS} value={filter} onChange={setPicked} />
      )}
      <OfflineBanner meta={shown.meta} />
      {body}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  credit: { fontSize: 12, textAlign: "center", paddingHorizontal: 24, paddingTop: 16 },
});
