import type { Game, LeagueAdapter, RequestOptions, Standings, TeamDetail } from "../../domain";
import { EspnSource, type EspnSourceOptions } from "../espn/source";
import { LEAGUE, SITE_URL, STANDINGS_URL } from "./constants";
import { mapScoreboard, mapStandings, mapTeamSchedule } from "./mappers";
import { RawScoreboardSchema, RawStandingsSchema, RawTeamScheduleSchema } from "./raw-types";

export interface PwhlAdapterOptions extends EspnSourceOptions {
  /** Injectable clock for tests (the standings' updatedAt). */
  now?: () => Date;
}

/**
 * The PWHL from ESPN's keyless site API: scores, standings and team pages (the team's games). ESPN has no box score,
 * goals, roster or player stats for it (their responses are empty), so game pages, player pages and leaders are left
 * out and the app hides what leads there; the league's own stats feed could add them (see CLAUDE.md).
 */
export class PwhlAdapter implements LeagueAdapter {
  readonly league = LEAGUE;
  readonly name = "Professional Women's Hockey League";
  readonly gameStartTerm = "Puck drop";

  private readonly source: EspnSource;
  private readonly now: () => Date;

  constructor(options: PwhlAdapterOptions = {}) {
    this.source = new EspnSource("PWHL", options);
    this.now = options.now ?? (() => new Date());
  }

  /** `date` is the league's calendar date (US Eastern), like the NHL's: a game at 7 pm ET is on that day. */
  async getScores(date: string, options?: RequestOptions): Promise<Game[]> {
    const raw = await this.source.get(
      `${SITE_URL}/scoreboard?dates=${date.replaceAll("-", "")}`,
      RawScoreboardSchema,
      options,
    );
    return mapScoreboard(raw);
  }

  async getStandings(options?: RequestOptions): Promise<Standings> {
    return mapStandings(await this.source.get(STANDINGS_URL, RawStandingsSchema, options), this.now());
  }

  /** The team's games, from its schedule: the page's only content, so unlike the other leagues' it decides the load. */
  async getTeam(teamId: string, options?: RequestOptions): Promise<TeamDetail> {
    const url = `${SITE_URL}/teams/${encodeURIComponent(teamId)}/schedule`;
    const schedule = mapTeamSchedule(await this.source.get(url, RawTeamScheduleSchema, options));
    return { teamId, stats: [], ...schedule };
  }
}
