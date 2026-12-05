import { useRouter } from "expo-router";
import { useEffect } from "react";
import { AppState } from "react-native";
import { liveTrackingAvailable, onLiveNotificationTap } from "./live-tracker-native";
import { startLiveTracking, stopLiveTracking } from "./live-tracker-run";
import { gameRoute, tournamentRoute } from "../common/routes";
import { followTarget } from "./live-golf";
import { useSettings } from "../settings/settings-context";

/**
 * Starts the live score service when the app opens or comes back (including from a puck drop reminder), if a
 * favourite's game is live or about to start and the setting is on; stops it when the setting is turned off.
 * Also opens the game when a live score, goal or final notification is tapped. Mounted once, in the root layout.
 */
export function useLiveTracking(): void {
  const router = useRouter();
  const { settings, loaded } = useSettings();
  const { liveScores, favoriteTeams, favoritePlayers } = settings;

  useEffect(() => {
    if (!loaded || !liveTrackingAvailable()) return;
    if (!liveScores) {
      stopLiveTracking();
      return;
    }
    startLiveTracking().catch(() => {});
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") startLiveTracking().catch(() => {});
    });
    return () => subscription.remove();
  }, [loaded, liveScores, favoriteTeams, settings.teamAlerts, favoritePlayers, settings.playerAlerts]);

  // Notifications carry "league:game id" (followKey; a bare id is the NHL's) or "league:tournament:id" (golf).
  useEffect(
    () =>
      onLiveNotificationTap((key) => {
        const target = followTarget(key);
        router.push(target.kind === "tournament" ? tournamentRoute(target) : gameRoute(target));
      }),
    [router],
  );
}
