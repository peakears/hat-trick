// How long each kind of data stays fresh, based on game status.
// League-agnostic: it only reads domain types.

import type { Game, GameDetail, Scorecard, TeamDetail, Tournament } from "../domain";

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const FRESHNESS = {
  /** A game is in progress: scores change every few seconds. */
  live: 20 * SECOND,
  /** A game starts within this window (or should have started): watch for puck drop. */
  startingSoonWindow: 15 * MINUTE,
  startingSoon: 1 * MINUTE,
  /** Scheduled later today or tomorrow. */
  scheduled: 5 * MINUTE,
  /** Scheduled more than a day away: only start times can change. */
  scheduledFar: 1 * HOUR,
  /** Finished within the last day: stat corrections still happen. */
  recentFinal: 1 * HOUR,
  /** Just finished but the three stars are not named yet: they usually follow within minutes. */
  awaitingStars: 2 * MINUTE,
  /** How long after the start time a finished game still waits for its stars. */
  awaitingStarsWindow: 6 * HOUR,
  /** Finished more than a day ago. */
  oldFinal: 7 * DAY,
  /** No games on the date: the schedule could still be published. */
  noGames: 1 * HOUR,
  standings: 10 * MINUTE,
  /** Season totals only change when a game ends. */
  team: 30 * MINUTE,
  /** The team is playing (or about to): its stats and games are about to change. */
  teamLive: 1 * MINUTE,
  leaders: 30 * MINUTE,
  /** News: outlets post through the day, but each refresh reads several feeds (a few hundred KB). */
  news: 30 * MINUTE,
  /** A player's page: season totals and recent games only change when one of their games ends. */
  player: 30 * MINUTE,
  /** The league picks its featured players by hand, a few times a week at most. */
  spotlight: 6 * HOUR,
  /** Special events are set when the schedule is made. */
  specialEvents: 12 * HOUR,
  /** Probable goalies are named a few days ahead and change a few times a day at most (morning skate). */
  probables: 30 * MINUTE,
  /** A tournament round is on: positions change with every hole, but more slowly than a game's score. */
  tournamentLive: 1 * MINUTE,
  /** A tournament between rounds (overnight, or before the first tee time of the day). */
  tournamentBetweenRounds: 15 * MINUTE,
} as const;

/** How long one game stays fresh. */
export function gameFreshness(game: Game, now: number): number {
  const start = Date.parse(game.startTime);
  switch (game.status) {
    case "live":
      return FRESHNESS.live;
    case "scheduled": {
      const untilStart = start - now;
      if (untilStart <= FRESHNESS.startingSoonWindow) return FRESHNESS.startingSoon;
      if (untilStart > DAY) return FRESHNESS.scheduledFar;
      return FRESHNESS.scheduled;
    }
    case "final":
      // Games last about three hours, so "started over a day ago" means finished a while back.
      return now - start > DAY ? FRESHNESS.oldFinal : FRESHNESS.recentFinal;
    case "postponed":
      return FRESHNESS.recentFinal;
  }
}

/**
 * A game page: as fresh as its game, but re-checked soon after the final until the three stars and the recap arrive
 * (the league posts both some time after the game).
 */
export function gameDetailFreshness(detail: GameDetail, now: number): number {
  const { game } = detail;
  const missing = !detail.threeStars || !detail.videos?.some((v) => v.kind === "recap");
  const waiting =
    game.status === "final" && missing && now - Date.parse(game.startTime) < FRESHNESS.awaitingStarsWindow;
  return waiting ? Math.min(FRESHNESS.awaitingStars, gameFreshness(game, now)) : gameFreshness(game, now);
}

/** A day of scores is as fresh as its most urgent game. */
export function scoresFreshness(games: Game[], now: number): number {
  if (games.length === 0) return FRESHNESS.noGames;
  return Math.min(...games.map((g) => gameFreshness(g, now)));
}

/**
 * A team page is as fresh as the team's games allow: short while it plays or is about to (or just
 * started on a stale schedule), otherwise a long time, since season totals change once a game ends.
 */
export function teamFreshness(detail: TeamDetail, now: number): number {
  const playingSoon = (detail.recent ?? []).concat(detail.upcoming ?? []).some((g) => {
    if (g.status === "live") return true;
    const untilStart = Date.parse(g.startTime) - now;
    // A scheduled game that should have started up to 3 hours ago is still waiting to be updated.
    return g.status === "scheduled" && untilStart <= FRESHNESS.startingSoonWindow && untilStart > -3 * HOUR;
  });
  return playingSoon ? FRESHNESS.teamLive : FRESHNESS.team;
}

/**
 * A tournament is fresh for a minute while anyone is on the course or due to tee off within the window, longer
 * between rounds. Before it starts and once final, as a game.
 */
export function tournamentFreshness(t: Tournament, now: number): number {
  const start = Date.parse(`${t.startDate}T12:00:00Z`);
  switch (t.status) {
    case "live": {
      const onCourse = t.leaderboard.some((e) => e.state === "playing");
      const teeingOff = t.leaderboard.some(
        (e) => e.teeTime !== undefined && Date.parse(e.teeTime) - now <= FRESHNESS.startingSoonWindow,
      );
      return onCourse || teeingOff ? FRESHNESS.tournamentLive : FRESHNESS.tournamentBetweenRounds;
    }
    case "scheduled": {
      const tees = t.leaderboard.flatMap((e) => (e.teeTime ? [Date.parse(e.teeTime)] : []));
      const first = tees.length > 0 ? Math.min(...tees) : start;
      if (first - now <= FRESHNESS.startingSoonWindow) return FRESHNESS.startingSoon;
      return first - now > DAY ? FRESHNESS.scheduledFar : FRESHNESS.scheduled;
    }
    case "final":
      return now - Date.parse(`${t.endDate}T23:59:59Z`) > DAY ? FRESHNESS.oldFinal : FRESHNESS.recentFinal;
    case "postponed":
      return FRESHNESS.recentFinal;
  }
}

/** A day's tournaments are as fresh as the most urgent one. */
export function tournamentsFreshness(tournaments: Tournament[], now: number): number {
  if (tournaments.length === 0) return FRESHNESS.noGames;
  return Math.min(...tournaments.map((t) => tournamentFreshness(t, now)));
}

/** A scorecard with a round under way is fresh for a minute; otherwise it waits for the next round. */
export function scorecardFreshness(card: Scorecard): number {
  const playing = card.rounds.some((r) => r.holes.length > 0 && r.holes.length < 18);
  return playing ? FRESHNESS.tournamentLive : FRESHNESS.tournamentBetweenRounds;
}
