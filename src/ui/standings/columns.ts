// The Standings tab's number columns and their layout (pure; tested in columns.test.ts). The team stays pinned on the
// left and the numbers scroll sideways when they do not fit, so a league can show every column it has.
import type { StandingRow, Standings } from "../../domain";
import { statValue } from "../common/format";
import { differenceTone, goalDifferentialLabel, streakTone, type Tone } from "../team/team";

export interface StandingsColumn {
  label: string;
  width: number;
  value: (row: StandingRow) => string | number | undefined;
  /** Drawn bold: the column the league ranks by. */
  bold?: boolean;
  /** Good or bad news, drawn in the win or live colour: a win streak, a positive difference. The text says the same. */
  tone?: (row: StandingRow) => Tone | undefined;
}

const NUM_WIDTH = 28;
/** The space between columns, and the padding at the row's right edge. */
export const COLUMN_GAP = 4;
export const ROW_END_PADDING = 12;
/**
 * The pinned team cell at its narrowest: the favourite bar, padding, rank, logo and room for a name on two lines
 * ("Golden Knights", "Buccaneers").
 */
export const TEAM_MIN_WIDTH = 170;

/**
 * The columns to draw, less any column no row has a value for (leagues without hockey-style OT losses or points),
 * rather than a column of dashes. Scored, allowed and the difference come only with the league's words for them
 * (scoreTerms), so hockey's table stays as it was.
 */
export function standingsColumns(standings: Standings | undefined): StandingsColumn[] {
  const terms = standings?.scoreTerms;
  // Streaks can be three characters ("OT2", "W10"), so that column is wider than the counts.
  const columns: StandingsColumn[] = [
    { label: "GP", width: NUM_WIDTH, value: (r) => r.gamesPlayed },
    { label: "W", width: NUM_WIDTH, value: (r) => r.wins },
    { label: "L", width: NUM_WIDTH, value: (r) => r.losses },
    { label: "OTL", width: NUM_WIDTH, value: (r) => r.otLosses },
    // Football: ties.
    { label: "T", width: NUM_WIDTH, value: (r) => r.ties },
    { label: "PTS", width: NUM_WIDTH, value: (r) => r.points, bold: true },
    // Basketball: win percentage (".647") and games behind the conference leader ("-" for the leader).
    { label: "PCT", width: 40, value: (r) => (r.winPercent === undefined ? undefined : statValue(r.winPercent)) },
    {
      label: "GB",
      width: 32,
      value: (r) => (r.gamesBehind === undefined ? undefined : r.gamesBehind === 0 ? "-" : String(r.gamesBehind)),
    },
    ...(terms
      ? [
          { label: terms.for, width: 36, value: (r: StandingRow) => r.goalsFor },
          { label: terms.against, width: 36, value: (r: StandingRow) => r.goalsAgainst },
          {
            label: "DIFF",
            width: 44,
            value: (r: StandingRow) =>
              r.goalDifferential === undefined ? undefined : goalDifferentialLabel(r.goalDifferential),
            tone: (r: StandingRow) =>
              r.goalDifferential === undefined ? undefined : differenceTone(r.goalDifferential),
          },
        ]
      : []),
    { label: "STRK", width: 36, value: (r) => r.streak, tone: (r) => streakTone(r.streak) },
  ];
  const rows = standings?.groups.flatMap((g) => g.rows) ?? [];
  return columns.filter((c) => rows.some((r) => c.value(r) !== undefined));
}

/**
 * The table's widths on a screen this wide: the team cell takes what the numbers leave, but never less than
 * TEAM_MIN_WIDTH; past that the table is wider than the screen and scrolls sideways under the pinned team cell.
 */
export function standingsLayout(
  columns: StandingsColumn[],
  screenWidth: number,
): { teamWidth: number; contentWidth: number; scrolls: boolean } {
  const numbers = columns.reduce((sum, c) => sum + c.width + COLUMN_GAP, 0) + ROW_END_PADDING;
  const teamWidth = Math.max(TEAM_MIN_WIDTH, screenWidth - numbers);
  const contentWidth = teamWidth + numbers;
  return { teamWidth, contentWidth, scrolls: contentWidth > screenWidth };
}
