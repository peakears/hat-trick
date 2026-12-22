// Domain model + adapter contract for the sports app.
// Nothing in here knows about any league's raw API shapes.

export type LeagueId = "nhl" | (string & {});

// ---------- Core entities ----------

export interface Team {
  id: string;
  league: LeagueId;
  name: string;
  /** The nickname ("Raiders", "Oilers"), where the league gives one; the Standings tab and score cards show it. */
  shortName?: string;
  abbrev: string;
  logoUrl?: string;
}

export interface Player {
  id: string;
  league: LeagueId;
  name: string;
  teamId?: string;
  position?: string;
  headshotUrl?: string;
  /** The country a player represents ("Scotland"), for a sport without teams (golf). */
  country?: string;
  /** The country's flag, shown where a team sport shows a logo. */
  flagUrl?: string;
}

// ---------- Games ----------

export type GameStatus = "scheduled" | "live" | "final" | "postponed";

export interface GameClock {
  period: number;
  label: string; // "2nd", "OT", "SO" - adapter formats it
  timeRemaining?: string; // period clock, "12:34"; undefined during an intermission
  intermission?: boolean; // true between periods; `period` is the one just finished
  intermissionRemaining?: string; // intermission countdown, "03:05"
}

/** How a final game was decided. */
export type GameEnding = "regulation" | "overtime" | "shootout";

export interface GameSide {
  team: Team;
  score: number | null; // null before puck drop
  shotsOnGoal?: number;
  /** Season record before the game, "13-7-1" (W-L-OT in hockey). Only sent for games that have not started. */
  record?: string;
}

/** Who a TV feed is for: everyone in a country, or only fans of the home or away team. */
export type BroadcastMarket = "national" | "home" | "away";

export interface Broadcast {
  network: string; // "SN", "TNT", "NESN" - as the league names it, trimmed
  country: string; // ISO 3166 alpha-2, "CA" or "US"
  market: BroadcastMarket;
}

/** Where a game is played. `city` is only known for some responses (the NHL box score has it, the scores list does not). */
export interface Venue {
  name: string; // arena, "TD Garden"
  city?: string; // "Boston"
}

export interface Game {
  id: string;
  league: LeagueId;
  startTime: string; // ISO 8601, UTC
  status: GameStatus;
  clock?: GameClock; // only while live
  endedIn?: GameEnding; // only when final
  home: GameSide;
  away: GameSide;
  /** TV listings in every country the league reports, in the league's order. Empty or absent when none are known. */
  broadcasts?: Broadcast[];
  venue?: Venue;
  /** The league's name for a special game or series it is part of: "Winter Classic", "Original 6 Series". */
  specialEvent?: string;
  /**
   * Each team's score in each period, in order (a shootout is one more, worth one to the winner). A live game lists
   * every regulation period, the ones not played yet with null scores; overtime appears once it is played. Live and
   * final games only; absent when the league does not say, or when the periods do not add up to the score.
   */
  periods?: PeriodScore[];
  /** The game's standout player so far (most points), worded by the adapter. Live and final games only. */
  standout?: GameStandout;
  /** Where play stands right now (football's down and distance). Live games only, while play is on. */
  situation?: GameSituation;
}

export interface GameSituation {
  /** Worded by the adapter: "2nd & 8 at DET 22". */
  text: string;
  /** The team with the ball, when the league says. */
  possessionTeamId?: string;
  /** Inside the opponent's 20-yard line. */
  redZone?: boolean;
}

export interface PeriodScore {
  label: string; // "Q1", "2nd", "OT", "SO" - adapter formats it
  /** Null for a regulation period not played yet: a live game lists all of them, shown as "-". */
  away: number | null;
  home: number | null;
}

export interface GameStandout {
  /** Short form, "J. Brunson". */
  name: string;
  teamId: string;
  /** What they did, worded by the adapter: "31 PTS, 8 REB", "2 G, 1 A". */
  line: string;
}

// ---------- Generic stat tables ----------
// Lets the UI render any sport's stats without knowing the columns.

export interface StatColumn {
  key: string;
  label: string; // "G", "A", "SOG"
  align?: "left" | "right";
}

export interface StatRow {
  player: Player;
  /** Keyed by StatColumn.key. A missing key means the stat is not available (show "-"), not zero. */
  values: Record<string, string | number>;
}

export interface StatTable {
  title: string; // "Forwards", "Defence", "Goalies"
  columns: StatColumn[];
  rows: StatRow[];
}

/** Strength of a goal. Even strength is the default and has no tag. */
export type GoalStrength = "even" | "powerPlay" | "shortHanded";

export interface Goal {
  /** Team that scored. */
  teamId: string;
  period: number;
  periodLabel: string; // "1st", "OT", "2OT", "SO" - adapter formats it
  time: string; // elapsed in the period, "15:46"
  scorer: Player;
  /** The scorer's season goals including this one; undefined when unknown and on shootout goals. */
  scorerSeasonGoals?: number;
  assists: Player[]; // empty for an unassisted goal
  strength: GoalStrength;
  emptyNet: boolean;
  penaltyShot: boolean;
  /** Score right after this goal. */
  homeScore?: number;
  awayScore?: number;
  /** A web page with the goal's video, opened in the browser. Absent when the league has none. */
  videoUrl?: string;
}

/** A video of a whole game, on the league's website. */
export interface GameVideo {
  kind: "recap" | "condensed";
  /** A web page that plays the video, opened in the browser. */
  url: string;
}

/** One stat as value and label: "1" + "G", "29" + "saves", ".912" + "SV%". */
export interface StatItem {
  value: string;
  label: string;
}

/** A stat shown with one of the three stars. */
export type StarStat = StatItem;

/** One of the players the league named as a game's three stars. */
export interface GameStar {
  /** 1 is the first star. */
  rank: number;
  /** `teamId`, `position` and `headshotUrl` are filled in when the league sends them. */
  player: Player;
  sweaterNumber?: number;
  /** The player's game in a few stats, in display order. Empty when none are known. */
  stats: StarStat[];
}

/** How a penalty is served. "other" covers kinds the league sends that the app does not name. */
export type PenaltyKind =
  "minor" | "doubleMinor" | "major" | "misconduct" | "gameMisconduct" | "match" | "penaltyShot" | "other";

export interface Penalty {
  /** Team that took the penalty. */
  teamId: string;
  period: number;
  periodLabel: string; // "1st", "OT" - adapter formats it, as for goals
  time: string; // elapsed in the period, "18:31"
  /** Abbreviated name, "M. Geekie". Absent for a team (bench) penalty. */
  player?: string;
  sweaterNumber?: number;
  /** The infraction, "Roughing", "Delay of game (puck over glass)". */
  infraction: string;
  kind: PenaltyKind;
  /** Penalty minutes; 0 for a penalty shot. */
  minutes: number;
  /** Abbreviated name of the player who drew it, when known. */
  drawnBy?: string;
}

/** How a shootout attempt ended. "miss" covers anything but a goal or a save (wide, off the post). */
export type ShootoutResult = "goal" | "save" | "miss";

/** One attempt in a shootout. */
export interface ShootoutAttempt {
  /** Team that shot. */
  teamId: string;
  /** Abbreviated name, "K. Connor"; `headshotUrl` when the league sends it. */
  player: Player;
  result: ShootoutResult;
  /** The goal that decided the game. */
  gameWinner: boolean;
  /** A web page with the goal's video, opened in the browser. Goals only, when the league has one. */
  videoUrl?: string;
}

/** A game decided by a shootout: every attempt in shooting order. */
export interface Shootout {
  attempts: ShootoutAttempt[];
  /** A web page with a video of the whole shootout, when the league has one. */
  videoUrl?: string;
}

export interface GameDetail {
  game: Game;
  boxscore: { home: StatTable[]; away: StatTable[] };
  /**
   * In the order scored. Absent when the league has no goal list for this game (yet); empty when no goals. A shootout
   * goal is left out when `shootout` lists the attempts.
   */
  goals?: Goal[];
  /**
   * Every score in order, as plays of kind "score", for a league whose scores are not goals (football's
   * touchdowns and field goals). Absent for a league that sends `goals`, and before the first score.
   */
  scoringPlays?: Play[];
  /** First star first. Absent when the league has not named them (before and during the game) or they could not be loaded. */
  threeStars?: GameStar[];
  /** In the order taken. Absent when the league has no penalty list for this game (yet); empty when there were none. */
  penalties?: Penalty[];
  /** Absent unless the game was decided by a shootout and the league lists its attempts (once the game is over). */
  shootout?: Shootout;
  /** Recap first. Absent or empty until the league posts them (after the game) or when they could not be loaded. */
  videos?: GameVideo[];
  /** The teams side by side (shooting, rebounds, ...), in the league's order. Absent when the league has none. */
  teamStats?: TeamStatLine[];
  /** Each team's top performer so far, away first. Absent when the league names its own (three stars). */
  performers?: GamePerformer[];
  /** Fans in the building, once the league reports it (usually after the game). */
  attendance?: number;
}

export interface TeamStatLine {
  label: string; // "Field goal %", "Rebounds" - adapter words it
  /** As shown: "53%", "47". */
  away: string;
  home: string;
  /** The same as numbers, for the bar that compares them. Absent when they do not compare as numbers. */
  awayValue?: number;
  homeValue?: number;
}

export interface GamePerformer {
  teamId: string;
  player: Player;
  /** What they did, worded by the adapter: "45 PTS, 5 REB, 7 AST". */
  line: string;
}

// ---------- Play-by-play ----------

/** What a play is, as far as the play-by-play screen cares: scores and penalties are the key plays. */
export type PlayKind = "score" | "penalty" | "shot" | "other";

/** One thing that happened in a game, worded by the adapter. */
export interface Play {
  /** Unique within the game. */
  id: string;
  period: number;
  periodLabel: string; // "1st", "OT", "SO" - adapter formats it, as for goals
  /** The period's clock as the league shows it: elapsed in hockey ("03:22"), time left in football ("9:55"). */
  time: string;
  kind: PlayKind;
  /** The team the play belongs to (the scorer's, the shooter's, the one penalized). Absent for a stoppage. */
  teamId?: string;
  /** "C. Cowan (8) snap shot, assists: A. Matthews (18), M. Rielly (12)", in the league's terms. */
  text: string;
  /**
   * The player the play is about, with their photo, when the adapter can name one: a football score's scorer (the
   * runner, the receiver, the kicker). Absent otherwise.
   */
  player?: Player;
  /** "Power play", "Empty net": how a score was scored, when it was not the usual way. */
  tag?: string;
  /** The score right after a scoring play. */
  homeScore?: number;
  awayScore?: number;
}

/** Something each team has a count of per period, worded by the adapter: hockey's "Shots on goal". */
export interface PeriodTally {
  label: string;
  /**
   * Every regulation period, those not played yet with null counts (shown as "-"), then each overtime played, as for
   * `Game.periods`. A shootout is not a period here.
   */
  periods: PeriodScore[];
  /** The whole game so far. */
  away: number;
  home: number;
}

/** A game's plays, in the order they happened, with the game they belong to (for its state and score). */
export interface GamePlays {
  game: Game;
  plays: Play[];
  /** Counts per period worked out from the plays, in display order. Absent when the league has none. */
  periodTallies?: PeriodTally[];
  /** Team stat lines only the plays can give (hockey's faceoff wins); the game page puts them among `teamStats`. */
  teamStats?: TeamStatLine[];
}

// ---------- Team page ----------

/** A team's season stats and nearby games, for its team page. */
export interface TeamDetail {
  teamId: string;
  /** Season stat tables in display order, best first ("Forwards", "Defence", "Goalies"). Empty before any games. */
  stats: StatTable[];
  /** Up to 5 games that have started or finished, newest first. Absent when the schedule could not be loaded. */
  recent?: Game[];
  /** Up to 5 games still to play, soonest first. Absent when the schedule could not be loaded. */
  upcoming?: Game[];
  /** The team's home arena: the venue most of its home games in the schedule use. Absent when unknown. */
  arena?: string;
}

// ---------- Player page ----------

/** Where a player is from and how they came into the league. Each field is absent when unknown. */
export interface PlayerBio {
  birthDate?: string; // YYYY-MM-DD
  /** "London, Ontario, CAN": as specific as the league reports. */
  birthPlace?: string;
  heightCm?: number;
  heightIn?: number;
  weightKg?: number;
  weightLb?: number;
  /** Shoots (skaters) or catches (goalies): "L" or "R". */
  handedness?: string;
  /** What the hand is called when it is not shooting or catching: golf's "Plays" (left- or right-handed). */
  handednessTerm?: string;
  draft?: { year: number; teamId: string; round: number; overallPick: number };
  /** The league has no draft (golf), so no draft row: absent `draft` otherwise means undrafted. */
  draftless?: boolean;
  /** The year the player turned professional (golf). */
  turnedPro?: number;
  /** The college the player went to ("Texas"), when the league reports it. */
  college?: string;
}

/** One of a golfer's recent tournaments. `values` are keyed by the table's column keys (position, to par, earnings). */
export interface PlayerTournamentLine {
  tournamentId: string;
  name: string;
  date: string; // YYYY-MM-DD, the first day
  values: Record<string, string | number>;
}

/** Where a player ranks in the league in one stat: "Scoring average", "67.9", "1st". */
export interface StatRank {
  label: string;
  value: string;
  rank: string;
}

/** One of the player's recent games. `values` are keyed by the table's column keys. */
export interface PlayerGameLine {
  gameId: string;
  date: string; // YYYY-MM-DD
  teamId: string;
  opponentId: string;
  home?: boolean;
  values: Record<string, string | number>;
}

/** One season with one team (a player who changed teams has one line per team). */
export interface PlayerSeasonLine {
  season: string; // "2026-27"
  team: string; // short name for this league's teams ("Kings"), full name elsewhere
  league: string; // as the league names it: "NHL", "AHL", "OHL"
  /** True for seasons in this app's league (the NHL for the NHL adapter). */
  inLeague: boolean;
  playoffs: boolean;
  values: Record<string, string | number>;
}

export interface PlayerDetail {
  /** Full name, current team, position and photo. */
  player: Player;
  /** The position in words, as the league names it in Canadian spelling: "Defence", "Point guard". Absent when unknown. */
  positionName?: string;
  sweaterNumber?: number;
  /** The current team, when the player has one. */
  team?: Team;
  active: boolean;
  goalie: boolean;
  bio: PlayerBio;
  /** "2026-27": the season `season` is for. */
  seasonLabel?: string;
  /** This regular season in a few stats, in display order. Empty before the player's first game. */
  season: StatItem[];
  career: { regularSeason: StatItem[]; playoffs: StatItem[] };
  /** Most recent first, up to 5. */
  lastGames: { columns: StatColumn[]; games: PlayerGameLine[] };
  /** Newest first, every league the player has played in. */
  seasons: { columns: StatColumn[]; rows: PlayerSeasonLine[] };
  /** More of this season's tiles, each under a label of its own ("Majors"), after `season`. */
  seasonSplits?: { label: string; items: StatItem[] }[];
  /** Where the player ranks in the league this season, in display order (golf). */
  ranks?: StatRank[];
  /** A sport played in tournaments (golf) has these instead of `lastGames`: most recent first. */
  recentTournaments?: { columns: StatColumn[]; rows: PlayerTournamentLine[] };
}

// ---------- Standings ----------

/** A team's results over some stretch of the season: all of it, home games, road games, the last 10. */
export interface RecordSplit {
  wins: number;
  losses: number;
  otLosses?: number; // hockey only
  ties?: number; // football only
  goalsFor?: number;
  goalsAgainst?: number;
}

export interface StandingRow {
  team: Team;
  /** Position within the group the row sits in (the division for the NHL). */
  rank: number;
  gamesPlayed: number;
  wins: number;
  losses: number;
  otLosses?: number; // hockey only
  ties?: number; // football only
  points?: number;
  /** Share of games won, 0-1 (basketball standings sort by it). */
  winPercent?: number;
  /** Games behind the conference leader; 0 for the leader. */
  gamesBehind?: number;
  streak?: string; // "W3"
  goalsFor?: number;
  goalsAgainst?: number;
  goalDifferential?: number;
  last10?: RecordSplit;
  home?: RecordSplit;
  road?: RecordSplit;
  divisionName?: string;
  /** "Eastern Conference"; undefined for leagues without conferences. */
  conferenceName?: string;
  /** Position in the whole league (the league's own tiebreakers), 1-based. */
  leagueRank?: number;
  /** Position in the conference (the league's own seeding and tiebreakers), 1-based. */
  conferenceRank?: number;
  /**
   * Position in the conference wild card race (the league's own tiebreakers), 1-based. Undefined for a team that
   * holds one of its division's playoff spots, and for leagues without wild cards.
   */
  wildCardRank?: number;
}

export interface StandingsGroup {
  name: string; // "Atlantic", "Eastern Conference", or "League"
  rows: StandingRow[];
}

export interface StandingsBand {
  label: string;
  /** The last conference position in the band; absent on the last band, which holds the rest. */
  through?: number;
}

export interface Standings {
  league: LeagueId;
  groups: StandingsGroup[];
  /** Wild card playoff spots per conference (2 in the NHL); undefined for leagues without wild cards. */
  wildCardSpots?: number;
  /**
   * What a conference position means, best first: each band holds the positions up to its `through` (the last one
   * holds the rest). The NBA's: "Playoffs" through 6, "Play-in" through 10, then "Out". Undefined for leagues whose
   * conference rank decides nothing on its own (the NHL's playoff spots are by division and wild card).
   */
  conferenceBands?: StandingsBand[];
  /**
   * The league's short words for a row's scores for and against and their difference (goalsFor, goalsAgainst,
   * goalDifferential): football's { for: "PF", against: "PA", difference: "Point diff" }. They add those columns to
   * the Standings tab; undefined leaves them out and calls the difference a goal difference.
   */
  scoreTerms?: { for: string; against: string; difference: string };
  /**
   * A points list of players, for a sport without teams (golf's FedEx Cup). A league that has one sends no `groups`;
   * the Standings tab shows the list instead.
   */
  points?: PointsList;
  updatedAt: string;
}

/** A season-long points race of players (the FedEx Cup), best first. */
export interface PointsList {
  /** "FedEx Cup" */
  title: string;
  /** The season it is for ("2026"). */
  season?: string;
  rows: PointsRow[];
  /** What a position means, as for a conference: "Playoffs" through 70, then the rest. */
  bands?: StandingsBand[];
}

export interface PointsRow {
  /** 1-based; ties share a rank. */
  rank: number;
  player: Player;
  points: number;
  events?: number;
  wins?: number;
  topTens?: number;
  /** Prize money, as the league writes it ("$30,937,524"). */
  earnings?: string;
}

// ---------- Leaders ----------

export interface LeaderEntry {
  rank: number; // tied values share a rank: 1, 2, 2, 4
  player: Player;
  /** Absent for a sport without teams (golf): the player's flag stands in. */
  team?: Team;
  value: number;
}

/** How a leader board's values are written (LeaderBoard.format). */
export type LeaderFormat = "percent" | "money";

export interface LeaderBoard {
  category: string; // "goals", "assists", "points"
  label: string;
  /**
   * "percent": values are 0-1 fractions, shown as "64.0%". "money": dollars, shown as "$30,937,524". Absent: show
   * values as they are.
   */
  format?: LeaderFormat;
  /** Show values with this many decimals (1 for per-game averages). Absent: as the app shows any stat value. */
  decimals?: number;
  entries: LeaderEntry[];
}

// ---------- Tournaments (golf) ----------

/**
 * One week's event in a sport where a field of players plays rounds rather than two teams playing a game. Scores show
 * it in place of games; its page is the leaderboard.
 */
export interface Tournament {
  id: string;
  league: LeagueId;
  name: string;
  /** First and last day, YYYY-MM-DD (the league's calendar dates). */
  startDate: string;
  endDate: string;
  status: GameStatus;
  /** The round being played, or the last one played; absent before the first. */
  currentRound?: number;
  /**
   * The tournament is on but `currentRound`'s play is over and the next round has not started (overnight, tee times
   * posted): nobody is on the course, so it is not shown as live.
   */
  roundComplete?: boolean;
  /** Rounds in the event (4 on the PGA Tour). */
  rounds: number;
  /** The status in words, from the league ("Round 2 - In Progress", "Final"). */
  detail?: string;
  course?: string;
  /** Par for the course, for a round. */
  par?: number;
  /** Prize money in words ("$20,000,000"). */
  purse?: string;
  major?: boolean;
  /** The cut, once made: after which round, the score that made it ("-4") and how many made it. */
  cut?: { round: number; score?: string; count?: number };
  defendingChampion?: string;
  /** Every player in the field, in the league's order: the leader first, then those cut and withdrawn. */
  leaderboard: LeaderboardEntry[];
}

/** Where a player stands in the tournament. "cut", "withdrawn" and "disqualified" are out of it. */
export type EntryState = "scheduled" | "playing" | "finished" | "cut" | "withdrawn" | "disqualified";

export interface LeaderboardEntry {
  player: Player;
  /** "1", "T5"; absent for a player out of the event or not started. */
  position?: string;
  state: EntryState;
  /** Total to par: -12 is twelve under. Absent before the player starts. */
  toPar?: number;
  /** The round being played or just finished, to par ("-3"; "E" for even). */
  today?: string;
  /** Holes finished in the current round (18 once done). */
  thru?: number;
  /** The player's next or current tee time (ISO), and the hole they start on (1 or 10). */
  teeTime?: string;
  startHole?: number;
  /** Each round of the event: strokes and to par, or null for a round not played (yet). */
  rounds: (RoundScore | null)[];
  /** Total strokes so far. */
  strokes?: number;
  /** Places gained (+) or lost (-) in the current round. */
  movement?: number;
  /** Prize money once final ("$1,620,000"). */
  earnings?: string;
}

export interface RoundScore {
  strokes: number;
  /** "-4", "E", "+2" */
  toPar: string;
}

/** How a hole was played, against its par. */
export type HoleResult = "albatross" | "eagle" | "birdie" | "par" | "bogey" | "doubleBogey" | "worse";

export interface HoleScore {
  hole: number;
  par: number;
  strokes: number;
  result: HoleResult;
}

/** One player's hole-by-hole card for a tournament. */
export interface Scorecard {
  tournamentId: string;
  player: Player;
  rounds: ScorecardRound[];
}

export interface ScorecardRound {
  round: number;
  /** Strokes so far and to par ("-4"); absent before the round starts. */
  strokes?: number;
  toPar?: string;
  teeTime?: string;
  /** The holes played so far, by hole number (1 to 18). */
  holes: HoleScore[];
}

// ---------- Player spotlight ----------

/** One of the players the league is featuring right now. */
export interface SpotlightEntry {
  player: Player;
  team: Team;
  sweaterNumber?: number;
}

/** Special event names by game id ("Original 6 Series"), for games that are part of one. */
export type SpecialEvents = Record<string, string>;

// ---------- Probable starters ----------

/** A player a team is expected to start (hockey's goalie), as named before the game. */
export interface ProbableStarter {
  name: string; // "Jacob Fowler"
  shortName: string; // "J. Fowler"
  sweaterNumber?: number;
  /** The team has confirmed the start; otherwise it is only expected. */
  confirmed: boolean;
}

/**
 * One game's probable starters, found by its teams (Team.id) rather than a game id, as the source may be another
 * site with ids of its own. A team named without a starter has none known yet.
 */
export interface MatchupProbables {
  awayId: string;
  homeId: string;
  away?: ProbableStarter;
  home?: ProbableStarter;
}

/** A day's probable starters. `title` is the league's word for them, worded by the adapter: "Probable goalies". */
export interface Probables {
  title: string;
  /** Only games with at least one starter named; empty until they are (usually a few days before). */
  games: MatchupProbables[];
}

// ---------- Adapter contract ----------

/** Leader boards shown together under one choice on the Leaders tab (the NHL's Skaters and Goalies). */
export interface LeaderGroup {
  id: string;
  label: string;
  /** The categories to ask for, one board each; absent: the adapter's default boards (`getLeaders()`). */
  categories?: string[];
}

export interface LeaderQuery {
  category?: string;
  limit?: number;
}

/** A minor problem in an API response that the adapter worked around (see the adapter's validation). */
export interface AdapterWarning {
  url: string;
  message: string; // savePctg: unexpected value ".905" (string), ignored
}

export interface RequestOptions {
  /** Receives warnings for this request only. Overrides the adapter's default handler. */
  onWarning?: (warning: AdapterWarning) => void;
}

/**
 * Parts of the app a league may not have. An adapter leaves out the method for a feature it does not support
 * (see FEATURE_METHODS), and the UI hides what leads there: a second league can start with scores, standings and
 * leaders only. Standings and leaders are optional too, for a league whose source has none (golf's LPGA and DP World
 * tours): their tabs say so instead.
 */
export type LeagueFeature =
  | "standings"
  | "leaders"
  | "specialEvents"
  | "probables"
  | "spotlight"
  | "gameDetail"
  | "plays"
  | "team"
  | "player"
  | "tournaments"
  | "scorecard";

/** The adapter method behind each optional feature. */
export const FEATURE_METHODS = {
  standings: "getStandings",
  leaders: "getLeaders",
  specialEvents: "getSpecialEvents",
  probables: "getProbables",
  spotlight: "getSpotlight",
  gameDetail: "getGameDetail",
  plays: "getPlays",
  team: "getTeam",
  player: "getPlayer",
  tournaments: "getTournaments",
  scorecard: "getScorecard",
} as const satisfies Record<LeagueFeature, keyof LeagueAdapter>;

/** Whether `adapter` has the method for `feature`. */
export function adapterSupports(adapter: LeagueAdapter, feature: LeagueFeature): boolean {
  return typeof adapter[FEATURE_METHODS[feature]] === "function";
}

/**
 * Every league has scores; the other methods are optional (LeagueFeature). An optional
 * method, when present, behaves as described here.
 */
/**
 * What a league's live score notifications announce, besides the final.
 * - eachScore: every score, with the scorer from the game page's goal list (hockey's goals).
 * - lateLeadChanges: a change of lead from the last regulation period on, and the start of each overtime (for a
 *   sport that scores too often to announce each score). Read from the scores alone, so no game page is loaded.
 * - pointScores: every score, named by how many points it was worth, and the start of each overtime (football's
 *   touchdowns and field goals). Read from the scores alone too.
 */
export type LiveAlertRule =
  | { kind: "eachScore" }
  | { kind: "lateLeadChanges"; regulationPeriods: number }
  | {
      kind: "pointScores";
      regulationPeriods: number;
      /** What a score worth so many points is called, capitalized: { 6: "Touchdown", 3: "Field goal", 2: "Safety" }. */
      names: Readonly<Record<number, string>>;
      /**
       * A score that a bonus can follow straight after, and the bonus's names by points (a touchdown's extra point or
       * two-point conversion): the score's alert waits a few checks for the bonus, so the two make one alert, named
       * after the score; a bonus later than that gets an alert of its own.
       */
      bonus?: { after: number; names: Readonly<Record<number, string>> };
    };

export interface LeagueAdapter {
  readonly league: LeagueId;
  /** The league's full name, read out for its button in the league row ("National Hockey League"). */
  readonly name: string;
  /**
   * The sport's word for the start of a game, capitalized, as a reminder's title begins: "Puck drop", "Tip-off".
   * Absent: "Game start".
   */
  readonly gameStartTerm?: string;
  /** Which moments of a followed game get a notification (LiveAlertRule). Absent: each score. */
  readonly liveAlerts?: LiveAlertRule;

  /** All games on a league calendar date, YYYY-MM-DD. Always empty for a league of tournaments (golf). */
  getScores(date: string, options?: RequestOptions): Promise<Game[]>;

  /** The league's table (or a points list for golf). Every team sport has it. */
  getStandings?(options?: RequestOptions): Promise<Standings>;

  getLeaders?(query?: LeaderQuery, options?: RequestOptions): Promise<LeaderBoard[]>;

  /** How the Leaders tab groups boards. Absent: one group, the default boards, with no choice to make. */
  readonly leaderGroups?: readonly LeaderGroup[];

  /**
   * Special event names for the games in the week starting on `date` (YYYY-MM-DD), by game id. Empty when there are
   * none or the league has no such thing. The scores do not always carry them, so the UI asks for these separately.
   */
  getSpecialEvents?(date: string, options?: RequestOptions): Promise<SpecialEvents>;

  /**
   * Who each team is expected to start in the games on a date (YYYY-MM-DD): hockey's goalies. Listed by matchup, so
   * the league can take them from another source than its scores; a league plays each pair of teams once a day.
   */
  getProbables?(date: string, options?: RequestOptions): Promise<Probables>;

  /** The players the league is featuring, in its order. Empty when the league has no such list. */
  getSpotlight?(options?: RequestOptions): Promise<SpotlightEntry[]>;

  getGameDetail?(gameId: string, options?: RequestOptions): Promise<GameDetail>;

  /** Every play of a game so far, in order. Empty before the game starts. */
  getPlays?(gameId: string, options?: RequestOptions): Promise<GamePlays>;

  /** A team's season stats and its recent and upcoming games. `teamId` is a Team.id. */
  getTeam?(teamId: string, options?: RequestOptions): Promise<TeamDetail>;

  /** A player's bio, stats and recent games. `playerId` is a Player.id. */
  getPlayer?(playerId: string, options?: RequestOptions): Promise<PlayerDetail>;

  /**
   * The tournaments on a calendar date (YYYY-MM-DD), with their leaderboards: usually one, two in a week with an
   * opposite-field event, none in an off week. A league with these has no games (getScores is empty), and has
   * `getTournament` too.
   */
  getTournaments?(date: string, options?: RequestOptions): Promise<Tournament[]>;

  /** One tournament and its leaderboard. `tournamentId` is a Tournament.id. */
  getTournament?(tournamentId: string, options?: RequestOptions): Promise<Tournament>;

  /** A player's hole-by-hole card in a tournament. */
  getScorecard?(tournamentId: string, playerId: string, options?: RequestOptions): Promise<Scorecard>;
}
