import Ionicons from "@expo/vector-icons/Ionicons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Animated, BackHandler, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { PointsRow, Team } from "../src/domain";
import { Flag } from "../src/ui/components/Flag";
import { Segmented } from "../src/ui/components/Segmented";
import {
  AccentPicker,
  Section,
  settingsStyles,
  THEME_OPTIONS,
  ToggleRow,
  TV_REGION_OPTIONS,
  useReminderToggle,
} from "../src/ui/components/SettingsRows";
import { ListSkeleton, TeamGridSkeleton } from "../src/ui/components/Skeleton";
import { TeamLogo } from "../src/ui/components/TeamLogo";
import { FavoriteTeamsList } from "../src/ui/components/FavoriteTeamsList";
import { favoritesFor, favoritesLabel, isFavorite } from "../src/ui/team/favorites";
import { favoritePlayersLabel, filterPlayers, isFavoritePlayer } from "../src/ui/player/favorite-players";
import {
  followedFavorites,
  followedLeagues,
  keptLeagues,
  keptNote,
  leaguesSentence,
  liveHint,
  nextStep,
  previousStep,
  reminderHint,
  stepProgress,
  stepsFor,
  teamsByDivision,
  toggleFollowedLeague,
  type OnboardingStep,
} from "../src/ui/settings/onboarding";
import { orderedLeagues } from "../src/ui/leagues/followed";
import { useLeague } from "../src/ui/data/use-league";
import { liveTrackingAvailable } from "../src/ui/notifications/live-tracker-native";
import { leagueTint } from "../src/ui/theme/palette";
import { REMINDER_LEADS, type ReminderLead } from "../src/ui/settings/settings";
import { useSettings } from "../src/ui/settings/settings-context";
import { useSportsData } from "../src/ui/data/sports-data-context";
import { useColors, useScheme, DIVIDER } from "../src/ui/theme/theme";
import { usePolled } from "../src/ui/data/use-polled";

/**
 * First-run setup (issue #120): shown once on a fresh install, before the tabs (the tabs layout redirects here),
 * and again from Settings > Run setup again (`?again=1`). Every choice is saved the moment it is made, so leaving
 * part way keeps what was picked. Steps come from `onboarding.ts`.
 */
export default function WelcomeScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { settings, update } = useSettings();
  const rerun = useLocalSearchParams<{ again?: string }>().again === "1";
  const sports = useSportsData();
  // With a single league there is no "Which leagues do you follow?" step.
  const steps = stepsFor(sports.leagues().length);
  // Favourites in leagues setup has as followed: a team kept from an unfollowed league does not count as picked.
  const followedList = followedLeagues(settings, useLeague(), sports.leagues());
  const followedCount =
    followedFavorites(settings.favoriteTeams, followedList).length +
    settings.favoritePlayers.filter((p) => followedList.includes(p.league)).length;
  const [step, setStep] = useState<OnboardingStep>("welcome");
  const back = previousStep(step, steps);
  const next = nextStep(step, steps);

  // Leave only once `onboardingComplete` is in state: navigating in the same tick as the update could let the tabs
  // layout render with the old value and redirect straight back here.
  const [finishing, setFinishing] = useState(false);
  const finish = () => {
    if (!settings.onboardingComplete) update({ onboardingComplete: true });
    setFinishing(true);
  };
  useEffect(() => {
    if (!finishing || !settings.onboardingComplete) return;
    if (rerun && router.canGoBack()) router.back();
    else router.replace("/");
  }, [finishing, settings.onboardingComplete, rerun, router]);

  // Android's back button goes to the previous step rather than leaving setup.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!back) return false;
      setStep(back);
      return true;
    });
    return () => sub.remove();
  }, [back]);

  // Each step fades in (a fade, not a slide, so it is fine with reduce motion on).
  const opacity = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    opacity.setValue(0);
    Animated.timing(opacity, { toValue: 1, duration: 200, useNativeDriver: true }).start();
  }, [step, opacity]);

  const progress = stepProgress(step, steps);
  const primaryLabel =
    step === "welcome"
      ? "Get started"
      : step === "done"
        ? "Done"
        : step === "teams" && followedCount === 0
          ? "Skip for now"
          : "Next";

  return (
    <View style={[styles.screen, { backgroundColor: colors.background, paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <View style={styles.topSide}>
          {back && step !== "done" && (
            <Pressable onPress={() => setStep(back)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Back">
              <Ionicons name="chevron-back" size={24} color={colors.accent} />
            </Pressable>
          )}
        </View>
        <View
          style={styles.dots}
          accessibilityLabel={progress ? `Step ${progress.index + 1} of ${progress.total}` : ""}
        >
          {progress &&
            Array.from({ length: progress.total }, (_, i) => (
              <View
                key={i}
                style={[styles.dot, { backgroundColor: i <= progress.index ? colors.accent : colors.border }]}
              />
            ))}
        </View>
        <View style={[styles.topSide, styles.topRight]}>
          {step !== "done" && (
            <Pressable onPress={finish} hitSlop={8} accessibilityRole="button">
              <Text style={[styles.link, { color: colors.accent }]}>{rerun ? "Close" : "Skip setup"}</Text>
            </Pressable>
          )}
        </View>
      </View>

      <Animated.View style={[styles.flex, { opacity }]}>
        {step === "teams" ? (
          <TeamsStep />
        ) : (
          <ScrollView contentContainerStyle={styles.content}>
            {step === "welcome" && <WelcomeStep />}
            {step === "leagues" && <LeaguesStep />}
            {step === "notifications" && <NotificationsStep />}
            {step === "options" && <OptionsStep />}
            {step === "look" && <LookStep />}
            {step === "done" && <DoneStep />}
          </ScrollView>
        )}
      </Animated.View>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 16, borderTopColor: colors.border }]}>
        <Pressable
          onPress={() => (next ? setStep(next) : finish())}
          accessibilityRole="button"
          style={({ pressed }) => [styles.primary, { backgroundColor: colors.accent, opacity: pressed ? 0.85 : 1 }]}
        >
          <Text style={[styles.primaryText, { color: colors.onAccent }]}>{primaryLabel}</Text>
        </Pressable>
      </View>
    </View>
  );
}

function StepHeading({ title, detail }: { title: string; detail: string }) {
  const colors = useColors();
  return (
    <View style={styles.heading}>
      <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
        {title}
      </Text>
      <Text style={[styles.subtitle, { color: colors.muted }]}>{detail}</Text>
    </View>
  );
}

function WelcomeStep() {
  const colors = useColors();
  const sports = useSportsData();
  const leagues = leaguesSentence(sports.leagues().map((l) => l.toUpperCase()));
  return (
    <View style={styles.centered}>
      <View style={[styles.badge, { backgroundColor: colors.accent }]}>
        <Ionicons name="star" size={40} color={colors.onAccent} />
      </View>
      <StepHeading
        title="Welcome to Hat Trick"
        detail={`${leagues} scores, standings, leaders and box scores. Free and open source, with no account and no ads, and your settings stay on your phone.`}
      />
      <Text style={[styles.subtitle, styles.centerText, { color: colors.muted }]}>
        A few quick choices and you're in. You can change all of them later in Settings.
      </Text>
    </View>
  );
}

/**
 * "Which leagues do you follow?": one row per league. More than one followed sets Scores to All, one shows that
 * league alone (onboarding.ts); the last one cannot be turned off.
 */
function LeaguesStep() {
  const colors = useColors();
  const scheme = useScheme();
  const sports = useSportsData();
  const league = useLeague();
  const { settings, update } = useSettings();
  const available = orderedLeagues(sports.leagues(), settings.leagueOrder);
  const followed = followedLeagues(settings, league, available);
  return (
    <>
      <StepHeading
        title="Which leagues do you follow?"
        detail="Scores shows their games together. You can switch to one league any time, at the top of each tab."
      />
      <Section title="Leagues">
        {available.map((id, i) => {
          const on = followed.includes(id);
          // The last followed league cannot be turned off: say so, rather than a checkbox that does nothing.
          const locked = on && followed.length === 1;
          return (
            <Pressable
              key={id}
              onPress={() => update(toggleFollowedLeague(followed, id, available, league))}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on, disabled: locked }}
              accessibilityLabel={sports.leagueName(id)}
              accessibilityHint={locked ? "Follow another league first to turn this one off." : undefined}
              style={[
                settingsStyles.row,
                i < available.length - 1 && settingsStyles.divider,
                { borderBottomColor: colors.border },
              ]}
            >
              <View style={settingsStyles.rowText}>
                <Text style={[styles.leagueAbbrev, { color: leagueTint(id, scheme) }]}>{id.toUpperCase()}</Text>
                <Text style={[settingsStyles.label, { color: colors.text }]}>{sports.leagueName(id)}</Text>
              </View>
              <Ionicons
                name={on ? "checkmark-circle" : "ellipse-outline"}
                size={26}
                color={on ? colors.accent : colors.muted}
                style={locked && styles.locked}
              />
            </Pressable>
          );
        })}
      </Section>
    </>
  );
}

/**
 * Tap teams to star them, in each followed league (a switch at the top with more than one); in a sport of players
 * (golf), players instead, from the season's points list. Each list is the Standings tab's cache entry for that
 * league, so this also loads that tab.
 */
function TeamsStep() {
  const colors = useColors();
  const sports = useSportsData();
  const current = useLeague();
  const { settings } = useSettings();
  const followed = followedLeagues(settings, current, sports.leagues());
  const [picked, setPicked] = useState(followed[0]);
  const league = followed.includes(picked) ? picked : followed[0];
  const players = sports.supports(league, "tournaments");
  // A tour with no points list (the LPGA's, the DP World Tour's on ESPN) has no list to pick players from here.
  const hasList = sports.supports(league, "standings");
  const standings = usePolled(`${league}:standings`, (o) => sports.getStandings(league, o), hasList);
  const groups = teamsByDivision(standings.data);
  const pointsRows = standings.data?.points?.rows ?? [];
  // Only the followed leagues' favourites: those kept from an unfollowed league are not on this step.
  const teamCount = followedFavorites(settings.favoriteTeams, followed).length;
  const playerCount = settings.favoritePlayers.filter((p) => followed.includes(p.league)).length;
  const count = teamCount + playerCount;
  const anyPlayers = followed.some((l) => sports.supports(l, "tournaments"));
  const onlyPlayers = followed.every((l) => sports.supports(l, "tournaments"));
  const what = onlyPlayers ? "players" : anyPlayers ? "teams and players" : "teams";
  const why = onlyPlayers
    ? "They show on the tournament cards on Scores, and you can get reminders before their tee times."
    : "Their games show first on Scores, and you can get reminders before their games.";

  return (
    <ScrollView contentContainerStyle={styles.teamsContent} keyboardShouldPersistTaps="handled">
      <View style={styles.padded}>
        <StepHeading
          title={`Pick your ${what}`}
          detail={count > 0 ? `${count} picked. ${why}` : `Tap as many as you like. ${why}`}
        />
      </View>
      {followed.length > 1 && (
        <Segmented
          options={followed.map((id) => ({ value: id, label: id.toUpperCase() }))}
          value={league}
          onChange={setPicked}
        />
      )}
      {!hasList ? (
        <View style={[styles.padded, styles.errorBox]}>
          <Text style={[styles.subtitle, { color: colors.text }]}>
            {`There's no ${sports.leagueName(league)} player list to pick from. Star players later on their pages, from a tournament's leaderboard.`}
          </Text>
        </View>
      ) : standings.loading ? (
        players ? (
          <ListSkeleton rows={8} />
        ) : (
          <TeamGridSkeleton />
        )
      ) : (players ? pointsRows.length === 0 : groups.length === 0) ? (
        <View style={[styles.padded, styles.errorBox]}>
          <Text style={[styles.subtitle, { color: colors.text }]}>
            {players
              ? "Couldn't load the players. Check your connection, or skip this step and star players later on their pages."
              : "Couldn't load the teams. Check your connection, or skip this step and star teams later on their team pages."}
          </Text>
          <Pressable onPress={standings.refresh} accessibilityRole="button" hitSlop={8}>
            <Text style={[styles.link, { color: colors.accent }]}>Try again</Text>
          </Pressable>
        </View>
      ) : players ? (
        <PlayerPicker rows={pointsRows} title={standings.data?.points?.title} />
      ) : (
        groups.map((group) => (
          <View key={`${group.conference ?? ""}|${group.title}`}>
            <Text
              accessibilityRole="header"
              style={[settingsStyles.sectionTitle, styles.groupTitle, { color: colors.muted }]}
            >
              {group.title.toUpperCase()}
            </Text>
            <View style={styles.grid}>
              {group.teams.map((team) => (
                <TeamTile key={team.id} team={team} />
              ))}
            </View>
          </View>
        ))
      )}
    </ScrollView>
  );
}

/** Golf's players to star: the season's points list (the FedEx Cup), filtered by a search. */
function PlayerPicker({ rows, title }: { rows: PointsRow[]; title?: string }) {
  const colors = useColors();
  const { settings, toggleFavoritePlayer } = useSettings();
  const [query, setQuery] = useState("");
  const shown = filterPlayers(rows, query);
  return (
    <View style={styles.padded}>
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Search players"
        placeholderTextColor={colors.muted}
        autoCorrect={false}
        style={[styles.search, { color: colors.text, backgroundColor: colors.card, borderColor: colors.cardBorder }]}
        accessibilityLabel="Search players"
      />
      {title && (
        <Text style={[settingsStyles.sectionTitle, styles.playersTitle, { color: colors.muted }]}>
          {`TOP OF THE ${title}`.toUpperCase()}
        </Text>
      )}
      <View style={[styles.playerList, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
        {shown.length === 0 ? (
          <Text style={[styles.playerEmpty, { color: colors.muted }]}>No player by that name in the list.</Text>
        ) : (
          shown.map((row, i) => {
            const on = isFavoritePlayer(settings.favoritePlayers, row.player);
            return (
              <Pressable
                key={row.player.id}
                onPress={() => toggleFavoritePlayer(row.player)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                accessibilityLabel={`${row.player.name}${row.player.country ? `, ${row.player.country}` : ""}`}
                style={[styles.playerRow, i > 0 && { borderTopColor: colors.border, borderTopWidth: DIVIDER }]}
              >
                <Text style={[styles.playerRank, { color: colors.muted }]}>{row.rank}</Text>
                <Flag player={row.player} />
                <Text numberOfLines={1} style={[styles.playerName, { color: colors.text }, on && styles.playerOn]}>
                  {row.player.name}
                </Text>
                <Ionicons name={on ? "star" : "star-outline"} size={20} color={on ? colors.accent : colors.muted} />
              </Pressable>
            );
          })
        )}
      </View>
    </View>
  );
}

function TeamTile({ team }: { team: Team }) {
  const colors = useColors();
  const { settings, toggleFavoriteTeam } = useSettings();
  const picked = isFavorite(favoritesFor(team.league, settings.favoriteTeams), team.id);
  return (
    <Pressable
      onPress={() => toggleFavoriteTeam(team.league, team.id)}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: picked }}
      accessibilityLabel={team.name}
      style={styles.tile}
    >
      <View style={[styles.tileRing, { borderColor: picked ? colors.accent : "transparent" }]}>
        <TeamLogo team={team} size={44} />
        {picked && (
          <View style={[styles.tileStar, { backgroundColor: colors.accent, borderColor: colors.background }]}>
            <Ionicons name="star" size={11} color={colors.onAccent} />
          </View>
        )}
      </View>
      <Text style={[styles.tileLabel, { color: picked ? colors.text : colors.muted }]}>{team.abbrev}</Text>
    </Pressable>
  );
}

function LookStep() {
  const colors = useColors();
  const { settings, update } = useSettings();
  return (
    <>
      <StepHeading title="Make it yours" detail="Changes show right away, on this screen too." />
      <Section title="Theme">
        <View style={[settingsStyles.row, settingsStyles.divider, { borderBottomColor: colors.border }]}>
          <View style={styles.flex}>
            <Segmented options={THEME_OPTIONS} value={settings.theme} onChange={(theme) => update({ theme })} />
          </View>
        </View>
        <ToggleRow
          label="Pure black (OLED)"
          detail="A black background whenever the app is dark. Saves battery on OLED screens."
          value={settings.pureBlack}
          onChange={(pureBlack) => update({ pureBlack })}
        />
        <AccentPicker value={settings.accent} onChange={(accent) => update({ accent })} last />
      </Section>
    </>
  );
}

const LEAD_OPTIONS = REMINDER_LEADS.map((n) => ({ value: String(n), label: `${n} min` }));

/**
 * Notifications for the teams just picked: the main switches for game start reminders and live scores, then each
 * team with its own switches, the same cards as Settings › Favourites (FavoriteTeamsList), so a team can be
 * left out of either.
 */
function NotificationsStep() {
  const colors = useColors();
  const { settings, update } = useSettings();
  const { setReminders, setLiveScores, permissionDenied } = useReminderToggle();
  const teams = settings.favoriteTeams.length;
  const players = settings.favoritePlayers.length;
  const favorites = teams + players;
  const liveAvailable = liveTrackingAvailable();
  return (
    <>
      <StepHeading
        title="Notifications"
        detail="Both off unless you turn them on. Then choose which of your teams each one covers."
      />
      <Section title="Notifications">
        <ToggleRow
          label="Game start reminders"
          detail={reminderHint(teams, permissionDenied, players)}
          value={settings.remindersEnabled}
          onChange={setReminders}
          // Only asks for the notification permission when switched on, and only with a team to remind about.
          disabled={favorites === 0 && !settings.remindersEnabled}
        />
        {settings.remindersEnabled && (
          <View style={[settingsStyles.row, settingsStyles.divider, { borderBottomColor: colors.border }]}>
            <Text style={[settingsStyles.label, { color: colors.text }]}>Remind me</Text>
            <View style={styles.flex}>
              <Segmented
                options={LEAD_OPTIONS}
                value={String(settings.reminderLeadMinutes)}
                onChange={(v) => update({ reminderLeadMinutes: Number(v) as ReminderLead })}
              />
            </View>
          </View>
        )}
        {/* As in Settings: asks for the notification permission when switched on, and needs a team to follow. */}
        <ToggleRow
          label="Live scores"
          detail={liveHint(teams, liveAvailable, permissionDenied, settings.spoilerShield, players)}
          value={liveAvailable && settings.liveScores}
          onChange={setLiveScores}
          disabled={!liveAvailable || (favorites === 0 && !settings.liveScores)}
          last
        />
      </Section>
      {favorites > 0 && (
        <Text
          style={[settingsStyles.sectionTitle, styles.teamsTitle, { color: colors.muted }]}
          accessibilityRole="header"
        >
          {teams === 0 ? "YOUR PLAYERS" : players === 0 ? "YOUR TEAMS" : "YOUR TEAMS AND PLAYERS"}
        </Text>
      )}
      <FavoriteTeamsList inSetup />
    </>
  );
}

function OptionsStep() {
  const colors = useColors();
  const { settings, update } = useSettings();
  return (
    <>
      <StepHeading title="Game options" detail="Off unless you turn it on." />
      <Section title="Spoilers">
        <ToggleRow
          label="Spoiler shield"
          detail="Hides scores and box scores until you tap Show. Useful for watching games on delay."
          value={settings.spoilerShield}
          onChange={(spoilerShield) => update({ spoilerShield })}
          last
        />
      </Section>
      <Section title="TV channels">
        <View style={settingsStyles.row}>
          <View style={settingsStyles.rowText}>
            <Text style={[settingsStyles.label, { color: colors.text }]}>Show channels for</Text>
            <Text style={[settingsStyles.detail, { color: colors.muted }]}>Auto uses your phone's region.</Text>
          </View>
        </View>
        <Segmented
          options={TV_REGION_OPTIONS}
          value={settings.tvRegion}
          onChange={(tvRegion) => update({ tvRegion })}
        />
      </Section>
    </>
  );
}

function DoneStep() {
  const colors = useColors();
  const sports = useSportsData();
  const { settings } = useSettings();
  const followed = followedLeagues(settings, useLeague(), sports.leagues());
  // The followed leagues' teams; teams in a league unfollowed here are kept, and the note says so.
  const teams = followedFavorites(settings.favoriteTeams, followed);
  const players = settings.favoritePlayers.filter((p) => followed.includes(p.league));
  const following = [
    teams.length > 0 ? favoritesLabel(teams) : "",
    players.length > 0 ? favoritePlayersLabel(players) : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const kept = keptNote(keptLeagues(settings.favoriteTeams, followed));
  return (
    <View style={styles.centered}>
      <View style={[styles.badge, { backgroundColor: colors.accent }]}>
        <Ionicons name="checkmark" size={44} color={colors.onAccent} />
      </View>
      <StepHeading
        title="You're all set"
        detail={
          following
            ? `Following ${following}. Change this or anything else in Settings.`
            : "Star a team any time on its team page. Everything else is in Settings."
        }
      />
      {kept && <Text style={[styles.subtitle, styles.centerText, { color: colors.muted }]}>{kept}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  topBar: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, height: 52 },
  topSide: { width: 96, flexDirection: "row" },
  topRight: { justifyContent: "flex-end" },
  dots: { flex: 1, flexDirection: "row", justifyContent: "center", gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  link: { fontSize: 15, fontWeight: "600" },
  content: { padding: 16, gap: 20, flexGrow: 1 },
  teamsContent: { paddingVertical: 16, gap: 4 },
  padded: { paddingHorizontal: 16 },
  centered: { flex: 1, alignItems: "center", justifyContent: "center", gap: 20, paddingHorizontal: 8 },
  centerText: { textAlign: "center" },
  badge: { width: 88, height: 88, borderRadius: 44, alignItems: "center", justifyContent: "center" },
  heading: { gap: 8 },
  title: { fontSize: 26, fontWeight: "700" },
  subtitle: { fontSize: 15, lineHeight: 21 },
  errorBox: { gap: 12, marginTop: 16 },
  groupTitle: { marginHorizontal: 20, marginTop: 16, marginBottom: 2 },
  grid: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: 8 },
  tile: { width: "25%", alignItems: "center", gap: 6, paddingVertical: 10 },
  tileRing: { borderRadius: 999, borderWidth: 2, padding: 4 },
  tileStar: {
    position: "absolute",
    right: -2,
    top: -2,
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  tileLabel: { fontSize: 13, fontWeight: "600" },
  leagueAbbrev: { fontSize: 12, fontWeight: "700", letterSpacing: 0.5 },
  locked: { opacity: 0.55 },
  teamsTitle: { marginBottom: -12 },
  search: { borderWidth: DIVIDER, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
  playersTitle: { marginTop: 16, marginBottom: 6, marginHorizontal: 4 },
  playerList: { borderWidth: DIVIDER, borderRadius: 12, overflow: "hidden" },
  playerRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, minHeight: 48 },
  playerRank: { width: 26, fontSize: 13, fontWeight: "600" },
  playerName: { flex: 1, fontSize: 15 },
  playerOn: { fontWeight: "700" },
  playerEmpty: { padding: 16, fontSize: 14 },
  footer: { paddingHorizontal: 16, paddingTop: 12, borderTopWidth: DIVIDER },
  primary: { borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  primaryText: { fontSize: 16, fontWeight: "700" },
});
