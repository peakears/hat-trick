import type {
  Game,
  LeaderBoard,
  LeaderQuery,
  LeagueAdapter,
  PlayerDetail,
  RequestOptions,
  Scorecard,
  Standings,
  Tournament,
} from "../../domain";
import { EspnSource, type EspnSourceOptions } from "../espn/source";
import {
  ATHLETES_URL,
  CALENDAR_TTL_MS,
  DEFAULT_LEADER_LIMIT,
  LEADER_CATEGORIES,
  LEADERBOARD_URL,
  LEAGUE,
  PLAYER_SUMMARY_URL,
  POINTS_LIMIT,
  SCOREBOARD_URL,
  STATS_URL,
} from "./constants";
import { eventsOn, mapLeaderBoard, mapPlayer, mapScorecard, mapStandings, mapTournament } from "./mappers";
import {
  RawAthleteBioSchema,
  RawAthleteOverviewSchema,
  RawCalendarSchema,
  RawLeaderboardSchema,
  RawPlayerSummarySchema,
  RawStatsSchema,
  type RawCalendar,
} from "./raw-types";

export interface PgaAdapterOptions extends EspnSourceOptions {
  /** Injectable clock for tests (the standings' updatedAt, and how long the calendar is kept). */
  now?: () => Date;
}

/**
 * The PGA Tour from ESPN's keyless golf API: the week's tournaments with their leaderboards (in place of games: a
 * field of players, not two teams), each player's scorecard, the FedEx Cup (as standings), season stat leaders
 * and player pages (bio, season, ranks, recent events). Game and team pages are left out.
 */
export class PgaAdapter implements LeagueAdapter {
  readonly league = LEAGUE;
  readonly name = "PGA Tour";
  readonly gameStartTerm = "Tee time";

  private readonly source: EspnSource;
  private readonly now: () => Date;
  /** The season calendars by year, kept for a few hours: every day's tournaments are found in one. */
  private readonly calendars = new Map<string, { at: number; calendar: Promise<RawCalendar> }>();

  constructor(options: PgaAdapterOptions = {}) {
    this.source = new EspnSource("PGA", options);
    this.now = options.now ?? (() => new Date());
  }

  /** Golf has no games: Scores shows the day's tournaments (getTournaments) instead. */
  async getScores(): Promise<Game[]> {
    return [];
  }

  /** The tournaments on `date`, from the season calendar, each with its leaderboard. Empty in an off week. */
  async getTournaments(date: string, options?: RequestOptions): Promise<Tournament[]> {
    const ids = eventsOn(await this.calendar(date.slice(0, 4), options), date);
    return Promise.all(ids.map((id) => this.getTournament(id, options)));
  }

  async getTournament(tournamentId: string, options?: RequestOptions): Promise<Tournament> {
    const url = `${LEADERBOARD_URL}?league=pga&event=${encodeURIComponent(tournamentId)}`;
    return mapTournament(await this.source.get(url, RawLeaderboardSchema, options));
  }

  async getScorecard(tournamentId: string, playerId: string, options?: RequestOptions): Promise<Scorecard> {
    const url = `${PLAYER_SUMMARY_URL}/${encodeURIComponent(tournamentId)}/playersummary?player=${encodeURIComponent(playerId)}`;
    return mapScorecard(await this.source.get(url, RawPlayerSummarySchema, options), tournamentId);
  }

  /**
   * A golfer's page: the bio (region=us, so the birth date is month first), and the season overview as an extra (40 to
   * 200 KB: left out if it fails, the page keeps the bio).
   */
  async getPlayer(playerId: string, options?: RequestOptions): Promise<PlayerDetail> {
    const base = `${ATHLETES_URL}/${encodeURIComponent(playerId)}`;
    const query = "region=us&lang=en";
    const [bio, overview] = await Promise.all([
      this.source.get(`${base}?${query}`, RawAthleteBioSchema, options),
      this.source.extra(`${base}/overview?${query}`, RawAthleteOverviewSchema, "season overview", options),
    ]);
    return mapPlayer(bio, overview);
  }

  /** The FedEx Cup: the season's points, best first. */
  async getStandings(options?: RequestOptions): Promise<Standings> {
    const url = `${STATS_URL}?limit=${POINTS_LIMIT}&sort=general.cupPoints:desc`;
    return mapStandings(await this.source.get(url, RawStatsSchema, options), this.now(), POINTS_LIMIT);
  }

  /** One request per board: the default query asks for every board in LEADER_CATEGORIES. */
  async getLeaders(query: LeaderQuery = {}, options?: RequestOptions): Promise<LeaderBoard[]> {
    const limit = query.limit ?? DEFAULT_LEADER_LIMIT;
    const boards = query.category ? LEADER_CATEGORIES.filter((c) => c.category === query.category) : LEADER_CATEGORIES;
    if (boards.length === 0) throw new Error(`Unknown PGA leader category: ${query.category}`);
    return Promise.all(
      boards.map(async (board) => {
        const url = `${STATS_URL}?limit=${limit}&sort=general.${board.category}:${board.ascending ? "asc" : "desc"}`;
        return mapLeaderBoard(await this.source.get(url, RawStatsSchema, options), board, limit);
      }),
    );
  }

  /**
   * The season's calendar. A January 1 scoreboard has no event, only the calendar (about 12 KB); a day of a
   * tournament has every player's every hole (up to 700 KB), so it is never asked for. Kept in memory for a few hours;
   * a failed request is not kept.
   */
  private calendar(year: string, options?: RequestOptions): Promise<RawCalendar> {
    const now = this.now().getTime();
    const kept = this.calendars.get(year);
    if (kept && now - kept.at < CALENDAR_TTL_MS) return kept.calendar;
    const calendar = this.source.get(`${SCOREBOARD_URL}?dates=${year}0101`, RawCalendarSchema, options);
    this.calendars.set(year, { at: now, calendar });
    calendar.catch(() => {
      if (this.calendars.get(year)?.calendar === calendar) this.calendars.delete(year);
    });
    return calendar;
  }
}
