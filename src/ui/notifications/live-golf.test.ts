import { describe, expect, it } from "vitest";
import type { LeaderboardEntry, Tournament } from "../../domain";
import { followTarget, followTournament, tournamentFollowKey, tournamentsToFollow } from "./live-golf";
import { TRACK_LEAD_MS } from "./live-tracker";

const now = Date.parse("2026-12-04T18:00:00Z");
const scheffler = (over: Partial<LeaderboardEntry> = {}): LeaderboardEntry => ({
  player: { id: "9478", league: "pga", name: "Scottie Scheffler" },
  state: "playing",
  position: "T2",
  toPar: -6,
  thru: 12,
  rounds: [{ strokes: 68, toPar: "-4" }, null, null, null],
  ...over,
});
const other: LeaderboardEntry = {
  player: { id: "1", league: "pga", name: "Someone Else" },
  state: "playing",
  thru: 5,
  rounds: [],
};
const hero = (leaderboard: LeaderboardEntry[], over: Partial<Tournament> = {}): Tournament => ({
  id: "401850982",
  league: "pga",
  name: "Hero World Challenge",
  startDate: "2026-12-03",
  endDate: "2026-12-06",
  status: "live",
  rounds: 4,
  leaderboard,
  ...over,
});
const FAV = ["pga:9478"];
const options = { hidden: false, alerts: true, now };

describe("following golfers", () => {
  it("keys a tournament so a tap opens its leaderboard, and still reads game keys", () => {
    expect(tournamentFollowKey(hero([]))).toBe("pga:tournament:401850982");
    expect(followTarget("pga:tournament:401850982")).toEqual({ kind: "tournament", league: "pga", id: "401850982" });
    expect(followTarget("nba:401910043")).toEqual({ kind: "game", league: "nba", id: "401910043" });
    expect(followTarget("2025020123")).toEqual({ kind: "game", league: "nhl", id: "2025020123" });
  });

  it("follows a tournament while a favourite plays or is about to tee off", () => {
    expect(tournamentsToFollow([hero([scheffler(), other])], FAV, now)).toHaveLength(1);
    expect(tournamentsToFollow([hero([other])], FAV, now)).toEqual([]);
    const tee = (ms: number) => new Date(now + ms).toISOString();
    const waiting = (teeTime: string) => hero([scheffler({ state: "scheduled", thru: undefined, teeTime })]);
    expect(tournamentsToFollow([waiting(tee(TRACK_LEAD_MS - 60_000))], FAV, now)).toHaveLength(1);
    expect(tournamentsToFollow([waiting(tee(TRACK_LEAD_MS + 60_000))], FAV, now)).toEqual([]);
    expect(tournamentsToFollow([hero([scheffler({ thru: 18 })])], FAV, now)).toEqual([]);
    expect(tournamentsToFollow([hero([scheffler({ state: "cut" })])], FAV, now)).toEqual([]);
    expect(tournamentsToFollow([hero([scheffler()], { status: "final" })], FAV, now)).toEqual([]);
  });

  it("shows a favourite's place, score and holes, or hides them behind the shield", () => {
    const first = followTournament(undefined, hero([scheffler(), other]), FAV, options);
    expect(first.lines).toEqual([
      {
        gameId: "pga:tournament:401850982",
        title: "Scottie Scheffler · Hero World Challenge",
        body: "T2 · -6 · thru 12",
      },
    ]);
    expect(first.alerts).toEqual([]);
    expect(first.done).toBe(false);
    const hidden = followTournament(undefined, hero([scheffler()]), FAV, { ...options, hidden: true });
    expect(hidden.lines[0].body).toBe("Thru 12 · score hidden");
  });

  it("announces a finished round once, then stops following until the next tee time", () => {
    const before = followTournament(undefined, hero([scheffler()]), FAV, options).state;
    const done = scheffler({
      thru: 18,
      toPar: -10,
      rounds: [{ strokes: 68, toPar: "-4" }, { strokes: 66, toPar: "-6" }, null, null],
    });
    const after = followTournament(before, hero([done]), FAV, options);
    expect(after.alerts).toEqual([
      {
        id: "pga:tournament:401850982:9478:round2",
        title: "Scottie Scheffler: 66 (-6) in round 2",
        body: "T2 · -10 overall · Hero World Challenge",
      },
    ]);
    expect(after.done).toBe(true);
    expect(followTournament(before, hero([done]), FAV, { ...options, alerts: false }).alerts).toEqual([]);
    expect(followTournament(before, hero([done]), FAV, { ...options, hidden: true }).alerts).toEqual([]);
  });

  it("announces a win, another finish and a missed cut", () => {
    const before = followTournament(undefined, hero([scheffler()]), FAV, options).state;
    const four = [
      { strokes: 68, toPar: "-4" },
      { strokes: 66, toPar: "-6" },
      { strokes: 67, toPar: "-5" },
      { strokes: 65, toPar: "-7" },
    ];
    const final = (position: string) =>
      hero([scheffler({ state: "finished", position, toPar: -22, thru: 18, rounds: four, earnings: "$5,000,000" })], {
        status: "final",
      });
    expect(followTournament(before, final("1"), FAV, options).alerts[0]).toMatchObject({
      title: "Scottie Scheffler wins the Hero World Challenge",
      body: "-22 · $5,000,000",
    });
    expect(followTournament(before, final("T3"), FAV, options).alerts[0].title).toBe("Scottie Scheffler finishes T3");
    const cut = followTournament(
      before,
      hero([scheffler({ state: "cut", position: undefined, toPar: 3 })]),
      FAV,
      options,
    );
    expect(cut.alerts).toEqual([
      {
        id: "pga:tournament:401850982:9478:cut",
        title: "Scottie Scheffler misses the cut",
        body: "+3 · Hero World Challenge",
      },
    ]);
    expect(cut.done).toBe(true);
  });
});
