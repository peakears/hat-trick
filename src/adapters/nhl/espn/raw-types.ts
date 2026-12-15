// Zod schemas for the one ESPN response the NHL adapter reads (the rest of its data comes from the NHL API, in
// ../raw-types.ts). Only the fields the mappers use are listed. Verified on 2026-12-07 against the fixtures.
import { z } from "zod";
import { lenientArray, minor } from "../../validate";

// ---------- Scoreboard: site.api.espn.com/apis/site/v2/sports/hockey/nhl/scoreboard?dates=YYYYMMDD ----------

/**
 * A player ESPN expects a team to start. Verified on 2026-12-07: one per team, `name` "probableStartingGoalie", for
 * games up to about four days ahead (none a week ahead), every `status.type` "expected" ("Expected"), even on the
 * day of the game. A confirmed start's status has not been seen yet.
 */
const RawProbableSchema = z.object({
  name: z.string(),
  athlete: z.object({
    displayName: z.string().min(1), // "Jacob Fowler"
    shortName: minor(z.string().min(1), "probable.athlete.shortName"), // "J. Fowler"
    jersey: minor(z.string(), "probable.athlete.jersey"), // "32"
  }),
  status: minor(z.object({ type: z.string(), name: minor(z.string(), "probable.status.name") }), "probable.status"),
});

const RawCompetitorSchema = z.object({
  homeAway: z.enum(["home", "away"]),
  /** ESPN's team codes: five differ from the NHL's (ESPN_TEAM_CODES). */
  team: z.object({ abbreviation: z.string().min(1) }),
  probables: lenientArray(RawProbableSchema, "competitor.probables"),
});

const RawEventSchema = z.object({
  competitions: z.array(z.object({ competitors: z.array(RawCompetitorSchema).length(2) })).min(1),
});

export const RawEspnScoreboardSchema = z.object({ events: z.array(RawEventSchema) });
export type RawEspnScoreboard = z.output<typeof RawEspnScoreboardSchema>;
export type RawEspnProbable = z.output<typeof RawProbableSchema>;
