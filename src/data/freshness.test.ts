import { describe, expect, it } from "vitest";
import type { LeaderboardEntry, Tournament } from "../domain";
import { FRESHNESS, tournamentFreshness, tournamentsFreshness } from "./freshness";

describe("tournaments", () => {
  const base: Tournament = {
    id: "1",
    league: "pga",
    name: "T",
    startDate: "2026-12-03",
    endDate: "2026-12-06",
    status: "live",
    rounds: 4,
    leaderboard: [],
  };
  const entry = (over: Partial<LeaderboardEntry>): LeaderboardEntry => ({
    player: { id: "p", league: "pga", name: "P" },
    state: "scheduled",
    rounds: [null, null, null, null],
    ...over,
  });
  const now = Date.parse("2026-12-03T17:00:00Z");

  it("checks every minute while anyone is on the course or about to tee off", () => {
    expect(tournamentFreshness({ ...base, leaderboard: [entry({ state: "playing" })] }, now)).toBe(
      FRESHNESS.tournamentLive,
    );
    expect(tournamentFreshness({ ...base, leaderboard: [entry({ teeTime: "2026-12-03T17:10Z" })] }, now)).toBe(
      FRESHNESS.tournamentLive,
    );
    // Overnight between rounds.
    expect(tournamentFreshness({ ...base, leaderboard: [entry({ teeTime: "2026-12-04T13:00Z" })] }, now)).toBe(
      FRESHNESS.tournamentBetweenRounds,
    );
  });

  it("waits for the first tee time before the start, and slows down once final", () => {
    const pre = { ...base, status: "scheduled" as const };
    expect(tournamentFreshness({ ...pre, leaderboard: [entry({ teeTime: "2026-12-03T17:05Z" })] }, now)).toBe(
      FRESHNESS.startingSoon,
    );
    expect(tournamentFreshness({ ...pre, leaderboard: [entry({ teeTime: "2026-12-05T17:05Z" })] }, now)).toBe(
      FRESHNESS.scheduledFar,
    );
    expect(tournamentFreshness({ ...base, status: "final" }, Date.parse("2026-12-07T01:00:00Z"))).toBe(
      FRESHNESS.recentFinal,
    );
    expect(tournamentFreshness({ ...base, status: "final" }, Date.parse("2026-12-20T01:00:00Z"))).toBe(
      FRESHNESS.oldFinal,
    );
  });

  it("gives a day with no tournament the no-games time", () => {
    expect(tournamentsFreshness([], now)).toBe(FRESHNESS.noGames);
  });
});
