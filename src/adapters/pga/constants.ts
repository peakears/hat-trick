// ESPN's unofficial, keyless golf API: the season calendar from the site/v2 scoreboard, a tournament's leaderboard
// and a player's scorecard from site.web's golf leaderboard, and season stats (FedEx Cup points and the leader boards)
// from the "common" v3 API. Shapes: raw-types.ts; notes: CLAUDE.md.
import type { StandingsBand, StatColumn } from "../../domain";

export const LEAGUE = "pga" as const;

/** The scoreboard; only its `leagues[0].calendar` is read (see calendarUrl in adapter.ts). */
export const SCOREBOARD_URL = "https://site.api.espn.com/apis/site/v2/sports/golf/pga/scoreboard";
/** `?league=pga&event=<id>`: the leaderboard, without hole-by-hole scores. */
export const LEADERBOARD_URL = "https://site.web.api.espn.com/apis/site/v2/sports/golf/leaderboard";
/** `/<event>/playersummary?player=<id>`: one player's holes, round by round. */
export const PLAYER_SUMMARY_URL = "https://site.web.api.espn.com/apis/site/v2/sports/golf/pga/leaderboard";
/** `/<id>?region=us&lang=en` (bio) and `/<id>/overview` (season, ranks, recent events): the player page. */
export const ATHLETES_URL = "https://site.web.api.espn.com/apis/common/v3/sports/golf/pga/athletes";
export const STATS_URL = "https://site.web.api.espn.com/apis/common/v3/sports/golf/pga/statistics/byathlete";

/**
 * Every board, by the stat's name in the "general" group. `ascending`: lower is better (scoring average), so the
 * board is sorted that way. Percentages come as 0-100 and are sent as fractions (`format: "percent"`).
 */
export const LEADER_CATEGORIES: readonly {
  category: string;
  label: string;
  decimals?: number;
  ascending?: boolean;
  percent?: boolean;
  money?: boolean;
}[] = [
  { category: "scoringAverage", label: "Scoring average", decimals: 2, ascending: true },
  { category: "amount", label: "Earnings", decimals: 0, money: true },
  { category: "birdiesPerRound", label: "Birdies per round", decimals: 2 },
  { category: "yardsPerDrive", label: "Driving distance", decimals: 1 },
  { category: "driveAccuracyPct", label: "Driving accuracy", decimals: 1, percent: true },
  { category: "greensInRegPct", label: "Greens in regulation", decimals: 1, percent: true },
];

/** Players per board when the query sets no limit. */
export const DEFAULT_LEADER_LIMIT = 20;

/** Players in the FedEx Cup list: the 70 who make the playoffs and the next 30. */
export const POINTS_LIMIT = 100;

/** What a FedEx Cup position means at the end of the regular season: the top 70 play the playoffs. */
export const POINTS_BANDS: StandingsBand[] = [{ label: "Playoffs", through: 70 }, { label: "Out" }];

/** Rounds in a tournament when the leaderboard does not say. */
export const DEFAULT_ROUNDS = 4;

/** How long the season calendar is kept in memory between requests: events are added or moved rarely. */
export const CALENDAR_TTL_MS = 6 * 60 * 60 * 1000;

/** The overview's season labels as the player page shows them; a label not listed is left out. */
export const PLAYER_SEASON_LABELS: Readonly<Record<string, string>> = {
  EVENTS: "Events",
  CUTS: "Cuts made",
  TOP10: "Top 10s",
  WINS: "Wins",
  AVG: "Scoring avg",
  EARNINGS: "Earnings",
};

/** The ranks the player page lists, by stat name, in this order (the overview's and the bio's ranked stats). */
export const PLAYER_RANKS: readonly { name: string; label: string; percent?: boolean }[] = [
  { name: "cupPoints", label: "FedEx Cup points" },
  { name: "scoringAverage", label: "Scoring average" },
  { name: "amount", label: "Earnings" },
  { name: "birdiesPerRound", label: "Birdies per round" },
  { name: "yardsPerDrive", label: "Driving distance" },
  { name: "driveAccuracyPct", label: "Driving accuracy", percent: true },
  { name: "puttsGirAvg", label: "Putts per green hit" },
];

/** The recent tournaments table. */
export const RECENT_COLUMNS: StatColumn[] = [
  { key: "pos", label: "POS" },
  { key: "toPar", label: "TOT" },
  { key: "earnings", label: "EARNINGS" },
];
