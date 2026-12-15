// ESPN's scoreboard -> domain. Reads only ESPN's shapes (./raw-types.ts); the NHL API's are in ../mappers.ts, and
// the adapter joins the two through domain values only (dates and NHL team codes).
import type { MatchupProbables, ProbableStarter, Probables } from "../../../domain";
import { compact } from "../../espn/compact";
import { ESPN_TEAM_CODES } from "./constants";
import type { RawEspnProbable, RawEspnScoreboard } from "./raw-types";

export const PROBABLES_TITLE = "Probable goalies";

/** ESPN's team code as the NHL writes it ("TB" is "TBL"). */
export function nhlTeamCode(espn: string): string {
  return ESPN_TEAM_CODES[espn] ?? espn;
}

function mapStarter(raw: RawEspnProbable): ProbableStarter {
  const jersey = Number(raw.athlete.jersey);
  return compact({
    name: raw.athlete.displayName,
    shortName: raw.athlete.shortName ?? raw.athlete.displayName,
    sweaterNumber: raw.athlete.jersey && Number.isInteger(jersey) ? jersey : undefined,
    // Only "expected" has been seen; a status that says otherwise counts as confirmed only if it says so.
    confirmed: /confirm/i.test(`${raw.status?.type ?? ""} ${raw.status?.name ?? ""}`),
  });
}

/** The day's probable goalies, by matchup in NHL team codes; games with neither goalie named are left out. */
export function mapProbables(raw: RawEspnScoreboard): Probables {
  const games: MatchupProbables[] = [];
  for (const event of raw.events) {
    const sides = event.competitions[0].competitors;
    const side = (which: "home" | "away") => sides.find((c) => c.homeAway === which);
    const home = side("home");
    const away = side("away");
    if (!home || !away) continue;
    const goalie = (c: typeof home) => {
      const starter = c.probables?.find((p) => p.name === "probableStartingGoalie");
      return starter && mapStarter(starter);
    };
    const game = compact({
      awayId: nhlTeamCode(away.team.abbreviation),
      homeId: nhlTeamCode(home.team.abbreviation),
      away: goalie(away),
      home: goalie(home),
    });
    if (game.away || game.home) games.push(game);
  }
  return { title: PROBABLES_TITLE, games };
}
