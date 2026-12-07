// ESPN golf responses -> domain types. Pure: no requests here.
import type {
  EntryState,
  GameStatus,
  HoleResult,
  HoleScore,
  LeaderBoard,
  LeaderEntry,
  LeaderboardEntry,
  LeagueId,
  Player,
  PlayerDetail,
  PlayerTournamentLine,
  PointsRow,
  RoundScore,
  Scorecard,
  Standings,
  StatItem,
  StatRank,
  Tournament,
} from "../../domain";
import { birthDate, bodySize } from "../espn/athlete";
import { compact } from "../espn/compact";
import { DEFAULT_ROUNDS, PGA_TOUR, POINTS_BANDS, type GolfTour } from "./constants";
import { PLAYER_RANKS, PLAYER_SEASON_LABELS, RECENT_COLUMNS } from "./constants";
import type {
  RawAthleteBio,
  RawAthleteOverview,
  RawCalendar,
  RawCompetitor,
  RawLeaderboard,
  RawPlayerSummary,
  RawRecentEvent,
  RawStats,
} from "./raw-types";

/** The day part of an ESPN time ("2026-12-03T05:00Z" -> "2026-12-03"). */
const day = (time: string) => time.slice(0, 10);

/** "-12" -> -12, "+3" -> 3, "E" -> 0; anything else (the "-" before a start) -> undefined. */
export function parseToPar(text: string | undefined): number | undefined {
  if (text === undefined) return undefined;
  const t = text.trim();
  if (t === "E") return 0;
  if (!/^[+-]\d+$/.test(t)) return undefined;
  return Number(t);
}

/** The event ids on `date` (YYYY-MM-DD), in the calendar's order: usually one, two with an opposite-field event. */
export function eventsOn(raw: RawCalendar, date: string): string[] {
  const calendar = raw.leagues[0].calendar ?? [];
  return calendar.filter((e) => day(e.startDate) <= date && date <= day(e.endDate)).map((e) => e.id);
}

/** The calendar's last day (YYYY-MM-DD), or undefined when it has no event. */
export function calendarEnd(raw: RawCalendar): string | undefined {
  const days = (raw.leagues[0].calendar ?? []).map((e) => day(e.endDate));
  return days.length > 0 ? days.reduce((a, b) => (a > b ? a : b)) : undefined;
}

function eventStatus(type: { name: string; state: "pre" | "in" | "post" }): GameStatus {
  if (/POSTPONED|CANCELED|CANCELLED/.test(type.name)) return "postponed";
  return type.state === "pre" ? "scheduled" : type.state === "in" ? "live" : "final";
}

function entryState(c: RawCompetitor): EntryState {
  const { type } = c.status;
  const text = `${type.shortDetail ?? ""} ${type.description ?? ""} ${type.name}`.toUpperCase();
  if (/\bWD\b|WITHDRAWN/.test(text)) return "withdrawn";
  if (/\bDQ\b|DISQUALIFIED/.test(text)) return "disqualified";
  if (/CUT/.test(text)) return "cut";
  return type.state === "pre" ? "scheduled" : type.state === "in" ? "playing" : "finished";
}

function athlete(
  a: {
    id: string;
    displayName: string;
    headshot?: { href: string };
    flag?: { href: string; alt?: string };
  },
  league: LeagueId,
): Player {
  return {
    id: a.id,
    league,
    name: a.displayName,
    headshotUrl: a.headshot?.href,
    country: a.flag?.alt,
    flagUrl: a.flag?.href,
  };
}

const OUT: readonly EntryState[] = ["cut", "withdrawn", "disqualified"];

/**
 * Strokes so far, from the rounds: `score.value` leaves out the round in progress after round 1 (134 for Scheffler,
 * 41 strokes into round 3 after 67 and 67), as its `displayValue` lags the total to par.
 */
function totalStrokes(c: RawCompetitor): number | undefined {
  const total = (c.linescores ?? []).reduce((sum, l) => sum + (l.value && l.value > 0 ? l.value : 0), 0);
  return total > 0 ? total : undefined;
}

function mapEntry(c: RawCompetitor, rounds: number, league: LeagueId): LeaderboardEntry {
  const state = entryState(c);
  const period = c.status.period;
  const position = c.status.position?.displayName;
  const stat = (name: string) => c.statistics?.find((s) => s.name === name)?.displayValue;
  // The total to par is the `scoreToPar` stat: `score.displayValue` is not (live, the leader at -2 read "E").
  const toPar = parseToPar(stat("scoreToPar"));
  const started = toPar !== undefined && c.score.value !== undefined && c.score.value > 0;
  const byRound = new Map(c.linescores?.map((l) => [l.period, l]) ?? []);
  // The round a player is on, or withdrew during, is unfinished until 18 holes are done.
  const unfinished = (round: number) =>
    round === period && ["playing", "withdrawn", "disqualified"].includes(state) && c.status.thru !== 18;
  // A round counts once it is over, and not one with no score ("-").
  const slots = Array.from({ length: rounds }, (_, i): RoundScore | null => {
    const round = byRound.get(i + 1);
    const roundToPar = round?.displayValue;
    if (round?.value === undefined || parseToPar(roundToPar) === undefined || round.value <= 0) return null;
    if (unfinished(i + 1)) return null;
    return { strokes: round.value, toPar: roundToPar! };
  });
  const current = period === undefined ? undefined : byRound.get(period);
  const earnings = stat("officialAmount");
  const onCourse = state === "playing" || state === "scheduled";
  return compact({
    player: athlete(c.athlete, league),
    position: position && position !== "-" ? position : undefined,
    state,
    toPar: started ? toPar : undefined,
    today:
      (state === "playing" || state === "finished") && parseToPar(current?.displayValue) !== undefined
        ? current!.displayValue
        : undefined,
    thru: state === "playing" || (state === "finished" && c.status.thru) ? c.status.thru : undefined,
    teeTime: onCourse ? c.status.teeTime : undefined,
    startHole: onCourse ? c.status.startHole : undefined,
    rounds: slots,
    strokes: started ? totalStrokes(c) : undefined,
    movement: c.movement ? c.movement : undefined,
    earnings: earnings && earnings.startsWith("$") ? earnings : undefined,
  });
}

/** The leaderboard in its order: players still in the event first, then those cut and withdrawn. */
export function mapTournament(raw: RawLeaderboard, league: LeagueId): Tournament {
  const event = raw.events[0];
  const competition = event.competitions[0];
  const status = eventStatus(event.status.type);
  const t = event.tournament;
  const rounds = t?.numberOfRounds || DEFAULT_ROUNDS;
  const period = competition.status.period;
  const currentRound = status !== "scheduled" && period && period > 0 ? Math.min(period, rounds) : undefined;
  const competitors = [...(competition.competitors ?? [])].sort((a, b) => a.sortOrder - b.sortOrder);
  const entries = competitors.map((c) => mapEntry(c, rounds, league));
  const leaderboard = [
    ...entries.filter((e) => !OUT.includes(e.state)),
    ...entries.filter((e) => OUT.includes(e.state)),
  ];
  const course = event.courses?.find((c) => c.host) ?? event.courses?.[0];
  // The cut is shown once it is made: after its round, or as soon as players are marked as having missed it (the
  // round stays current overnight, "Round 2 - Play Complete", until the next one starts).
  const cutMade =
    t?.cutRound !== undefined &&
    t.cutRound > 0 &&
    (status === "final" ||
      (currentRound !== undefined && currentRound > t.cutRound) ||
      entries.some((e) => e.state === "cut"));
  return compact({
    id: event.id,
    league,
    name: event.name,
    startDate: day(event.date),
    endDate: day(event.endDate),
    status,
    currentRound,
    // The event stays in progress between rounds; the competition says the round's play is over.
    roundComplete: (status === "live" && competition.status.type.name === "STATUS_PLAY_COMPLETE") || undefined,
    rounds,
    detail: competition.status.type.detail ?? event.status.type.detail,
    course: course?.name,
    par: course?.shotsToPar,
    purse: event.displayPurse,
    major: t?.major || undefined,
    cut: cutMade
      ? {
          round: t!.cutRound!,
          score: t!.cutScore === undefined ? undefined : toParText(t!.cutScore),
          count: t!.cutCount || undefined,
        }
      : undefined,
    defendingChampion: event.defendingChampion?.athlete.displayName || undefined,
    leaderboard,
  });
}

/** -4 -> "-4", 0 -> "E", 2 -> "+2". */
export function toParText(n: number): string {
  return n === 0 ? "E" : n > 0 ? `+${n}` : String(n);
}

export function holeResult(strokes: number, par: number): HoleResult {
  const diff = strokes - par;
  if (diff <= -3) return "albatross";
  if (diff === -2) return "eagle";
  if (diff === -1) return "birdie";
  if (diff === 0) return "par";
  if (diff === 1) return "bogey";
  if (diff === 2) return "doubleBogey";
  return "worse";
}

export function mapScorecard(raw: RawPlayerSummary, tournamentId: string, league: LeagueId): Scorecard {
  const rounds = (raw.rounds ?? [])
    .map((r) => {
      const holes: HoleScore[] = (r.linescores ?? [])
        .filter((h) => h.value > 0 && h.period >= 1 && h.period <= 18)
        .map((h) => ({ hole: h.period, par: h.par, strokes: h.value, result: holeResult(h.value, h.par) }))
        .sort((a, b) => a.hole - b.hole);
      const started = holes.length > 0;
      return compact({
        round: r.period,
        strokes: started ? r.value : undefined,
        toPar: started && parseToPar(r.displayValue) !== undefined ? r.displayValue : undefined,
        teeTime: r.teeTime,
        holes,
      });
    })
    .sort((a, b) => a.round - b.round);
  const p = raw.profile;
  return compact({
    tournamentId,
    player: { id: p.id, league, name: p.displayName, headshotUrl: p.headshot },
    rounds,
  });
}

// ---------- Season stats ----------

/** The value of the "general" stat `name` for each athlete, with the athlete. */
function statValues(raw: RawStats, name: string) {
  const general = (c: { name: string }) => c.name === "general";
  const names = raw.categories.find(general)?.names ?? [];
  const at = (stat: string) => names.indexOf(stat);
  return (raw.athletes ?? []).map((a) => {
    const values = a.categories.find(general)?.values ?? [];
    const totals = a.categories.find(general)?.totals ?? [];
    const value = (stat: string) => {
      const v = at(stat) < 0 ? undefined : values[at(stat)];
      return v === null || v === undefined || !Number.isFinite(v) ? undefined : v;
    };
    const total = (stat: string) => (at(stat) < 0 ? undefined : (totals[at(stat)] ?? undefined));
    return { athlete: a.athlete, value: value(name), stat: value, total };
  });
}

/** Competition ranking over a list already in order: ties share a rank, the next distinct value skips ahead. */
function rankInOrder<T extends { rank: number }>(rows: T[], valueOf: (row: T) => number): T[] {
  rows.forEach((r, i) => {
    r.rank = i > 0 && valueOf(r) === valueOf(rows[i - 1]) ? rows[i - 1].rank : i + 1;
  });
  return rows;
}

/** The FedEx Cup list from the stats sorted by points: the Standings tab shows it in place of groups of teams. */
export function mapStandings(raw: RawStats, now: Date, limit: number): Standings {
  const rows: PointsRow[] = [];
  for (const a of statValues(raw, "cupPoints")) {
    if (a.value === undefined) continue;
    rows.push(
      compact({
        rank: 0,
        player: athlete(a.athlete, PGA_TOUR.league),
        points: a.value,
        events: a.stat("tournamentsPlayed"),
        wins: a.stat("wins"),
        topTens: a.stat("topTenFinishes"),
        earnings: a.total("amount")?.startsWith("$") ? a.total("amount") : undefined,
      }),
    );
  }
  rows.sort((x, y) => y.points - x.points);
  const shown = rankInOrder(rows.slice(0, limit), (r) => r.points);
  return compact({
    league: PGA_TOUR.league,
    groups: [],
    points: { title: "FedEx Cup", season: raw.requestedSeason?.displayName, rows: shown, bands: POINTS_BANDS },
    updatedAt: now.toISOString(),
  });
}

export function mapLeaderBoard(
  raw: RawStats,
  board: {
    category: string;
    label: string;
    decimals?: number;
    ascending?: boolean;
    percent?: boolean;
    money?: boolean;
  },
  limit: number,
): LeaderBoard {
  const { category, label, decimals, ascending, percent, money } = board;
  // Rounded as shown, so players who look tied are ranked as tied.
  const scale = 10 ** ((decimals ?? 1) + (percent ? 2 : 0));
  const entries: LeaderEntry[] = [];
  for (const a of statValues(raw, category)) {
    if (a.value === undefined) continue;
    const value = percent ? a.value / 100 : a.value;
    entries.push({ rank: 0, player: athlete(a.athlete, PGA_TOUR.league), value: Math.round(value * scale) / scale });
  }
  entries.sort((x, y) => (ascending ? x.value - y.value : y.value - x.value));
  const shown = rankInOrder(entries.slice(0, limit), (e) => e.value);
  const format = percent ? ("percent" as const) : money ? ("money" as const) : undefined;
  // Money is written whole by its format, so no decimals are sent with it.
  return compact({ category, label, decimals: money ? undefined : decimals, format, entries: shown });
}

// ---------- Player page ----------

/** One split of the overview's season line ("PGA Tour", "LPGA", "Majors") as tiles, under the app's own labels. */
function splitTiles(labels: string[], stats: string[]): StatItem[] {
  return labels.flatMap((label, i) => {
    const value = stats[i];
    const name = PLAYER_SEASON_LABELS[label];
    return name && value !== undefined && value !== "" && value !== "--" ? [{ label: name, value }] : [];
  });
}

/** A recent event's line: the finish ("T7", "CUT", "WD"), the total to par and the money, when paid. */
function recentLine(event: RawRecentEvent): PlayerTournamentLine {
  const c = event.competitions[0].competitors[0];
  const stat = (name: string) => c.stats?.find((s) => s.name === name)?.displayValue;
  const status = c.status;
  const out = status?.type.name === "STATUS_CUT" ? (status.type.shortDetail ?? "CUT") : undefined;
  const position = status?.position?.displayName;
  const toPar = stat("scoreToPar");
  const money = stat("amount");
  return {
    tournamentId: event.id,
    name: event.name,
    date: day(event.date),
    values: Object.fromEntries(
      Object.entries({
        pos: out ?? (position && position !== "-" ? position : undefined),
        toPar: toPar && toPar !== "-" ? toPar : undefined,
        earnings: money && /^\$[\d,]+$/.test(money) && money !== "$0" ? money : undefined,
      }).filter((e): e is [string, string] => e[1] !== undefined),
    ),
  };
}

/** Collapses ESPN's padding in a place name ("Dallas, Texas      " -> "Dallas, Texas"). */
const tidy = (text: string | undefined) => text?.replace(/\s+/g, " ").replace(/\s+,/g, ",").trim() || undefined;

/**
 * A golfer's page: the bio, the season (the tour's line as tiles, majors and other tours below), where they rank, and
 * their last events on this tour. The overview is an extra: without it the page has the bio and the bio's three ranked
 * stats.
 */
export function mapPlayer(bio: RawAthleteBio, overview: RawAthleteOverview | undefined, tour: GolfTour): PlayerDetail {
  const a = bio.athlete;
  const stats = overview?.statistics;
  // A split with no line, or one the player played no event of (the DP World Tour's players' "PGA Tour", all zeros),
  // says nothing.
  const splits = (stats?.splits ?? []).flatMap((s) =>
    s.stats && s.stats[stats!.labels.indexOf("EVENTS")] !== "0" ? [{ displayName: s.displayName, stats: s.stats }] : [],
  );
  const own = tour.seasonSplit === undefined ? undefined : splits.find((s) => s.displayName === tour.seasonSplit);
  const others = splits.filter((s) => s !== own);
  // The overview's rankings, with the bio's summary filling in the ones it lacks (the FedEx Cup, scoring average).
  const ranked = new Map<string, { displayValue: string; rankDisplayValue?: string }>();
  for (const s of a.statsSummary?.statistics ?? []) ranked.set(s.name, s);
  for (const s of overview?.seasonRankings?.categories ?? []) ranked.set(s.name, s);
  const ranks: StatRank[] = PLAYER_RANKS.flatMap((r) => {
    const s = ranked.get(r.name);
    const label = r.points ? tour.pointsName : r.label;
    if (!s?.rankDisplayValue || !label) return [];
    return [{ label, value: r.percent ? `${s.displayValue}%` : s.displayValue, rank: s.rankDisplayValue }];
  });
  const recent = (overview?.recentTournaments ?? []).find((t) => t.slug === tour.slug)?.eventsStats ?? [];
  return compact({
    player: athlete(a, tour.league),
    active: a.status ? a.status.type === "active" : true,
    goalie: false,
    bio: compact({
      birthDate: birthDate(a.displayDOB),
      birthPlace: tidy(a.displayBirthPlace),
      ...bodySize(a.displayHeight, a.displayWeight),
      handedness: a.hand?.abbreviation,
      handednessTerm: "Plays",
      draftless: true,
      turnedPro: a.turnedPro,
      college: a.college?.name,
    }),
    seasonLabel: bio.season ? String(bio.season.year) : undefined,
    season: stats && own ? splitTiles(stats.labels, own.stats) : [],
    seasonSplits:
      stats && others.length > 0
        ? others.map((s) => ({ label: s.displayName, items: splitTiles(stats.labels, s.stats) }))
        : undefined,
    career: { regularSeason: [], playoffs: [] },
    lastGames: { columns: [], games: [] },
    seasons: { columns: [], rows: [] },
    ranks: ranks.length > 0 ? ranks : undefined,
    recentTournaments: recent.length > 0 ? { columns: RECENT_COLUMNS, rows: recent.map(recentLine) } : undefined,
  });
}
