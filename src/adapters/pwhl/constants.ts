// ESPN's unofficial, keyless site API, the same hosts as the NBA's and NFL's: the scoreboard and team pages on site/v2,
// standings on apis/v2 (site/v2 standings is a 404). Shapes: raw-types.ts; notes: CLAUDE.md.
export const LEAGUE = "pwhl" as const;

export const SITE_URL = "https://site.api.espn.com/apis/site/v2/sports/hockey/pwhl";
export const STANDINGS_URL = "https://site.api.espn.com/apis/v2/sports/hockey/pwhl/standings";

/** Periods in regulation, and the overtimes and shootout a game can have: what the scoreboard's `format` says when it is missing. */
export const REGULATION_PERIODS = 3;
export const OVERTIME_PERIODS = 1;

/** Standings: the words for goals scored and allowed (Standings.scoreTerms). */
export const SCORE_TERMS = { for: "GF", against: "GA", difference: "Goal diff" };

/** Games shown under a team page's Recent and Upcoming. */
export const TEAM_GAMES_SHOWN = 5;
