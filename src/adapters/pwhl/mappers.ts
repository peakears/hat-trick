// Raw ESPN PWHL responses to domain types (pure). Only an adapter may touch the raw shapes.
import type {
  Game,
  GameClock,
  GameSide,
  GameStatus,
  PeriodScore,
  StandingRow,
  Standings,
  StandingsGroup,
  Team,
  TeamDetail,
} from "../../domain";
import { compact } from "../espn/compact";
import { periodsMatchingScore, withUpcomingPeriods } from "../periods";
import { LEAGUE, OVERTIME_PERIODS, REGULATION_PERIODS, SCORE_TERMS, TEAM_GAMES_SHOWN } from "./constants";
import type { RawEvent, RawScoreboard, RawStandings, RawStandingsEntry, RawTeamSchedule } from "./raw-types";

// ---------- Scores ----------

type RawFormat = RawEvent["competitions"][number]["format"];
type RawCompetitor = RawEvent["competitions"][number]["competitors"][number];
/** A status as the scoreboard sends it; the team schedule's is the same. */
type RawStatus = RawEvent["status"];

const ORDINALS = ["1st", "2nd", "3rd"];

/** Periods in regulation, and the shootout's number: the period after the overtime, when the game has one. */
function shape(format: RawFormat) {
  const regulation = format?.regulation.periods ?? REGULATION_PERIODS;
  const overtime = format?.overtime.periods ?? OVERTIME_PERIODS;
  // The regular season has a shootout; the playoffs (not seen yet) are overtimes until a goal.
  const shootout = (format?.shootout?.periods ?? 1) > 0 ? regulation + overtime + 1 : undefined;
  return { regulation, shootout };
}

/** "1st", "2nd", "3rd", then "OT" (the playoffs' later ones "2OT", ...) and the shootout "SO". */
export function periodLabel(period: number, format?: RawFormat): string {
  const { regulation, shootout } = shape(format);
  if (period <= regulation) return ORDINALS[period - 1] ?? `${period}th`;
  if (period === shootout) return "SO";
  return period === regulation + 1 ? "OT" : `${period - regulation}OT`;
}

/** ESPN's status names that mean the game will not be played as scheduled. */
const NOT_PLAYED = new Set(["STATUS_POSTPONED", "STATUS_CANCELED", "STATUS_SUSPENDED"]);

function gameStatus(status: RawStatus): GameStatus {
  if (NOT_PLAYED.has(status.type.name)) return "postponed";
  switch (status.type.state) {
    case "pre":
      return "scheduled";
    case "in":
      return "live";
    case "post":
      return "final";
  }
}

/** While live: the period and its clock. Between periods ("STATUS_END_PERIOD", assumed: none seen yet) there is none. */
function gameClock({ period, displayClock, type }: RawStatus, format: RawFormat): GameClock {
  const label = periodLabel(period, format);
  if (type.name === "STATUS_END_PERIOD") return { period, label, intermission: true };
  return { period, label, timeRemaining: displayClock };
}

/** How a final was decided: the status says ("Final/SO", "Final/OT"); without it, by the period it ended in. */
function ending(status: RawStatus, format: RawFormat): Game["endedIn"] {
  const { regulation, shootout } = shape(format);
  if (status.period <= regulation) return "regulation";
  const detail = status.type.detail;
  if (detail !== undefined ? /SO$/.test(detail) : status.period === shootout) return "shootout";
  return "overtime";
}

function team(raw: RawCompetitor["team"]): Team {
  return {
    id: raw.abbreviation,
    league: LEAGUE,
    name: raw.displayName,
    shortName: raw.shortDisplayName,
    abbrev: raw.abbreviation,
    logoUrl: raw.logo,
  };
}

/**
 * ESPN's record is W-OTW-OTL-L ("1-1-1-0"); the app's hockey record is W-L-OT, an overtime win counting as a win.
 * Anything else is passed on as it is.
 */
export function record(summary: string): string {
  const m = /^(\d+)-(\d+)-(\d+)-(\d+)$/.exec(summary);
  return m ? `${Number(m[1]) + Number(m[2])}-${m[4]}-${m[3]}` : summary;
}

/** Each period's goals, from both teams' linescores, while live or final. */
function periods(game: Game, competitors: RawCompetitor[], format: RawFormat): PeriodScore[] | undefined {
  if (game.status !== "live" && game.status !== "final") return undefined;
  const lines = (homeAway: "home" | "away") => competitors.find((c) => c.homeAway === homeAway)?.linescores ?? [];
  const [away, home] = [lines("away"), lines("home")];
  if (away.length !== home.length) return undefined;
  const list = away.map((a, i) => ({ label: periodLabel(a.period, format), away: a.value, home: home[i].value }));
  const checked = periodsMatchingScore(list, game.away, game.home);
  return checked && game.status === "live"
    ? withUpcomingPeriods(checked, shape(format).regulation, (n) => periodLabel(n, format))
    : checked;
}

export function mapGame(event: RawEvent): Game {
  const competition = event.competitions[0];
  const status = gameStatus(event.status);
  const side = (homeAway: "home" | "away"): GameSide => {
    const c = competition.competitors.find((x) => x.homeAway === homeAway);
    if (!c) throw new Error(`game ${event.id} has no ${homeAway} team`);
    const score = Number(c.score);
    const total = c.records?.find((r) => r.type === "total")?.summary;
    return {
      team: team(c.team),
      score: status === "scheduled" || status === "postponed" || !Number.isFinite(score) ? null : score,
      // Only before the start, as the domain says: after it the record includes this game.
      record: status === "scheduled" && total ? record(total) : undefined,
    };
  };
  const game: Game = {
    id: event.id,
    league: LEAGUE,
    // "2026-12-16T00:00Z" has no seconds; normalize to the full form the rest of the app expects.
    startTime: new Date(event.date).toISOString(),
    status,
    home: side("home"),
    away: side("away"),
  };
  const format = competition.format;
  if (status === "live") game.clock = gameClock(event.status, format);
  if (status === "final") game.endedIn = ending(event.status, format);
  const list = periods(game, competition.competitors, format);
  if (list) game.periods = list;
  return game;
}

export function mapScoreboard(raw: RawScoreboard): Game[] {
  return compact(raw.events.map(mapGame));
}

// ---------- Standings ----------

function stat(entry: RawStandingsEntry, name: string): RawStandingsEntry["stats"][number] | undefined {
  return entry.stats.find((s) => s.name === name);
}

/**
 * ESPN's `wins` are regulation wins and `OTWins` the overtime and shootout ones, so the app's wins are the two
 * together, its OT losses `OTLosses`, and its losses the regulation ones. Games played from the stats too, or the sum.
 */
function standingRow(entry: RawStandingsEntry, rank: number, conferenceName: string): StandingRow {
  // raw-types.ts makes wins and losses core: a response without them fails validation.
  const regulationWins = stat(entry, "wins")!.value!;
  const losses = stat(entry, "losses")!.value!;
  const overtimeWins = stat(entry, "OTWins")?.value ?? 0;
  const otLosses = stat(entry, "OTLosses")?.value ?? 0;
  return {
    team: {
      id: entry.team.abbreviation,
      league: LEAGUE,
      name: entry.team.displayName,
      shortName: entry.team.shortDisplayName,
      abbrev: entry.team.abbreviation,
      logoUrl: entry.team.logos?.[0]?.href,
    },
    rank,
    gamesPlayed: stat(entry, "gamesPlayed")?.value ?? regulationWins + overtimeWins + otLosses + losses,
    wins: regulationWins + overtimeWins,
    losses,
    otLosses,
    points: stat(entry, "points")?.value,
    streak: stat(entry, "streak")?.displayValue,
    goalsFor: stat(entry, "pointsFor")?.value,
    goalsAgainst: stat(entry, "pointsAgainst")?.value,
    goalDifferential: stat(entry, "pointDifferential")?.value,
    conferenceName,
  };
}

/**
 * Conferences as groups, each best first: by points, then regulation wins (the more of them the better), then goal
 * difference. ESPN's own order is by points only. League rank is the same order across conferences.
 */
export function mapStandings(raw: RawStandings, now: Date): Standings {
  const points = (e: RawStandingsEntry) => stat(e, "points")?.value ?? 0;
  const regulationWins = (e: RawStandingsEntry) => stat(e, "wins")?.value ?? 0;
  const difference = (e: RawStandingsEntry) => stat(e, "pointDifferential")?.value ?? 0;
  const order = (a: RawStandingsEntry, b: RawStandingsEntry) =>
    points(b) - points(a) || regulationWins(b) - regulationWins(a) || difference(b) - difference(a);

  const groups: StandingsGroup[] = raw.children.map((conference) => {
    const rows = [...conference.standings.entries].sort(order).map((e, i) => {
      const row = standingRow(e, i + 1, conference.name);
      row.conferenceRank = i + 1;
      return row;
    });
    return { name: conference.name, rows };
  });
  const all = raw.children.flatMap((c) => c.standings.entries);
  const byTeam = new Map(all.map((e) => [e.team.abbreviation, e]));
  [...groups.flatMap((g) => g.rows)]
    .sort((a, b) => order(byTeam.get(a.team.id)!, byTeam.get(b.team.id)!))
    .forEach((row, i) => (row.leagueRank = i + 1));
  return compact({ league: LEAGUE, groups, scoreTerms: SCORE_TERMS, updatedAt: now.toISOString() });
}

// ---------- Team page ----------

type RawScheduleEvent = NonNullable<RawTeamSchedule["events"]>[number];

function scheduleGame(e: RawScheduleEvent): Game {
  const c = e.competitions[0];
  const status = gameStatus(c.status);
  const side = (homeAway: "home" | "away"): GameSide => {
    const x = c.competitors.find((y) => y.homeAway === homeAway);
    if (!x) throw new Error(`game ${e.id} has no ${homeAway} team`);
    const score = x.score?.value;
    return {
      team: {
        id: x.team.abbreviation,
        league: LEAGUE,
        name: x.team.displayName,
        shortName: x.team.shortDisplayName,
        abbrev: x.team.abbreviation,
        logoUrl: x.team.logos?.[0]?.href,
      },
      score: status === "scheduled" || status === "postponed" || score === undefined ? null : score,
    };
  };
  const game: Game = {
    id: e.id,
    league: LEAGUE,
    startTime: new Date(e.date).toISOString(),
    status,
    home: side("home"),
    away: side("away"),
  };
  if (status === "live") game.clock = gameClock(c.status, undefined);
  if (status === "final") game.endedIn = ending(c.status, undefined);
  return game;
}

/**
 * The team page's games: the last few played (newest first) and the next few (soonest first). The PWHL's team
 * statistics and roster are empty on ESPN, so the page has no stat tables, and no event names an arena.
 */
export function mapTeamSchedule(raw: RawTeamSchedule): Pick<TeamDetail, "recent" | "upcoming"> {
  const games = (raw.events ?? []).map(scheduleGame).sort((a, b) => Date.parse(a.startTime) - Date.parse(b.startTime));
  return compact({
    recent: games
      .filter((g) => g.status === "final" || g.status === "live")
      .slice(-TEAM_GAMES_SHOWN)
      .reverse(),
    upcoming: games.filter((g) => g.status === "scheduled").slice(0, TEAM_GAMES_SHOWN),
  });
}
