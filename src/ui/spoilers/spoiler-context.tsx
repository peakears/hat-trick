import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Game, Tournament } from "../../domain";
import { useSettings } from "../settings/settings-context";
import {
  NO_REVEALS,
  isGameHidden,
  isTournamentHidden,
  revealAllGames,
  revealGame,
  statusLabelFor,
  tournamentRevealKey,
  type Reveals,
  type ShieldedGame,
} from "./spoilers";
import { playerKey } from "../player/favorite-players";

interface SpoilerContextValue {
  /** The Settings switch. */
  enabled: boolean;
  /** True while this game's score, box score and result-revealing details should be hidden. */
  isHidden: (game: ShieldedGame) => boolean;
  /** Status text that does not give the result away while the game is hidden. */
  statusLabel: (game: Game) => string;
  /** "Show all scores" was tapped, so there is nothing left to reveal on Scores. */
  allRevealed: boolean;
  reveal: (gameId: string) => void;
  revealAll: () => void;
  /** True while this tournament's leaderboard (positions, scores) should be hidden. */
  isTournamentHidden: (tournament: Pick<Tournament, "id" | "status" | "league" | "leaderboard">) => boolean;
  revealTournament: (tournamentId: string) => void;
}

const SpoilerContext = createContext<SpoilerContextValue | null>(null);

/** Holds what the user has tapped to show. Kept in memory only, so every app launch starts shielded. */
export function SpoilerProvider({ children }: { children: ReactNode }) {
  const { settings } = useSettings();
  const enabled = settings.spoilerShield;
  // Only the favourites' games, when the shield covers just them; undefined covers every game.
  const only = settings.spoilerScope === "favorites" ? settings.favoriteTeams : undefined;
  const onlyPlayers = useMemo(
    () => (settings.spoilerScope === "favorites" ? settings.favoritePlayers.map(playerKey) : undefined),
    [settings.spoilerScope, settings.favoritePlayers],
  );
  const [reveals, setReveals] = useState<Reveals>(NO_REVEALS);

  // Turning the shield on (again) starts from everything hidden.
  useEffect(() => {
    if (enabled) setReveals(NO_REVEALS);
  }, [enabled]);

  const isHidden = useCallback(
    (game: ShieldedGame) => isGameHidden(game, enabled, reveals, only),
    [enabled, reveals, only],
  );
  const tournamentHidden = useCallback(
    (t: Pick<Tournament, "id" | "status" | "league" | "leaderboard">) =>
      isTournamentHidden(t, enabled, reveals, onlyPlayers),
    [enabled, reveals, onlyPlayers],
  );
  const statusLabel = useCallback(
    (game: Game) => statusLabelFor(game, isGameHidden(game, enabled, reveals, only)),
    [enabled, reveals, only],
  );

  const value = useMemo<SpoilerContextValue>(
    () => ({
      enabled,
      isHidden,
      statusLabel,
      allRevealed: reveals.all,
      reveal: (gameId) => setReveals((r) => revealGame(r, gameId)),
      revealAll: () => setReveals((r) => revealAllGames(r)),
      isTournamentHidden: tournamentHidden,
      revealTournament: (id) => setReveals((r) => revealGame(r, tournamentRevealKey(id))),
    }),
    [enabled, reveals, isHidden, statusLabel, tournamentHidden],
  );
  return <SpoilerContext.Provider value={value}>{children}</SpoilerContext.Provider>;
}

export function useSpoilers(): SpoilerContextValue {
  const value = useContext(SpoilerContext);
  if (!value) throw new Error("useSpoilers must be used inside SpoilerProvider");
  return value;
}
