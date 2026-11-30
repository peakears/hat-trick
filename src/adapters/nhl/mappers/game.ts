// The NHL game page: goals, videos, penalties, the box score and the three stars.
import type {
  Game,
  GameStar,
  GameVideo,
  Goal,
  GoalStrength,
  Player,
  StatColumn,
  StatTable,
  StarStat,
  Penalty,
  PenaltyKind,
} from "../../../domain";
import { GOALIE_COLUMNS, LEAGUE, SKATER_COLUMNS } from "../constants";
import type {
  RawBoxscore,
  RawGame,
  RawGoal,
  RawGoalie,
  RawLanding,
  RawPenalty,
  RawPenaltyPeriod,
  RawSideStats,
  RawSkater,
  RawThreeStar,
} from "../raw-types";
import { pct, periodLabel, savePctLabel, shortName, words } from "./common";

const STRENGTHS: Record<string, GoalStrength> = { pp: "powerPlay", sh: "shortHanded" };

function goalPeriodLabel(raw: RawGoal): string {
  return periodLabel(raw.period, raw.periodDescriptor);
}

/** Goals in the order the API lists them (the order scored). */
export function mapGoals(raw: RawGoal[] | undefined): Goal[] | undefined {
  if (!raw) return undefined;
  return raw.map((g) => {
    // Shootout goals do not count toward a player's season, so they get no total.
    const shootout = g.periodDescriptor?.periodType === "SO";
    return {
      teamId: g.teamAbbrev,
      period: g.period,
      periodLabel: goalPeriodLabel(g),
      time: g.timeInPeriod,
      scorer: { id: String(g.playerId), league: LEAGUE, name: g.name.default, teamId: g.teamAbbrev },
      scorerSeasonGoals: shootout ? undefined : g.goalsToDate,
      assists: (g.assists ?? []).map((a) => ({
        id: String(a.playerId),
        league: LEAGUE,
        name: a.name.default,
        teamId: g.teamAbbrev,
      })),
      strength: STRENGTHS[g.strength ?? ""] ?? "even",
      emptyNet: g.goalModifier === "empty-net",
      penaltyShot: g.goalModifier === "penalty-shot",
      homeScore: g.homeScore,
      awayScore: g.awayScore,
      videoUrl: nhlVideoUrl(g.highlightClipSharingUrl),
    };
  });
}

// A video page on nhl.com: the whole URL must match, so a link can never lead anywhere else.
const VIDEO_PATH = /^\/video\/[a-z0-9-]+$/;
const VIDEO_URL = /^https:\/\/(www\.)?nhl\.com\/video\/[a-z0-9-]+$/;

/**
 * An nhl.com video page from a full URL (goal clips) or a site path (recaps), or undefined for anything else.
 * Exported for tests.
 */
export function nhlVideoUrl(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  if (VIDEO_URL.test(raw)) return raw;
  return VIDEO_PATH.test(raw) ? `https://www.nhl.com${raw}` : undefined;
}

/** A finished game's recap and condensed game, from its entry in /score. */
export function mapGameVideos(raw: RawGame | undefined): GameVideo[] {
  const videos: GameVideo[] = [];
  const recap = nhlVideoUrl(raw?.threeMinRecap);
  const condensed = nhlVideoUrl(raw?.condensedGame);
  if (recap) videos.push({ kind: "recap", url: recap });
  if (condensed) videos.push({ kind: "condensed", url: condensed });
  return videos;
}

// Seen: "MIN", "PS". The others are the codes the league is known to use, unverified (see raw-types.ts).
const PENALTY_KINDS: Record<string, PenaltyKind> = {
  MIN: "minor",
  BEN: "minor", // bench minor
  MAJ: "major",
  MIS: "misconduct",
  GAM: "gameMisconduct",
  MAT: "match",
  PS: "penaltyShot",
};

function penaltyKind(raw: RawPenalty): PenaltyKind {
  const kind = PENALTY_KINDS[raw.type] ?? "other";
  return kind === "minor" && raw.duration === 4 ? "doubleMinor" : kind;
}

// descKeys whose words do not read right with the hyphens turned into spaces. Others become "Holding the stick".
const INFRACTIONS: Record<string, string> = {
  "cross-checking": "Cross-checking",
  "high-sticking": "High-sticking",
  "hi-sticking": "High-sticking",
  "interference-goalkeeper": "Goaltender interference",
  "goalie-interference": "Goaltender interference",
  "delaying-game": "Delay of game",
  "delaying-game-puck-over-glass": "Delay of game (puck over glass)",
  "delaying-game-unsuccessful-challenge": "Delay of game (failed challenge)",
  "delaying-game-face-off-violation": "Delay of game (faceoff violation)",
  "too-many-men-on-the-ice": "Too many men on the ice",
  "unsportsmanlike-conduct": "Unsportsmanlike conduct",
  "game-misconduct": "Game misconduct",
};

/** "Roughing", "Delay of game (puck over glass)"; a penalty shot's "ps-hooking-on-breakaway" is "Hooking on a breakaway". */
export function infractionLabel(descKey: string): string {
  const shot = /^ps-(.+)-on-breakaway$/.exec(descKey);
  if (shot) return `${infractionLabel(shot[1])} on a breakaway`;
  const known = INFRACTIONS[descKey];
  if (known) return known;
  const words = descKey.replace(/-/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The landing's penalties, flattened from per-period groups into the order taken. Undefined when it has no list. */
export function mapPenalties(raw: RawPenaltyPeriod[] | undefined): Penalty[] | undefined {
  if (!raw) return undefined;
  return raw.flatMap((period) =>
    (period.penalties ?? []).map((p) => ({
      teamId: p.teamAbbrev.default,
      period: period.periodDescriptor.number,
      periodLabel: periodLabel(period.periodDescriptor.number, period.periodDescriptor),
      time: p.timeInPeriod,
      player: shortName(p.committedByPlayer),
      sweaterNumber: p.committedByPlayer?.sweaterNumber,
      infraction: infractionLabel(p.descKey),
      kind: penaltyKind(p),
      minutes: p.duration,
      drawnBy: shortName(p.drawnBy),
    })),
  );
}

function mapPlayer(raw: { playerId: number; name: { default: string }; position?: string }): Player {
  return {
    id: String(raw.playerId),
    league: LEAGUE,
    name: raw.name.default,
    position: raw.position,
  };
}

function statTable<T extends RawSkater | RawGoalie>(title: string, columns: StatColumn[], rows: T[] = []): StatTable {
  return {
    title,
    columns,
    rows: rows.map((r) => {
      const record = r as unknown as Record<string, string | number | undefined>;
      const values: Record<string, string | number> = {};
      for (const c of columns) {
        const v = record[c.key];
        // Leave missing stats out instead of showing 0 (e.g. a backup goalie has no savePctg).
        if (v !== undefined && v !== null) values[c.key] = v;
      }
      return { player: mapPlayer(r), values };
    }),
  };
}

export function mapBoxscoreSide(stats?: RawSideStats): StatTable[] {
  return [
    statTable("Forwards", SKATER_COLUMNS, stats?.forwards),
    statTable("Defence", SKATER_COLUMNS, stats?.defense),
    statTable("Goalies", GOALIE_COLUMNS, stats?.goalies),
  ];
}

function starStats(star: RawThreeStar, skater?: RawSkater, goalie?: RawGoalie): StarStat[] {
  const stats: StarStat[] = [];
  const add = (value: string | number | undefined, label: string) => {
    if (value !== undefined) stats.push({ value: String(value), label });
  };
  if (star.position === "G" || goalie) {
    // The landing only has GAA and SV%; the box score adds the saves.
    add(goalie?.saves, goalie?.saves === 1 ? "save" : "saves");
    const pct = star.savePctg ?? goalie?.savePctg;
    add(pct === undefined ? undefined : savePctLabel(pct), "SV%");
  } else {
    add(star.goals ?? skater?.goals, "G");
    add(star.assists ?? skater?.assists, "A");
    add(skater?.toi, "TOI");
  }
  return stats;
}

/**
 * The three stars from the landing response, first star first, with saves and ice time from the
 * box score (matched by player id). Undefined until the league names them.
 */
export function mapThreeStars(landing: RawLanding, boxscore?: RawBoxscore): GameStar[] | undefined {
  const stars = landing.summary?.threeStars;
  if (!stars || stars.length === 0) return undefined;
  const sides = [boxscore?.playerByGameStats?.homeTeam, boxscore?.playerByGameStats?.awayTeam];
  const skaters = sides.flatMap((s) => [...(s?.forwards ?? []), ...(s?.defense ?? [])]);
  const goalies = sides.flatMap((s) => s?.goalies ?? []);
  return [...stars]
    .sort((a, b) => a.star - b.star)
    .map((star) => ({
      rank: star.star,
      player: {
        id: String(star.playerId),
        league: LEAGUE,
        name: star.name.default,
        teamId: star.teamAbbrev,
        position: star.position,
        headshotUrl: star.headshot,
      },
      sweaterNumber: star.sweaterNo,
      stats: starStats(
        star,
        skaters.find((p) => p.playerId === star.playerId),
        goalies.find((p) => p.playerId === star.playerId),
      ),
    }));
}
