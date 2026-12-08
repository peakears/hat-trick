// Probable starters (hockey's goalies) on Scores cards and the game page (pure; tested in probables.test.ts).
import type { Game, MatchupProbables, ProbableStarter, Probables } from "../../domain";

/**
 * A game's probable starters, matched by its teams (a league plays each pair once a day). Before the game only: once
 * it starts, the box score names who is really in net. Undefined when neither is known.
 */
export function probablesFor(
  game: Pick<Game, "status" | "away" | "home">,
  probables: Probables | undefined,
): MatchupProbables | undefined {
  if (game.status !== "scheduled" || !probables) return undefined;
  return probables.games.find((p) => p.awayId === game.away.team.id && p.homeId === game.home.team.id);
}

/** A starter as a screen reader says it: "Adin Hill, expected". */
function spokenStarter(starter: ProbableStarter | undefined): string {
  if (!starter) return "not named yet";
  return `${starter.name}, ${starter.confirmed ? "confirmed" : "expected"}`;
}

/**
 * The line on a Scores card, away first as the card lists the teams: "VGK A. Hill · MTL J. Fowler" ("TBD" for a
 * starter not named yet), and what a screen reader says for it.
 */
export function probablesLine(
  game: Pick<Game, "away" | "home">,
  probables: MatchupProbables,
  title: string,
): { shown: string; spoken: string } {
  const side = (abbrev: string, starter: ProbableStarter | undefined) => `${abbrev} ${starter?.shortName ?? "TBD"}`;
  return {
    shown: `${side(game.away.team.abbrev, probables.away)} · ${side(game.home.team.abbrev, probables.home)}`,
    spoken: `${title}: ${game.away.team.name}, ${spokenStarter(probables.away)}; ${game.home.team.name}, ${spokenStarter(probables.home)}`,
  };
}

/** The status word under a starter on the game page. */
export function starterStatus(starter: ProbableStarter): string {
  return starter.confirmed ? "Confirmed" : "Expected";
}
