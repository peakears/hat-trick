// Which leagues the app shows, and in what order (pure; tested in followed.test.ts). Settings › Leagues and
// first-run setup choose them; the league row, Scores' All view and the picked league follow them. Settings store
// the leagues hidden, not the ones shown, so a league a later version adds shows up rather than staying hidden.
import type { LeagueId } from "../../domain";

export interface LeagueChoice {
  /** The user's order; leagues not in it (added later) follow, in the app's order. */
  leagueOrder: readonly string[];
  hiddenLeagues: readonly string[];
}

/** Every league the app has, in the user's order. */
export function orderedLeagues(available: readonly LeagueId[], order: readonly string[]): LeagueId[] {
  const rank = (id: LeagueId) => {
    const i = order.indexOf(id);
    return i < 0 ? order.length + available.indexOf(id) : i;
  };
  return [...available].sort((a, b) => rank(a) - rank(b));
}

/** The leagues shown, in the user's order. Never none: if every league is hidden, all are shown. */
export function shownLeagues(available: readonly LeagueId[], choice: LeagueChoice): LeagueId[] {
  const ordered = orderedLeagues(available, choice.leagueOrder);
  const shown = ordered.filter((id) => !choice.hiddenLeagues.includes(id));
  return shown.length > 0 ? shown : ordered;
}

/** The hidden leagues after a league's switch is flipped. The last league shown cannot be hidden. */
export function setLeagueShown(
  available: readonly LeagueId[],
  choice: LeagueChoice,
  league: LeagueId,
  show: boolean,
): string[] {
  const hidden = choice.hiddenLeagues.filter((id) => id !== league);
  if (show) return hidden;
  const left = shownLeagues(available, choice).filter((id) => id !== league);
  return left.length > 0 ? [...hidden, league] : [...choice.hiddenLeagues];
}

/** The order after moving a league one place up (-1) or down (1); unchanged at either end. */
export function moveLeague(
  available: readonly LeagueId[],
  order: readonly string[],
  league: LeagueId,
  step: -1 | 1,
): LeagueId[] {
  const next = orderedLeagues(available, order);
  const from = next.indexOf(league);
  const to = from + step;
  if (from < 0 || to < 0 || to >= next.length) return next;
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}
