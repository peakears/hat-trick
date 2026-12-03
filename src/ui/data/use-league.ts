import type { LeagueId } from "../../domain";
import { pickLeague } from "./league";
import { shownLeagues } from "../leagues/followed";
import { useSettings } from "../settings/settings-context";
import { useSportsData } from "./sports-data-context";

/** The leagues the tabs show, in the user's order (Settings › Leagues). */
export function useShownLeagues(): LeagueId[] {
  const { settings } = useSettings();
  return shownLeagues(useSportsData().leagues(), settings);
}

/** The league the Scores, Standings and Leaders tabs show: the one picked, if it is shown, else the first shown. */
export function useLeague(): LeagueId {
  const { settings } = useSettings();
  return pickLeague(settings.league, useShownLeagues());
}
