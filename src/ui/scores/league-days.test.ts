import { describe, expect, it } from "vitest";
import { shownInOrder } from "./league-days";

describe("shownInOrder", () => {
  it("keeps the shown leagues' days, in the order shown", () => {
    const days = [{ league: "nhl" }, { league: "nba" }, { league: "nfl" }];
    expect(shownInOrder(days, ["nfl", "nhl"]).map((d) => d.league)).toEqual(["nfl", "nhl"]);
    expect(shownInOrder(days, ["nba"]).map((d) => d.league)).toEqual(["nba"]);
  });
});
