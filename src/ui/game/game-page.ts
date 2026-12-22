// Pure helpers for the game page's points by period, team stats and attendance.
import type { Game, PeriodTally, TeamStatLine } from "../../domain";

/**
 * How much of a team stat's bar is the away team's, 0-1. Even when both are 0. Undefined when the line has no
 * numbers to compare.
 */
export function awayShare(line: TeamStatLine): number | undefined {
  const { awayValue: a, homeValue: h } = line;
  if (a === undefined || h === undefined || a < 0 || h < 0) return undefined;
  return a + h === 0 ? 0.5 : a / (a + h);
}

/**
 * The team stats with the plays' lines (hockey's faceoff %) put in after the first, the shots, where a hockey fan
 * looks for them. Unchanged when there are none.
 */
export function withPlayStats(stats: TeamStatLine[], extra: TeamStatLine[] | undefined): TeamStatLine[] {
  if (!extra || extra.length === 0) return stats;
  const labels = new Set(stats.map((s) => s.label));
  const added = extra.filter((e) => !labels.has(e.label));
  return [...stats.slice(0, 1), ...added, ...stats.slice(1)];
}

/** "Field goal %: Nuggets 53%, Bulls 52%". */
export function teamStatSpoken(line: TeamStatLine, game: Game): string {
  return `${line.label}: ${game.away.team.name} ${line.away}, ${game.home.team.name} ${line.home}`;
}

/** "19,360": thousands separated by commas (not toLocaleString, whose output depends on the phone). */
export function attendanceLabel(attendance: number): string {
  return String(Math.round(attendance)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** "Q1: Nuggets 33, Bulls 31", or "3rd: not played yet", for a screen reader reading the period table. */
export function periodSpoken(label: string, away: number | null, home: number | null, game: Game): string {
  if (away === null || home === null) return `${label}: not played yet`;
  return `${label}: ${game.away.team.name} ${away}, ${game.home.team.name} ${home}`;
}

/** "Shots on goal by period. 1st: Kings 7, Bruins 6. 2nd: ... Total: Kings 22, Bruins 29", for a screen reader. */
export function tallySpoken(tally: PeriodTally, game: Game): string {
  const { name: away } = game.away.team;
  const { name: home } = game.home.team;
  const periods = tally.periods.map((p) => periodSpoken(p.label, p.away, p.home, game));
  return [`${tally.label} by period`, ...periods, `Total: ${away} ${tally.away}, ${home} ${tally.home}`].join(". ");
}

/** How many periods a by-period table fits across before they scroll: 1st to 3rd, OT and 2OT. */
export const PERIODS_ACROSS = 5;

/** Whether a by-period table's periods scroll sideways: past `PERIODS_ACROSS`, and never on the Scores card. */
export function periodsScroll(periods: number, compact: boolean): boolean {
  return !compact && periods > PERIODS_ACROSS;
}
