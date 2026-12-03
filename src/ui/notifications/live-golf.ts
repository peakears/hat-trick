// Pure rules for following favourite players' rounds in the live score notification (golf, #167): which tournaments
// to follow, the ongoing notification's lines, the alerts (a finished round, a missed cut, the final result), and when
// to stop. The loop that runs them is live-tracker-run.ts, beside team sports' games. Tested in live-golf.test.ts.
import type { LeaderboardEntry, LeagueId, Tournament } from "../../domain";
import { toParLabel } from "../tournament/tournament";
import { timeLabel } from "../common/format";
import { TRACK_LATE_MS, TRACK_LEAD_MS, type Alert } from "./live-tracker";

/** A followed tournament's key, which its notifications carry: "pga:tournament:401850982". */
export function tournamentFollowKey(t: { league: LeagueId; id: string }): string {
  return `${t.league}:tournament:${t.id}`;
}

/** What a tapped notification's key opens: a game ("nba:401910043", a bare id is the NHL's) or a tournament. */
export function followTarget(key: string): { kind: "game" | "tournament"; league: LeagueId; id: string } {
  const at = key.indexOf(":");
  if (at < 0) return { kind: "game", league: "nhl", id: key };
  const league = key.slice(0, at);
  const rest = key.slice(at + 1);
  return rest.startsWith("tournament:")
    ? { kind: "tournament", league, id: rest.slice("tournament:".length) }
    : { kind: "game", league, id: rest };
}

/** The favourites' lines in `t`: `favorites` are players' `league:id` keys. */
function favoritesIn(t: Tournament, favorites: readonly string[]): LeaderboardEntry[] {
  const keys = new Set(favorites);
  return t.leaderboard.filter((e) => keys.has(`${t.league}:${e.player.id}`));
}

/** On the course, or teeing off within TRACK_LEAD_MS (and not given up on: TRACK_LATE_MS after the tee time). */
function active(e: LeaderboardEntry, now: number): boolean {
  if (e.state === "playing") return e.thru === undefined || e.thru < 18;
  if ((e.state !== "scheduled" && e.state !== "finished") || !e.teeTime) return false;
  const tee = Date.parse(e.teeTime);
  return tee - now <= TRACK_LEAD_MS && now - tee <= TRACK_LATE_MS;
}

/** The tournaments worth following now: a favourite player is on the course or about to tee off. */
export function tournamentsToFollow(tournaments: readonly Tournament[], favorites: readonly string[], now: number) {
  return tournaments.filter((t) => t.status !== "final" && favoritesIn(t, favorites).some((e) => active(e, now)));
}

/** What the tracker remembers about a followed tournament between checks: each favourite's rounds done and state. */
export interface GolfFollowState {
  players: Record<string, { rounds: number; state: LeaderboardEntry["state"] }>;
}

export interface GolfFollowOptions {
  /** The spoiler shield is on: no scores or positions in the notifications. */
  hidden: boolean;
  /** Post an alert for a finished round, a missed cut and the final result. */
  alerts: boolean;
  now: number;
}

export interface GolfFollowUpdate {
  state: GolfFollowState;
  /** One line per favourite for the ongoing notification; empty once nobody followed is on the course. */
  lines: { gameId: string; title: string; body: string }[];
  alerts: Alert[];
  /** No favourite is on the course or about to tee off, or the tournament is over: stop following it. */
  done: boolean;
}

/** "S. Scheffler" for the ongoing notification's short lines. */
function shortName(name: string): string {
  const parts = name.trim().split(/\s+/);
  return parts.length < 2 ? name : `${parts[0][0]}. ${parts.slice(1).join(" ")}`;
}

/** "T2 · -10 · thru 12", "Tees off 1:10 PM", "-10 · round done": one favourite now. */
function lineFor(e: LeaderboardEntry, hidden: boolean): string {
  if (e.state === "scheduled" || (e.state === "finished" && e.teeTime)) {
    const tee = e.teeTime ? `Tees off ${timeLabel(e.teeTime)}` : "Not started";
    return e.state === "finished" && !hidden && e.toPar !== undefined ? `${toParLabel(e.toPar)} · ${tee}` : tee;
  }
  const progress = e.thru === undefined ? "" : e.thru >= 18 ? "round done" : `thru ${e.thru}`;
  if (hidden) return progress ? `${progress[0].toUpperCase()}${progress.slice(1)} · score hidden` : "Score hidden";
  return [e.position, e.toPar === undefined ? undefined : toParLabel(e.toPar), progress].filter(Boolean).join(" · ");
}

/**
 * One check of a followed tournament: the ongoing lines for the favourites in it, alerts for what changed since the
 * last check (a round finished, a missed cut, the final), and whether to stop. The first check only remembers.
 */
export function followTournament(
  previous: GolfFollowState | undefined,
  t: Tournament,
  favorites: readonly string[],
  options: GolfFollowOptions,
): GolfFollowUpdate {
  const key = tournamentFollowKey(t);
  const entries = favoritesIn(t, favorites);
  const state: GolfFollowState = { players: {} };
  const alerts: Alert[] = [];
  for (const e of entries) {
    const rounds = e.rounds.filter((r) => r !== null).length;
    state.players[e.player.id] = { rounds, state: e.state };
    const before = previous?.players[e.player.id];
    if (!before || !options.alerts || options.hidden) continue;
    if (t.status === "final" && rounds > before.rounds && e.position) {
      const won = e.position === "1";
      alerts.push({
        id: `${key}:${e.player.id}:final`,
        title: won ? `${e.player.name} wins the ${t.name}` : `${e.player.name} finishes ${e.position}`,
        body: [e.toPar === undefined ? "" : toParLabel(e.toPar), won ? "" : t.name, e.earnings ?? ""]
          .filter(Boolean)
          .join(" · "),
      });
    } else if (rounds > before.rounds) {
      const last = e.rounds[rounds - 1];
      alerts.push({
        id: `${key}:${e.player.id}:round${rounds}`,
        title: `${e.player.name}: ${last ? `${last.strokes} (${last.toPar})` : "round done"} in round ${rounds}`,
        body: [e.position, e.toPar === undefined ? undefined : `${toParLabel(e.toPar)} overall`, t.name]
          .filter(Boolean)
          .join(" · "),
      });
    } else if (e.state === "cut" && before.state !== "cut") {
      alerts.push({
        id: `${key}:${e.player.id}:cut`,
        title: `${e.player.name} misses the cut`,
        body: [e.toPar === undefined ? "" : toParLabel(e.toPar), t.name].filter(Boolean).join(" · "),
      });
    }
  }
  const followed = entries.filter((e) => active(e, options.now));
  const lines = followed.map((e) => ({
    gameId: key,
    title: entries.length === 1 || followed.length === 1 ? `${e.player.name} · ${t.name}` : shortName(e.player.name),
    body: lineFor(e, options.hidden),
  }));
  return { state, lines, alerts, done: t.status === "final" || t.status === "postponed" || followed.length === 0 };
}
