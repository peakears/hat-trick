import { describe, expect, it } from "vitest";
import type { ShootoutAttempt } from "../../domain";
import { attemptSpoken, shootoutRounds, shootoutScore, shootoutVideoLabel } from "./shootout";

const attempt = (teamId: string, name: string, result: ShootoutAttempt["result"], gameWinner = false) =>
  ({ teamId, player: { id: name, league: "nhl", name, teamId }, result, gameWinner }) as ShootoutAttempt;

// WPG at UTA, 2026-12-02: the recorded shootout.
const attempts = [
  attempt("WPG", "K. Connor", "save"),
  attempt("UTA", "V. Trocheck", "save"),
  attempt("WPG", "M. Scheifele", "save"),
  attempt("UTA", "D. Guenther", "goal", true),
  attempt("WPG", "D. Mercer", "save"),
];

describe("shootout", () => {
  it("pairs each team's nth attempt into round n, with a team that did not need to shoot left empty", () => {
    const rounds = shootoutRounds(attempts, "WPG", "UTA");
    expect(rounds.map((r) => [r.round, r.away?.player.name, r.home?.player.name])).toEqual([
      [1, "K. Connor", "V. Trocheck"],
      [2, "M. Scheifele", "D. Guenther"],
      [3, "D. Mercer", undefined],
    ]);
  });

  it("pairs by team whichever team shoots first, past three rounds, and skips an unknown team", () => {
    const homeFirst = [
      attempt("UTA", "A", "goal"),
      attempt("WPG", "B", "goal"),
      attempt("XXX", "?", "goal"),
      attempt("UTA", "C", "miss"),
      attempt("WPG", "D", "save"),
      attempt("UTA", "E", "save"),
      attempt("WPG", "F", "save"),
      attempt("UTA", "G", "goal", true),
      attempt("WPG", "H", "save"),
    ];
    const rounds = shootoutRounds(homeFirst, "WPG", "UTA");
    expect(rounds.map((r) => [r.away?.player.name, r.home?.player.name])).toEqual([
      ["B", "A"],
      ["D", "C"],
      ["F", "E"],
      ["H", "G"],
    ]);
    expect(shootoutScore(homeFirst, "WPG", "UTA")).toEqual({ away: 1, home: 2 });
  });

  it("counts each team's goals", () => {
    expect(shootoutScore(attempts, "WPG", "UTA")).toEqual({ away: 0, home: 1 });
  });

  it("words attempts for a screen reader", () => {
    expect(attemptSpoken(attempts[0])).toBe("K. Connor, saved");
    expect(attemptSpoken(attempts[3])).toBe("D. Guenther, scored, the winner");
    expect(attemptSpoken(attempt("WPG", "X", "miss"))).toBe("X, missed");
    expect(shootoutVideoLabel(attempts[3])).toBe("Watch D. Guenther's shootout goal");
  });
});
