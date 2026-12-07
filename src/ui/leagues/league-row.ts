// The league picker at the top of every tab (pure): a button with the picked league, which opens a sheet listing every
// league shown (and "All" on Scores). One pick for every tab. On Scores each league also counts that day's games and
// how many are live, so you can see where the action is before switching.
import type { Game, LeagueId, Tournament } from "../../domain";
import { isTournamentLive } from "../tournament/tournament";

/** A day's games in one league, as a chip shows them. */
export interface DayCount {
  /** Games, or tournaments for a league of them (golf). */
  games: number;
  live: number;
  /** Set for a league of tournaments: the count is of tournaments, not games. */
  tournaments?: boolean;
}

/** Whether the picker is drawn at all: with a single league there is nothing to pick. */
export function showLeagueRow(leagues: readonly LeagueId[]): boolean {
  return leagues.length > 1;
}

/**
 * How many games a day has and how many are live; for a league of tournaments (`tournaments` given and no games),
 * its tournaments instead. Undefined until the day has loaded.
 */
export function dayCount(
  games: readonly Game[] | undefined,
  tournaments?: readonly Tournament[],
): DayCount | undefined {
  if (!games) return undefined;
  if (games.length === 0 && tournaments && tournaments.length > 0) {
    return {
      games: tournaments.length,
      live: tournaments.filter(isTournamentLive).length,
      tournaments: true,
    };
  }
  return { games: games.length, live: games.filter((g) => g.status === "live").length };
}

/** A league's short label: its abbreviation, as the app shows it everywhere. */
export function leagueChipLabel(league: LeagueId): string {
  return league.toUpperCase();
}

/**
 * What a screen reader says for a league: the league's full name, then the day's games when known
 * ("National Basketball Association, 7 games, 2 live"). Whether it is picked is said by its selected state.
 */
export function leagueChipSpoken(name: string, count?: DayCount): string {
  if (!count) return name;
  const noun = count.tournaments ? "tournament" : "game";
  const games = count.games === 1 ? `1 ${noun}` : `${count.games} ${noun}s`;
  return count.live > 0 ? `${name}, ${games}, ${count.live} live` : `${name}, ${games}`;
}

/** The "All" option's count: every league's, once each has loaded. */
export function sumCounts(counts: readonly (DayCount | undefined)[]): DayCount | undefined {
  if (counts.some((c) => c === undefined)) return undefined;
  return counts.reduce<DayCount>((sum, c) => ({ games: sum.games + c!.games, live: sum.live + c!.live }), {
    games: 0,
    live: 0,
  });
}

/** One line of the league sheet, and what the button shows for the picked one. */
export interface LeagueOption {
  /** A league id, or "all" for every league (Scores only). */
  id: LeagueId | "all";
  /** "NHL", "All". */
  label: string;
  /** "National Hockey League", "All leagues". */
  name: string;
  selected: boolean;
  count?: DayCount;
}

/**
 * The sheet's lines, in the order the leagues are shown: "All" first when the screen has it (Scores), selected while
 * on; then each league, the picked one selected unless "All" is.
 */
export function leagueOptions(params: {
  leagues: readonly LeagueId[];
  picked: LeagueId;
  name: (league: LeagueId) => string;
  counts?: Partial<Record<LeagueId, DayCount>>;
  /** Whether the screen offers "All", and whether it is on. */
  all?: { selected: boolean };
}): LeagueOption[] {
  const { leagues, picked, name, counts, all } = params;
  const options: LeagueOption[] = leagues.map((id) => ({
    id,
    label: leagueChipLabel(id),
    name: name(id),
    selected: !all?.selected && id === picked,
    count: counts?.[id],
  }));
  if (!all) return options;
  const allCount = counts && sumCounts(leagues.map((id) => counts[id]));
  return [{ id: "all", label: "All", name: "All leagues", selected: all.selected, count: allCount }, ...options];
}

/** The option the button shows: the selected one, or the first if none is (a picked league since hidden). */
export function pickedOption(options: readonly LeagueOption[]): LeagueOption | undefined {
  return options.find((o) => o.selected) ?? options[0];
}
