import { useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import type { NewsStory } from "../../src/news/types";
import { newsSourcesFor } from "../../src/news/sources";
import { openInBrowserTab } from "../../src/ui/common/browser-native";
import { PullToRefresh } from "../../src/ui/components/PullToRefresh";
import { ListSkeleton } from "../../src/ui/components/Skeleton";
import { Empty, ErrorView, OfflineBanner, UpdatedAt } from "../../src/ui/components/States";
import { useSportsData } from "../../src/ui/data/sports-data-context";
import { useLeague } from "../../src/ui/data/use-league";
import { usePolled } from "../../src/ui/data/use-polled";
import { alsoLine, mayGiveAwayResult, newsAge, storySpoken } from "../../src/ui/news/news-view";
import { useSettings } from "../../src/ui/settings/settings-context";
import { DIVIDER, useColors } from "../../src/ui/theme/theme";

/**
 * News: the picked league's headlines from a curated list of outlets (src/news), merged, best first. A story several
 * outlets have is one row naming the others. Tapping a row opens the article on the outlet's site in a browser tab;
 * with the spoiler shield on, a headline that may give away a result is hidden until tapped.
 */
export default function NewsScreen() {
  const sports = useSportsData();
  const league = useLeague();
  const colors = useColors();
  const { settings } = useSettings();
  const has = sports.hasNews(league);
  const news = usePolled(`${league}:news`, (o) => sports.getNews(league, o), has);
  // Reveals last while the screen is mounted, like the scores' (never stored).
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(new Set());

  if (!has) return <Empty message={`No news for the ${league.toUpperCase()} yet.`} />;
  if (news.loading) return <ListSkeleton />;
  if (!news.data && news.error) {
    return <ErrorView title="Couldn't load the news" error={news.error} onRetry={news.refresh} />;
  }

  const now = Date.now();
  const outlets = newsSourcesFor(league).map((s) => s.name);
  const hiddenFor = (story: NewsStory) =>
    settings.spoilerShield && !revealed.has(story.lead.url) && mayGiveAwayResult(story.lead.title);

  const open = (story: NewsStory) => {
    if (hiddenFor(story)) {
      setRevealed((r) => new Set(r).add(story.lead.url));
      return;
    }
    openInBrowserTab(story.lead.url, colors.card).catch(() => {});
  };

  return (
    <View style={styles.screen}>
      <OfflineBanner meta={news.meta} />
      <FlatList
        data={news.data ?? []}
        keyExtractor={(s) => s.lead.url}
        refreshControl={<PullToRefresh refreshing={news.refreshing} onRefresh={news.refresh} />}
        ListEmptyComponent={<Empty message="No news in the last few days." />}
        renderItem={({ item: story, index }) => {
          const hidden = hiddenFor(story);
          const also = alsoLine(story);
          return (
            <Pressable
              onPress={() => open(story)}
              accessibilityRole={hidden ? "button" : "link"}
              accessibilityLabel={storySpoken(story, now, hidden)}
              style={({ pressed }) => [
                styles.row,
                { backgroundColor: colors.card, borderTopColor: colors.border },
                index > 0 && styles.divided,
                pressed && { opacity: 0.6 },
              ]}
            >
              <Text style={[styles.meta, { color: colors.muted }]} numberOfLines={1}>
                {story.lead.sourceName} · {newsAge(story.lead.publishedAt, now)}
              </Text>
              {hidden ? (
                <Text style={[styles.hidden, { color: colors.muted }]}>
                  Headline hidden by the spoiler shield. Tap to show.
                </Text>
              ) : (
                <Text style={[styles.title, { color: colors.text }]}>{story.lead.title}</Text>
              )}
              {also && (
                <Text style={[styles.also, { color: colors.accent }]} numberOfLines={1}>
                  {also}
                </Text>
              )}
            </Pressable>
          );
        }}
        ListFooterComponent={
          <View>
            <Text style={[styles.credit, { color: colors.muted }]}>
              Headlines from {outlets.join(", ")}. Articles open on the outlet's site.
            </Text>
            <UpdatedAt meta={news.meta} />
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  row: { paddingHorizontal: 16, paddingVertical: 12, gap: 4 },
  divided: { borderTopWidth: DIVIDER },
  meta: { fontSize: 12, fontWeight: "600" },
  title: { fontSize: 16, fontWeight: "600", lineHeight: 21 },
  hidden: { fontSize: 15, fontStyle: "italic", lineHeight: 21 },
  also: { fontSize: 12, fontWeight: "600" },
  credit: { fontSize: 12, textAlign: "center", paddingHorizontal: 24, paddingTop: 16 },
});
