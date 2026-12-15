/** ESPN's NHL scoreboard, read only for the probable goalies (the NHL API does not name them before a game). */
export const ESPN_SCOREBOARD_URL = "https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/scoreboard";

/**
 * ESPN's team codes that differ from the NHL's, which are the app's team ids; the other 27 are the same. Checked on
 * 2026-12-07 against ESPN's team list and the NHL standings.
 */
export const ESPN_TEAM_CODES: Readonly<Record<string, string>> = {
  LA: "LAK",
  NJ: "NJD",
  SJ: "SJS",
  TB: "TBL",
  UTAH: "UTA",
};
