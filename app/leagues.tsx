import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import type { LeagueId } from "../src/domain";
import { Section } from "../src/ui/components/SettingsRows";
import { useSportsData } from "../src/ui/data/sports-data-context";
import { moveLeague, orderedLeagues, setLeagueShown, shownLeagues } from "../src/ui/leagues/followed";
import { useSettings } from "../src/ui/settings/settings-context";
import { leagueTint } from "../src/ui/theme/palette";
import { DIVIDER, useColors, useScheme } from "../src/ui/theme/theme";

/**
 * Settings › Leagues: which leagues the Scores, Standings and Leaders tabs show, and in what order (logic in
 * src/ui/leagues/followed.ts). The last league shown cannot be switched off.
 */
export default function LeaguesScreen() {
  const colors = useColors();
  const sports = useSportsData();
  const { settings, update } = useSettings();
  const available = sports.leagues();
  const ordered = orderedLeagues(available, settings.leagueOrder);
  const shown = shownLeagues(available, settings);

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={styles.content}>
      <Section title="Shown on Scores, Standings and Leaders">
        {ordered.map((id, i) => (
          <LeagueRow
            key={id}
            league={id}
            name={sports.leagueName(id)}
            on={shown.includes(id)}
            // The last league shown has to stay on.
            locked={shown.length === 1 && shown.includes(id)}
            first={i === 0}
            last={i === ordered.length - 1}
            onToggle={(show) => update({ hiddenLeagues: setLeagueShown(available, settings, id, show) })}
            onMove={(step) => update({ leagueOrder: moveLeague(available, settings.leagueOrder, id, step) })}
          />
        ))}
      </Section>
      <Text style={[styles.note, { color: colors.muted }]}>
        The arrows set the order of the league row. Favourite teams in a hidden league still get their reminders and
        live scores.
      </Text>
    </ScrollView>
  );
}

function LeagueRow({
  league,
  name,
  on,
  locked,
  first,
  last,
  onToggle,
  onMove,
}: {
  league: LeagueId;
  name: string;
  on: boolean;
  locked: boolean;
  first: boolean;
  last: boolean;
  onToggle: (show: boolean) => void;
  onMove: (step: -1 | 1) => void;
}) {
  const colors = useColors();
  const scheme = useScheme();
  const label = league.toUpperCase();
  return (
    <View style={[styles.row, !last && styles.divider, !last && { borderBottomColor: colors.border }]}>
      <View style={[styles.dot, { backgroundColor: leagueTint(league, scheme) }]} />
      <View style={styles.rowText}>
        <Text style={[styles.label, { color: on ? colors.text : colors.muted }]}>{label}</Text>
        <Text style={[styles.detail, { color: colors.muted }]}>
          {locked ? `${name}. At least one league stays on.` : name}
        </Text>
      </View>
      <MoveButton icon="chevron-up" label={`Move ${label} up`} disabled={first} onPress={() => onMove(-1)} />
      <MoveButton icon="chevron-down" label={`Move ${label} down`} disabled={last} onPress={() => onMove(1)} />
      <Switch
        value={on}
        onValueChange={onToggle}
        disabled={locked}
        trackColor={{ true: colors.accent }}
        accessibilityLabel={`Show ${name}`}
      />
    </View>
  );
}

function MoveButton({
  icon,
  label,
  disabled,
  onPress,
}: {
  icon: "chevron-up" | "chevron-down";
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [styles.move, { opacity: disabled ? 0.3 : pressed ? 0.6 : 1 }]}
    >
      <Ionicons name={icon} size={20} color={colors.accent} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12 },
  row: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 12, gap: 10 },
  rowText: { flex: 1, gap: 2 },
  label: { fontSize: 16, fontWeight: "600" },
  detail: { fontSize: 13 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  divider: { borderBottomWidth: DIVIDER },
  move: { padding: 4 },
  note: { fontSize: 13, lineHeight: 18, marginHorizontal: 4 },
});
