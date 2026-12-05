// The widget's team picker lists (pure; tested in widget-picker.test.ts).
import type { LeagueId, Standings, Team } from "../../domain";
import { teamsByDivision } from "../settings/onboarding";
import { favoriteLeague, favoritesFor } from "../team/favorites";

/**
 * The leagues a team widget can follow: those with team pages, as the widget shows a team's games. A league without
 * teams (golf) never has them, so it is never offered; a widget for it would be a different widget.
 */
export function widgetLeagues(
  leagues: readonly LeagueId[],
  supports: (league: LeagueId, feature: "team") => boolean,
): LeagueId[] {
  return leagues.filter((l) => supports(l, "team"));
}

/** A league's teams A to Z, from its standings (the Standings tab's cache entry). Empty until they load. */
export function leagueTeams(standings: Standings | undefined): Team[] {
  return teamsByDivision(standings)
    .flatMap((g) => g.teams)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** The favourite teams, in the order starred, found in the leagues' loaded teams (one still loading is skipped). */
export function favoriteTeamList(
  favorites: readonly string[],
  teams: Partial<Record<LeagueId, readonly Team[]>>,
): Team[] {
  const out: Team[] = [];
  for (const key of favorites) {
    const league = favoriteLeague(key);
    const [id] = favoritesFor(league, [key]);
    const team = teams[league]?.find((t) => t.id === id);
    if (team) out.push(team);
  }
  return out;
}

/** The league the picker opens on: the first favourite's, if the app has it, else the first league. */
export function startLeague(favorites: readonly string[], leagues: readonly LeagueId[]): LeagueId | undefined {
  const fromFavorite = favorites.map(favoriteLeague).find((l) => leagues.includes(l));
  return fromFavorite ?? leagues[0];
}
