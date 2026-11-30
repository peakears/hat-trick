// NHL scores: teams, game state and clock, broadcasts, venue, the Scores card's periods and standout, special events.
import type {
  Broadcast,
  BroadcastMarket,
  Game,
  GameClock,
  GameEnding,
  GameSide,
  GameStandout,
  GameStatus,
  PeriodScore,
  SpecialEvents,
  Team,
  Venue,
} from "../../../domain";
import { periodsMatchingScore, withUpcomingPeriods } from "../../periods";
import { LEAGUE } from "../constants";
import type { RawBroadcast, RawGame, RawGoal, RawLanding, RawSchedule, RawTeam } from "../raw-types";
import { clock, ordinal, periodLabel } from "./common";

// Team ids are the three-letter abbreviation everywhere, because the
// standings endpoint has no numeric team id.
export function mapTeam(raw: RawTeam): Team {
  return {
    id: raw.abbrev,
    league: LEAGUE,
    name: raw.commonName?.default ?? raw.name?.default ?? raw.abbrev,
    abbrev: raw.abbrev,
    logoUrl: raw.logo,
  };
}

export function mapStatus(state: string): GameStatus {
  switch (state) {
    case "LIVE":
    case "CRIT":
      return "live";
    case "FINAL":
    case "OFF":
      return "final";
    case "PPD":
    case "SUSP":
      return "postponed";
    default:
      return "scheduled"; // FUT, PRE, and anything new
  }
}

function mapClock(raw: RawGame): GameClock | undefined {
  const pd = raw.periodDescriptor;
  if (!pd) return undefined;
  const label = pd.periodType === "SO" ? "SO" : pd.periodType === "OT" ? "OT" : ordinal(pd.number);
  // During an intermission the API's timeRemaining is the intermission countdown.
  const intermission = raw.clock?.inIntermission ?? false;
  return {
    period: pd.number,
    label,
    timeRemaining: intermission ? undefined : raw.clock?.timeRemaining,
    intermission,
    intermissionRemaining: intermission ? raw.clock?.timeRemaining : undefined,
  };
}

function mapEnding(raw: RawGame): GameEnding | undefined {
  switch (raw.gameOutcome?.lastPeriodType) {
    case "REG":
      return "regulation";
    case "OT":
      return "overtime";
    case "SO":
      return "shootout";
    default:
      return undefined;
  }
}

function mapSide(raw: RawTeam, status: GameStatus): GameSide {
  return {
    team: mapTeam(raw),
    score: status === "scheduled" ? null : (raw.score ?? 0),
    shotsOnGoal: raw.sog,
    record: raw.record,
  };
}

const MARKETS: Record<string, BroadcastMarket> = { N: "national", H: "home", A: "away" };

/** Keeps the league's order, drops listings with an unknown market or no name, and drops repeats. */
function mapBroadcasts(raw: RawBroadcast[] | undefined): Broadcast[] | undefined {
  if (!raw) return undefined;
  const seen = new Set<string>();
  const out: Broadcast[] = [];
  for (const b of raw) {
    const market = MARKETS[b.market];
    const network = b.network.trim();
    const country = b.countryCode.trim().toUpperCase();
    if (!market || !network || !country) continue;
    const key = `${country}|${market}|${network.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ network, country, market });
  }
  return out;
}

function mapVenue(raw: RawGame): Venue | undefined {
  const name = raw.venue?.default.trim();
  if (!name) return undefined;
  return { name, city: raw.venueLocation?.default.trim() || undefined };
}

export function mapGame(raw: RawGame): Game {
  const status = mapStatus(raw.gameState);
  const game: Game = {
    id: String(raw.id),
    league: LEAGUE,
    startTime: raw.startTimeUTC,
    status,
    clock: status === "live" ? mapClock(raw) : undefined,
    endedIn: status === "final" ? mapEnding(raw) : undefined,
    home: mapSide(raw.homeTeam, status),
    away: mapSide(raw.awayTeam, status),
    broadcasts: mapBroadcasts(raw.tvBroadcasts),
    venue: mapVenue(raw),
    specialEvent: specialEventName(raw.specialEvent),
  };
  // Only /score lists the goals, so only the Scores list has periods and a standout.
  if (raw.goals && (status === "live" || status === "final")) {
    const periods = goalPeriods(raw, game);
    if (periods) game.periods = periods;
    const standout = goalStandout(raw.goals);
    if (standout) game.standout = standout;
  }
  return game;
}

/**
 * Each period's goals, from the goal list, up to the period being played (or the last one played). A period with no
 * goals is 0-0. A shootout is one more period, worth one to the winner: what the score has beyond the other periods.
 */
function goalPeriods(raw: RawGame, game: Game): PeriodScore[] | undefined {
  const goals = raw.goals ?? [];
  const last = raw.periodDescriptor?.number ?? Math.max(0, ...goals.map((g) => g.period));
  const maxRegulation = raw.periodDescriptor?.maxRegulationPeriods ?? 3;
  const periods: PeriodScore[] = [];
  for (let period = 1; period <= last; period++) {
    const descriptor =
      period === raw.periodDescriptor?.number
        ? raw.periodDescriptor
        : { periodType: period <= maxRegulation ? "REG" : "OT", maxRegulationPeriods: maxRegulation };
    const label = periodLabel(period, descriptor);
    if (descriptor.periodType === "SO") {
      const sum = (side: "away" | "home") => periods.reduce((total, p) => total + (p[side] ?? 0), 0);
      const away = (game.away.score ?? 0) - sum("away");
      const home = (game.home.score ?? 0) - sum("home");
      if (away + home !== 1 || away < 0 || home < 0) return undefined;
      periods.push({ label, away, home });
      continue;
    }
    const inPeriod = goals.filter((g) => g.period === period);
    periods.push({
      label,
      away: inPeriod.filter((g) => g.teamAbbrev === raw.awayTeam.abbrev).length,
      home: inPeriod.filter((g) => g.teamAbbrev === raw.homeTeam.abbrev).length,
    });
  }
  const checked = periodsMatchingScore(periods, game.away, game.home);
  if (!checked || game.status !== "live") return checked;
  return withUpcomingPeriods(checked, maxRegulation, (n) =>
    periodLabel(n, { periodType: "REG", maxRegulationPeriods: maxRegulation }),
  );
}

/**
 * The player with the most points in the game (then goals, then whoever got there first), once someone has two: a
 * single point does not stand out. Shootout goals do not count.
 */
function goalStandout(goals: RawGoal[]): GameStandout | undefined {
  const tally = new Map<number, { name: string; teamId: string; goals: number; assists: number }>();
  const add = (id: number, name: string, teamId: string, kind: "goals" | "assists") => {
    const t = tally.get(id) ?? { name, teamId, goals: 0, assists: 0 };
    t[kind]++;
    tally.set(id, t);
  };
  for (const g of goals) {
    if (g.periodDescriptor?.periodType === "SO") continue;
    add(g.playerId, g.name.default, g.teamAbbrev, "goals");
    for (const a of g.assists ?? []) add(a.playerId, a.name.default, g.teamAbbrev, "assists");
  }
  let best: { name: string; teamId: string; goals: number; assists: number } | undefined;
  for (const t of tally.values()) {
    const [points, bestPoints] = [t.goals + t.assists, best ? best.goals + best.assists : 0];
    if (!best || points > bestPoints || (points === bestPoints && t.goals > best.goals)) best = t;
  }
  if (!best || best.goals + best.assists < 2) return undefined;
  const parts = [best.goals > 0 && `${best.goals} G`, best.assists > 0 && `${best.assists} A`].filter(Boolean);
  return { name: best.name, teamId: best.teamId, line: parts.join(", ") };
}

function specialEventName(raw: { name: { default: string } } | undefined): string | undefined {
  return raw?.name.default.trim() || undefined;
}

/** Special event names by game id for a week of the schedule. */
export function mapSpecialEvents(raw: RawSchedule): SpecialEvents {
  const events: SpecialEvents = {};
  for (const day of raw.gameWeek ?? []) {
    for (const game of day.games ?? []) {
      const name = specialEventName(game.specialEvent);
      if (name) events[String(game.id)] = name;
    }
  }
  return events;
}

/** The landing's special event, for a game whose box score has none. */
export function landingSpecialEvent(raw: RawLanding): string | undefined {
  return specialEventName(raw.specialEvent);
}
