import { describe, expect, it } from "vitest";
import type { StandingRow, Standings } from "../../domain";
import { availableColumnSets, effectiveColumnSet, standingsColumns } from "./columns";

const row = (over: Partial<StandingRow> = {}): StandingRow => ({
  team: { id: "BUF", league: "nfl", name: "Buffalo Bills", abbrev: "BUF" },
  rank: 1,
  gamesPlayed: 10,
  wins: 9,
  losses: 1,
  ...over,
});
const standings = (rows: StandingRow[], over: Partial<Standings> = {}): Standings => ({
  league: "nfl",
  groups: [{ name: "AFC East", rows }],
  updatedAt: "2026-11-30T00:00:00Z",
  ...over,
});
const TERMS = { view: "Points", for: "PF", against: "PA", difference: "Point diff" };
const football = standings(
  [row({ ties: 0, winPercent: 0.9, streak: "W6", goalsFor: 313, goalsAgainst: 208, goalDifferential: 105 })],
  {
    scoreTerms: TERMS,
  },
);

describe("standings columns", () => {
  it("offers a scores set only to a league with words for it", () => {
    expect(availableColumnSets(football)).toEqual([
      { value: "record", label: "Record" },
      { value: "scores", label: "Points" },
    ]);
    // Hockey has goals for and against too, but no scoreTerms: its table stays as it was.
    const hockey = standings([row({ otLosses: 1, points: 19, goalsFor: 40, goalsAgainst: 30 })]);
    expect(availableColumnSets(hockey)).toEqual([]);
    expect(effectiveColumnSet(hockey, "scores")).toBe("record");
    expect(standingsColumns(hockey, "scores").map((c) => c.label)).toEqual(["GP", "W", "L", "OTL", "PTS"]);
  });

  it("shows the record, or the record in one column with scored, allowed and the difference", () => {
    expect(standingsColumns(football, "record").map((c) => c.label)).toEqual(["GP", "W", "L", "T", "PCT", "STRK"]);
    const scores = standingsColumns(football, "scores");
    expect(scores.map((c) => c.label)).toEqual(["REC", "PF", "PA", "DIFF"]);
    expect(scores.map((c) => c.value(football.groups[0].rows[0]))).toEqual(["9-1-0", 313, 208, "+105"]);
    expect(scores.filter((c) => c.bold).map((c) => c.label)).toEqual(["DIFF"]);
  });

  it("fits a phone: no set wider than the six record columns", () => {
    const width = (set: "record" | "scores") =>
      standingsColumns(football, set).reduce((sum, c) => sum + c.width + 4, 0);
    expect(width("scores")).toBeLessThanOrEqual(width("record"));
  });
});
