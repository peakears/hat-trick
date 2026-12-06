import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import { addDays, scoresToday } from "../common/format";
import { planReminders, planTeeTimeReminders } from "./reminders";
import { outsideQuietHours } from "./quiet-hours";
import { applyReminders, cancelAllReminders, hasReminderPermission } from "./reminders-native";
import { useSettings } from "../settings/settings-context";
import { NHL, useSportsData } from "../data/sports-data-context";
import { favoriteLeague, leaguesWithFavorites } from "../team/favorites";
import { playerKey } from "../player/favorite-players";
import { favoritesWithAlert } from "./team-alerts";
import { gameRoute, tournamentRoute } from "../common/routes";

/** The leagues of `league:id` keys, in order. */
const leaguesOf = (keys: readonly string[]) => [...new Set(keys.map(favoriteLeague))];

/** How many days ahead to look for favourite teams' games (today plus the next six). */
const LOOKAHEAD_DAYS = 7;

/**
 * Keeps the scheduled game start (and tee time) reminders in step with the settings and the schedule. Re-checks
 * when a setting changes and each time the app comes to the foreground, which also picks up
 * postponed or rescheduled games. Mount once, inside the settings and sports data providers.
 */
export function useReminderSync(): void {
  const sports = useSportsData();
  const { settings, loaded } = useSettings();
  const { remindersEnabled, reminderLeadMinutes, quietHours, quietStart, quietEnd } = settings;
  // Every league's favourites, less those whose reminders are switched off in Settings.
  const favoriteTeams = useMemo(
    () => favoritesWithAlert(settings.favoriteTeams, settings.teamAlerts, "reminders"),
    [settings.favoriteTeams, settings.teamAlerts],
  );
  // Favourite players (golf), as `league:id` keys, less those whose reminders are off.
  const favoritePlayers = useMemo(
    () => favoritesWithAlert(settings.favoritePlayers.map(playerKey), settings.playerAlerts, "reminders"),
    [settings.favoritePlayers, settings.playerAlerts],
  );
  const [foregrounded, setForegrounded] = useState(0);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") setForegrounded((n) => n + 1);
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    // Before the stored settings load they are defaults (reminders off), which would cancel everything.
    if (!loaded) return;
    let cancelled = false;
    async function sync() {
      if (!remindersEnabled || (favoriteTeams.length === 0 && favoritePlayers.length === 0)) {
        await cancelAllReminders();
        return;
      }
      // Without the permission, scheduling would silently do nothing.
      if (!(await hasReminderPermission())) return;

      const first = scoresToday();
      const dates = Array.from({ length: LOOKAHEAD_DAYS }, (_, i) => addDays(first, i));
      // Each league with a favourite, each day: the same cache entries as the Scores tab.
      const leagues = leaguesWithFavorites(favoriteTeams).filter((l) => sports.leagues().includes(l));
      // Golf: today's and tomorrow's tournaments (only the next round's tee times are posted), the Scores tab's entries.
      const playerLeagues = leaguesOf(favoritePlayers).filter(
        (l) => sports.leagues().includes(l) && sports.supports(l, "tournaments"),
      );
      const [results, events] = await Promise.all([
        Promise.allSettled(leagues.flatMap((league) => dates.map((d) => sports.getScores(league, d)))),
        Promise.allSettled(
          playerLeagues.flatMap((league) => dates.slice(0, 2).map((d) => sports.getTournaments(league, d))),
        ),
      ]);
      // If any day failed to load, keep what is scheduled rather than cancel reminders for games we could not see.
      if (cancelled || [...results, ...events].some((r) => r.status === "rejected")) return;

      const games = results.flatMap((r) => (r.status === "fulfilled" ? r.value.data : []));
      const tournaments = events.flatMap((r) => (r.status === "fulfilled" ? r.value.data : []));
      const term = (league: string) => sports.gameStartTerm(league);
      const now = Date.now();
      const planned = [
        ...planReminders(games, favoriteTeams, reminderLeadMinutes, now, term),
        ...planTeeTimeReminders(tournaments, favoritePlayers, reminderLeadMinutes, now),
      ].sort((a, b) => a.fireAt - b.fireAt || a.id.localeCompare(b.id));
      // None in quiet hours: they would wake you for a game you will not watch.
      await applyReminders(outsideQuietHours(planned, { quietHours, quietStart, quietEnd }));
    }
    sync().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [
    sports,
    loaded,
    remindersEnabled,
    favoriteTeams,
    favoritePlayers,
    reminderLeadMinutes,
    quietHours,
    quietStart,
    quietEnd,
    foregrounded,
  ]);
}

/** Opens the game when a reminder notification is tapped (including when it launched the app). */
export function useReminderTaps(): void {
  const router = useRouter();
  const response = Notifications.useLastNotificationResponse();
  const handled = useRef<string | null>(null);

  useEffect(() => {
    if (!response) return;
    const id = response.notification.request.identifier;
    if (handled.current === id) return;
    handled.current = id;
    const data = response.notification.request.content.data;
    const gameId = data?.gameId;
    // Reminders scheduled before they carried a league are the NHL's.
    const league = typeof data?.league === "string" ? data.league : NHL;
    // A tee time reminder opens the tournament's leaderboard.
    if (typeof data?.tournamentId === "string") router.push(tournamentRoute({ id: data.tournamentId, league }));
    else if (typeof gameId === "string") router.push(gameRoute({ id: gameId, league }));
  }, [response, router]);
}
