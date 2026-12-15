import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Animated, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { LeagueId } from "../../domain";
import { useSportsData } from "../data/sports-data-context";
import { useLeague, useShownLeagues } from "../data/use-league";
import {
  leagueChipSpoken,
  leagueOptions,
  pickedOption,
  showLeagueRow,
  type DayCount,
  type LeagueOption,
} from "../leagues/league-row";
import { useSettings } from "../settings/settings-context";
import { scoreFontSemiBold } from "../theme/fonts";
import { leagueTint, SCRIM_OPACITY } from "../theme/palette";
import { DIVIDER, useColors, useScheme } from "../theme/theme";
import { useReduceMotion } from "../theme/use-reduce-motion";

/**
 * The bar at the top of every tab, under the status bar: the picked league as a button, and the Settings button at
 * the right end. The button opens a sheet listing every league shown (Settings › Leagues hides and orders them), so
 * any number of leagues fits. The pick is a setting, so every tab follows it and it survives a restart. With a single
 * league the bar holds only the Settings button.
 *
 * Scores passes `counts` (each league's games on the day it shows, which it loads anyway) and `all`, the "All" option
 * that lists every league's games. Picking a league there turns "All" off.
 */
export function LeagueBar({
  counts,
  all,
}: {
  counts?: Partial<Record<LeagueId, DayCount>>;
  all?: { selected: boolean; onPress: () => void };
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const sports = useSportsData();
  const league = useLeague();
  const { update } = useSettings();
  const leagues = useShownLeagues();
  const [open, setOpen] = useState(false);
  const options = leagueOptions({ leagues, picked: league, name: (id) => sports.leagueName(id), counts, all });
  const picked = pickedOption(options);

  const pick = (option: LeagueOption) => {
    setOpen(false);
    if (option.id === "all") all?.onPress();
    else update(all ? { league: option.id, scoresAllLeagues: false } : { league: option.id });
  };

  return (
    <View
      style={[styles.bar, { paddingTop: insets.top, backgroundColor: colors.card, borderBottomColor: colors.border }]}
    >
      <View style={styles.top}>
        <View style={styles.left}>
          {showLeagueRow(leagues) && picked && <PickerButton option={picked} onPress={() => setOpen(true)} />}
        </View>
        <Pressable
          onPress={() => router.push("/settings")}
          hitSlop={8}
          style={({ pressed }) => [styles.settings, { opacity: pressed ? 0.6 : 1 }]}
          accessibilityRole="button"
          accessibilityLabel="Settings"
        >
          <Ionicons name="settings-outline" size={24} color={colors.muted} />
        </Pressable>
      </View>
      <LeagueSheet
        visible={open}
        options={options}
        onPick={pick}
        onClose={() => setOpen(false)}
        onManage={() => {
          setOpen(false);
          router.push("/leagues");
        }}
      />
    </View>
  );
}

/** The picked league, with its day's count on Scores and a chevron saying it opens a list. */
function PickerButton({ option, onPress }: { option: LeagueOption; onPress: () => void }) {
  const colors = useColors();
  const { count } = option;
  return (
    <Pressable
      onPress={onPress}
      hitSlop={{ top: 4, bottom: 4 }}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: colors.surfaceSunken, borderColor: colors.cardBorder, opacity: pressed ? 0.7 : 1 },
      ]}
      accessibilityRole="button"
      accessibilityLabel={`League: ${leagueChipSpoken(option.name, count)}`}
      accessibilityHint="Opens the list of leagues. Every tab shows the one you pick."
    >
      {count !== undefined && count.live > 0 && <View style={[styles.liveDot, { backgroundColor: colors.live }]} />}
      <Text style={[styles.buttonLabel, { color: colors.text }]}>{option.label}</Text>
      {count !== undefined && (
        <Text style={[styles.count, scoreFontSemiBold, { color: colors.muted }]}>{count.games}</Text>
      )}
      <Ionicons name="chevron-down" size={16} color={colors.muted} />
    </Pressable>
  );
}

/** The list of leagues, from the bottom of the screen over a dimmed page. */
function LeagueSheet({
  visible,
  options,
  onPick,
  onClose,
  onManage,
}: {
  visible: boolean;
  options: LeagueOption[];
  onPick: (option: LeagueOption) => void;
  onClose: () => void;
  onManage: () => void;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  // The sheet rises a little as the page dims; with reduce motion it only fades in.
  const rise = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!visible) return;
    rise.setValue(reduceMotion ? 0 : 48);
    Animated.timing(rise, { toValue: 0, duration: 180, useNativeDriver: true }).start();
  }, [visible, reduceMotion, rise]);

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.modal}>
        <Pressable
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim, opacity: SCRIM_OPACITY }]}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close the list of leagues"
        />
        <Animated.View
          style={[
            styles.sheet,
            { backgroundColor: colors.card, paddingBottom: insets.bottom + 8, transform: [{ translateY: rise }] },
          ]}
        >
          <View style={[styles.sheetHeader, { borderBottomColor: colors.border }]}>
            <Text style={[styles.sheetTitle, { color: colors.text }]} accessibilityRole="header">
              League
            </Text>
            <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close">
              <Ionicons name="close" size={24} color={colors.text} />
            </Pressable>
          </View>
          <ScrollView accessibilityRole="radiogroup" accessibilityLabel="League">
            {options.map((option) => (
              <OptionRow key={option.id} option={option} onPress={() => onPick(option)} />
            ))}
          </ScrollView>
          <Pressable
            onPress={onManage}
            hitSlop={4}
            style={({ pressed }) => [styles.manage, { opacity: pressed ? 0.6 : 1 }]}
            accessibilityRole="button"
          >
            <Text style={[styles.manageText, { color: colors.accent }]}>Show, hide or reorder leagues</Text>
          </Pressable>
        </Animated.View>
      </View>
    </Modal>
  );
}

function OptionRow({ option, onPress }: { option: LeagueOption; onPress: () => void }) {
  const colors = useColors();
  const scheme = useScheme();
  const { count, selected } = option;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.option,
        { borderBottomColor: colors.border, backgroundColor: selected ? colors.surfaceSunken : colors.card },
        { opacity: pressed ? 0.7 : 1 },
      ]}
      accessibilityRole="radio"
      accessibilityState={{ selected, checked: selected }}
      accessibilityLabel={leagueChipSpoken(option.name, count)}
    >
      {/* The league's own colour as a small mark; "All" has none. */}
      <View
        style={[styles.mark, { backgroundColor: option.id === "all" ? "transparent" : leagueTint(option.id, scheme) }]}
      />
      <Text style={[styles.optionLabel, { color: colors.text }]}>{option.label}</Text>
      <Text numberOfLines={1} style={[styles.optionName, { color: colors.muted }]}>
        {option.name}
      </Text>
      {count !== undefined && count.live > 0 && <View style={[styles.liveDot, { backgroundColor: colors.live }]} />}
      {count !== undefined && (
        <Text style={[styles.count, scoreFontSemiBold, { color: colors.muted }]}>{count.games}</Text>
      )}
      <View style={styles.check}>{selected && <Ionicons name="checkmark" size={20} color={colors.accent} />}</View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: { borderBottomWidth: DIVIDER },
  top: { flexDirection: "row", alignItems: "center", minHeight: 52 },
  left: { flex: 1, flexDirection: "row", paddingHorizontal: 12, paddingVertical: 8 },
  settings: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center", marginRight: 6 },
  button: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    minHeight: 36,
    paddingLeft: 14,
    paddingRight: 10,
    borderRadius: 18,
    borderWidth: DIVIDER,
  },
  buttonLabel: { fontSize: 15, fontWeight: "700" },
  liveDot: { width: 7, height: 7, borderRadius: 4 },
  count: { fontSize: 15 },
  modal: { flex: 1, justifyContent: "flex-end" },
  sheet: { borderTopLeftRadius: 16, borderTopRightRadius: 16, maxHeight: "80%", overflow: "hidden" },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: DIVIDER,
  },
  sheetTitle: { fontSize: 18, fontWeight: "700" },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 52,
    paddingLeft: 16,
    paddingRight: 12,
    borderBottomWidth: DIVIDER,
  },
  mark: { width: 4, height: 22, borderRadius: 2 },
  optionLabel: { fontSize: 15, fontWeight: "700", minWidth: 48 },
  optionName: { flex: 1, fontSize: 14 },
  check: { width: 22, alignItems: "center" },
  manage: { paddingHorizontal: 16, paddingVertical: 14 },
  manageText: { fontSize: 15, fontWeight: "600" },
});
