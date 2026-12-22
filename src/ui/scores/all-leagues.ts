// The Scores tab's "All" view (pure): every league's games for the day in one list. Your teams' games come first,
// from every league, then each league under its own heading. Each league is loaded on its own, so one that fails
// shows a note under its heading while the others still show their games.
import type { Game, LeagueId, Tournament } from "../../domain";
import { sortGamesForScores } from "../common/format";
import { favoritesFor, involvesFavorite } from "../team/favorites";
import { tournamentsSummary } from "../tournament/tournament";

/** One league's day as the Scores tab loaded it. */
export interface LeagueDay {
  league: LeagueId;
  /** Undefined until loaded, or when the request failed with nothing cached. */
  games?: Game[];
  failed: boolean;
  /**
   * For a league of tournaments (golf), which has no games: the day's tournaments, undefined until loaded or when
   * the request failed with nothing cached. Absent for a league of games.
   */
  tournaments?: Tournament[];
  /** The league plays tournaments, not games: its section lists `tournaments`. */
  hasTournaments?: boolean;
}

export interface AllLeaguesSection {
  key: string;
  title: string;
  /** Set on a league's own section: its heading is drawn in the league's colour. */
  league?: LeagueId;
  /** "2 live · 3 final" beside a league's heading. */
  summary?: string;
  /** Shown under a league's heading when it has no games to list. */
  note?: string;
  data: Game[];
  /** A league of tournaments' cards, shown under its heading in place of games. */
  tournaments?: Tournament[];
}

/** "2 live · 1 upcoming · 3 final"; statuses with no games are left out. Empty for no games. */
export function daySummary(games: readonly Game[]): string {
  const count = (status: Game["status"]) => games.filter((g) => g.status === status).length;
  const parts: [number, string][] = [
    [count("live"), "live"],
    [count("scheduled"), "upcoming"],
    [count("final"), "final"],
    [count("postponed"), "postponed"],
  ];
  return parts
    .filter(([n]) => n > 0)
    .map(([n, label]) => `${n} ${label}`)
    .join(" · ");
}

/**
 * The "All" list: "Your teams" (favourites' games from every league, live first) when there are any, then one
 * section per league in the app's order with the rest of its games, its summary counting those. A league with nothing
 * to list (no games or tournaments that day, or every game in "Your teams") gets no section; one that failed or is
 * still loading is listed, a failed one with a note under its heading. `favorites` are the stored `league:team` keys.
 */
export function allLeaguesSections(days: readonly LeagueDay[], favorites: readonly string[]): AllLeaguesSection[] {
  const isFavoriteGame = (g: Game) => involvesFavorite(g, favoritesFor(g.league, favorites));
  const all = days.flatMap((d) => d.games ?? []);
  const sections: AllLeaguesSection[] = [];
  const yours = sortGamesForScores(all.filter(isFavoriteGame));
  if (yours.length > 0) sections.push({ key: "favorites", title: "Your teams", data: yours });
  for (const day of days) {
    if (day.hasTournaments) {
      const tournaments = day.tournaments ?? [];
      // Loaded and nothing on this week: no heading to say so.
      if (day.tournaments && tournaments.length === 0) continue;
      sections.push({
        key: `league:${day.league}`,
        title: day.league.toUpperCase(),
        league: day.league,
        summary: tournamentsSummary(tournaments) || undefined,
        note:
          !day.tournaments && day.failed
            ? `Couldn't load ${day.league.toUpperCase()} scores. Pull down to try again.`
            : undefined,
        data: [],
        tournaments,
      });
      continue;
    }
    const games = day.games ?? [];
    const rest = sortGamesForScores(games.filter((g) => !isFavoriteGame(g)));
    // Loaded with no games, or every game of the day up in "Your teams": a heading here would have nothing under it.
    if (day.games && rest.length === 0) continue;
    const note =
      !day.games && day.failed
        ? `Couldn't load ${day.league.toUpperCase()} scores. Pull down to try again.`
        : undefined;
    sections.push({
      key: `league:${day.league}`,
      title: day.league.toUpperCase(),
      league: day.league,
      // What is listed under the heading: games already up in "Your teams" are not counted again.
      summary: daySummary(rest) || undefined,
      note,
      data: rest,
    });
  }
  return sections;
}
