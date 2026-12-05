// The game page's shootout card (pure; tested in shootout.test.ts).
import type { ShootoutAttempt } from "../../domain";

/** One round: each team's attempt in it. A team that did not need to shoot (the shootout was over) has none. */
export interface ShootoutRound {
  /** 1 for the first round. */
  round: number;
  away?: ShootoutAttempt;
  home?: ShootoutAttempt;
}

/**
 * The attempts paired into rounds: a team's nth attempt is in round n, whichever team shot first. Attempts by a team
 * that is neither side are left out.
 */
export function shootoutRounds(attempts: readonly ShootoutAttempt[], awayId: string, homeId: string): ShootoutRound[] {
  const rounds: ShootoutRound[] = [];
  const taken = { away: 0, home: 0 };
  for (const a of attempts) {
    const side = a.teamId === awayId ? "away" : a.teamId === homeId ? "home" : undefined;
    if (!side) continue;
    const n = taken[side]++;
    if (!rounds[n]) rounds[n] = { round: n + 1 };
    rounds[n][side] = a;
  }
  return rounds;
}

/** Each team's shootout goals. */
export function shootoutScore(attempts: readonly ShootoutAttempt[], awayId: string, homeId: string) {
  const goals = (teamId: string) => attempts.filter((a) => a.teamId === teamId && a.result === "goal").length;
  return { away: goals(awayId), home: goals(homeId) };
}

const RESULT_WORDS: Record<ShootoutAttempt["result"], string> = { goal: "scored", save: "saved", miss: "missed" };

/** "K. Connor, saved", "D. Guenther, scored, the winner". */
export function attemptSpoken(a: ShootoutAttempt): string {
  return [a.player.name, RESULT_WORDS[a.result], a.gameWinner ? "the winner" : undefined].filter(Boolean).join(", ");
}

/** What a screen reader says for a shootout goal's video button: "Watch D. Guenther's shootout goal". */
export function shootoutVideoLabel(a: ShootoutAttempt): string {
  return `Watch ${a.player.name}'s shootout goal`;
}
