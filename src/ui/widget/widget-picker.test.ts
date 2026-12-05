import { describe, expect, it } from "vitest";
import type { Standings, Team } from "../../domain";
import { favoriteTeamList, leagueTeams, startLeague, widgetLeagues } from "./widget-picker";

const team = (league: "nhl" | "nba", id: string, name: string): Team => ({ id, league, name, abbrev: id });
const row = (t: Team, divisionName: string) => ({ team: t, divisionName, conferenceName: "East" }) as never;

const nhl: Standings = {
  updatedAt: "2026-12-04T00:00:00Z",
  league: "nhl",
  groups: [
    {
      name: "Atlantic",
      rows: [
        row(team("nhl", "TOR", "Toronto Maple Leafs"), "Atlantic"),
        row(team("nhl", "BOS", "Boston Bruins"), "Atlantic"),
      ],
    },
    { name: "Metropolitan", rows: [row(team("nhl", "NYR", "New York Rangers"), "Metropolitan")] },
  ],
};

describe("widget picker", () => {
  it("offers only leagues with team pages, so golf never shows up", () => {
    const teams = new Set(["nhl", "nfl"]);
    // "pga" stands for a league without teams.
    expect(widgetLeagues(["nhl", "pga", "nfl"], (l) => teams.has(l))).toEqual(["nhl", "nfl"]);
  });

  it("lists a league's teams A to Z across its divisions", () => {
    expect(leagueTeams(nhl).map((t) => t.id)).toEqual(["BOS", "NYR", "TOR"]);
    expect(leagueTeams(undefined)).toEqual([]);
  });

  it("lists favourites in the order starred, from any league, skipping one not loaded yet", () => {
    const teams = { nhl: leagueTeams(nhl), nba: [team("nba", "BOS", "Boston Celtics")] };
    const favorites = ["nba:BOS", "nhl:TOR", "nfl:KC", "nhl:BOS"];
    expect(favoriteTeamList(favorites, teams).map((t) => `${t.league}:${t.id}`)).toEqual([
      "nba:BOS",
      "nhl:TOR",
      "nhl:BOS",
    ]);
  });

  it("opens on the first favourite's league, else the first league", () => {
    expect(startLeague(["nba:BOS", "nhl:TOR"], ["nhl", "nba", "nfl"])).toBe("nba");
    expect(startLeague(["xyz:A", "nhl:TOR"], ["nhl", "nba"])).toBe("nhl");
    expect(startLeague([], ["nhl", "nba"])).toBe("nhl");
  });
});
