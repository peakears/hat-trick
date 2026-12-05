import type { Game, Tournament } from "../../domain";
import { gameStatusLabel } from "../common/format";
import { favoritesFor, involvesFavorite } from "../team/favorites";

/**
 * Spoiler shield rules (scores only: Scores cards and the game page; Standings and Leaders are not shielded). Pure module: no React Native imports, so it is unit tested.
 * The shield only changes what is shown. Data is still fetched and cached as usual, so turning it off
 * (or tapping Show) needs no reload. Reveals last until the app closes, or until the shield is switched on again.
 */

export interface Reveals {
  /** "Show all scores" was tapped: every game's score is visible. */
  all: boolean;
  /** Games whose score was shown one by one. */
  games: string[];
}

export const NO_REVEALS: Reveals = { all: false, games: [] };

export function revealGame(reveals: Reveals, gameId: string): Reveals {
  return reveals.games.includes(gameId) ? reveals : { ...reveals, games: [...reveals.games, gameId] };
}

export function revealAllGames(reveals: Reveals): Reveals {
  return reveals.all ? reveals : { ...reveals, all: true };
}

/** Only games that have started have a score to give away. */
function hasScore(game: Pick<Game, "status">): boolean {
  return game.status === "live" || game.status === "final";
}

/** Which games the shield covers: every game, or only those of the favourite teams (Settings › Watching). */
export const SPOILER_SCOPES = ["all", "favorites"] as const;
export type SpoilerScope = (typeof SPOILER_SCOPES)[number];

export type ShieldedGame = Pick<Game, "id" | "status" | "league" | "home" | "away">;

/**
 * Whether a game's score is hidden. With `favoritesOnly` (the favourites' `league:team` keys, when the shield covers
 * only them), a game without a favourite team is never hidden.
 */
export function isGameHidden(
  game: ShieldedGame,
  enabled: boolean,
  reveals: Reveals,
  favoritesOnly?: readonly string[],
): boolean {
  if (favoritesOnly && !involvesFavorite(game, favoritesFor(game.league, favoritesOnly))) return false;
  return enabled && hasScore(game) && !reveals.all && !reveals.games.includes(game.id);
}

/**
 * Whether a tournament's leaderboard is hidden: once it has started, until revealed (by `tournamentRevealKey`). A
 * shield that covers only favourites (`favoritePlayersOnly`: the favourite players' `league:id` keys) hides one only
 * when a favourite player is in its field.
 */
export function isTournamentHidden(
  tournament: Pick<Tournament, "id" | "status" | "league" | "leaderboard">,
  enabled: boolean,
  reveals: Reveals,
  favoritePlayersOnly?: readonly string[],
): boolean {
  if (favoritePlayersOnly) {
    const keys = new Set(favoritePlayersOnly);
    if (!tournament.leaderboard.some((e) => keys.has(`${tournament.league}:${e.player.id}`))) return false;
  }
  const started = tournament.status === "live" || tournament.status === "final";
  return enabled && started && !reveals.all && !reveals.games.includes(tournamentRevealKey(tournament.id));
}

/** How a revealed tournament is remembered among the revealed games (ids are only unique within one kind). */
export function tournamentRevealKey(id: string): string {
  return `tournament:${id}`;
}

/**
 * The status text for a game. A hidden finished game says only "Final": "Final/OT" and "Final/SO"
 * would give something away. A live clock says nothing about the score, so it stays.
 */
export function statusLabelFor(game: Game, hidden: boolean): string {
  return hidden && game.status === "final" ? "Final" : gameStatusLabel(game);
}
