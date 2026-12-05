// Pure rules for following favourite players' rounds in the live score notification (golf, #167): which tournaments
// to follow, the ongoing notification's lines, the alerts (a finished round, a missed cut, a withdrawal, the final result), and when
// to stop. Once favourites have finished the last round, it waits quietly for the tournament to end, so the final
// result can be announced (FINISH_POLL_MS, at most FINISH_WAIT_MS). The cut is not waited for: it is often hours after
// an early round ends. The loop that runs them is live-tracker-run.ts, beside team sports' games. Tested in live-golf.test.ts.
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

/** How often a tournament is checked while only waiting for its final result: nothing there is urgent. */
export const FINISH_POLL_MS = 5 * 60_000;
/** How long after the favourites finish the last round the final result is waited for (playoffs, late groups). */
export const FINISH_WAIT_MS = 3 * 60 * 60_000;

function roundsDone(e: LeaderboardEntry): number {
  return e.rounds.filter((r) => r !== null).length;
}

/** Done with the tournament's last round and still in it (not cut or withdrawn): waiting for the others. */
function finishedLastRound(e: LeaderboardEntry, t: Tournament): boolean {
  if (e.state !== "finished" && e.state !== "playing") return false;
  return roundsDone(e) >= t.rounds && (e.state === "finished" || (e.thru ?? 0) >= 18);
}

/**
 * What the tracker remembers about a followed tournament between checks: each favourite's rounds done and state, the
 * tournament's status, and since when it has only been waiting for the final result.
 */
export interface GolfFollowState {
  players: Record<string, { rounds: number; state: LeaderboardEntry["state"] }>;
  status?: Tournament["status"];
  waitingSince?: number;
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
  /** Only waiting for the final result: the loop may check every FINISH_POLL_MS instead of every 30 s. */
  waiting: boolean;
}

/** "S. Scheffler" for the ongoing notification's short lines. */
function shortName(name: string): string {
  const parts = name.trim().split(/\s+/);
  return parts.length < 2 ? name : `${parts[0][0]}. ${parts.slice(1).join(" ")}`;
}

/** "T2 · -10 · thru 12", "Tees off 1:10 PM", "T3 · -5 · Tees off 12:14 PM" (between rounds): one favourite now. */
function lineFor(e: LeaderboardEntry, hidden: boolean): string {
  if (e.state === "scheduled" || (e.state === "finished" && e.teeTime)) {
    const tee = e.teeTime ? `Tees off ${timeLabel(e.teeTime)}` : "Not started";
    // Between rounds ESPN marks players scheduled again, with their total so far.
    if (hidden || e.toPar === undefined) return tee;
    return [e.position, toParLabel(e.toPar), tee].filter(Boolean).join(" · ");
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
  const state: GolfFollowState = { players: {}, status: t.status };
  const alerts: Alert[] = [];
  const justFinal = t.status === "final" && previous !== undefined && previous.status !== "final";
  for (const e of entries) {
    const rounds = roundsDone(e);
    state.players[e.player.id] = { rounds, state: e.state };
    const before = previous?.players[e.player.id];
    if (!before || !options.alerts || options.hidden) continue;
    // The final result replaces the last round's alert when both come in one check.
    if (justFinal && e.position && finishedLastRound(e, t)) {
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
    } else if ((e.state === "withdrawn" || e.state === "disqualified") && before.state !== e.state) {
      alerts.push({
        id: `${key}:${e.player.id}:${e.state}`,
        title: `${e.player.name} ${e.state === "withdrawn" ? "withdraws" : "is disqualified"}`,
        body: [e.toPar === undefined ? "" : toParLabel(e.toPar), t.name].filter(Boolean).join(" · "),
      });
    }
  }
  const over = t.status === "final" || t.status === "postponed";
  let followed = entries.filter((e) => active(e, options.now));
  let waiting = false;
  if (!over && followed.length === 0) {
    const finished = entries.filter((e) => finishedLastRound(e, t));
    const since = previous?.waitingSince ?? options.now;
    // Only a follow already running waits (the first check has no previous), and not past FINISH_WAIT_MS.
    if (previous && finished.length > 0 && options.now - since <= FINISH_WAIT_MS) {
      followed = finished;
      waiting = true;
      state.waitingSince = since;
    }
  }
  const lines = followed.map((e) => ({
    gameId: key,
    title: entries.length === 1 || followed.length === 1 ? `${e.player.name} · ${t.name}` : shortName(e.player.name),
    body: waiting ? `${lineFor(e, options.hidden)} · waiting for the finish` : lineFor(e, options.hidden),
  }));
  return { state, lines, alerts, done: over || followed.length === 0, waiting };
}
