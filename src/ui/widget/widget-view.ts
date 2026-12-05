// What the home screen widget shows (pure; tested in widget-view.test.ts). The layout is in TeamScoreWidget.tsx,
// the data in widget-data.ts.
import type { Game, LeagueId, TeamDetail } from "../../domain";
import { dateLabel, localDate, scoresToday, timeLabel } from "../common/format";
import { statusLabelFor } from "../spoilers/spoilers";

/** The team a widget follows: a league and the team's id in it (ids are unique within a league only). */
export interface WidgetTeam {
  league: LeagueId;
  teamId: string;
}

export interface WidgetSide {
  abbrev: string;
  /** Absent before the game and while the spoiler shield hides it. */
  score?: string;
  /** The losing side of a final, drawn dimmer as on the score card. */
  lost: boolean;
}

export type WidgetView =
  | {
      kind: "game";
      league: LeagueId;
      gameId: string;
      live: boolean;
      /** "2nd 12:34", "Final/SO", "Tonight 7:00 PM", "Tue, Dec 9 · 7:00 PM". */
      status: string;
      away: WidgetSide;
      home: WidgetSide;
      /** For a screen reader: "Jets 5, Utah 6, Final/SO". */
      spoken: string;
    }
  | {
      kind: "message";
      title: string;
      detail: string;
      /** The team page it opens; absent opens the app. */
      team?: WidgetTeam;
    };

/**
 * The game a widget shows: one being played, else one played today (until Scores' 5am rollover, so last night's
 * result stays up overnight), else the next one to play, else the last one played. Undefined with no games at all.
 */
export function widgetGame(detail: Pick<TeamDetail, "recent" | "upcoming">, now: Date): Game | undefined {
  const recent = detail.recent ?? []; // newest first
  const upcoming = detail.upcoming ?? []; // soonest first
  const live = [...recent, ...upcoming].find((g) => g.status === "live");
  if (live) return live;
  const today = scoresToday(now);
  const todays = recent.find((g) => scoresToday(new Date(g.startTime)) === today);
  if (todays) return todays;
  return upcoming.find((g) => g.status === "scheduled") ?? upcoming[0] ?? recent[0];
}

/** "Tonight 7:00 PM", "Tomorrow · 7:00 PM", "Tue, Dec 9 · 7:00 PM": when a game starts, from `now`. */
export function startLabel(game: Game, now: Date): string {
  const start = new Date(game.startTime);
  const day = dateLabel(localDate(start), scoresToday(now));
  if (day === "Today") return `${start.getHours() >= 17 ? "Tonight" : "Today"} ${timeLabel(game.startTime)}`;
  return `${day} · ${timeLabel(game.startTime)}`;
}

function statusOf(game: Game, now: Date, hidden: boolean): string {
  if (game.status === "scheduled") return startLabel(game, now);
  const label = statusLabelFor(game, hidden);
  if (game.status !== "final") return label;
  // A result from before today says when it was: "Final · Yesterday".
  const day = dateLabel(localDate(new Date(game.startTime)), scoresToday(now));
  return day === "Today" ? label : `${label} · ${day}`;
}

/** The widget for `game`, or a message when there is none. `hidden`: the spoiler shield hides its score. */
export function widgetView(team: WidgetTeam, game: Game | undefined, now: Date, hidden: boolean): WidgetView {
  if (!game) return { kind: "message", title: team.teamId, detail: "No games scheduled", team };
  const scored = (game.status === "live" || game.status === "final") && !hidden;
  const final = game.status === "final" && !hidden;
  const side = (s: "away" | "home"): WidgetSide => {
    const own = game[s].score;
    const other = game[s === "away" ? "home" : "away"].score;
    return {
      abbrev: game[s].team.abbrev,
      score: scored && own !== null ? String(own) : undefined,
      lost: final && own !== null && other !== null && own < other,
    };
  };
  const away = side("away");
  const home = side("home");
  const status = statusOf(game, now, hidden);
  const says = (s: "away" | "home", w: WidgetSide) =>
    w.score === undefined ? game[s].team.name : `${game[s].team.name} ${w.score}`;
  return {
    kind: "game",
    league: game.league,
    gameId: game.id,
    live: game.status === "live",
    status,
    away,
    home,
    spoken: `${says("away", away)}, ${says("home", home)}, ${status}`,
  };
}

/** Before a team is picked (the picker was closed): the widget asks for one. */
export const SETUP_VIEW: WidgetView = { kind: "message", title: "Team score", detail: "Hold to pick a team" };

/** Nothing could be loaded and nothing is cached. */
export function offlineView(team: WidgetTeam): WidgetView {
  return { kind: "message", title: team.teamId, detail: "Couldn't load. Tap to open Hat Trick.", team };
}

/**
 * Where a tap goes: the game's page, the team's page, or the app. Deep links through the app's scheme, the paths
 * `gameRoute()` and `teamRoute()` open, with the league so the right league's page opens.
 */
export function widgetLink(view: WidgetView): string | undefined {
  if (view.kind === "game") return `hattrick://game/${encodeURIComponent(view.gameId)}?league=${view.league}`;
  if (view.team) return `hattrick://team/${encodeURIComponent(view.team.teamId)}?league=${view.team.league}`;
  return undefined;
}
