// ESPN's unofficial, keyless golf API, the same for every tour under its slug: the season calendar from the site/v2
// scoreboard, a tournament's leaderboard and a player's scorecard from site.web's golf leaderboard, and season stats
// (FedEx Cup points and the leader boards, the PGA Tour's only) from the "common" v3 API. Shapes: raw-types.ts; notes:
// CLAUDE.md.
import type { LeagueId, StandingsBand, StatColumn } from "../../domain";

/** One golf tour on ESPN: the same endpoints, under the tour's slug. */
export interface GolfTour {
  /** The app's league id. */
  league: LeagueId;
  /** ESPN's name for the tour in its URLs ("eur" for the DP World Tour). */
  slug: string;
  name: string;
  /** In error messages ("LPGA API returned 503"). */
  short: string;
  /** The player overview's season split that is this tour's, shown as the season tiles; absent: none is. */
  seasonSplit?: string;
  /** The tour's points race, as the player page's rank list names it; absent: the race is not listed. */
  pointsName?: string;
}

export const PGA_TOUR = {
  league: "pga",
  slug: "pga",
  name: "PGA Tour",
  short: "PGA",
  seasonSplit: "PGA Tour",
  pointsName: "FedEx Cup points",
} as const satisfies GolfTour;

export const LPGA_TOUR = {
  league: "lpga",
  slug: "lpga",
  name: "LPGA Tour",
  short: "LPGA",
  seasonSplit: "LPGA",
} as const satisfies GolfTour;

/** ESPN files the DP World Tour's players' season under "PGA Tour" only, so it has no season split of its own. */
export const DP_WORLD_TOUR = {
  league: "dpwt",
  slug: "eur",
  name: "DP World Tour",
  short: "DP World Tour",
} as const satisfies GolfTour;

const SITE = "https://site.api.espn.com/apis/site/v2/sports/golf";
const WEB = "https://site.web.api.espn.com/apis";

/** The scoreboard; only its `leagues[0].calendar` is read (see calendar in adapter.ts). */
export const scoreboardUrl = (tour: GolfTour) => `${SITE}/${tour.slug}/scoreboard`;
/** `?league=<slug>&event=<id>`: the leaderboard, without hole-by-hole scores. */
export const LEADERBOARD_URL = `${WEB}/site/v2/sports/golf/leaderboard`;
/** `/<event>/playersummary?player=<id>`: one player's holes, round by round. */
export const playerSummaryUrl = (tour: GolfTour) => `${WEB}/site/v2/sports/golf/${tour.slug}/leaderboard`;
/** `/<id>?region=us&lang=en` (bio) and `/<id>/overview` (season, ranks, recent events): the player page. */
export const athletesUrl = (tour: GolfTour) => `${WEB}/common/v3/sports/golf/${tour.slug}/athletes`;
/** Season stats: the PGA Tour's only (the LPGA's and the DP World Tour's come back empty). */
export const STATS_URL = `${WEB}/common/v3/sports/golf/pga/statistics/byathlete`;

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
export const PLAYER_RANKS: readonly { name: string; label?: string; percent?: boolean; points?: true }[] = [
  { name: "cupPoints", points: true }, // named after the tour's race (pointsName), left out without one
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
