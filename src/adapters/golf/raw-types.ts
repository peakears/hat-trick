// Zod schemas for the ESPN golf responses the adapter reads; the types are inferred from them. Only the fields the
// mappers use are listed (zod drops the rest). Core fields are plain zod (a mismatch fails the response), minor ones
// use minor() and lists lenientArray() (../validate.ts). Verified on 2026-12-03 against the fixtures: the Hero World
// Challenge before and during round 1, and the Austin Championship (final, with a cut and withdrawals).
import { z } from "zod";
import { lenientArray, minor } from "../validate";

// ---------- Calendar: site/v2 /scoreboard?dates=<year>0101 ----------

/**
 * Each event of the season, with its first and last day as times ("2026-12-03T08:00Z", "2026-12-06T08:00Z": the
 * date part is the day). Verified on 2026-12-03: 49 events in 2026, a January 1 query returns no event, only this.
 */
const RawCalendarEventSchema = z.object({
  id: z.string().min(1),
  label: z.string(),
  startDate: z.string(),
  endDate: z.string(),
});

export const RawCalendarSchema = z.object({
  leagues: z.array(z.object({ calendar: lenientArray(RawCalendarEventSchema, "calendar") })).min(1),
});
export type RawCalendar = z.output<typeof RawCalendarSchema>;

// ---------- Leaderboard: site.web /golf/leaderboard?league=pga&event=<id> ----------

const RawStatusTypeSchema = z.object({
  /** STATUS_SCHEDULED, STATUS_IN_PROGRESS, STATUS_FINAL; a player: STATUS_FINISH, STATUS_CUT (also withdrawn). */
  name: z.string(),
  state: z.enum(["pre", "in", "post"]),
  /** A player's: "F", "CUT", "WD". */
  shortDetail: minor(z.string(), "status.type.shortDetail"),
  /** The event's: "Round 1 - In Progress", "Final", "December 3 - 6". */
  detail: minor(z.string(), "status.type.detail"),
  /** A player's: "Missed Cut", "Withdrawn". */
  description: minor(z.string(), "status.type.description"),
});

/**
 * A round. `value` is strokes and `displayValue` to par; a round in progress counts the holes played (7 after 2), and
 * one not played has no value, or "-". Verified on 2026-12-03.
 */
const RawRoundSchema = z.object({
  period: z.number().int(),
  value: minor(z.number(), "linescore.value"),
  displayValue: minor(z.string(), "linescore.displayValue"),
  teeTime: minor(z.string(), "linescore.teeTime"),
});

const RawAthleteSchema = z.object({
  id: z.string().min(1),
  displayName: z.string().min(1),
  headshot: minor(z.object({ href: z.string() }), "athlete.headshot"),
  /** `alt` is the country ("Scotland"). */
  flag: minor(z.object({ href: z.string(), alt: minor(z.string(), "flag.alt") }), "athlete.flag"),
});

const RawCompetitorSchema = z.object({
  id: z.string().min(1),
  /** The leaderboard's order, 1 first, those cut and withdrawn last. The list itself is in no order. */
  sortOrder: z.number(),
  movement: minor(z.number(), "competitor.movement"),
  status: z.object({
    /** The round the player is on or last played. */
    period: minor(z.number(), "status.period"),
    teeTime: minor(z.string(), "status.teeTime"),
    startHole: minor(z.number(), "status.startHole"),
    thru: minor(z.number(), "status.thru"),
    type: RawStatusTypeSchema,
    /** "T3", "1"; "-" before the start and once out. */
    position: minor(z.object({ displayName: z.string() }), "status.position"),
  }),
  /** Strokes so far and total to par ("-20", "E"; "-" before the start). */
  score: z.object({ value: minor(z.number(), "score.value"), displayValue: z.string() }),
  linescores: lenientArray(RawRoundSchema, "competitor.linescores"),
  /** `officialAmount` is the prize money once final ("$13,920", "--" before). */
  statistics: lenientArray(z.object({ name: z.string(), displayValue: minor(z.string(), "stat") }), "statistics"),
  athlete: RawAthleteSchema,
});

export const RawLeaderboardSchema = z.object({
  events: z
    .array(
      z.object({
        id: z.string().min(1),
        name: z.string().min(1),
        /** Midnight ET of the first and last day ("2026-12-03T05:00Z"). */
        date: z.string(),
        endDate: z.string(),
        displayPurse: minor(z.string(), "displayPurse"),
        status: z.object({ type: RawStatusTypeSchema }),
        /** cutRound 0 when the event has no cut (the Hero World Challenge's 20 players all play four rounds). */
        tournament: minor(
          z.object({
            numberOfRounds: minor(z.number(), "numberOfRounds"),
            cutRound: minor(z.number(), "cutRound"),
            cutScore: minor(z.number(), "cutScore"),
            cutCount: minor(z.number(), "cutCount"),
            major: minor(z.boolean(), "major"),
          }),
          "tournament",
        ),
        defendingChampion: minor(z.object({ athlete: z.object({ displayName: z.string() }) }), "defendingChampion"),
        courses: lenientArray(
          z.object({ name: z.string(), shotsToPar: minor(z.number(), "shotsToPar"), host: minor(z.boolean(), "host") }),
          "courses",
        ),
        competitions: z
          .array(
            z.object({
              /** The round on (0 before the start). */
              status: z.object({ period: minor(z.number(), "competition.period"), type: RawStatusTypeSchema }),
              competitors: lenientArray(RawCompetitorSchema, "competitors"),
            }),
          )
          .min(1),
      }),
    )
    .min(1),
});
export type RawLeaderboard = z.output<typeof RawLeaderboardSchema>;
export type RawLeaderboardEvent = RawLeaderboard["events"][number];
export type RawCompetitor = z.output<typeof RawCompetitorSchema>;

// ---------- Scorecard: site.web /golf/pga/leaderboard/<event>/playersummary?player=<id> ----------

/** One hole: `period` is the hole number, `value` the strokes. Verified on 2026-12-03. */
const RawHoleSchema = z.object({ period: z.number().int(), value: z.number(), par: z.number() });

export const RawPlayerSummarySchema = z.object({
  profile: z.object({
    id: z.string().min(1),
    displayName: z.string().min(1),
    /** A plain URL here, unlike the leaderboard's { href }. */
    headshot: minor(z.string(), "profile.headshot"),
  }),
  /**
   * Every round, played or not: one not started has `value` 0 and "-" (or neither) and no holes; a withdrawal's
   * last round stops at the hole played.
   */
  rounds: lenientArray(
    z.object({
      period: z.number().int(),
      value: minor(z.number(), "round.value"),
      displayValue: minor(z.string(), "round.displayValue"),
      teeTime: minor(z.string(), "round.teeTime"),
      linescores: lenientArray(RawHoleSchema, "round.linescores"),
    }),
    "rounds",
  ),
});
export type RawPlayerSummary = z.output<typeof RawPlayerSummarySchema>;

// ---------- Season stats: common/v3 /statistics/byathlete?sort=general.<stat>:<asc|desc> ----------

/**
 * Every stat is in one group, "general", in the order of `categories[0].names` (amount, cupPoints, tournamentsPlayed,
 * roundsPlayed, cutsMade, topTenFinishes, wins, scoringAverage, ...). A stat a player has none of is null. Verified
 * on 2026-12-03: 221 players, 50 a page; the season is the one just played until the next starts.
 */
const RawStatsAthleteSchema = z.object({
  athlete: RawAthleteSchema,
  categories: z.array(
    z.object({ name: z.string(), totals: z.array(z.string().nullable()), values: z.array(z.number().nullable()) }),
  ),
});

export const RawStatsSchema = z.object({
  categories: z.array(z.object({ name: z.string(), names: z.array(z.string()) })),
  athletes: lenientArray(RawStatsAthleteSchema, "athletes"),
  requestedSeason: minor(z.object({ displayName: z.string() }), "requestedSeason"),
});
export type RawStats = z.output<typeof RawStatsSchema>;

// ---------- Player page: common/v3 /athletes/<id>?region=us&lang=en and /athletes/<id>/overview ----------

/** A stat with where the player ranks in it ("1st"). */
const RawRankedStatSchema = z.object({
  name: z.string(),
  displayValue: z.string(),
  rankDisplayValue: minor(z.string(), "rankDisplayValue"),
});

/**
 * The bio: display strings only. `displayDOB` is month first ("6/21/1996") only with region=us; MacIntyre has no
 * weight; `displayBirthPlace` can carry trailing spaces ("Dallas, Texas      "). `statsSummary` has the scoring
 * average, earnings and FedEx Cup points, each with its rank. Verified on 2026-12-03.
 */
export const RawAthleteBioSchema = z.object({
  athlete: z.object({
    id: z.string().min(1),
    displayName: z.string().min(1),
    headshot: minor(z.object({ href: z.string() }), "athlete.headshot"),
    flag: minor(z.object({ href: z.string(), alt: minor(z.string(), "flag.alt") }), "athlete.flag"),
    citizenship: minor(z.string(), "athlete.citizenship"),
    displayDOB: minor(z.string(), "athlete.displayDOB"),
    displayBirthPlace: minor(z.string(), "athlete.displayBirthPlace"),
    displayHeight: minor(z.string(), "athlete.displayHeight"),
    displayWeight: minor(z.string(), "athlete.displayWeight"),
    turnedPro: minor(z.number(), "athlete.turnedPro"),
    college: minor(z.object({ name: z.string() }), "athlete.college"),
    hand: minor(z.object({ abbreviation: z.string() }), "athlete.hand"),
    /** type "active". */
    status: minor(z.object({ type: z.string() }), "athlete.status"),
    statsSummary: minor(
      z.object({ statistics: lenientArray(RawRankedStatSchema, "statsSummary.statistics") }),
      "athlete.statsSummary",
    ),
  }),
  season: minor(z.object({ year: z.number() }), "season"),
});
export type RawAthleteBio = z.output<typeof RawAthleteBioSchema>;

/**
 * One of the player's recent events. The player's line is the only competitor: `status` as on a leaderboard, and
 * `stats` by name (scoreToPar, amount: "--" before money is paid, cupPoints, ...). Verified on 2026-12-03.
 */
const RawRecentEventSchema = z.object({
  id: z.string().min(1),
  /** Midnight ET of the first day. */
  date: z.string(),
  name: z.string().min(1),
  competitions: z
    .array(
      z.object({
        competitors: z
          .array(
            z.object({
              status: minor(
                z.object({
                  type: z.object({ name: z.string(), shortDetail: minor(z.string(), "shortDetail") }),
                  position: minor(z.object({ displayName: z.string() }), "status.position"),
                }),
                "recent.status",
              ),
              stats: lenientArray(z.object({ name: z.string(), displayValue: z.string() }), "recent.stats"),
            }),
          )
          .min(1),
      }),
    )
    .min(1),
});

/**
 * The season overview, 40 to 200 KB (most of it news, trimmed from the fixtures). `statistics` is the season in six
 * numbers (`labels` EVENTS, CUTS, TOP10, WINS, AVG, EARNINGS) per split ("PGA Tour", "Majors"); `recentTournaments`
 * one entry per tour played this season (`slug` "pga", "eur"), each with up to five events, newest first;
 * `seasonRankings` the player's rank in each stat. Verified on 2026-12-03.
 */
export const RawAthleteOverviewSchema = z.object({
  statistics: minor(
    z.object({
      labels: z.array(z.string()),
      // A split the player has no line in comes without `stats` (the LPGA's Majors for Nelly Korda, 2026-12-07).
      splits: lenientArray(
        z.object({ displayName: z.string(), stats: z.array(z.string()).optional() }),
        "statistics.splits",
      ),
    }),
    "overview.statistics",
  ),
  recentTournaments: lenientArray(
    z.object({ slug: z.string(), eventsStats: lenientArray(RawRecentEventSchema, "eventsStats") }),
    "recentTournaments",
  ),
  seasonRankings: minor(
    z.object({ categories: lenientArray(RawRankedStatSchema, "seasonRankings.categories") }),
    "seasonRankings",
  ),
});
export type RawAthleteOverview = z.output<typeof RawAthleteOverviewSchema>;
export type RawRecentEvent = z.output<typeof RawRecentEventSchema>;
