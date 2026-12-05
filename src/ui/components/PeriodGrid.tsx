import { useRef, type ComponentRef } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { periodsScroll } from "../game/game-page";
import { scoreFont, scoreFontSemiBold } from "../theme/fonts";
import { DIVIDER, useColors } from "../theme/theme";

export interface GridCell {
  text: string;
  color: string;
}

export interface GridRow {
  /** The team's abbreviation. */
  label: string;
  color: string;
  cells: GridCell[];
  total: GridCell;
}

/**
 * The by-period table both the score and the shots use: the team on the left, a column per period, the total on the
 * right. Built in three column blocks so that, past a few periods (playoff overtimes), the periods scroll sideways
 * between a team column and a total that stay put; a live game opens on its latest period. `compact` (the Scores
 * card) never scrolls, as a sideways swipe there changes the day.
 */
export function PeriodGrid({
  labels,
  rows,
  compact = false,
  live = false,
}: {
  labels: string[];
  rows: GridRow[];
  compact?: boolean;
  live?: boolean;
}) {
  const colors = useColors();
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const scrolls = periodsScroll(labels.length, compact);
  const head = [styles.head, compact ? styles.headCompact : styles.headHeight];
  const line = [styles.line, compact ? styles.lineCompact : styles.lineHeight, { borderTopColor: colors.border }];

  const periods = (
    <View style={scrolls ? undefined : styles.fill}>
      <View style={[styles.cells, ...head]}>
        {labels.map((l, i) => (
          <Text
            key={`${l}-${i}`}
            style={[styles.cell, scrolls && styles.fixed, styles.headText, { color: colors.muted }]}
          >
            {l}
          </Text>
        ))}
      </View>
      {rows.map((r) => (
        <View key={r.label} style={[styles.cells, ...line]}>
          {r.cells.map((c, i) => (
            <Text
              key={`${labels[i]}-${i}`}
              style={[
                styles.cell,
                scrolls && styles.fixed,
                compact ? styles.cellCompact : styles.cellText,
                scoreFontSemiBold,
                { color: c.color },
              ]}
            >
              {c.text}
            </Text>
          ))}
        </View>
      ))}
    </View>
  );

  return (
    <View style={styles.grid}>
      <View style={compact ? styles.teamCompact : styles.team}>
        <View style={head} />
        {rows.map((r) => (
          <View key={r.label} style={line}>
            <Text style={[styles.teamText, compact && styles.teamTextCompact, { color: r.color }]}>{r.label}</Text>
          </View>
        ))}
      </View>
      {scrolls ? (
        <ScrollView
          ref={scroller}
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.fill}
          onContentSizeChange={() => live && scroller.current?.scrollToEnd({ animated: false })}
        >
          {periods}
        </ScrollView>
      ) : (
        <View style={[styles.fill, { flex: labels.length }]}>{periods}</View>
      )}
      <View style={scrolls ? styles.totalFixed : styles.total}>
        <View style={head}>
          <Text style={[styles.cell, styles.headText, { color: colors.muted }]}>T</Text>
        </View>
        {rows.map((r) => (
          <View key={r.label} style={line}>
            <Text
              style={[
                styles.cell,
                compact ? styles.totalCompact : styles.totalText,
                scoreFont,
                { color: r.total.color },
              ]}
            >
              {r.total.text}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row" },
  fill: { flex: 1 },
  team: { width: 48 },
  teamCompact: { width: 44 },
  teamText: { fontSize: 13, fontWeight: "700" },
  teamTextCompact: { fontSize: 12 },
  // Fixed heights keep the three blocks' rows in line.
  head: { flexDirection: "row", alignItems: "center", justifyContent: "center" },
  headHeight: { height: 28 },
  headCompact: { height: 24 },
  headText: { fontSize: 12, fontWeight: "600" },
  line: { justifyContent: "center", borderTopWidth: DIVIDER },
  lineHeight: { height: 36 },
  lineCompact: { height: 28 },
  cells: { flexDirection: "row", alignItems: "center" },
  cell: { flex: 1, textAlign: "center" },
  // A scrolling period's width: room for two digits without crowding.
  fixed: { flex: 0, width: 44 },
  cellText: { fontSize: 16 },
  cellCompact: { fontSize: 14 },
  total: { flex: 1.2 },
  totalFixed: { width: 52 },
  totalText: { fontSize: 18 },
  totalCompact: { fontSize: 15 },
});
