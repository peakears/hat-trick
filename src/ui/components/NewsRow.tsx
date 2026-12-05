import { useState } from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import type { NewsStory } from "../../news/types";
import { openInBrowserTab } from "../common/browser-native";
import { alsoLine, mayGiveAwayResult, newsAge, storySpoken } from "../news/news-view";
import { useSettings } from "../settings/settings-context";
import { DIVIDER, useColors } from "../theme/theme";

/**
 * Tapping a story: a headline the spoiler shield hides is shown first; otherwise its article opens on the outlet's
 * site in a browser tab. Reveals last while the screen is mounted (never stored), like the scores'.
 */
export function useNewsStories() {
  const colors = useColors();
  const { settings } = useSettings();
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(new Set());
  const hidden = (story: NewsStory) =>
    settings.spoilerShield && !revealed.has(story.lead.url) && mayGiveAwayResult(story.lead.title);
  const open = (story: NewsStory) => {
    if (hidden(story)) {
      setRevealed((r) => new Set(r).add(story.lead.url));
      return;
    }
    openInBrowserTab(story.lead.url, colors.card).catch(() => {});
  };
  return { hidden, open };
}

/** One story: the outlet and how long ago, the headline (or that the shield hides it), and the other outlets. */
export function NewsRow({
  story,
  now,
  hidden,
  onPress,
  first,
}: {
  story: NewsStory;
  now: number;
  hidden: boolean;
  onPress: () => void;
  /** No divider above the first row of a list. */
  first: boolean;
}) {
  const colors = useColors();
  const also = alsoLine(story);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={hidden ? "button" : "link"}
      accessibilityLabel={storySpoken(story, now, hidden)}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: colors.card, borderTopColor: colors.border },
        !first && styles.divided,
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
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: 16, paddingVertical: 12, gap: 4 },
  divided: { borderTopWidth: DIVIDER },
  meta: { fontSize: 12, fontWeight: "600" },
  title: { fontSize: 16, fontWeight: "600", lineHeight: 21 },
  hidden: { fontSize: 15, fontStyle: "italic", lineHeight: 21 },
  also: { fontSize: 12, fontWeight: "600" },
});
