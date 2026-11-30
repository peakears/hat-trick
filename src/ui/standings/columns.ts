// The Standings tab's number columns (pure; tested in columns.test.ts). A league with scoreTerms gets a second set,
// its scores for and against, as a phone has no room for both sets at once.
import type { StandingRow, Standings } from "../../domain";
import { recordLabel, statValue } from "../common/format";
import { goalDifferentialLabel } from "../team/team";

export const STANDINGS_COLUMN_SETS = ["record", "scores"] as const;
export type StandingsColumnSet = (typeof STANDINGS_COLUMN_SETS)[number];

export interface StandingsColumn {
  label: string;
  width: number;
  value: (row: StandingRow) => string | number | undefined;
  /** Drawn bold: the column the league ranks by. */
  bold?: boolean;
}

const NUM_WIDTH = 28;

// Streaks can be three characters ("OT2", "W10"), so that column is wider than the counts.
const RECORD: StandingsColumn[] = [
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
  { label: "STRK", width: 36, value: (r) => r.streak },
];

/** The scores set: the record in one column ("9-1-0"), then scored, allowed and the difference ("+105"). */
function scoreColumns(terms: NonNullable<Standings["scoreTerms"]>): StandingsColumn[] {
  return [
    { label: "REC", width: 52, value: (r) => recordLabel(r) },
    { label: terms.for, width: 36, value: (r) => r.goalsFor },
    { label: terms.against, width: 36, value: (r) => r.goalsAgainst },
    {
      label: "DIFF",
      width: 44,
      value: (r) => (r.goalDifferential === undefined ? undefined : goalDifferentialLabel(r.goalDifferential)),
      bold: true,
    },
  ];
}

/** The column sets the league offers, with their names for the switch: none to choose from without scoreTerms. */
export function availableColumnSets(standings: Standings | undefined): { value: StandingsColumnSet; label: string }[] {
  const terms = standings?.scoreTerms;
  return terms
    ? [
        { value: "record", label: "Record" },
        { value: "scores", label: terms.view },
      ]
    : [];
}

/** The set shown: the one chosen, if the league has it, else the record. */
export function effectiveColumnSet(standings: Standings | undefined, chosen: StandingsColumnSet): StandingsColumnSet {
  return chosen === "scores" && standings?.scoreTerms ? "scores" : "record";
}

/**
 * The columns to draw: the chosen set (the record if the league has no other), less any column no row has a value
 * for (leagues without hockey-style OT losses or points), rather than a column of dashes.
 */
export function standingsColumns(standings: Standings | undefined, chosen: StandingsColumnSet): StandingsColumn[] {
  const terms = standings?.scoreTerms;
  const set = terms && effectiveColumnSet(standings, chosen) === "scores" ? scoreColumns(terms) : RECORD;
  const rows = standings?.groups.flatMap((g) => g.rows) ?? [];
  return set.filter((c) => rows.some((r) => c.value(r) !== undefined));
}
