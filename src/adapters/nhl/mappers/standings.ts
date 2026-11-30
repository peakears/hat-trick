// NHL standings.
import type { RecordSplit, Standings, StandingsGroup } from "../../../domain";
import { LEAGUE, WILD_CARD_SPOTS } from "../constants";
import type { RawStandingsResponse } from "../raw-types";

type RawStanding = NonNullable<RawStandingsResponse["standings"]>[number];

/** One of the home/road/last-10 splits, or undefined if the response lacks its wins or losses. */
function mapSplit(s: RawStanding, prefix: "home" | "road" | "l10"): RecordSplit | undefined {
  const wins = s[`${prefix}Wins`];
  const losses = s[`${prefix}Losses`];
  if (wins === undefined || losses === undefined) return undefined;
  return {
    wins,
    losses,
    otLosses: s[`${prefix}OtLosses`],
    goalsFor: s[`${prefix}GoalsFor`],
    goalsAgainst: s[`${prefix}GoalsAgainst`],
  };
}

export function mapStandings(raw: RawStandingsResponse): Standings {
  const groups = new Map<string, StandingsGroup>();

  // The API returns teams sorted by points, so index order is rank order.
  for (const s of raw.standings ?? []) {
    const name = s.divisionName ?? s.divisionAbbrev ?? "League";
    let group = groups.get(name);
    if (!group) {
      group = { name, rows: [] };
      groups.set(name, group);
    }
    group.rows.push({
      team: {
        id: s.teamAbbrev.default,
        league: LEAGUE,
        // Match the other endpoints, which use the common name ("Oilers", not "Edmonton Oilers").
        name: s.teamCommonName?.default ?? s.teamName.default,
        abbrev: s.teamAbbrev.default,
        logoUrl: s.teamLogo,
      },
      rank: group.rows.length + 1,
      gamesPlayed: s.gamesPlayed,
      wins: s.wins,
      losses: s.losses,
      otLosses: s.otLosses,
      points: s.points,
      streak: s.streakCode && s.streakCount ? `${s.streakCode}${s.streakCount}` : undefined,
      goalsFor: s.goalFor,
      goalsAgainst: s.goalAgainst,
      goalDifferential: s.goalDifferential,
      last10: mapSplit(s, "l10"),
      home: mapSplit(s, "home"),
      road: mapSplit(s, "road"),
      divisionName: s.divisionName,
      conferenceName: s.conferenceName ? `${s.conferenceName} Conference` : undefined,
      leagueRank: s.leagueSequence,
      // 0 means the team holds a division spot.
      wildCardRank: s.wildcardSequence || undefined,
    });
  }

  const rows = [...groups.values()].flatMap((g) => g.rows);
  const hasWildCards = raw.wildCardIndicator !== false && rows.some((r) => r.wildCardRank !== undefined);
  return {
    league: LEAGUE,
    groups: [...groups.values()],
    ...(hasWildCards ? { wildCardSpots: WILD_CARD_SPOTS } : {}),
    updatedAt: new Date().toISOString(),
  };
}
