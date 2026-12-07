import type {
  Game,
  LeaderBoard,
  LeaderQuery,
  LeagueAdapter,
  LeagueId,
  PlayerDetail,
  RequestOptions,
  Scorecard,
  Standings,
  Tournament,
} from "../../domain";
import { EspnSource, type EspnSourceOptions } from "../espn/source";
import {
  athletesUrl,
  CALENDAR_TTL_MS,
  DEFAULT_LEADER_LIMIT,
  DP_WORLD_TOUR,
  LEADER_CATEGORIES,
  LEADERBOARD_URL,
  LPGA_TOUR,
  PGA_TOUR,
  playerSummaryUrl,
  POINTS_LIMIT,
  scoreboardUrl,
  STATS_URL,
  type GolfTour,
} from "./constants";
import { calendarEnd, eventsOn, mapLeaderBoard, mapPlayer, mapScorecard, mapStandings, mapTournament } from "./mappers";
import {
  RawAthleteBioSchema,
  RawAthleteOverviewSchema,
  RawCalendarSchema,
  RawLeaderboardSchema,
  RawPlayerSummarySchema,
  RawStatsSchema,
  type RawCalendar,
} from "./raw-types";

export interface GolfAdapterOptions extends EspnSourceOptions {
  /** Injectable clock for tests (the standings' updatedAt, and how long the calendar is kept). */
  now?: () => Date;
}

/**
 * A golf tour from ESPN's keyless golf API: the week's tournaments with their leaderboards (in place of games: a
 * field of players, not two teams), each player's scorecard and player pages (bio, season, ranks, recent events). Game
 * and team pages are left out, and so are standings and leaders, which ESPN has for the PGA Tour only (PgaAdapter).
 */
export class GolfAdapter implements LeagueAdapter {
  readonly league: LeagueId;
  readonly name: string;
  readonly gameStartTerm = "Tee time";

  protected readonly source: EspnSource;
  protected readonly now: () => Date;
  /** The season calendars by year, kept for a few hours: every day's tournaments are found in one or two. */
  private readonly calendars = new Map<number, { at: number; calendar: Promise<RawCalendar> }>();

  constructor(
    protected readonly tour: GolfTour,
    options: GolfAdapterOptions = {},
  ) {
    this.league = tour.league;
    this.name = tour.name;
    this.source = new EspnSource(tour.short, options);
    this.now = options.now ?? (() => new Date());
  }

  /** Golf has no games: Scores shows the day's tournaments (getTournaments) instead. */
  async getScores(): Promise<Game[]> {
    return [];
  }

  /**
   * The tournaments on `date`, from the season calendar, each with its leaderboard. Empty in an off week. A season can
   * start the year before it is named for (the DP World Tour's 2027 season opens in November 2026), so a date past the
   * end of its year's calendar is looked up in the next year's too.
   */
  async getTournaments(date: string, options?: RequestOptions): Promise<Tournament[]> {
    const year = Number(date.slice(0, 4));
    const calendar = await this.calendar(year, options);
    const ids = eventsOn(calendar, date);
    const end = calendarEnd(calendar);
    if (end === undefined || end < date) {
      for (const id of eventsOn(await this.calendar(year + 1, options), date)) if (!ids.includes(id)) ids.push(id);
    }
    return Promise.all(ids.map((id) => this.getTournament(id, options)));
  }

  async getTournament(tournamentId: string, options?: RequestOptions): Promise<Tournament> {
    const url = `${LEADERBOARD_URL}?league=${this.tour.slug}&event=${encodeURIComponent(tournamentId)}`;
    return mapTournament(await this.source.get(url, RawLeaderboardSchema, options), this.league);
  }

  async getScorecard(tournamentId: string, playerId: string, options?: RequestOptions): Promise<Scorecard> {
    const url = `${playerSummaryUrl(this.tour)}/${encodeURIComponent(tournamentId)}/playersummary?player=${encodeURIComponent(playerId)}`;
    return mapScorecard(await this.source.get(url, RawPlayerSummarySchema, options), tournamentId, this.league);
  }

  /**
   * A golfer's page: the bio (region=us, so the birth date is month first), and the season overview as an extra (40 to
   * 200 KB: left out if it fails, the page keeps the bio).
   */
  async getPlayer(playerId: string, options?: RequestOptions): Promise<PlayerDetail> {
    const base = `${athletesUrl(this.tour)}/${encodeURIComponent(playerId)}`;
    const query = "region=us&lang=en";
    const [bio, overview] = await Promise.all([
      this.source.get(`${base}?${query}`, RawAthleteBioSchema, options),
      this.source.extra(`${base}/overview?${query}`, RawAthleteOverviewSchema, "season overview", options),
    ]);
    return mapPlayer(bio, overview, this.tour);
  }

  /**
   * The season's calendar. A January 1 scoreboard has no event, only the calendar (about 12 KB); a day of a
   * tournament has every player's every hole (up to 700 KB), so it is never asked for. Kept in memory for a few hours;
   * a failed request is not kept.
   */
  private calendar(year: number, options?: RequestOptions): Promise<RawCalendar> {
    const now = this.now().getTime();
    const kept = this.calendars.get(year);
    if (kept && now - kept.at < CALENDAR_TTL_MS) return kept.calendar;
    const calendar = this.source.get(`${scoreboardUrl(this.tour)}?dates=${year}0101`, RawCalendarSchema, options);
    this.calendars.set(year, { at: now, calendar });
    calendar.catch(() => {
      if (this.calendars.get(year)?.calendar === calendar) this.calendars.delete(year);
    });
    return calendar;
  }
}

/** The PGA Tour: a golf tour with the FedEx Cup (as standings) and season stat leaders. */
export class PgaAdapter extends GolfAdapter {
  constructor(options: GolfAdapterOptions = {}) {
    super(PGA_TOUR, options);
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
}

/** The LPGA Tour: tournaments, scorecards and player pages; ESPN has no season stats for it. */
export class LpgaAdapter extends GolfAdapter {
  constructor(options: GolfAdapterOptions = {}) {
    super(LPGA_TOUR, options);
  }
}

/** The DP World Tour (ESPN's "eur"): tournaments, scorecards and player pages; ESPN has no season stats for it. */
export class DpWorldTourAdapter extends GolfAdapter {
  constructor(options: GolfAdapterOptions = {}) {
    super(DP_WORLD_TOUR, options);
  }
}
