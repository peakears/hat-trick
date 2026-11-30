// The NHL team page: season stats and schedule.
import type { Game, Player, StatColumn, StatTable, TeamDetail } from "../../../domain";
import { LEAGUE, SEASON_GOALIE_COLUMNS, SEASON_SKATER_COLUMNS, TEAM_GAMES_SHOWN } from "../constants";
import type { RawClubGoalie, RawClubSchedule, RawClubSkater, RawClubStats } from "../raw-types";
import { clock } from "./common";
import { mapGame } from "./scores";

type SeasonRow = RawClubSkater | RawClubGoalie;

function seasonPlayer(raw: SeasonRow, position?: string): Player {
  return {
    id: String(raw.playerId),
    league: LEAGUE,
    name: `${raw.firstName.default} ${raw.lastName.default}`,
    position,
    headshotUrl: raw.headshot,
  };
}

/** A season table: values come from the raw fields named by the column keys (missing ones are left out). */
function seasonTable<T extends SeasonRow>(
  title: string,
  columns: StatColumn[],
  rows: T[],
  extra: (raw: T) => Record<string, string | number>,
  position: (raw: T) => string | undefined,
  rank: (a: T, b: T) => number,
): StatTable {
  const sorted = [...rows].sort((a, b) => rank(a, b) || seasonPlayer(a).name.localeCompare(seasonPlayer(b).name));
  return {
    title,
    columns,
    rows: sorted.map((r) => {
      const record = { ...(r as unknown as Record<string, string | number | undefined>), ...extra(r) };
      const values: Record<string, string | number> = {};
      for (const c of columns) {
        const v = record[c.key];
        if (v !== undefined && v !== null) values[c.key] = v;
      }
      return { player: seasonPlayer(r, position(r)), values };
    }),
  };
}

const num0 = (n: number | undefined) => n ?? 0;

/** Forwards and defensemen ranked by points (then goals), goalies by games started. Empty tables are left out. */
export function mapClubStats(raw: RawClubStats): StatTable[] {
  const skaters = raw.skaters ?? [];
  const isDefense = (s: RawClubSkater) => s.positionCode === "D";
  const bySkaterScoring = (a: RawClubSkater, b: RawClubSkater) =>
    num0(b.points) - num0(a.points) || num0(b.goals) - num0(a.goals);
  const skaterExtra = (s: RawClubSkater): Record<string, string> =>
    s.avgTimeOnIcePerGame === undefined ? {} : { toi: clock(s.avgTimeOnIcePerGame) };

  const tables = [
    seasonTable(
      "Forwards",
      SEASON_SKATER_COLUMNS,
      skaters.filter((s) => !isDefense(s)),
      skaterExtra,
      (s) => s.positionCode,
      bySkaterScoring,
    ),
    seasonTable(
      "Defence",
      SEASON_SKATER_COLUMNS,
      skaters.filter(isDefense),
      skaterExtra,
      (s) => s.positionCode,
      bySkaterScoring,
    ),
    seasonTable(
      "Goalies",
      SEASON_GOALIE_COLUMNS,
      raw.goalies ?? [],
      () => ({}),
      () => "G",
      (a, b) => num0(b.gamesStarted) - num0(a.gamesStarted) || num0(b.gamesPlayed) - num0(a.gamesPlayed),
    ),
  ];
  return tables.filter((t) => t.rows.length > 0);
}

/**
 * The games around now from a team's season schedule: the last few that started (newest first) and the
 * next few still to play (soonest first). Preseason games and postponed ones are left out.
 */
/** The venue used by most of the team's home games, so a one-off outdoor or neutral-site game does not win. */
function homeArena(games: Game[], teamId: string): string | undefined {
  const counts = new Map<string, number>();
  for (const g of games) {
    if (g.home.team.id === teamId && g.venue) counts.set(g.venue.name, (counts.get(g.venue.name) ?? 0) + 1);
  }
  let best: string | undefined;
  for (const [name, n] of counts) if (best === undefined || n > (counts.get(best) ?? 0)) best = name;
  return best;
}

export function mapTeamSchedule(
  raw: RawClubSchedule,
  teamId: string,
): Pick<TeamDetail, "recent" | "upcoming" | "arena"> {
  const games = (raw.games ?? [])
    .filter((g) => g.gameType !== 1) // 1 is preseason
    .map(mapGame)
    .sort((a, b) => Date.parse(a.startTime) - Date.parse(b.startTime));
  return {
    arena: homeArena(games, teamId),
    recent: games
      .filter((g) => g.status === "final" || g.status === "live")
      .slice(-TEAM_GAMES_SHOWN)
      .reverse(),
    upcoming: games.filter((g) => g.status === "scheduled").slice(0, TEAM_GAMES_SHOWN),
  };
}
