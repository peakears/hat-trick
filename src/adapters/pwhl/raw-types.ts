// Zod schemas for the ESPN PWHL responses the adapter reads; the types are inferred from them. Only the fields the
// mappers use are listed (zod drops the rest). Core fields are plain zod (a mismatch fails the response), minor
// ones use minor() and lists lenientArray() (../validate.ts). Verified on 2026-12-16 against the fixtures.
import { z } from "zod";
import { lenientArray, minor } from "../validate";

// ---------- Scoreboard: /scoreboard?dates=YYYYMMDD ----------

const RawScoreboardTeamSchema = z.object({
  abbreviation: z.string().min(1),
  displayName: z.string().min(1),
  // The nickname ("Charge"), which the score cards show; the full name when it is missing.
  shortDisplayName: minor(z.string().min(1), "team.shortDisplayName"),
  logo: minor(z.string(), "team.logo"),
});

/**
 * Verified on 2026-12-16: `type` "total", and a summary of four counts, **W-OTW-OTL-L** ("1-1-1-0": a regulation win,
 * an overtime or shootout win, an overtime or shootout loss, a regulation loss), not hockey's three.
 */
const RawRecordSchema = z.object({ type: z.string(), summary: z.string() });

/**
 * One period's goals, as numbers. Verified on 2026-12-16: a game decided in a shootout has five (the fifth, the
 * shootout, 1 for the winner and 0 for the other side), an overtime final four, a regulation final three.
 */
const RawLinescoreSchema = z.object({ value: z.number(), period: z.number() });

const RawCompetitorSchema = z.object({
  homeAway: z.enum(["home", "away"]),
  team: RawScoreboardTeamSchema,
  /** A string ("3"); "0" before the start. */
  score: z.string(),
  records: lenientArray(RawRecordSchema, "competitor.records"),
  linescores: lenientArray(RawLinescoreSchema, "competitor.linescores"),
});

/**
 * Verified on 2026-12-16: STATUS_SCHEDULED (pre, period 0) and STATUS_FINAL (post), whose `detail` is "Final",
 * "Final/OT" (period 4) or "Final/SO" (period 5). No live game has been seen yet.
 */
const RawStatusSchema = z.object({
  /** Game clock as shown, "4:06"; "0:00" before the start. */
  displayClock: minor(z.string(), "status.displayClock"),
  /** 1-3 periods, 4 the overtime, 5 the shootout; 0 before the start. */
  period: z.number(),
  type: z.object({
    name: z.string(),
    state: z.enum(["pre", "in", "post"]),
    completed: z.boolean(),
    detail: minor(z.string(), "status.type.detail"),
  }),
});

/** How many periods the game has: three, then one overtime and a shootout (the regular season). Not seen in the playoffs. */
const RawFormatSchema = z.object({
  regulation: z.object({ periods: z.number() }),
  overtime: z.object({ periods: z.number() }),
  shootout: minor(z.object({ periods: z.number() }), "format.shootout"),
});

const RawCompetitionSchema = z.object({
  competitors: z.array(RawCompetitorSchema).length(2),
  format: minor(RawFormatSchema, "competition.format"),
});

export const RawEventSchema = z.object({
  id: z.string().min(1),
  /** "2026-12-16T00:00Z": ISO 8601 without seconds. */
  date: z.string().min(1),
  status: RawStatusSchema,
  competitions: z.array(RawCompetitionSchema).min(1),
});

export const RawScoreboardSchema = z.object({ events: z.array(RawEventSchema) });
export type RawScoreboard = z.output<typeof RawScoreboardSchema>;
export type RawEvent = z.output<typeof RawEventSchema>;

// ---------- Standings: apis/v2/.../standings (conferences) ----------

const RawStatSchema = z.object({
  name: z.string(),
  value: minor(z.number(), "stat.value"),
  displayValue: minor(z.string(), "stat.displayValue"),
});

/**
 * Verified on 2026-12-16: stats by name: `gamesPlayed`, `points`, `wins` (**regulation wins only**), `OTWins`,
 * `OTLosses`, `losses`, `pointsFor`, `pointsAgainst`, `pointDifferential` and `streak` ("W2"). Points are 3 for a
 * regulation win, 2 for an overtime or shootout win and 1 for an overtime or shootout loss.
 */
const RawStandingsEntrySchema = z.object({
  team: z.object({
    abbreviation: z.string().min(1),
    displayName: z.string().min(1),
    shortDisplayName: minor(z.string().min(1), "team.shortDisplayName"),
    logos: lenientArray(z.object({ href: z.string() }), "team.logos"),
  }),
  stats: z
    .array(RawStatSchema)
    .refine(
      (stats) => ["wins", "losses"].every((n) => typeof stats.find((s) => s.name === n)?.value === "number"),
      "wins and losses",
    ),
});

const RawConferenceSchema = z.object({
  name: z.string().min(1),
  standings: z.object({ entries: z.array(RawStandingsEntrySchema) }),
});

export const RawStandingsSchema = z.object({ children: z.array(RawConferenceSchema).min(1) });
export type RawStandings = z.output<typeof RawStandingsSchema>;
export type RawStandingsEntry = z.output<typeof RawStandingsEntrySchema>;

// ---------- Team schedule: /teams/<abbrev>/schedule ----------

const RawLogoTeamSchema = z.object({
  abbreviation: z.string().min(1),
  displayName: z.string().min(1),
  shortDisplayName: minor(z.string().min(1), "team.shortDisplayName"),
  logos: lenientArray(z.object({ href: z.string() }), "team.logos"),
});

const RawScheduleCompetitorSchema = z.object({
  homeAway: z.enum(["home", "away"]),
  team: RawLogoTeamSchema,
  /** `{ value, displayValue }`; absent before the start. */
  score: minor(z.object({ value: z.number() }), "competitor.score"),
});

/** Verified on 2026-12-16: the preseason's games are in the list too (`seasonType.name`), and no event names a venue. */
export const RawTeamScheduleSchema = z.object({
  events: lenientArray(
    z.object({
      id: z.string().min(1),
      date: z.string().min(1),
      competitions: z
        .array(z.object({ status: RawStatusSchema, competitors: z.array(RawScheduleCompetitorSchema).length(2) }))
        .min(1),
    }),
    "events",
  ),
});
export type RawTeamSchedule = z.output<typeof RawTeamScheduleSchema>;
