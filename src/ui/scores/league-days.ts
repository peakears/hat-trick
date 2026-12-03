// Scores' per-league days (pure; tested in league-days.test.ts).
import type { LeagueId } from "../../domain";

/** The days of the leagues shown, in the order shown; those of hidden leagues are left out. */
export function shownInOrder<T extends { league: LeagueId }>(days: readonly T[], shown: readonly LeagueId[]): T[] {
  return shown.flatMap((league) => days.filter((d) => d.league === league));
}
