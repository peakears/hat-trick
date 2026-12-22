import { describe, expect, it } from "vitest";
import type { StandingRow, Standings } from "../../domain";
import { standingsColumns, standingsLayout, TEAM_MIN_WIDTH } from "./columns";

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
const TERMS = { for: "PF", against: "PA", difference: "Point diff" };
const football = standings(
  [row({ ties: 0, winPercent: 0.9, streak: "W6", goalsFor: 313, goalsAgainst: 208, goalDifferential: 105 })],
  { scoreTerms: TERMS },
);
const hockey = standings([row({ otLosses: 1, points: 19, goalsFor: 40, goalsAgainst: 30 })]);

describe("standings columns", () => {
  it("shows the record, then scored, allowed and the difference, in one table", () => {
    const columns = standingsColumns(football);
    expect(columns.map((c) => c.label)).toEqual(["GP", "W", "L", "T", "PCT", "PF", "PA", "DIFF", "STRK"]);
    expect(columns.map((c) => c.value(football.groups[0].rows[0]))).toEqual([
      10,
      9,
      1,
      0,
      ".900",
      313,
      208,
      "+105",
      "W6",
    ]);
  });

  it("leaves scored and allowed out without the league's words for them", () => {
    // Hockey has goals for and against too, but no scoreTerms: its table stays as it was.
    expect(standingsColumns(hockey).map((c) => c.label)).toEqual(["GP", "W", "L", "OTL", "PTS"]);
    expect(
      standingsColumns(hockey)
        .filter((c) => c.bold)
        .map((c) => c.label),
    ).toEqual(["PTS"]);
  });
});

describe("standings layout", () => {
  it("gives the team cell the room left when the columns fit, without scrolling", () => {
    const layout = standingsLayout(standingsColumns(hockey), 393);
    expect(layout.scrolls).toBe(false);
    expect(layout.contentWidth).toBe(393);
    expect(layout.teamWidth).toBeGreaterThan(TEAM_MIN_WIDTH);
  });

  it("scrolls sideways when the columns do not fit, keeping the team cell readable", () => {
    const layout = standingsLayout(standingsColumns(football), 393);
    expect(layout.scrolls).toBe(true);
    expect(layout.teamWidth).toBe(TEAM_MIN_WIDTH);
    expect(layout.contentWidth).toBeGreaterThan(393);
    // A tablet fits it all.
    expect(standingsLayout(standingsColumns(football), 800).scrolls).toBe(false);
  });
});

describe("standings column tones", () => {
  const toneOf = (label: string, over: Partial<StandingRow>) => {
    const s = standings([row({ goalsFor: 1, goalsAgainst: 1, goalDifferential: 0, streak: "W1", ...over })], {
      scoreTerms: TERMS,
    });
    return standingsColumns(s)
      .find((c) => c.label === label)!
      .tone?.(s.groups[0].rows[0]);
  };

  it("colours the streak by its letter and the difference by its sign", () => {
    expect(toneOf("STRK", { streak: "W6" })).toBe("good");
    expect(toneOf("STRK", { streak: "L2" })).toBe("bad");
    expect(toneOf("STRK", { streak: "OT1" })).toBeUndefined();
    expect(toneOf("DIFF", { goalDifferential: 105 })).toBe("good");
    expect(toneOf("DIFF", { goalDifferential: -3 })).toBe("bad");
    expect(toneOf("DIFF", { goalDifferential: 0 })).toBeUndefined();
  });

  it("leaves the counts plain", () => {
    for (const label of ["GP", "W", "L", "PF", "PA"]) expect(toneOf(label, {})).toBeUndefined();
  });
});
