import { describe, expect, it } from "vitest";
import { moveLeague, orderedLeagues, setLeagueShown, shownLeagues } from "./followed";

const APP = ["nhl", "nba", "nfl"];
const choice = (leagueOrder: string[] = [], hiddenLeagues: string[] = []) => ({ leagueOrder, hiddenLeagues });

describe("followed leagues", () => {
  it("shows every league in the app's order until the user chooses", () => {
    expect(shownLeagues(APP, choice())).toEqual(["nhl", "nba", "nfl"]);
  });

  it("follows the user's order, with leagues added later at the end", () => {
    expect(orderedLeagues(APP, ["nfl", "nhl"])).toEqual(["nfl", "nhl", "nba"]);
    // A league from a newer version that this one lacks is ignored.
    expect(orderedLeagues(APP, ["mlb", "nba"])).toEqual(["nba", "nhl", "nfl"]);
  });

  it("leaves hidden leagues out, but never all of them", () => {
    expect(shownLeagues(APP, choice(["nfl"], ["nba"]))).toEqual(["nfl", "nhl"]);
    expect(shownLeagues(APP, choice([], ["nhl", "nba", "nfl"]))).toEqual(APP);
  });

  it("hides and shows a league, keeping at least one", () => {
    expect(setLeagueShown(APP, choice(), "nba", false)).toEqual(["nba"]);
    expect(setLeagueShown(APP, choice([], ["nba"]), "nba", true)).toEqual([]);
    expect(setLeagueShown(APP, choice([], ["nba", "nfl"]), "nhl", false)).toEqual(["nba", "nfl"]);
  });

  it("moves a league up or down, not past either end", () => {
    expect(moveLeague(APP, [], "nfl", -1)).toEqual(["nhl", "nfl", "nba"]);
    expect(moveLeague(APP, ["nfl", "nhl", "nba"], "nfl", -1)).toEqual(["nfl", "nhl", "nba"]);
    expect(moveLeague(APP, [], "nfl", 1)).toEqual(["nhl", "nba", "nfl"]);
  });
});
