// NHL stat leaders, and the Leaders tab's player spotlight.
import type { LeaderBoard, SpotlightEntry } from "../../../domain";
import { LEADER_LABELS, PERCENT_LEADER_CATEGORIES, LEAGUE } from "../constants";
import type { RawLeadersResponse, RawSpotlight } from "../raw-types";

// Standard competition ranking: tied values share a rank (1, 2, 2, 4).
// The API returns each list already sorted best-first.
function competitionRanks(values: number[]): number[] {
  return values.map((v, i) => {
    let first = i;
    while (first > 0 && values[first - 1] === v) first--;
    return first + 1;
  });
}

export function mapLeaders(raw: RawLeadersResponse, categories: string[]): LeaderBoard[] {
  return categories.map((key) => {
    const list = raw[key] ?? [];
    const ranks = competitionRanks(list.map((l) => l.value));
    return {
      category: key,
      label: LEADER_LABELS[key] ?? key,
      ...(PERCENT_LEADER_CATEGORIES.includes(key) ? { format: "percent" as const } : {}),
      entries: list.map((l, i) => ({
        rank: ranks[i],
        player: {
          id: String(l.id),
          league: LEAGUE,
          name: `${l.firstName.default} ${l.lastName.default}`,
          teamId: l.teamAbbrev,
          position: l.position,
          headshotUrl: l.headshot,
        },
        team: {
          id: l.teamAbbrev,
          league: LEAGUE,
          name: l.teamName?.default ?? l.teamAbbrev,
          abbrev: l.teamAbbrev,
          logoUrl: l.teamLogo,
        },
        value: l.value,
      })),
    };
  });
}

/** The featured players in the league's order (`sortId`); any without one go last, as sent. */
export function mapSpotlight(raw: RawSpotlight): SpotlightEntry[] {
  const list = (raw ?? []).map((p, i) => ({ p, i }));
  list.sort((a, b) => (a.p.sortId ?? Infinity) - (b.p.sortId ?? Infinity) || a.i - b.i);
  return list.map(({ p }) => ({
    player: {
      id: String(p.playerId),
      league: LEAGUE,
      name: p.name.default,
      teamId: p.teamTriCode,
      position: p.position,
      headshotUrl: p.headshot,
    },
    // The response has the team's code and logo but not its name.
    team: { id: p.teamTriCode, league: LEAGUE, name: p.teamTriCode, abbrev: p.teamTriCode, logoUrl: p.teamLogo },
    sweaterNumber: p.sweaterNumber,
  }));
}
