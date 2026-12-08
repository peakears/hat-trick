import type { Game, LeagueId, Probables, SpecialEvents, Tournament } from "../../domain";
import { useSportsData } from "../data/sports-data-context";
import { usePolled, type Polled } from "../data/use-polled";
import { shownInOrder } from "./league-days";

export interface LeagueDayPolled {
  league: LeagueId;
  scores: Polled<Game[]>;
  events: Polled<SpecialEvents>;
  /** Probable starters (hockey's goalies): loaded only for a league that has them, on a day with games to come. */
  probables: Polled<Probables>;
  /** The day's tournaments: empty, with no request, for a league of games. */
  tournaments: Polled<Tournament[]>;
  /** The league plays tournaments (golf), so `tournaments` is its day, not `scores`. */
  hasTournaments: boolean;
}

/**
 * The shown leagues' scores for `date` and special events for its week, each its own `usePolled` (one league failing
 * never hides another's games), under the keys the single-league view uses (`{league}:scores:{date}`,
 * `{league}:events:{monday}`, `{league}:probables:{date}`, `{league}:tournaments:{date}`), so switching between "All" and one league costs no request. A league without special
 * events answers empty with no request.
 *
 * The hooks run in a loop over every league the app has, not the leagues shown: that list is fixed when the app starts
 * (the adapter registry), so every render calls them in the same order, as React requires, even when Settings ›
 * Leagues hides one while Scores is mounted. A hidden league's hooks are switched off (no request), and the result
 * holds only the shown leagues, in the user's order.
 */
export function useLeagueDays(shown: readonly LeagueId[], date: string, weekStart: string): LeagueDayPolled[] {
  const sports = useSportsData();
  const days = sports.leagues().map((league) => {
    const on = shown.includes(league);
    const scores = usePolled(`${league}:scores:${date}`, (o) => sports.getScores(league, date, o), on);
    // Only a day with a game still to start needs them: a past day, or one whose games are all under way, asks nothing.
    const upcoming = scores.data?.some((g) => g.status === "scheduled") === true;
    return {
      league,
      scores,
      events: usePolled(`${league}:events:${weekStart}`, (o) => sports.getSpecialEvents(league, weekStart, o), on),
      probables: usePolled(
        `${league}:probables:${date}`,
        (o) => sports.getProbables(league, date, o),
        on && upcoming && sports.supports(league, "probables"),
      ),
      tournaments: usePolled(`${league}:tournaments:${date}`, (o) => sports.getTournaments(league, date, o), on),
      hasTournaments: sports.supports(league, "tournaments"),
    };
  });
  return shownInOrder(days, shown);
}
