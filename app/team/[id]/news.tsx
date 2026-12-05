import { Stack, useLocalSearchParams } from "expo-router";
import { FlatList, StyleSheet, View } from "react-native";
import { NewsRow, useNewsStories } from "../../../src/ui/components/NewsRow";
import { PullToRefresh } from "../../../src/ui/components/PullToRefresh";
import { ListSkeleton } from "../../../src/ui/components/Skeleton";
import { Empty, ErrorView, OfflineBanner, UpdatedAt } from "../../../src/ui/components/States";
import { useSportsData } from "../../../src/ui/data/sports-data-context";
import { usePageLeague } from "../../../src/ui/data/use-page-league";
import { usePolled } from "../../../src/ui/data/use-polled";
import { useTeamNews } from "../../../src/ui/news/use-team-news";
import { findStandingRow } from "../../../src/ui/team/team";

/** Every story for one team (the team page's News card shows the first few): See all. */
export default function TeamNewsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const league = usePageLeague();
  const sports = useSportsData();
  // The team's name for the title, from the entry the team page and the news itself read.
  const standings = usePolled(`${league}:standings`, (o) => sports.getStandings(league, o));
  const news = useTeamNews(league, [id]);
  const { hidden, open } = useNewsStories();
  const name = standings.data && findStandingRow(standings.data, id)?.team.shortName;

  const title = <Stack.Screen options={{ title: name ? `${name} news` : "News" }} />;
  if (news.loading) {
    return (
      <>
        {title}
        <ListSkeleton />
      </>
    );
  }
  if (!news.stories && news.error) {
    return (
      <>
        {title}
        <ErrorView title="Couldn't load the news" error={news.error} onRetry={news.refresh} />
      </>
    );
  }
  const now = Date.now();
  return (
    <View style={styles.screen}>
      {title}
      <OfflineBanner meta={news.meta} />
      <FlatList
        data={news.stories ?? []}
        keyExtractor={(s) => s.lead.url}
        refreshControl={<PullToRefresh refreshing={news.refreshing} onRefresh={news.refresh} />}
        ListEmptyComponent={<Empty message="No news about this team in the last few days." />}
        renderItem={({ item, index }) => (
          <NewsRow story={item} now={now} hidden={hidden(item)} onPress={() => open(item)} first={index === 0} />
        )}
        ListFooterComponent={<UpdatedAt meta={news.meta} />}
      />
    </View>
  );
}

const styles = StyleSheet.create({ screen: { flex: 1 } });
