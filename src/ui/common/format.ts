// Display formatting for the app. Pure functions over domain types (no React Native imports),
// so they are unit tested under Node.

import type { Game, GameStatus, StandingRow, Standings, Team, Venue } from "../../domain";
import { involvesFavorite } from "../team/favorites";

/** A Date's local calendar date as YYYY-MM-DD. */
export function localDate(d: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Local hour at which the Scores tab's "Today" moves to the next date. Games often end after
 * midnight, so until then "Today" keeps showing last night's games.
 */
export const DAY_ROLLOVER_HOUR = 5;

/** The date the Scores tab calls "Today": the local date, except before DAY_ROLLOVER_HOUR. */
export function scoresToday(now: Date = new Date()): string {
  // Local-time constructor: a negative hour rolls back into the previous day, DST included.
  const shifted = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    now.getHours() - DAY_ROLLOVER_HOUR,
    now.getMinutes(),
  );
  return localDate(shifted);
}

/** Shifts a YYYY-MM-DD date by whole days. Works in UTC, so DST changes cannot skip a day. */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/**
 * A YYYY-MM-DD date as a local Date for a date picker. Noon, so a DST change can never move it
 * to another day.
 */
export function dateToPickerValue(date: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
}

/** The calendar date a date picker returned, as YYYY-MM-DD (the picker works in local time). */
export function pickerValueToDate(value: Date): string {
  return localDate(value);
}

/** "Today", "Yesterday", "Tomorrow", or a short date like "Fri, Nov 20". */
export function dateLabel(date: string, today: string): string {
  if (date === today) return "Today";
  if (date === addDays(today, -1)) return "Yesterday";
  if (date === addDays(today, 1)) return "Tomorrow";
  // Noon UTC on that date, formatted in UTC: the calendar date never shifts.
  return new Date(`${date}T12:00:00Z`).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** How clock times are written (Settings › Appearance): the phone's own setting, or always 12- or 24-hour. */
export const TIME_FORMATS = ["auto", "12h", "24h"] as const;
export type TimeFormat = (typeof TIME_FORMATS)[number];

/**
 * Whether times use the 24-hour clock: the setting, or with "auto" the phone's 24-hour switch (`phone24h`, from
 * expo-localization; null when unknown, which leaves it to the locale).
 */
export function resolveUse24h(format: TimeFormat, phone24h: boolean | null): boolean | undefined {
  if (format === "24h") return true;
  if (format === "12h") return false;
  return phone24h ?? undefined;
}

// Set by `applyTimeFormat()` (common/clock-native.ts) from the settings provider and the live score loop, so every
// time the app writes, notifications included, follows one choice. Undefined: the locale's default.
let use24h: boolean | undefined;

export function setUse24h(value: boolean | undefined): void {
  use24h = value;
}

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * A time of day in the device's time zone: "7:00 PM" (or the locale's "7:00 p.m."), or "19:00" on the 24-hour clock.
 * The 24-hour form is written here, not left to the date formatter, which follows the region and not the phone's
 * 24-hour switch.
 */
export function timeLabel(iso: string, h24: boolean | undefined = use24h): string {
  const date = new Date(iso);
  if (h24) return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  if (h24 === undefined) return date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const local = date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", hour12: true });
  // A formatter that ignores hour12 writes no AM or PM: write it here instead.
  if (/[a-z]/i.test(local)) return local;
  const h = date.getHours();
  return `${h % 12 || 12}:${pad(date.getMinutes())} ${h < 12 ? "AM" : "PM"}`;
}

/** The short status shown next to a game: start time, live clock, or how it ended. */
export function gameStatusLabel(game: Game): string {
  switch (game.status) {
    case "scheduled":
      return timeLabel(game.startTime);
    case "live": {
      const clock = game.clock;
      if (!clock) return "Live";
      if (clock.intermission) {
        return clock.intermissionRemaining ? `${clock.label} INT ${clock.intermissionRemaining}` : `${clock.label} INT`;
      }
      return clock.timeRemaining ? `${clock.label} ${clock.timeRemaining}` : clock.label;
    }
    case "final":
      if (game.endedIn === "overtime") return "Final/OT";
      if (game.endedIn === "shootout") return "Final/SO";
      return "Final";
    case "postponed":
      return "Postponed";
  }
}

// Scores tab order: live games first, then upcoming, then finished; postponed last.
const STATUS_ORDER: Record<GameStatus, number> = { live: 0, scheduled: 1, final: 2, postponed: 3 };

/**
 * Games in Scores tab order: games involving a favourite team first, then by status (STATUS_ORDER),
 * then by start time, then by id so the order never jumps between polls. Returns a new array.
 */
export function sortGamesForScores(games: readonly Game[], favorites: readonly string[] = []): Game[] {
  const rank = (g: Game) => (involvesFavorite(g, favorites) ? 0 : 1);
  return [...games].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
      Date.parse(a.startTime) - Date.parse(b.startTime) ||
      a.id.localeCompare(b.id),
  );
}

export interface ScoresSection {
  /** Stable key for the list: "favorites" or the status. */
  key: "favorites" | GameStatus;
  title: string;
  data: Game[];
}

const SECTION_TITLES: Record<GameStatus, string> = {
  live: "Live",
  scheduled: "Upcoming",
  final: "Final",
  postponed: "Postponed",
};

/**
 * The Scores list in labelled sections, in the same order as sortGamesForScores: games involving a favourite
 * team first under "Your teams" (still live, upcoming, final inside it), then Live, Upcoming, Final and
 * Postponed. Empty sections are left out.
 */
export function groupGamesForScores(games: readonly Game[], favorites: readonly string[] = []): ScoresSection[] {
  const sections: ScoresSection[] = [];
  for (const game of sortGamesForScores(games, favorites)) {
    const key = involvesFavorite(game, favorites) ? "favorites" : game.status;
    const last = sections[sections.length - 1];
    if (last && last.key === key) {
      last.data.push(game);
    } else {
      sections.push({ key, title: key === "favorites" ? "Your teams" : SECTION_TITLES[key], data: [game] });
    }
  }
  return sections;
}

/** "TD Garden · Boston", or just the arena when the city is not known. Undefined without a venue. */
export function venueLabel(venue: Venue | undefined): string | undefined {
  if (!venue) return undefined;
  return venue.city ? `${venue.name} · ${venue.city}` : venue.name;
}

/** A season record: "W-L-OT" when the league has OT losses (hockey), "W-L-T" with ties (football), otherwise "W-L". */
export function recordLabel(row: Pick<StandingRow, "wins" | "losses" | "otLosses" | "ties">): string {
  const third = row.otLosses ?? row.ties;
  return third === undefined ? `${row.wins}-${row.losses}` : `${row.wins}-${row.losses}-${third}`;
}

/**
 * A team's current season record from the standings, or undefined if the team is not in them.
 * Standings are "now", so for an older game this is today's record, not the record at the time.
 */
export function teamRecord(standings: Standings | undefined, team: Team): string | undefined {
  for (const group of standings?.groups ?? []) {
    const row = group.rows.find((r) => r.team.id === team.id);
    if (row) return recordLabel(row);
  }
  return undefined;
}

/** The winning side of a final game, or undefined (not final, or tied scores). */
export function winner(game: Game): "home" | "away" | undefined {
  const { home, away } = game;
  if (game.status !== "final" || home.score === null || away.score === null) return undefined;
  if (home.score === away.score) return undefined;
  return home.score > away.score ? "home" : "away";
}

/**
 * A leader or stat value: integers as-is, rates below 1 as ".925", other decimals with two places.
 * Strings (already formatted by the adapter, like "18:32") pass through.
 */
export function statValue(value: string | number | undefined): string {
  if (value === undefined) return "-";
  if (typeof value === "string") return value;
  if (Number.isInteger(value)) return String(value);
  if (Math.abs(value) < 1) return value.toFixed(3).replace(/^(-?)0\./, "$1.");
  return value.toFixed(2);
}
