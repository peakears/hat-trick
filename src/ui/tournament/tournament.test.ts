import { describe, expect, it } from "vitest";
import type { LeaderboardEntry, Scorecard, Tournament } from "../../domain";
import {
  cardEntries,
  courseParsFrom,
  dateRangeLabel,
  defaultRound,
  entrySpoken,
  isOut,
  leaderboardSections,
  progressColumnWidth,
  progressLabel,
  roundNines,
  toParLabel,
  tournamentInfo,
  isTournamentLive,
  tournamentStatusLabel,
  tournamentsSummary,
} from "./tournament";

const entry = (over: Partial<LeaderboardEntry> & { name?: string } = {}): LeaderboardEntry => {
  const { name = "Robert MacIntyre", ...rest } = over;
  return {
    player: { id: name, league: "pga", name, country: "Scotland" },
    state: "playing",
    rounds: [null, null, null, null],
    ...rest,
  };
};

const tournament = (over: Partial<Tournament> = {}): Tournament => ({
  id: "1",
  league: "pga",
  name: "Hero World Challenge",
  startDate: "2026-12-03",
  endDate: "2026-12-06",
  status: "live",
  currentRound: 1,
  rounds: 4,
  leaderboard: [],
  ...over,
});

describe("tournament labels", () => {
  it("writes scores to par", () => {
    expect([-12, 0, 3, undefined].map(toParLabel)).toEqual(["-12", "E", "+3", "–"]);
  });

  it("writes a player's progress", () => {
    expect(progressLabel(entry({ thru: 12 }))).toBe("12");
    expect(progressLabel(entry({ thru: 18 }))).toBe("F");
    expect(progressLabel(entry({ state: "finished" }))).toBe("F");
    expect(progressLabel(entry({ state: "cut" }))).toBe("CUT");
    expect(progressLabel(entry({ state: "withdrawn" }))).toBe("WD");
    expect(progressLabel(entry({ state: "disqualified" }))).toBe("DQ");
    // 17:19Z in UTC (the test runs in UTC); a start on the 10th tee is starred.
    expect(progressLabel(entry({ state: "scheduled", teeTime: "2026-12-03T17:19Z", startHole: 1 }), true)).toBe(
      "17:19",
    );
    expect(progressLabel(entry({ state: "scheduled", teeTime: "2026-12-03T17:19Z", startHole: 10 }), true)).toBe(
      "17:19*",
    );
    expect(progressLabel(entry({ state: "scheduled" }))).toBe("–");
  });

  it("makes room in the progress column for tee times only when one is shown", () => {
    expect(progressColumnWidth([entry({ thru: 17 }), entry({ state: "finished" }), entry({ state: "cut" })])).toBe(36);
    expect(
      progressColumnWidth([entry({ thru: 17 }), entry({ state: "scheduled", teeTime: "2026-12-03T17:19Z" })], true),
    ).toBe(70);
  });

  it("writes a tournament's days and status", () => {
    expect(dateRangeLabel("2026-12-03", "2026-12-06")).toBe("Dec 3–6");
    expect(dateRangeLabel("2027-01-29", "2027-02-01")).toBe("Jan 29 – Feb 1");
    expect(tournamentStatusLabel(tournament({ status: "scheduled" }))).toBe("Dec 3–6");
    expect(tournamentStatusLabel(tournament({ currentRound: 2 }))).toBe("Round 2 of 4");
    expect(tournamentStatusLabel(tournament({ status: "final" }))).toBe("Final");
    // Between rounds, tee times posted: the round is over, not live.
    expect(tournamentStatusLabel(tournament({ currentRound: 3, roundComplete: true }))).toBe("Round 3 of 4 complete");
  });

  it("is live only while players are on the course", () => {
    expect(isTournamentLive(tournament({ currentRound: 2 }))).toBe(true);
    expect(isTournamentLive(tournament({ currentRound: 3, roundComplete: true }))).toBe(false);
    expect(isTournamentLive(tournament({ status: "final" }))).toBe(false);
  });

  it("reads a player's line out", () => {
    expect(entrySpoken(entry({ position: "T3", toPar: -2, thru: 12 }))).toBe(
      "T3, Robert MacIntyre, Scotland, 2 under, thru 12",
    );
    expect(entrySpoken(entry({ state: "cut", toPar: 1 }))).toBe("Robert MacIntyre, Scotland, missed the cut");
    expect(entrySpoken(entry({ state: "scheduled", teeTime: "2026-12-03T17:19Z" }), true)).toBe(
      "Robert MacIntyre, Scotland, tees off at 17:19",
    );
    expect(entrySpoken(entry({ position: "1", state: "finished", toPar: 0 }))).toBe(
      "1, Robert MacIntyre, Scotland, even par, round finished",
    );
  });
});

describe("cardEntries", () => {
  it("lists the top of the leaderboard, leaving out players who are out", () => {
    const t = tournament({
      leaderboard: [
        entry({ name: "A", position: "1" }),
        entry({ name: "B", state: "withdrawn" }),
        entry({ name: "C" }),
      ],
    });
    expect(cardEntries(t, 2).top.map((e) => e.player.name)).toEqual(["A", "C"]);
    expect(isOut({ state: "cut" })).toBe(true);
  });

  it("lists the first tee times before the start", () => {
    const t = tournament({
      status: "scheduled",
      leaderboard: [
        entry({ name: "Late", state: "scheduled", teeTime: "2026-12-03T18:00Z" }),
        entry({ name: "Early", state: "scheduled", teeTime: "2026-12-03T15:00Z" }),
        entry({ name: "None", state: "scheduled" }),
      ],
    });
    expect(cardEntries(t).top.map((e) => e.player.name)).toEqual(["Early", "Late"]);
    expect(cardEntries(t, 1, ["Late", "None"]).favorites.map((e) => e.player.name)).toEqual(["Late"]);
  });

  it("adds favourite players below the top, even when out, and not twice", () => {
    const t = tournament({
      leaderboard: [
        entry({ name: "A", position: "1" }),
        entry({ name: "B", position: "2" }),
        entry({ name: "C", position: "3" }),
        entry({ name: "D", state: "cut" }),
      ],
    });
    const card = cardEntries(t, 2, ["D", "A", "C"]);
    expect(card.top.map((e) => e.player.name)).toEqual(["A", "B"]);
    expect(card.favorites.map((e) => e.player.name)).toEqual(["C", "D"]);
  });
});

it("summarises a day's tournaments", () => {
  expect(tournamentsSummary([tournament(), tournament({ status: "scheduled" })])).toBe("1 live · 1 upcoming");
  expect(tournamentsSummary([])).toBe("");
});

describe("the tournament page", () => {
  it("puts players out of the event under their own headings", () => {
    const t = tournament({
      leaderboard: [
        entry({ name: "A", state: "finished" }),
        entry({ name: "B", state: "cut" }),
        entry({ name: "C", state: "withdrawn" }),
        entry({ name: "D", state: "cut" }),
      ],
    });
    expect(leaderboardSections(t).map((s) => [s.title, s.data.map((e) => e.player.name)])).toEqual([
      [undefined, ["A"]],
      ["Missed the cut", ["B", "D"]],
      ["Withdrawn", ["C"]],
    ]);
  });

  it("lists the tournament's facts", () => {
    const t = tournament({
      course: "Albany GC",
      par: 72,
      purse: "$5,000,000",
      cut: { round: 2, score: "-4", count: 67 },
      defendingChampion: "Hideki Matsuyama",
    });
    expect(tournamentInfo(t)).toEqual([
      { label: "Course", value: "Albany GC (par 72)" },
      { label: "Dates", value: "Dec 3–6" },
      { label: "Purse", value: "$5,000,000" },
      { label: "Cut", value: "-4 after round 2, 67 players made it" },
      { label: "Defending champion", value: "Hideki Matsuyama" },
    ]);
  });

  const card: Scorecard = {
    tournamentId: "1",
    player: { id: "p", league: "pga", name: "P" },
    rounds: [
      {
        round: 1,
        strokes: 7,
        holes: [
          { hole: 1, par: 4, strokes: 4, result: "par" },
          { hole: 2, par: 3, strokes: 3, result: "par" },
          { hole: 10, par: 5, strokes: 4, result: "birdie" },
        ],
      },
      { round: 2, holes: [] },
    ],
  };

  it("opens a scorecard on the latest round played", () => {
    expect(defaultRound(card)).toBe(1);
    expect(defaultRound({ ...card, rounds: [{ round: 1, holes: [] }] })).toBe(1);
  });

  it("splits a round into nines, with par from any round", () => {
    const [out, back] = roundNines(card.rounds[1], courseParsFrom(card));
    expect(out.holes[0]).toEqual({ hole: 1, par: 4, score: undefined });
    expect(out.holes[2].par).toBeUndefined();
    expect(back.holes[0].par).toBe(5);
    const [front] = roundNines(card.rounds[0]);
    expect(front).toMatchObject({ label: "Out", strokes: 7, par: 7 });
  });
});
