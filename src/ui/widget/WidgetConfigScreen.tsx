import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { WidgetConfigurationScreenProps } from "react-native-android-widget";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import type { LeagueId, Team } from "../../domain";
import { Segmented } from "../components/Segmented";
import { TeamLogo } from "../components/TeamLogo";
import { getServices } from "../data/sports-data-context";
import { SettingsProvider, useSettings } from "../settings/settings-context";
import { DIVIDER, useColors } from "../theme/theme";
import { drawWidget } from "./widget-native";
import { setWidgetTeam } from "./widget-store";
import { favoriteTeamList, leagueTeams, startLeague, widgetLeagues } from "./widget-picker";

/**
 * The team picker Android opens when the widget is added, and again from the widget's long-press menu. Its own
 * screen outside the app's navigation, so it brings its own providers. Favourites first, then any team in any league
 * with team pages; picking one saves it, draws the widget and closes. Back or Cancel closes without a team (a new
 * widget is then not added).
 */
export function WidgetConfigScreen(props: WidgetConfigurationScreenProps) {
  return (
    <SafeAreaProvider>
      <SettingsProvider>
        <Picker {...props} />
      </SettingsProvider>
    </SafeAreaProvider>
  );
}

function Picker({ widgetInfo, renderWidget, setResult }: WidgetConfigurationScreenProps) {
  const colors = useColors();
  const { settings } = useSettings();
  const { data, store } = getServices();
  const leagues = widgetLeagues(data.leagues(), (l, f) => data.supports(l, f));
  const [picked, setPicked] = useState<LeagueId>();
  const [teams, setTeams] = useState<Partial<Record<LeagueId, Team[]>>>({});
  const [failed, setFailed] = useState<LeagueId[]>([]);
  const [saving, setSaving] = useState(false);

  // Every league's teams, from the Standings tab's cache entry (cache first, so usually no request).
  useEffect(() => {
    let active = true;
    for (const league of leagues) {
      data
        .getStandings(league)
        .then((s) => active && setTeams((t) => ({ ...t, [league]: leagueTeams(s.data) })))
        .catch(() => active && setFailed((f) => [...f, league]));
    }
    return () => {
      active = false;
    };
    // Once: the leagues never change while the app runs.
  }, []);

  const league = picked ?? startLeague(settings.favoriteTeams, leagues);
  const favorites = favoriteTeamList(settings.favoriteTeams, teams);
  const list = league ? teams[league] : undefined;

  const pick = async (team: Team) => {
    if (saving) return;
    setSaving(true);
    try {
      await setWidgetTeam(store, widgetInfo.widgetId, { league: team.league, teamId: team.id });
      await drawWidget(widgetInfo, renderWidget);
    } finally {
      setResult("ok");
    }
  };

  const row = (team: Team, showLeague: boolean, first: boolean) => (
    <Pressable
      key={`${team.league}:${team.id}`}
      onPress={() => pick(team)}
      accessibilityRole="button"
      accessibilityLabel={showLeague ? `${team.name}, ${team.league.toUpperCase()}` : team.name}
      style={({ pressed }) => [
        styles.row,
        !first && styles.divided,
        { borderTopColor: colors.border },
        pressed && { opacity: 0.6 },
      ]}
    >
      <TeamLogo team={team} size={28} />
      <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
        {team.name}
      </Text>
      {showLeague && <Text style={[styles.league, { color: colors.muted }]}>{team.league.toUpperCase()}</Text>}
    </Pressable>
  );

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]}>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
            Pick a team
          </Text>
          <Text style={[styles.detail, { color: colors.muted }]}>
            The widget shows its live score, next game or last result.
          </Text>
        </View>
        <Pressable onPress={() => setResult("cancel")} accessibilityRole="button" hitSlop={8}>
          <Text style={[styles.cancel, { color: colors.accent }]}>Cancel</Text>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        {favorites.length > 0 && (
          <View style={[styles.card, { backgroundColor: colors.card }]}>
            <Text style={[styles.section, { color: colors.muted }]}>Favourites</Text>
            {favorites.map((t, i) => row(t, true, i === 0))}
          </View>
        )}
        {leagues.length > 1 && league && (
          <Segmented
            options={leagues.map((id) => ({ value: id, label: id.toUpperCase() }))}
            value={league}
            onChange={setPicked}
          />
        )}
        <View style={[styles.card, { backgroundColor: colors.card }]}>
          {list && list.length > 0 ? (
            list.map((t, i) => row(t, false, i === 0))
          ) : (
            <Text style={[styles.message, { color: colors.muted }]}>
              {league && failed.includes(league) ? "Couldn't load the teams. Check your connection." : "Loading teams…"}
            </Text>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 8,
  },
  headerText: { flex: 1 },
  title: { fontSize: 22, fontWeight: "700" },
  detail: { fontSize: 14, marginTop: 4 },
  cancel: { fontSize: 15, fontWeight: "700", paddingTop: 4 },
  content: { paddingBottom: 24 },
  card: { borderRadius: 12, marginHorizontal: 12, marginTop: 8, paddingHorizontal: 12, paddingVertical: 4 },
  section: { fontSize: 12, fontWeight: "600", textTransform: "uppercase", paddingVertical: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
  divided: { borderTopWidth: DIVIDER },
  name: { flex: 1, fontSize: 15 },
  league: { fontSize: 12, fontWeight: "700" },
  message: { fontSize: 14, paddingVertical: 12 },
});
