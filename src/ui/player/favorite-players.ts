import type { LeaderboardEntry, LeagueId, Player, Tournament } from "../../domain";

/**
 * Favourite players, for a sport of players rather than teams (golf). Stored in the settings with the name, so
 * Settings and setup list them without a request: `{ league, id, name }`. Keyed like favourite teams, `league:id`
 * ("pga:9478"), which is also the key their alert switches are stored under (`playerAlerts`). Pure, so it is tested.
 */
export interface FavoritePlayer {
  league: LeagueId;
  id: string;
  name: string;
}

export function playerKey(player: { league: LeagueId; id: string }): string {
  return `${player.league}:${player.id}`;
}

/** A stored list cleaned up: blanks and repeats dropped, first kept. */
export function normalizeFavoritePlayers(stored: readonly FavoritePlayer[]): FavoritePlayer[] {
  const seen = new Set<string>();
  return stored.filter((p) => {
    const key = playerKey(p);
    if (!p.league || !p.id || !p.name || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** The player ids of `league`'s favourites, in the order they were picked. */
export function favoritePlayerIds(league: LeagueId, favorites: readonly FavoritePlayer[]): string[] {
  return favorites.filter((p) => p.league === league).map((p) => p.id);
}

export function isFavoritePlayer(favorites: readonly FavoritePlayer[], player: { league: LeagueId; id: string }) {
  return favorites.some((p) => p.league === player.league && p.id === player.id);
}

/** Adds the player if not a favourite yet, removes them if so. Returns a new list. */
export function toggleFavoritePlayer(favorites: readonly FavoritePlayer[], player: Player): FavoritePlayer[] {
  if (isFavoritePlayer(favorites, player)) return favorites.filter((p) => playerKey(p) !== playerKey(player));
  return [...favorites, { league: player.league, id: player.id, name: player.name }];
}

/** The leagues that have a favourite player, in the order their first one was picked. */
export function leaguesWithFavoritePlayers(favorites: readonly FavoritePlayer[]): LeagueId[] {
  return [...new Set(favorites.map((p) => p.league))];
}

/** The favourites' lines on a tournament's leaderboard, in leaderboard order. `ids` is the league's favourite ids. */
export function favoriteEntries(t: Pick<Tournament, "leaderboard">, ids: readonly string[]): LeaderboardEntry[] {
  const wanted = new Set(ids);
  return t.leaderboard.filter((e) => wanted.has(e.player.id));
}

/** A player's surname for short lists ("Scottie Scheffler" -> "Scheffler"; one-word names stay whole). */
export function surname(name: string): string {
  const parts = name.trim().split(/\s+/);
  return parts[parts.length - 1] ?? name;
}

/** "Scheffler, MacIntyre" with one league, "PGA: Scheffler · LPGA: Ko" with more. */
export function favoritePlayersLabel(favorites: readonly FavoritePlayer[]): string {
  const leagues = leaguesWithFavoritePlayers(favorites);
  const names = (league: LeagueId) =>
    favorites
      .filter((p) => p.league === league)
      .map((p) => surname(p.name))
      .join(", ");
  if (leagues.length === 1) return names(leagues[0]);
  return leagues.map((l) => `${l.toUpperCase()}: ${names(l)}`).join(" · ");
}

/** The points list's rows whose name contains every word typed, ignoring case and accents ("aberg" finds Åberg). */
export function filterPlayers<T extends { player: { name: string } }>(rows: readonly T[], query: string): T[] {
  const fold = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...rows];
  return rows.filter((r) => {
    const name = fold(r.player.name);
    return words.every((w) => name.includes(w));
  });
}
