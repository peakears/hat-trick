// Tournaments (golf) on Scores and the tournament page (pure; tested in tournament.test.ts): how a player's place,
// score and progress read, and which players a card shows.
import type {
  EntryState,
  HoleResult,
  HoleScore,
  LeaderboardEntry,
  Scorecard,
  ScorecardRound,
  Tournament,
} from "../../domain";
import { timeLabel } from "../common/format";

/** -12 -> "-12", 0 -> "E", 3 -> "+3"; no score yet -> "–". */
export function toParLabel(toPar: number | undefined): string {
  if (toPar === undefined) return "–";
  return toPar === 0 ? "E" : toPar > 0 ? `+${toPar}` : String(toPar);
}

/** "12 under", "even", "3 over": a score to par, read out. */
export function toParSpoken(toPar: number | undefined): string {
  if (toPar === undefined) return "no score yet";
  if (toPar === 0) return "even par";
  return toPar < 0 ? `${-toPar} under` : `${toPar} over`;
}

const OUT_LABELS: Partial<Record<EntryState, string>> = { cut: "CUT", withdrawn: "WD", disqualified: "DQ" };

/** Whether the player is out of the tournament (cut, withdrawn, disqualified). */
export function isOut(entry: Pick<LeaderboardEntry, "state">): boolean {
  return OUT_LABELS[entry.state] !== undefined;
}

/**
 * A player's progress, beside the score, under a Thru heading: the holes played ("12"), "F" (round done), the tee time
 * with a star for a start on the back nine ("1:19 PM*"), or "CUT", "WD", "DQ".
 */
export function progressLabel(entry: LeaderboardEntry, h24?: boolean): string {
  const out = OUT_LABELS[entry.state];
  if (out) return out;
  switch (entry.state) {
    case "playing":
      return entry.thru === undefined ? "Playing" : entry.thru >= 18 ? "F" : String(entry.thru);
    case "finished":
      return "F";
    default:
      if (!entry.teeTime) return "–";
      return `${timeLabel(entry.teeTime, h24)}${entry.startHole === 10 ? "*" : ""}`;
  }
}

/**
 * How wide the progress (Thru) column needs to be: room for a tee time ("1:19 PM*") only when a row shows one, else
 * just "17", "F" or "CUT", so the column sits close to the scores.
 */
export function progressColumnWidth(entries: readonly LeaderboardEntry[], h24?: boolean): number {
  return entries.some((e) => progressLabel(e, h24).length > 3) ? 70 : 36;
}

/** The position column: "T5", or a dash for a player with none (not started, or out). */
export function positionLabel(entry: LeaderboardEntry): string {
  return entry.position ?? "–";
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Dec 3–6", "Jan 29 – Feb 1": a tournament's days. */
export function dateRangeLabel(start: string, end: string): string {
  const [, sm, sd] = start.split("-").map(Number);
  const [, em, ed] = end.split("-").map(Number);
  if (sm === em) return sd === ed ? `${MONTHS[sm - 1]} ${sd}` : `${MONTHS[sm - 1]} ${sd}–${ed}`;
  return `${MONTHS[sm - 1]} ${sd} – ${MONTHS[em - 1]} ${ed}`;
}

/** Whether players are on the course: on, and not between rounds. */
export function isTournamentLive(t: Pick<Tournament, "status" | "roundComplete">): boolean {
  return t.status === "live" && !t.roundComplete;
}

/**
 * The tournament's status in a few words: its days before the start, "Round 2 of 4" while on, "Round 2 of 4
 * complete" between rounds, "Final".
 */
export function tournamentStatusLabel(
  t: Pick<Tournament, "status" | "startDate" | "endDate" | "currentRound" | "rounds" | "roundComplete">,
): string {
  switch (t.status) {
    case "scheduled":
      return dateRangeLabel(t.startDate, t.endDate);
    case "live":
      if (!t.currentRound) return "Live";
      return `Round ${t.currentRound} of ${t.rounds}${t.roundComplete ? " complete" : ""}`;
    case "final":
      return "Final";
    case "postponed":
      return "Postponed";
  }
}

/** How many players a Scores card lists. */
export const CARD_PLAYERS = 5;

/**
 * The players on a Scores card: the top of the leaderboard while it is on or over; before the start, the first to
 * tee off (by tee time). Favourite players (`favoriteIds`, the league's) not among them follow, in the same order,
 * even when out of the event.
 */
export function cardEntries(
  t: Tournament,
  count = CARD_PLAYERS,
  favoriteIds: readonly string[] = [],
): { top: LeaderboardEntry[]; favorites: LeaderboardEntry[] } {
  const favorite = new Set(favoriteIds);
  const ordered =
    t.status === "scheduled"
      ? t.leaderboard
          .filter((e) => e.teeTime !== undefined)
          .sort((a, b) => Date.parse(a.teeTime!) - Date.parse(b.teeTime!) || a.player.name.localeCompare(b.player.name))
      : t.leaderboard;
  const top = (t.status === "scheduled" ? ordered : ordered.filter((e) => !isOut(e))).slice(0, count);
  const shown = new Set(top.map((e) => e.player.id));
  const favorites = (t.status === "scheduled" ? ordered : t.leaderboard).filter(
    (e) => favorite.has(e.player.id) && !shown.has(e.player.id),
  );
  return { top, favorites };
}

/** "1 live · 1 upcoming": the All view's summary beside a league of tournaments. */
export function tournamentsSummary(tournaments: readonly Tournament[]): string {
  const count = (status: Tournament["status"]) => tournaments.filter((t) => t.status === status).length;
  const parts: [number, string][] = [
    [count("live"), "live"],
    [count("scheduled"), "upcoming"],
    [count("final"), "final"],
    [count("postponed"), "postponed"],
  ];
  return parts
    .filter(([n]) => n > 0)
    .map(([n, label]) => `${n} ${label}`)
    .join(" · ");
}

/** One line for a player, read out: "T3, Robert MacIntyre, Scotland, 2 under, thru 12". */
export function entrySpoken(entry: LeaderboardEntry, h24?: boolean): string {
  const parts = [entry.position, entry.player.name, entry.player.country];
  const out = OUT_LABELS[entry.state];
  if (out) parts.push(entry.state === "cut" ? "missed the cut" : entry.state);
  else if (entry.state === "scheduled" && entry.toPar === undefined) {
    parts.push(entry.teeTime ? `tees off at ${progressLabel(entry, h24).replace("*", "")}` : "not started");
  } else {
    parts.push(toParSpoken(entry.toPar));
    const thru = entry.state === "playing" ? entry.thru : undefined;
    if (entry.state === "finished" || (thru ?? 0) >= 18) parts.push("round finished");
    else if (thru !== undefined) parts.push(`thru ${thru}`);
  }
  return parts.filter(Boolean).join(", ");
}

/** The words for a hole's result, for the scorecard's key and screen readers. */
export const HOLE_RESULT_LABELS: Record<HoleResult, string> = {
  albatross: "Albatross",
  eagle: "Eagle",
  birdie: "Birdie",
  par: "Par",
  bogey: "Bogey",
  doubleBogey: "Double bogey",
  worse: "Triple bogey or worse",
};

// ---------- The tournament page ----------

export interface LeaderboardSection {
  key: string;
  /** Absent for the players still in the event; "Missed the cut", "Withdrawn", "Disqualified" for the rest. */
  title?: string;
  data: LeaderboardEntry[];
}

const OUT_TITLES: [EntryState, string][] = [
  ["cut", "Missed the cut"],
  ["withdrawn", "Withdrawn"],
  ["disqualified", "Disqualified"],
];

/** The leaderboard in its order, those out of the event below it under their own headings. */
export function leaderboardSections(t: Tournament): LeaderboardSection[] {
  const sections: LeaderboardSection[] = [{ key: "field", data: t.leaderboard.filter((e) => !isOut(e)) }];
  for (const [state, title] of OUT_TITLES) {
    const data = t.leaderboard.filter((e) => e.state === state);
    if (data.length > 0) sections.push({ key: state, title, data });
  }
  return sections.filter((s) => s.data.length > 0);
}

/** The facts under the tournament's name: course and par, purse, the cut once made, last year's winner. */
export function tournamentInfo(t: Tournament): { label: string; value: string }[] {
  const rows: { label: string; value: string }[] = [];
  if (t.course) rows.push({ label: "Course", value: t.par ? `${t.course} (par ${t.par})` : t.course });
  rows.push({ label: "Dates", value: dateRangeLabel(t.startDate, t.endDate) });
  if (t.purse) rows.push({ label: "Purse", value: t.purse });
  if (t.cut) {
    const made = t.cut.count ? `, ${t.cut.count} players made it` : "";
    rows.push({ label: "Cut", value: `${t.cut.score ?? "–"} after round ${t.cut.round}${made}` });
  }
  if (t.defendingChampion) rows.push({ label: "Defending champion", value: t.defendingChampion });
  return rows;
}

/** The round a scorecard opens on: the latest one with a hole played, else the first. */
export function defaultRound(card: Scorecard): number | undefined {
  const played = card.rounds.filter((r) => r.holes.length > 0);
  return (played[played.length - 1] ?? card.rounds[0])?.round;
}

export interface Nine {
  label: "Out" | "In";
  /** Holes 1-9 or 10-18, each with its score once played. */
  holes: { hole: number; par?: number; score?: HoleScore }[];
  /** Strokes on the holes played, and their par. */
  strokes: number;
  par: number;
}

/**
 * A round as the two nines of a card. A hole not played yet has no score; its par is known only from another
 * round's card (`pars`, hole -> par), else left blank.
 */
export function roundNines(round: ScorecardRound, pars: ReadonlyMap<number, number> = new Map()): Nine[] {
  const byHole = new Map(round.holes.map((h) => [h.hole, h]));
  const nine = (label: Nine["label"], first: number): Nine => {
    const holes = Array.from({ length: 9 }, (_, i) => {
      const hole = first + i;
      const score = byHole.get(hole);
      return { hole, par: score?.par ?? pars.get(hole), score };
    });
    const played = holes.filter((h) => h.score);
    return {
      label,
      holes,
      strokes: played.reduce((sum, h) => sum + h.score!.strokes, 0),
      par: holes.reduce((sum, h) => sum + (h.par ?? 0), 0),
    };
  };
  return [nine("Out", 1), nine("In", 10)];
}

/** Every hole's par seen on a card, from any round (the course is the same each day). */
export function courseParsFrom(card: Scorecard): Map<number, number> {
  const pars = new Map<number, number>();
  for (const round of card.rounds) for (const h of round.holes) pars.set(h.hole, h.par);
  return pars;
}
