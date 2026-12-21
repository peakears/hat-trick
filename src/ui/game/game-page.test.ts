import { describe, expect, it } from "vitest";
import type { Game } from "../../domain";
import {
  attendanceLabel,
  awayShare,
  withPlayStats,
  periodSpoken,
  periodsScroll,
  tallySpoken,
  teamStatSpoken,
} from "./game-page";

const team = (name: string) => ({ id: name, league: "nba", name, abbrev: name });
const game = { away: { team: team("Nuggets"), score: 151 }, home: { team: team("Bulls"), score: 145 } } as Game;

describe("game page helpers", () => {
  it("splits a stat's bar by each team's share, evenly at 0-0, and not at all without numbers", () => {
    expect(awayShare({ label: "Rebounds", away: "30", home: "10", awayValue: 30, homeValue: 10 })).toBe(0.75);
    expect(awayShare({ label: "Blocks", away: "0", home: "0", awayValue: 0, homeValue: 0 })).toBe(0.5);
    expect(awayShare({ label: "Record", away: "10-5", home: "4-12" })).toBeUndefined();
  });

  it("says a stat and a period with the team names", () => {
    expect(teamStatSpoken({ label: "Field goal %", away: "53%", home: "52%" }, game)).toBe(
      "Field goal %: Nuggets 53%, Bulls 52%",
    );
    expect(periodSpoken("OT", 20, 14, game)).toBe("OT: Nuggets 20, Bulls 14");
    expect(periodSpoken("3rd", null, null, game)).toBe("3rd: not played yet");
  });

  it("says a tally by period with the team names and the total", () => {
    const tally = {
      label: "Shots on goal",
      periods: [
        { label: "1st", away: 7, home: 6 },
        { label: "OT", away: 0, home: 2 },
      ],
      away: 7,
      home: 8,
    };
    expect(tallySpoken(tally, game)).toBe(
      "Shots on goal by period. 1st: Nuggets 7, Bulls 6. OT: Nuggets 0, Bulls 2. Total: Nuggets 7, Bulls 8",
    );
  });

  it("scrolls the periods from a third overtime on, never on the Scores card", () => {
    expect(periodsScroll(4, false)).toBe(false); // 1st to 3rd, OT
    expect(periodsScroll(5, false)).toBe(false); // 2OT
    expect(periodsScroll(6, false)).toBe(true); // 3OT
    expect(periodsScroll(8, true)).toBe(false);
  });

  it("separates thousands in the attendance", () => {
    expect(attendanceLabel(19360)).toBe("19,360");
    expect(attendanceLabel(950)).toBe("950");
    expect(attendanceLabel(1234567)).toBe("1,234,567");
  });

  it("puts the plays' stat lines after the first, and leaves the stats alone without them", () => {
    const line = (label: string) => ({ label, away: "1", home: "2" });
    const stats = [line("Shots on goal"), line("Hits")];
    expect(withPlayStats(stats, [line("Faceoff %")]).map((l) => l.label)).toEqual([
      "Shots on goal",
      "Faceoff %",
      "Hits",
    ]);
    expect(withPlayStats(stats, undefined)).toBe(stats);
    expect(withPlayStats(stats, [])).toBe(stats);
    // Not twice if the game's stats already have it.
    expect(withPlayStats([line("Faceoff %")], [line("Faceoff %")])).toHaveLength(1);
  });
});
