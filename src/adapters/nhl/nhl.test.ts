import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { runLeagueAdapterContract } from "../../contract/league-adapter.contract";
import { NhlAdapter, NhlApiError, NhlResponseError, type AdapterWarning } from ".";
import { goalTag, infractionLabel, landingSpecialEvent, nhlVideoUrl } from "./mappers";
import { RawLandingSchema } from "./raw-types";
import { ESPN_SCOREBOARD_URL } from "./espn/constants";
import { EspnResponseError } from "../espn/errors";

// Real responses recorded from api-web.nhle.com on 2026-11-17 (club stats, the Toronto schedule and the landing: 2026-11-20;
// the player spotlight and skater leaders, 20 per category: 2026-11-21).
const FIXTURES: [RegExp, string][] = [
  [/\/score\/2026-11-17$/, "score-2026-11-17.json"], // final + live games
  [/\/score\/2026-11-18$/, "score-2026-11-18.json"], // scheduled games
  [/\/standings\/now$/, "standings-now.json"],
  [/\/skater-stats-leaders\//, "skater-leaders.json"],
  [/\/goalie-stats-leaders\//, "goalie-leaders.json"],
  [/\/gamecenter\/2026020342\/boxscore$/, "boxscore-2026020342-live.json"],
  [/\/gamecenter\/2026020333\/boxscore$/, "boxscore-2026020333-final.json"],
  [/\/gamecenter\/2026020333\/landing$/, "landing-2026020333-final.json"], // recorded 2026-11-20
  [/\/gamecenter\/2026020333\/play-by-play$/, "play-by-play-2026020333-final.json"], // recorded 2026-11-23: LAK 3-0
  [/\/gamecenter\/2026020338\/play-by-play$/, "play-by-play-2026020338-final.json"], // recorded 2026-11-23: CHI 6-3
  // Recorded 2026-12-04: WPG 5 at UTA 6, decided by a shootout (five attempts, Guenther the winner).
  [/\/gamecenter\/2026020447\/boxscore$/, "boxscore-2026020447-final.json"],
  [/\/gamecenter\/2026020447\/landing$/, "landing-2026020447-final.json"],
  [/\/gamecenter\/2026020447\/play-by-play$/, "play-by-play-2026020447-final.json"],
  [/\/player\/8474563\/landing$/, "player-8474563-landing.json"], // Drew Doughty (D), recorded 2026-11-20
  [/\/player\/8475311\/landing$/, "player-8475311-landing.json"], // Darcy Kuemper (G), recorded 2026-11-20
  [/\/player-spotlight$/, "player-spotlight.json"], // recorded 2026-11-21
  [/\/club-stats\/TOR\/now$/, "club-stats-TOR-now.json"],
  [/\/club-schedule-season\/TOR\/now$/, "club-schedule-season-TOR-now.json"],
  [/\/schedule\/2026-11-17$/, "schedule-2026-11-17.json"], // recorded 2026-11-21: the week of the 17th to the 23rd
];

// ESPN's NHL scoreboard, read for the probable goalies only (espn/). Recorded 2026-12-07 from site.api.espn.com.
const ESPN_FIXTURES: Record<string, string> = {
  "20261208": "scoreboard-2026-12-08.json", // ten games, every goalie named ("Expected")
  "20261214": "scoreboard-2026-12-14.json", // a week ahead: five games, no goalie named yet
};

function loadFixture(file: string, folder = "./__fixtures__"): any {
  return JSON.parse(readFileSync(new URL(`${folder}/${file}`, import.meta.url), "utf8"));
}

function fixtureFor(url: string): any {
  if (url.startsWith(ESPN_SCOREBOARD_URL)) {
    const file = ESPN_FIXTURES[new URL(url).searchParams.get("dates") ?? ""];
    if (!file) throw new Error(`No fixture for ${url}`);
    return loadFixture(file, "./espn/__fixtures__");
  }
  const hit = FIXTURES.find(([pattern]) => pattern.test(url.split("?")[0]));
  if (!hit) throw new Error(`No fixture for ${url}`);
  const body = loadFixture(hit[1]);
  // Like the API, leader lists stop at the requested limit (the fixtures hold 20 per category).
  const limit = Number(new URL(url).searchParams.get("limit"));
  if (/-stats-leaders\//.test(url) && limit > 0) {
    for (const key of Object.keys(body)) body[key] = body[key].slice(0, limit);
  }
  return body;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

/** An adapter served from fixtures. `edit` lets a test change a response to simulate API drift. */
function fixtureAdapter(edit?: (url: string, body: any) => void) {
  const warnings: AdapterWarning[] = [];
  const urls: string[] = [];
  const adapter = new NhlAdapter({
    fetch: async (input) => {
      const url = String(input);
      urls.push(url);
      const body = fixtureFor(url);
      edit?.(url, body);
      return jsonResponse(body);
    },
    onWarning: (w) => warnings.push(w),
  });
  return { adapter, warnings, urls };
}

// ---------- Shared contract ----------

runLeagueAdapterContract({
  name: "NHL",
  league: "nhl",
  makeAdapter: () => fixtureAdapter().adapter,
  makeFailingAdapter: () =>
    new NhlAdapter({
      fetch: async () => {
        throw new TypeError("Network request failed");
      },
    }),
  inputs: {
    scoreDates: ["2026-11-17", "2026-11-18"],
    gameIds: ["2026020342", "2026020333"],
    playGameIds: ["2026020333", "2026020338"],
    leaderQueries: [{}, { category: "goals", limit: 3 }, { category: "savePctg" }, { category: "goalsAgainstAverage" }],
    teamIds: ["TOR"],
    playerIds: ["8474563", "8475311"], // Doughty (D), Kuemper (G)
    goalies: true,
    specialEventDates: ["2026-11-17"],
    probableDates: ["2026-12-08", "2026-12-14"],
  },
});

// ---------- NHL-specific behavior ----------

describe("NHL adapter", () => {
  it("parses every recorded response with no warnings", async () => {
    const { adapter, warnings } = fixtureAdapter();
    await adapter.getScores("2026-11-17");
    await adapter.getScores("2026-11-18");
    await adapter.getStandings();
    await adapter.getLeaders();
    await adapter.getLeaders({ category: "wins" });
    await adapter.getGameDetail("2026020342");
    await adapter.getGameDetail("2026020333");
    await adapter.getTeam("TOR");
    await adapter.getPlayer("8474563");
    await adapter.getPlayer("8475311");
    await adapter.getProbables("2026-12-08");
    await adapter.getProbables("2026-12-14");
    expect(warnings).toEqual([]);
  });

  it("builds the expected endpoint URLs", async () => {
    const { adapter, urls } = fixtureAdapter();
    await adapter.getScores("2026-11-17");
    await adapter.getLeaders();
    await adapter.getLeaders({ category: "savePctg", limit: 5 });
    expect(urls).toEqual([
      "https://api-web.nhle.com/v1/score/2026-11-17",
      "https://api-web.nhle.com/v1/skater-stats-leaders/current?categories=points,goals,assists,goalsPp,faceoffLeaders,penaltyMins&limit=10",
      "https://api-web.nhle.com/v1/goalie-stats-leaders/current?categories=savePctg&limit=5",
    ]);
  });

  describe("games", () => {
    it("maps a live game in intermission without a period clock", async () => {
      const games = await fixtureAdapter().adapter.getScores("2026-11-17");
      const live = games.find((g) => g.id === "2026020342")!;
      expect(live.status).toBe("live");
      expect(live.clock).toEqual({
        period: 1,
        label: "1st",
        intermission: true,
        intermissionRemaining: "03:05",
      });
    });

    it("counts each period's goals and names the game's standout, live and final", async () => {
      const games = await fixtureAdapter().adapter.getScores("2026-11-17");
      const byId = (id: string) => games.find((g) => g.id === id)!;
      // CGY at SJS, live in the 2nd: the 3rd is listed but not played yet, and nobody has two points yet.
      expect(byId("2026020343").periods).toEqual([
        { label: "1st", away: 2, home: 1 },
        { label: "2nd", away: 1, home: 0 },
        { label: "3rd", away: null, home: null },
      ]);
      expect(byId("2026020343").standout).toBeUndefined();
      // DAL at VGK, scoreless in the 1st intermission: all three periods, two still to play.
      expect(byId("2026020342").periods).toEqual([
        { label: "1st", away: 0, home: 0 },
        { label: "2nd", away: null, home: null },
        { label: "3rd", away: null, home: null },
      ]);
      // EDM won 5-2 at FLA: three Oilers have 3 points; Podkolzin scored twice.
      expect(byId("2026020335").periods).toEqual([
        { label: "1st", away: 2, home: 0 },
        { label: "2nd", away: 2, home: 0 },
        { label: "3rd", away: 1, home: 2 },
      ]);
      expect(byId("2026020335").standout).toEqual({ name: "V. Podkolzin", teamId: "EDM", line: "2 G, 1 A" });
      expect(byId("2026020339").standout).toEqual({ name: "C. Gauthier", teamId: "ANA", line: "3 G, 1 A" });
    });

    it("adds a shootout as one more period worth one to the winner, and drops periods that miss a goal", async () => {
      const { adapter } = fixtureAdapter((_url, body) => {
        const game = body.games.find((g: any) => g.id === 2026020335);
        // Make it 5-5 after overtime with no goal in OT, won 6-5 in the shootout.
        game.periodDescriptor = { number: 5, periodType: "SO", maxRegulationPeriods: 3 };
        game.gameOutcome = { lastPeriodType: "SO" };
        for (let i = 0; i < 3; i++) game.goals.push({ ...game.goals[4], period: 3 });
        game.homeTeam.score = 5;
        game.awayTeam.score = 6;
        const live = body.games.find((g: any) => g.id === 2026020343);
        live.goals.pop();
      });
      const games = await adapter.getScores("2026-11-17");
      expect(games.find((g) => g.id === "2026020335")!.periods?.map((p) => [p.label, p.away, p.home])).toEqual([
        ["1st", 2, 0],
        ["2nd", 2, 0],
        ["3rd", 1, 5],
        ["OT", 0, 0],
        ["SO", 1, 0],
      ]);
      expect(games.find((g) => g.id === "2026020343")!.periods).toBeUndefined();
    });

    it("maps a final game", async () => {
      const games = await fixtureAdapter().adapter.getScores("2026-11-17");
      const game = games.find((g) => g.id === "2026020333")!;
      expect(game).toMatchObject({
        status: "final",
        endedIn: "regulation",
        startTime: "2026-11-18T00:00:00Z",
        home: { team: { id: "BOS", name: "Bruins" }, score: 0 },
        away: { team: { id: "LAK", name: "Kings" }, score: 3 },
      });
    });

    it.each([
      ["OT", "overtime"],
      ["SO", "shootout"],
    ] as const)("maps a final game decided by %s", async (periodType, expected) => {
      const { adapter } = fixtureAdapter((_url, body) => {
        body.games[0].gameOutcome = { lastPeriodType: periodType };
      });
      const [game] = await adapter.getScores("2026-11-17");
      expect(game.endedIn).toBe(expected);
    });

    it("maps each team's season record on a game that has not started", async () => {
      const [game] = await fixtureAdapter().adapter.getScores("2026-11-18");
      expect(game.away.record).toBe("13-7-1");
      expect(game.home.record).toBe("8-10-3");
    });

    it("has no record on a game that has started, where the API sends none", async () => {
      const final = (await fixtureAdapter().adapter.getScores("2026-11-17")).find((g) => g.status === "final")!;
      expect(final.home.record).toBeUndefined();
      expect(final.away.record).toBeUndefined();
    });

    it("maps a scheduled game with no score", async () => {
      const [game] = await fixtureAdapter().adapter.getScores("2026-11-18");
      expect(game.status).toBe("scheduled");
      expect(game.home.score).toBeNull();
      expect(game.away.score).toBeNull();
    });

    it.each([
      ["FUT", "scheduled"],
      ["PRE", "scheduled"],
      ["LIVE", "live"],
      ["CRIT", "live"],
      ["FINAL", "final"],
      ["OFF", "final"],
      ["PPD", "postponed"],
      ["SUSP", "postponed"],
      ["SOMETHING_NEW", "scheduled"],
    ])("maps game state %s to %s", async (state, expected) => {
      const { adapter } = fixtureAdapter((_url, body) => {
        body.games[0].gameState = state;
      });
      const [game] = await adapter.getScores("2026-11-17");
      expect(game.status).toBe(expected);
    });
  });

  describe("TV broadcasts", () => {
    it("maps channels with their country and market, in the league's order", async () => {
      const games = await fixtureAdapter().adapter.getScores("2026-11-17");
      const edmFla = games.find((g) => g.away.team.id === "EDM")!;
      expect(edmFla.broadcasts).toEqual([
        { network: "SN", country: "CA", market: "national" },
        { network: "TVAS", country: "CA", market: "national" },
        { network: "SCRIPPS", country: "US", market: "home" },
      ]);
    });

    it("trims network names", async () => {
      const games = await fixtureAdapter().adapter.getScores("2026-11-17");
      const lakBos = games.find((g) => g.away.team.id === "LAK")!;
      expect(lakBos.broadcasts).toEqual([
        { network: "ABTV", country: "US", market: "away" },
        { network: "NESN", country: "US", market: "home" },
      ]);
    });

    it("gives the game each period's goals from the scores, and no performers (it has three stars)", async () => {
      const detail = await fixtureAdapter().adapter.getGameDetail("2026020333");
      expect(detail.game.periods).toEqual([
        { label: "1st", away: 1, home: 0 },
        { label: "2nd", away: 1, home: 0 },
        { label: "3rd", away: 1, home: 0 },
      ]);
      expect([detail.performers, detail.attendance]).toEqual([undefined, undefined]);
    });

    it("sums the team stats from the box score's skaters, away then home", async () => {
      const { teamStats } = await fixtureAdapter().adapter.getGameDetail("2026020333");
      // The faceoffs are not here: the box score has only each player's percentage.
      expect(teamStats?.map((l) => [l.label, l.away, l.home])).toEqual([
        ["Shots on goal", "22", "29"],
        ["Hits", "18", "28"],
        ["Blocked shots", "16", "15"],
        ["Takeaways", expect.any(String), expect.any(String)],
        ["Giveaways", "11", "19"],
        ["Penalty minutes", "4", "4"],
      ]);
      expect(teamStats?.[0]).toMatchObject({ awayValue: 22, homeValue: 29 });
    });

    it("counts each team's faceoff wins from the play-by-play, as a percentage", async () => {
      const plays = await fixtureAdapter().adapter.getPlays("2026020333");
      // 59 faceoffs: 24 won by the away team and 35 by the home team.
      expect(plays.teamStats).toEqual([
        { label: "Faceoff %", away: "40.7%", home: "59.3%", awayValue: 24, homeValue: 35 },
      ]);
    });

    it("includes the channels in the box score's game", async () => {
      const { game } = await fixtureAdapter().adapter.getGameDetail("2026020333");
      expect(game.broadcasts?.map((b) => b.network)).toEqual(["ABTV", "NESN"]);
    });

    it("leaves broadcasts absent when the API sends none", async () => {
      const { adapter, warnings } = fixtureAdapter((_url, body) => {
        delete body.games[0].tvBroadcasts;
      });
      const [game] = await adapter.getScores("2026-11-17");
      expect(game.broadcasts).toBeUndefined();
      expect(warnings).toEqual([]);
    });

    it("drops a broken listing or an unknown market and keeps the rest, with a warning for the broken one", async () => {
      const { adapter, warnings } = fixtureAdapter((_url, body) => {
        body.games[0].tvBroadcasts = [
          { id: 1, market: "N", countryCode: "US", network: "TNT", sequenceNumber: 1 },
          { id: 2, market: "N", countryCode: "US" },
          { id: 3, market: "X", countryCode: "US", network: "MYSTERY", sequenceNumber: 3 },
          { id: 4, market: "N", countryCode: "US", network: "TNT ", sequenceNumber: 4 },
        ];
      });
      const [game] = await adapter.getScores("2026-11-17");
      expect(game.broadcasts).toEqual([{ network: "TNT", country: "US", market: "national" }]);
      expect(warnings.map((w) => w.message)).toEqual([expect.stringContaining("tvBroadcasts[1] dropped")]);
    });

    it("never fails the scores when tvBroadcasts has the wrong type", async () => {
      const { adapter, warnings } = fixtureAdapter((_url, body) => {
        body.games[0].tvBroadcasts = "TNT";
      });
      const [game] = await adapter.getScores("2026-11-17");
      expect(game.broadcasts).toBeUndefined();
      expect(warnings.some((w) => w.message.startsWith("tvBroadcasts:"))).toBe(true);
    });
  });

  describe("venue", () => {
    it("has the arena in the scores list, without a city", async () => {
      const [game] = await fixtureAdapter().adapter.getScores("2026-11-17");
      expect(game.venue).toEqual({ name: "TD Garden", city: undefined });
    });

    it("has the arena and city in the box score", async () => {
      const { adapter } = fixtureAdapter();
      expect((await adapter.getGameDetail("2026020333")).game.venue).toEqual({ name: "TD Garden", city: "Boston" });
      expect((await adapter.getGameDetail("2026020342")).game.venue).toEqual({
        name: "T-Mobile Arena",
        city: "Paradise",
      });
    });

    it("leaves the venue out when the API sends none", async () => {
      const { adapter } = fixtureAdapter((_url, body) => {
        if (body.games) delete body.games[0].venue;
      });
      const [game] = await adapter.getScores("2026-11-17");
      expect(game.venue).toBeUndefined();
    });
  });

  describe("videos", () => {
    it("links a final game's recap and condensed game, and each goal's clip, on nhl.com", async () => {
      const { videos, goals } = await fixtureAdapter().adapter.getGameDetail("2026020333");
      expect(videos).toEqual([
        { kind: "recap", url: "https://www.nhl.com/video/lak-at-bos-recap-6408527036112" },
        { kind: "condensed", url: "https://www.nhl.com/video/lak-at-bos-condensed-game-6408527438112" },
      ]);
      expect(goals![0].videoUrl).toBe(
        "https://nhl.com/video/lak-bos-zuccarello-scores-goal-against-michael-dipietro-6408520589112",
      );
    });

    it("has no game videos while a game is live", async () => {
      const { videos } = await fixtureAdapter().adapter.getGameDetail("2026020342");
      expect(videos).toEqual([]);
    });

    it("drops a video link that is not an nhl.com video page, keeping the rest of the game", async () => {
      const { adapter } = fixtureAdapter((_url, body) => {
        const game = body.games?.find((g: any) => g.id === 2026020333);
        if (!game) return;
        game.threeMinRecap = "https://evil.example/video/x";
        game.condensedGame = 42;
        game.goals[0].highlightClipSharingUrl = "https://nhl.com/video/../../evil";
      });
      const { videos, goals } = await adapter.getGameDetail("2026020333");
      expect(videos).toEqual([]);
      expect(goals).toHaveLength(3);
      expect(goals![0].videoUrl).toBeUndefined();
    });

    it("accepts only whole nhl.com video page URLs", () => {
      expect(nhlVideoUrl("/video/a-b-1")).toBe("https://www.nhl.com/video/a-b-1");
      expect(nhlVideoUrl("https://www.nhl.com/video/a-b-1")).toBe("https://www.nhl.com/video/a-b-1");
      for (const bad of [
        undefined,
        "",
        "/video/",
        "/video/a/b",
        "//evil.example/video/a",
        "http://nhl.com/video/a",
        "https://nhl.com.evil.example/video/a",
        "https://nhl.com/video/a?next=https://evil.example",
        "https://evil.example/https://nhl.com/video/a",
      ]) {
        expect(nhlVideoUrl(bad)).toBeUndefined();
      }
    });
  });

  describe("goal summary", () => {
    it("lists a final game's goals in the order scored", async () => {
      const { goals } = await fixtureAdapter().adapter.getGameDetail("2026020333");
      expect(goals).toHaveLength(3);
      expect(goals!.map((g) => [g.teamId, g.periodLabel, g.time])).toEqual([
        ["LAK", "1st", "15:46"],
        ["LAK", "2nd", "16:35"],
        ["LAK", "3rd", "16:53"],
      ]);
      expect(goals![0].scorer).toMatchObject({
        id: "8475692",
        name: "M. Zuccarello",
        teamId: "LAK",
        headshotUrl: "https://assets.nhle.com/mugs/nhl/20262027/LAK/8475692.png",
      });
      expect(goals![0].assists.map((a) => a.name)).toEqual(["E. Gustafsson", "B. Clarke"]);
      expect([goals![0].awayScore, goals![0].homeScore]).toEqual([1, 0]);
    });

    it("tags empty-net and power-play goals", async () => {
      const { goals } = await fixtureAdapter().adapter.getGameDetail("2026020333");
      expect(goals![2]).toMatchObject({ emptyNet: true, strength: "even", penaltyShot: false });
      const { adapter } = fixtureAdapter((_url, body) => {
        if (body.games) body.games.find((g: any) => g.id === 2026020333).goals[0].strength = "pp";
      });
      expect((await adapter.getGameDetail("2026020333")).goals![0].strength).toBe("powerPlay");
    });

    it("reads the goals from the scores response for the game's date", async () => {
      const { adapter, urls } = fixtureAdapter();
      await adapter.getGameDetail("2026020333");
      expect(urls).toEqual([
        "https://api-web.nhle.com/v1/gamecenter/2026020333/boxscore",
        "https://api-web.nhle.com/v1/score/2026-11-17",
        "https://api-web.nhle.com/v1/gamecenter/2026020333/landing",
      ]);
    });

    it("works for a live game", async () => {
      const { goals } = await fixtureAdapter().adapter.getGameDetail("2026020342");
      expect(goals).toBeDefined();
    });

    it("still returns the game when the scores call fails, and warns that the goals are left out", async () => {
      const warnings: AdapterWarning[] = [];
      const adapter = new NhlAdapter({
        fetch: async (input) => {
          const url = String(input);
          if (url.includes("/score/")) throw new TypeError("Network request failed");
          return jsonResponse(fixtureFor(url));
        },
        onWarning: (w) => warnings.push(w),
      });
      const detail = await adapter.getGameDetail("2026020333");
      expect(detail.game.id).toBe("2026020333");
      expect(detail.goals).toBeUndefined();
      expect(detail.videos).toBeUndefined();
      expect(detail.game.periods).toBeUndefined();
      expect(warnings).toHaveLength(1);
      expect(warnings[0].url).toMatch(/\/score\/\d{4}-\d{2}-\d{2}$/);
      expect(warnings[0].message).toMatch(/^goals and videos left out: .*Network request failed/);
    });

    it("carries the scorer's season goals", async () => {
      const { goals } = await fixtureAdapter().adapter.getGameDetail("2026020333");
      expect(goals!.map((g) => [g.scorer.name, g.scorerSeasonGoals])).toEqual([
        ["M. Zuccarello", 2],
        ["A. Lee", 2],
        ["E. Gustafsson", 2],
      ]);
    });

    it("leaves the season goals out when missing, and on shootout goals", async () => {
      const { adapter, warnings } = fixtureAdapter((_url, body) => {
        if (!body.games) return;
        const [first, second] = body.games.find((g: any) => g.id === 2026020333).goals;
        delete first.goalsToDate;
        second.periodDescriptor = { number: 5, periodType: "SO", maxRegulationPeriods: 3 };
      });
      const { goals } = await adapter.getGameDetail("2026020333");
      expect(goals).toHaveLength(3);
      expect(goals![0].scorerSeasonGoals).toBeUndefined();
      expect(goals![1]).toMatchObject({ periodLabel: "SO", scorerSeasonGoals: undefined });
      expect(warnings).toEqual([]);
    });

    it("drops one broken goal without failing the game", async () => {
      const { adapter, warnings } = fixtureAdapter((_url, body) => {
        if (body.games) delete body.games.find((g: any) => g.id === 2026020333).goals[1].playerId;
      });
      const { goals } = await adapter.getGameDetail("2026020333");
      expect(goals).toHaveLength(2);
      expect(warnings.some((w) => w.message.includes("goals[1] dropped"))).toBe(true);
    });

    it("treats a missing assists list as unassisted", async () => {
      const { adapter } = fixtureAdapter((_url, body) => {
        if (body.games) delete body.games.find((g: any) => g.id === 2026020333).goals[0].assists;
      });
      expect((await adapter.getGameDetail("2026020333")).goals![0].assists).toEqual([]);
    });
  });

  describe("special events", () => {
    it("names the week's special games by id from the schedule", async () => {
      const events = await fixtureAdapter().adapter.getSpecialEvents("2026-11-17");
      expect(events).toEqual({ "2026020338": "Original 6 Series", "2026020344": "Original 6 Series" });
    });

    it("drops a broken event on its own and keeps the rest", async () => {
      const { adapter, warnings } = fixtureAdapter((url, body) => {
        if (!url.includes("/schedule/")) return;
        const game = body.gameWeek[0].games.find((g: any) => g.id === 2026020338);
        game.specialEvent = { parentId: 44 }; // no name
      });
      expect(await adapter.getSpecialEvents("2026-11-17")).toEqual({ "2026020344": "Original 6 Series" });
      expect(warnings.some((w) => w.message.includes("specialEvent"))).toBe(true);
    });

    it("marks the event on the team's schedule, which carries it", async () => {
      const { recent } = await fixtureAdapter().adapter.getTeam("TOR");
      expect(recent!.find((g) => g.id === "2026020338")?.specialEvent).toBe("Original 6 Series");
      expect(recent!.filter((g) => g.specialEvent)).toHaveLength(1);
    });

    it("has none on the scores, which do not carry it", async () => {
      const games = await fixtureAdapter().adapter.getScores("2026-11-17");
      expect(games.find((g) => g.id === "2026020338")).toBeDefined();
      expect(games.some((g) => g.specialEvent)).toBe(false);
    });

    it("takes a final game's event from its landing", async () => {
      // The recorded landing of the Original 6 game (TOR @ CHI, 2026-11-17).
      const landing = RawLandingSchema.parse(loadFixture("landing-2026020338-final.json"));
      expect(landingSpecialEvent(landing)).toBe("Original 6 Series");
      const { adapter } = fixtureAdapter((url, body) => {
        if (url.endsWith("/landing")) body.specialEvent = landing.specialEvent;
      });
      expect((await adapter.getGameDetail("2026020333")).game.specialEvent).toBe("Original 6 Series");
      expect((await fixtureAdapter().adapter.getGameDetail("2026020333")).game.specialEvent).toBeUndefined();
    });
  });

  describe("probable goalies (from ESPN)", () => {
    it("names each team's goalie by matchup, in NHL team codes", async () => {
      const { adapter, urls } = fixtureAdapter();
      const probables = await adapter.getProbables("2026-12-08");
      expect(urls).toEqual([`${ESPN_SCOREBOARD_URL}?dates=20261208`]);
      expect(probables.title).toBe("Probable goalies");
      expect(probables.games).toHaveLength(10);
      expect(probables.games[0]).toEqual({
        awayId: "VGK",
        homeId: "MTL",
        away: { name: "Adin Hill", shortName: "A. Hill", sweaterNumber: 33, confirmed: false },
        home: { name: "Jacob Fowler", shortName: "J. Fowler", sweaterNumber: 32, confirmed: false },
      });
      // ESPN writes San Jose "SJ"; the app's team id is the NHL's "SJS".
      expect(probables.games.find((g) => g.awayId === "SEA")?.homeId).toBe("SJS");
    });

    it("writes every ESPN team code that differs from the NHL's as the NHL's", async () => {
      const codes = { LA: "LAK", NJ: "NJD", SJ: "SJS", TB: "TBL", UTAH: "UTA" };
      const { adapter } = fixtureAdapter((url, body) => {
        if (!url.startsWith(ESPN_SCOREBOARD_URL)) return;
        const teams = body.events.flatMap((e: any) => e.competitions[0].competitors.map((c: any) => c.team));
        Object.keys(codes).forEach((espn, i) => (teams[i].abbreviation = espn));
      });
      const ids = (await adapter.getProbables("2026-12-08")).games.flatMap((g) => [g.awayId, g.homeId]);
      expect(ids).toEqual(expect.arrayContaining(Object.values(codes)));
      for (const espn of Object.keys(codes)) expect(ids).not.toContain(espn);
    });

    it("lists no game before any goalie is named", async () => {
      expect((await fixtureAdapter().adapter.getProbables("2026-12-14")).games).toEqual([]);
    });

    it("counts a start as confirmed only when ESPN says so", async () => {
      const { adapter } = fixtureAdapter((url, body) => {
        if (!url.startsWith(ESPN_SCOREBOARD_URL)) return;
        const [home] = body.events[0].competitions[0].competitors;
        home.probables[0].status = { id: "100", name: "Confirmed", type: "confirmed", abbreviation: "Confirmed" };
      });
      const [game] = (await adapter.getProbables("2026-12-08")).games;
      expect(game.home?.confirmed).toBe(true);
      expect(game.away?.confirmed).toBe(false);
    });

    it("drops a broken goalie on their own, and a game with neither", async () => {
      const { adapter, warnings } = fixtureAdapter((url, body) => {
        if (!url.startsWith(ESPN_SCOREBOARD_URL)) return;
        const [home, away] = body.events[0].competitions[0].competitors;
        delete home.probables[0].athlete; // MTL's goalie
        delete body.events[1].competitions[0].competitors[0].probables;
        delete body.events[1].competitions[0].competitors[1].probables;
        away.probables.push({ name: "somethingElse", athlete: { displayName: "Not A Goalie" } });
      });
      const { games } = await adapter.getProbables("2026-12-08");
      expect(games[0]).toMatchObject({ awayId: "VGK", homeId: "MTL", away: { name: "Adin Hill" } });
      expect(games[0].home).toBeUndefined();
      expect(games.some((g) => g.homeId === "OTT")).toBe(false);
      expect(games).toHaveLength(9);
      expect(warnings.some((w) => w.message.includes("competitor.probables[0] dropped"))).toBe(true);
    });

    it("fails with ESPN's own error, apart from the NHL API's", async () => {
      const { adapter } = fixtureAdapter((url, body) => {
        if (url.startsWith(ESPN_SCOREBOARD_URL)) delete body.events[0].competitions[0].competitors[0].team;
      });
      const error = await adapter.getProbables("2026-12-08").catch((e: unknown) => e);
      expect(error).toBeInstanceOf(EspnResponseError);
      expect(String(error)).toContain("ESPN NHL API");
    });
  });

  describe("three stars", () => {
    it("lists a final game's three stars with stats from the landing and box score", async () => {
      const { threeStars } = await fixtureAdapter().adapter.getGameDetail("2026020333");
      expect(threeStars).toEqual([
        {
          rank: 1,
          player: {
            id: "8475311",
            league: "nhl",
            name: "D. Kuemper",
            teamId: "LAK",
            position: "G",
            headshotUrl: "https://assets.nhle.com/mugs/nhl/20262027/LAK/8475311.png",
          },
          sweaterNumber: 35,
          stats: [
            { value: "29", label: "saves" },
            { value: "1.000", label: "SV%" },
          ],
        },
        expect.objectContaining({ rank: 2, player: expect.objectContaining({ name: "D. Doughty", position: "D" }) }),
        expect.objectContaining({ rank: 3, player: expect.objectContaining({ name: "M. DiPietro", teamId: "BOS" }) }),
      ]);
      expect(threeStars![1].stats.map((s) => s.label)).toEqual(["G", "A", "TOI"]);
      expect(threeStars![1].stats.slice(0, 2).map((s) => s.value)).toEqual(["0", "0"]);
      expect(threeStars![2].stats).toEqual([
        { value: "19", label: "saves" },
        { value: ".905", label: "SV%" },
      ]);
    });

    it("sorts by star, whatever order the API sends", async () => {
      const { adapter } = fixtureAdapter((url, body) => {
        if (url.endsWith("/landing")) body.summary.threeStars.reverse();
      });
      expect((await adapter.getGameDetail("2026020333")).threeStars!.map((s) => s.rank)).toEqual([1, 2, 3]);
    });

    it("is absent until the stars are named", async () => {
      for (const edit of [
        (body: any) => delete body.summary,
        (body: any) => (body.summary.threeStars = []),
        (body: any) => delete body.summary.threeStars,
      ]) {
        const { adapter } = fixtureAdapter((url, body) => url.endsWith("/landing") && edit(body));
        expect((await adapter.getGameDetail("2026020333")).threeStars).toBeUndefined();
      }
    });

    it("is not requested for live or scheduled games", async () => {
      const { adapter, urls } = fixtureAdapter();
      const detail = await adapter.getGameDetail("2026020342");
      expect(detail.threeStars).toBeUndefined();
      expect(urls.some((u) => u.endsWith("/landing"))).toBe(false);
    });

    it("still returns the game when the landing call fails", async () => {
      const adapter = new NhlAdapter({
        fetch: async (input) => {
          const url = String(input);
          if (url.endsWith("/landing")) return jsonResponse({ error: "nope" }, 500);
          return jsonResponse(fixtureFor(url));
        },
      });
      const detail = await adapter.getGameDetail("2026020333");
      expect(detail.goals).toHaveLength(3);
      expect(detail.threeStars).toBeUndefined();
    });

    it("passes a per-request warning handler the failed landing", async () => {
      const seen: AdapterWarning[] = [];
      const adapter = new NhlAdapter({
        fetch: async (input) => {
          const url = String(input);
          if (url.endsWith("/landing")) return jsonResponse({ error: "nope" }, 500);
          return jsonResponse(fixtureFor(url));
        },
      });
      await adapter.getGameDetail("2026020333", { onWarning: (w) => seen.push(w) });
      expect(seen.map((w) => w.message)).toEqual([
        expect.stringMatching(/^three stars, penalties, shootout and special event left out/),
      ]);
      expect(seen[0].url).toBe("https://api-web.nhle.com/v1/gamecenter/2026020333/landing");
    });

    it("lists a shootout's attempts in order, with the winner and its video", async () => {
      const { adapter, warnings } = fixtureAdapter();
      const { shootout } = await adapter.getGameDetail("2026020447");
      await adapter.getPlays("2026020447");
      // Only the day's scores (goals and videos) are missing: no fixture was recorded for that date.
      expect(warnings.map((w) => w.message)).toEqual([expect.stringMatching(/^goals and videos left out/)]);
      expect(shootout!.attempts.map((a) => [a.teamId, a.player.name, a.result, a.gameWinner])).toEqual([
        ["WPG", "K. Connor", "save", false],
        ["UTA", "V. Trocheck", "save", false],
        ["WPG", "M. Scheifele", "save", false],
        ["UTA", "D. Guenther", "goal", true],
        ["WPG", "D. Mercer", "save", false],
      ]);
      expect(shootout!.attempts[3]).toMatchObject({
        player: { id: "8482699", league: "nhl", teamId: "UTA", headshotUrl: expect.stringMatching(/^https:/) },
        videoUrl: "https://nhl.com/video/guenther-scores-shootout-winner-against-jets-6409195915112",
      });
      expect(shootout!.attempts[0].videoUrl).toBeUndefined();
      expect(shootout!.videoUrl).toBe("https://nhl.com/video/wpg-at-uta-full-shootout-6409196021112");
    });

    it("leaves the shootout goal out of the goals when the shootout is listed", async () => {
      const shootout = loadFixture("landing-2026020447-final.json").summary.shootout;
      const { adapter } = fixtureAdapter((url, body) => {
        if (url.endsWith("/landing")) body.summary.shootout = shootout;
        if (body.games) {
          const game = body.games.find((g: any) => g.id === 2026020333);
          const winner = structuredClone(game.goals[0]);
          winner.period = 5;
          winner.periodDescriptor = { number: 5, periodType: "SO", maxRegulationPeriods: 3 };
          game.goals.push(winner);
        }
      });
      const { goals, shootout: listed } = await adapter.getGameDetail("2026020333");
      expect(listed!.attempts).toHaveLength(5);
      expect(goals!.map((g) => g.periodLabel)).toEqual(["1st", "2nd", "3rd"]);
    });

    it("has no shootout for a game decided before one", async () => {
      expect((await fixtureAdapter().adapter.getGameDetail("2026020333")).shootout).toBeUndefined();
    });

    it("counts a result other than a goal or save as a miss, and drops a video off nhl.com", async () => {
      const { adapter } = fixtureAdapter((url, body) => {
        if (!url.endsWith("/landing")) return;
        body.summary.shootout.events[0].result = "post";
        body.summary.shootout.events[3].highlightClipSharingUrl = "https://example.com/video/x";
        body.summary.shootout.events.reverse(); // order comes from `sequence`
      });
      const { shootout } = await adapter.getGameDetail("2026020447");
      expect(shootout!.attempts[0]).toMatchObject({ player: { name: "K. Connor" }, result: "miss" });
      expect(shootout!.attempts[3].videoUrl).toBeUndefined();
    });

    it("drops one broken shootout attempt with a warning and keeps the rest", async () => {
      const { adapter, warnings } = fixtureAdapter((url, body) => {
        if (url.endsWith("/landing")) delete body.summary.shootout.events[1].playerId;
      });
      const { shootout } = await adapter.getGameDetail("2026020447");
      expect(shootout!.attempts).toHaveLength(4);
      expect(warnings.some((w) => /^summary\.shootout\.events\[1\] dropped/.test(w.message))).toBe(true);
    });

    it("drops one broken star and keeps the others", async () => {
      const { adapter, warnings } = fixtureAdapter((url, body) => {
        if (url.endsWith("/landing")) delete body.summary.threeStars[1].playerId;
      });
      expect((await adapter.getGameDetail("2026020333")).threeStars!.map((s) => s.rank)).toEqual([1, 3]);
      expect(warnings.some((w) => w.message.includes("summary.threeStars[1] dropped"))).toBe(true);
    });

    it("keeps a star without a headshot or stats", async () => {
      const { adapter } = fixtureAdapter((url, body) => {
        if (url.endsWith("/landing")) {
          const star = body.summary.threeStars[0];
          delete star.headshot;
          delete star.savePctg;
          delete star.position;
        }
        // And no box score row to match.
        if (url.endsWith("/boxscore")) body.playerByGameStats.awayTeam.goalies = [];
      });
      const first = (await adapter.getGameDetail("2026020333")).threeStars![0];
      expect(first.player.headshotUrl).toBeUndefined();
      expect(first.player.name).toBe("D. Kuemper");
      expect(first.stats).toEqual([]);
    });
  });

  describe("penalties", () => {
    it("lists a final game's penalties from the landing in the order taken", async () => {
      const { penalties } = await fixtureAdapter().adapter.getGameDetail("2026020333");
      expect(penalties).toHaveLength(6);
      expect(penalties![0]).toEqual({
        teamId: "BOS",
        period: 1,
        periodLabel: "1st",
        time: "18:31",
        player: "M. Geekie",
        sweaterNumber: 39,
        infraction: "Roughing",
        kind: "minor",
        minutes: 2,
        drawnBy: "Q. Byfield",
      });
      expect(penalties!.map((p) => `${p.periodLabel} ${p.time} ${p.teamId}`)).toEqual([
        "1st 18:31 BOS",
        "2nd 03:45 LAK",
        "2nd 05:56 BOS",
        "2nd 06:28 BOS",
        "3rd 09:51 LAK",
        "3rd 10:34 LAK",
      ]);
      // The two penalty shots in this game.
      expect(penalties!.filter((p) => p.kind === "penaltyShot").map((p) => [p.infraction, p.minutes])).toEqual([
        ["Tripping on a breakaway", 0],
        ["Hooking on a breakaway", 0],
      ]);
    });

    it("is empty for a game with no penalties and absent when the landing has no list", async () => {
      const none = fixtureAdapter((url, body) => {
        if (url.endsWith("/landing")) for (const period of body.summary.penalties) period.penalties = [];
      });
      expect((await none.adapter.getGameDetail("2026020333")).penalties).toEqual([]);
      const missing = fixtureAdapter((url, body) => url.endsWith("/landing") && delete body.summary.penalties);
      const detail = await missing.adapter.getGameDetail("2026020333");
      expect(detail.penalties).toBeUndefined();
      expect(detail.threeStars).toHaveLength(3);
    });

    it("drops one broken penalty and keeps a bench penalty with no player", async () => {
      const { adapter, warnings } = fixtureAdapter((url, body) => {
        if (!url.endsWith("/landing")) return;
        delete body.summary.penalties[1].penalties[0].timeInPeriod;
        const bench = body.summary.penalties[0].penalties[0];
        delete bench.committedByPlayer;
        delete bench.drawnBy;
        bench.type = "BEN";
        bench.descKey = "too-many-men-on-the-ice";
      });
      const penalties = (await adapter.getGameDetail("2026020333")).penalties!;
      expect(penalties).toHaveLength(5);
      expect(penalties[0]).toMatchObject({ player: undefined, drawnBy: undefined, kind: "minor" });
      expect(penalties[0].infraction).toBe("Too many men on the ice");
      expect(warnings.some((w) => w.message.includes("summary.penalties.penalties[0] dropped"))).toBe(true);
    });

    it("names infractions from the league's keys", () => {
      expect(infractionLabel("roughing")).toBe("Roughing");
      expect(infractionLabel("holding-the-stick")).toBe("Holding the stick");
      expect(infractionLabel("interference-goalkeeper")).toBe("Goaltender interference");
      expect(infractionLabel("delaying-game-puck-over-glass")).toBe("Delay of game (puck over glass)");
      expect(infractionLabel("ps-hooking-on-breakaway")).toBe("Hooking on a breakaway");
      expect(infractionLabel("ps-cross-checking-on-breakaway")).toBe("Cross-checking on a breakaway");
    });
  });

  describe("player page", () => {
    it("reads a skater's bio, season, career and recent games", async () => {
      const { adapter, urls } = fixtureAdapter();
      const d = await adapter.getPlayer("8474563");
      expect(urls).toEqual(["https://api-web.nhle.com/v1/player/8474563/landing"]);
      expect(d.player).toMatchObject({ id: "8474563", name: "Drew Doughty", teamId: "LAK", position: "D" });
      expect(d.positionName).toBe("Defence");
      expect(d.player.headshotUrl).toMatch(/^https:\/\/assets\.nhle\.com\/mugs\//);
      expect(d).toMatchObject({ sweaterNumber: 8, active: true, goalie: false, seasonLabel: "2026-27" });
      expect(d.team).toMatchObject({ id: "LAK", name: "Los Angeles Kings" });
      expect(d.bio).toEqual({
        birthDate: "1989-12-08",
        birthPlace: "London, Ontario, CAN",
        heightCm: 185,
        heightIn: 73,
        weightKg: 95,
        weightLb: 210,
        handedness: "R",
        draft: { year: 2008, teamId: "LAK", round: 1, overallPick: 2 },
      });
      expect(d.season.map((s) => `${s.value} ${s.label}`)).toEqual([
        "19 GP",
        "1 G",
        "7 A",
        "8 PTS",
        "+6 +/-",
        "18 PIM",
        "1 PPP",
        "5.0% S%",
      ]);
      expect(d.career.regularSeason.map((s) => s.value)).toEqual(["1298", "166", "551", "717"]);
      expect(d.career.playoffs.map((s) => s.value)).toEqual(["105", "19", "42", "61"]);
      expect(d.lastGames.games).toHaveLength(5);
      expect(d.lastGames.games[0]).toEqual({
        gameId: "2026020347",
        date: "2026-11-19",
        teamId: "LAK",
        opponentId: "TOR",
        home: false,
        values: { goals: 0, assists: 0, points: 0, plusMinus: -1, shots: 1, pim: 2, toi: "25:53" },
      });
    });

    it("lists seasons newest first, marking NHL and playoff seasons", async () => {
      const { seasons } = await fixtureAdapter().adapter.getPlayer("8474563");
      expect(seasons.rows).toHaveLength(45);
      expect(seasons.rows[0]).toMatchObject({
        season: "2026-27",
        team: "Kings",
        league: "NHL",
        inLeague: true,
        playoffs: false,
      });
      expect(seasons.rows.at(-1)).toMatchObject({ season: "2004-05", team: "Lon. Jr. Knights", inLeague: false });
      expect(seasons.rows.filter((s) => s.inLeague && !s.playoffs)).toHaveLength(19);
      expect(seasons.rows.some((s) => s.league === "OG" && s.team === "Canada")).toBe(true);
    });

    it("reads a goalie's numbers", async () => {
      const d = await fixtureAdapter().adapter.getPlayer("8475311");
      expect(d.goalie).toBe(true);
      expect(d.season.map((s) => `${s.value} ${s.label}`)).toEqual([
        "13 GP",
        "7 W",
        "5 L",
        "1 OTL",
        "3.22 GAA",
        ".885 SV%",
        "1 SO",
      ]);
      expect(d.career.regularSeason.map((s) => s.label)).toEqual(["GP", "W", "GAA", "SV%", "SO"]);
      expect(d.lastGames.columns.map((c) => c.key)).toEqual([
        "decision",
        "shotsAgainst",
        "goalsAgainst",
        "savePctg",
        "toi",
      ]);
      expect(d.lastGames.games[0].values).toMatchObject({ decision: "W", shotsAgainst: 27, goalsAgainst: 3 });
      expect(d.bio.draft).toEqual({ year: 2009, teamId: "MIN", round: 6, overallPick: 161 });
    });

    it("copes with a player without a team, stats or bio", async () => {
      const { adapter, warnings } = fixtureAdapter((url, body) => {
        if (!url.includes("/player/")) return;
        for (const key of [
          "currentTeamAbbrev",
          "fullTeamName",
          "isActive",
          "featuredStats",
          "careerTotals",
          "draftDetails",
          "birthCity",
          "birthStateProvince",
          "heightInInches",
          "last5Games",
        ]) {
          delete body[key];
        }
        body.seasonTotals[0].season = "twenty"; // one broken season row
      });
      const d = await adapter.getPlayer("8474563");
      expect(d.team).toBeUndefined();
      expect(d.active).toBe(false);
      expect(d.season).toEqual([]);
      expect(d.career).toEqual({ regularSeason: [], playoffs: [] });
      expect(d.lastGames.games).toEqual([]);
      expect(d.bio.birthPlace).toBe("CAN");
      expect(d.bio.draft).toBeUndefined();
      expect(d.seasons.rows).toHaveLength(44);
      expect(warnings.some((w) => w.message.includes("seasonTotals[0] dropped"))).toBe(true);
    });

    it("fails loudly when the core fields change", async () => {
      const { adapter } = fixtureAdapter((url, body) => {
        if (url.includes("/player/")) delete body.lastName;
      });
      await expect(adapter.getPlayer("8474563")).rejects.toBeInstanceOf(NhlResponseError);
    });
  });

  describe("box scores", () => {
    it("leaves out stats a backup goalie does not have", async () => {
      const detail = await fixtureAdapter().adapter.getGameDetail("2026020333");
      const goalies = detail.boxscore.home.find((t) => t.title === "Goalies")!;
      const backup = goalies.rows.find((r) => r.player.name === "J. Swayman")!;
      const starter = goalies.rows.find((r) => r.player.name === "M. DiPietro")!;
      expect(backup.values).not.toHaveProperty("savePctg");
      expect(starter.values.savePctg).toBeCloseTo(0.905, 3);
    });

    it("splits each side into forwards, defense and goalies", async () => {
      const detail = await fixtureAdapter().adapter.getGameDetail("2026020333");
      expect(detail.boxscore.home.map((t) => [t.title, t.rows.length])).toEqual([
        ["Forwards", 12],
        ["Defence", 6],
        ["Goalies", 2],
      ]);
    });
  });

  describe("standings", () => {
    it("groups by division with full and common team names", async () => {
      const standings = await fixtureAdapter().adapter.getStandings();
      expect(standings.groups.map((g) => g.name)).toEqual(["Pacific", "Central", "Metropolitan", "Atlantic"]);
      expect(standings.groups[0].rows[0]).toMatchObject({
        team: { id: "EDM", name: "Edmonton Oilers", shortName: "Oilers" },
        rank: 1,
        streak: "W6",
      });
    });

    it("maps the team page fields: splits, goal difference and division", async () => {
      const standings = await fixtureAdapter().adapter.getStandings();
      expect(standings.groups[0].rows[0]).toMatchObject({
        goalDifferential: 30,
        last10: { wins: 8, losses: 1, otLosses: 1, goalsFor: 36, goalsAgainst: 19 },
        home: { wins: 7, losses: 3, otLosses: 2, goalsFor: 43, goalsAgainst: 40 },
        road: { wins: 10, losses: 0, otLosses: 1, goalsFor: 49, goalsAgainst: 22 },
        divisionName: "Pacific",
        conferenceName: "Western Conference",
        leagueRank: 1,
      });
    });

    it("maps the wild card race: no rank for division spots, two spots per conference", async () => {
      const standings = await fixtureAdapter().adapter.getStandings();
      const rows = standings.groups.flatMap((g) => g.rows);
      const byId = (id: string) => rows.find((r) => r.team.id === id);
      expect(standings.wildCardSpots).toBe(2);
      expect(byId("EDM")?.wildCardRank).toBeUndefined();
      expect(byId("DAL")?.wildCardRank).toBe(1);
      expect(byId("VAN")?.wildCardRank).toBe(10);
    });

    it("has no wild cards when the response says so or sends no wild card order", async () => {
      const off = fixtureAdapter((url, body) => {
        if (/\/standings\/now$/.test(url)) body.wildCardIndicator = false;
      });
      expect((await off.adapter.getStandings()).wildCardSpots).toBeUndefined();
      const missing = fixtureAdapter((url, body) => {
        if (/\/standings\/now$/.test(url)) for (const s of body.standings) delete s.wildcardSequence;
      });
      const standings = await missing.adapter.getStandings();
      expect(standings.wildCardSpots).toBeUndefined();
      expect(standings.groups.flatMap((g) => g.rows).every((r) => r.wildCardRank === undefined)).toBe(true);
    });

    it("drops a split whose wins or losses are missing, keeping the rest", async () => {
      const { adapter } = fixtureAdapter((url, body) => {
        if (/\/standings\/now$/.test(url)) delete body.standings[0].l10Wins;
      });
      const row = (await adapter.getStandings()).groups[0].rows[0];
      expect(row.last10).toBeUndefined();
      expect(row.home).toBeDefined();
    });
  });

  describe("team page", () => {
    it("fetches the club stats and the season schedule", async () => {
      const { adapter, urls } = fixtureAdapter();
      await adapter.getTeam("TOR");
      expect(urls.sort()).toEqual([
        "https://api-web.nhle.com/v1/club-schedule-season/TOR/now",
        "https://api-web.nhle.com/v1/club-stats/TOR/now",
      ]);
    });

    it("builds Forwards, Defense and Goalies tables, best first", async () => {
      const { stats } = await fixtureAdapter().adapter.getTeam("TOR");
      expect(stats.map((t) => t.title)).toEqual(["Forwards", "Defence", "Goalies"]);
      const [forwards, defense, goalies] = stats;

      const raw = loadFixture("club-stats-TOR-now.json");
      expect(forwards.rows.length + defense.rows.length).toBe(raw.skaters.length);
      expect(goalies.rows.length).toBe(raw.goalies.length);

      expect(forwards.rows[0].player).toMatchObject({ id: "8479318", name: "Auston Matthews", position: "C" });
      expect(forwards.rows[0].values).toMatchObject({
        gamesPlayed: 24,
        goals: 13,
        assists: 19,
        points: 32,
        toi: "20:45",
      });
      expect(defense.rows[0].player.name).toBe("Darren Raddysh"); // most points among defensemen
      expect(defense.rows.every((r) => r.player.position === "D")).toBe(true);
      // Ranked by points, then goals.
      const points = forwards.rows.map((r) => r.values.points as number);
      expect(points).toEqual([...points].sort((a, b) => b - a));
    });

    it("ranks goalies by games started and keeps their rates", async () => {
      const { stats } = await fixtureAdapter().adapter.getTeam("TOR");
      const goalies = stats.find((t) => t.title === "Goalies")!;
      expect(goalies.rows.map((r) => r.player.name)).toEqual(["Sergei Bobrovsky", "Anthony Stolarz"]);
      expect(goalies.rows[0].values).toMatchObject({
        gamesStarted: 14,
        wins: 3,
        overtimeLosses: 2,
        goalsAgainstAverage: 3.649954,
        savePercentage: 0.873762,
      });
    });

    it("leaves a missing stat out instead of showing zero", async () => {
      const { adapter } = fixtureAdapter((url, body) => {
        if (/club-stats/.test(url)) delete body.goalies[1].savePercentage;
      });
      const goalies = (await adapter.getTeam("TOR")).stats.find((t) => t.title === "Goalies")!;
      expect(goalies.rows[1].values).not.toHaveProperty("savePercentage");
      expect(goalies.rows[1].values).toHaveProperty("wins");
    });

    it("drops one broken player row, not the whole table", async () => {
      const { adapter, warnings } = fixtureAdapter((url, body) => {
        if (/club-stats/.test(url)) body.skaters[0].playerId = "8475166";
      });
      const { stats } = await adapter.getTeam("TOR");
      const raw = loadFixture("club-stats-TOR-now.json");
      expect(stats[0].rows.length + stats[1].rows.length).toBe(raw.skaters.length - 1);
      expect(warnings.map((w) => w.message).join()).toMatch(/skaters\[0\] dropped/);
    });

    it("has the last five games newest first and the next five soonest first, without preseason", async () => {
      const { recent, upcoming } = await fixtureAdapter().adapter.getTeam("TOR");
      expect(recent!.map((g) => g.id)).toEqual(["2026020347", "2026020338", "2026020314", "2026020300", "2026020286"]);
      expect(recent![0]).toMatchObject({
        status: "final",
        away: { team: { id: "LAK" }, score: 4 },
        home: { score: 3 },
      });
      expect(upcoming).toHaveLength(5);
      expect(upcoming![0]).toMatchObject({ id: "2026020364", status: "scheduled", away: { team: { id: "CBJ" } } });
      // Preseason ids look like 20260100xx.
      expect([...recent!, ...upcoming!].some((g) => g.id.startsWith("2026010"))).toBe(false);
    });

    it("takes the arena from the venue most home games use", async () => {
      expect((await fixtureAdapter().adapter.getTeam("TOR")).arena).toBe("Scotiabank Arena");
    });

    it("still returns the stats when the schedule cannot be loaded, and warns that the games are left out", async () => {
      const warnings: AdapterWarning[] = [];
      const adapter = new NhlAdapter({
        fetch: async (input) => {
          const url = String(input);
          if (/club-schedule-season/.test(url)) throw new TypeError("Network request failed");
          return jsonResponse(fixtureFor(url));
        },
        onWarning: (w) => warnings.push(w),
      });
      const detail = await adapter.getTeam("TOR");
      expect(detail.stats.length).toBe(3);
      expect(detail.recent).toBeUndefined();
      expect(detail.upcoming).toBeUndefined();
      expect(detail.arena).toBeUndefined();
      expect(warnings.map((w) => w.message)).toEqual([expect.stringMatching(/^team games left out: /)]);
    });

    it("fails when the club stats cannot be loaded", async () => {
      const adapter = new NhlAdapter({
        fetch: async (input) => {
          const url = String(input);
          return /club-stats/.test(url) ? jsonResponse({}, 500) : jsonResponse(fixtureFor(url));
        },
      });
      await expect(adapter.getTeam("TOR")).rejects.toBeInstanceOf(NhlApiError);
    });

    it("has no stat tables before the season starts", async () => {
      const { adapter } = fixtureAdapter((url, body) => {
        if (/club-stats/.test(url)) {
          body.skaters = [];
          body.goalies = [];
        }
      });
      expect((await adapter.getTeam("TOR")).stats).toEqual([]);
    });
  });

  describe("player spotlight", () => {
    it("lists the featured players in the league's order", async () => {
      const entries = await fixtureAdapter().adapter.getSpotlight();
      expect(entries).toHaveLength(10);
      expect(entries.slice(0, 3).map((e) => e.player.name)).toEqual([
        "Connor McDavid",
        "Nikita Kucherov",
        "Cutter Gauthier",
      ]);
      expect(entries[0]).toEqual({
        player: {
          id: "8478402",
          league: "nhl",
          name: "Connor McDavid",
          teamId: "EDM",
          position: "C",
          headshotUrl: "https://assets.nhle.com/mugs/nhl/20262027/EDM/8478402.png",
        },
        team: {
          id: "EDM",
          league: "nhl",
          name: "EDM",
          abbrev: "EDM",
          logoUrl: "https://assets.nhle.com/logos/nhl/svg/EDM_light.svg",
        },
        sweaterNumber: 97,
      });
      expect(entries.find((e) => e.player.position === "G")?.player.name).toBe("Linus Ullmark");
    });

    it("drops a broken entry and keeps the rest", async () => {
      const { adapter, warnings } = fixtureAdapter((url, body) => {
        if (url.endsWith("/player-spotlight")) delete body[0].playerId;
      });
      expect(await adapter.getSpotlight()).toHaveLength(9);
      expect(warnings.some((w) => w.message.startsWith("spotlight[0] dropped"))).toBe(true);
    });

    it("keeps a player without a photo, number or order, placing them last", async () => {
      const { adapter } = fixtureAdapter((url, body) => {
        if (!url.endsWith("/player-spotlight")) return;
        const mcdavid = body.find((p: any) => p.playerId === 8478402);
        delete mcdavid.headshot;
        delete mcdavid.sweaterNumber;
        delete mcdavid.sortId;
      });
      const entries = await adapter.getSpotlight();
      const last = entries[entries.length - 1];
      expect(last.player.name).toBe("Connor McDavid");
      expect(last.player.headshotUrl).toBeUndefined();
      expect(last.sweaterNumber).toBeUndefined();
    });

    it("is empty when the league features nobody", async () => {
      const { adapter } = fixtureAdapter((url, body) => {
        if (url.endsWith("/player-spotlight")) body.length = 0;
      });
      expect(await adapter.getSpotlight()).toEqual([]);
    });
  });

  describe("leaders", () => {
    it("lists skater categories as points, goals, assists", async () => {
      const boards = await fixtureAdapter().adapter.getLeaders();
      expect(boards.map((b) => b.label)).toEqual([
        "Points",
        "Goals",
        "Assists",
        "Power-play goals",
        "Faceoff win %",
        "Penalty minutes",
      ]);
    });

    it("marks faceoff % as a percent board, read as a 0-1 fraction", async () => {
      const boards = await fixtureAdapter().adapter.getLeaders({ limit: 20 });
      const faceoffs = boards.find((b) => b.category === "faceoffLeaders")!;
      expect(faceoffs.format).toBe("percent");
      expect(faceoffs.entries[0]).toMatchObject({ rank: 1, value: 0.640167, player: { name: "Arttu Hyry" } });
      expect(faceoffs.entries).toHaveLength(20);
      expect(boards.filter((b) => b.format).map((b) => b.category)).toEqual(["faceoffLeaders"]);
    });

    it("gives tied values the same rank", async () => {
      const boards = await fixtureAdapter().adapter.getLeaders();
      const goals = boards.find((b) => b.category === "goals")!;
      expect(goals.entries.slice(0, 3).map((e) => [e.rank, e.value, e.player.name])).toEqual([
        [1, 21, "Leon Draisaitl"],
        [1, 21, "Cutter Gauthier"],
        [3, 18, "Kirill Kaprizov"],
      ]);
    });
  });

  // ---------- API drift ----------

  describe("API drift", () => {
    it("drops a minor field with the wrong type and warns", async () => {
      const { adapter, warnings } = fixtureAdapter((url, body) => {
        if (url.endsWith("/boxscore")) body.playerByGameStats.homeTeam.goalies[1].savePctg = ".905";
      });
      const detail = await adapter.getGameDetail("2026020333");
      const goalies = detail.boxscore.home.find((t) => t.title === "Goalies")!;
      expect(goalies.rows[1].values).not.toHaveProperty("savePctg");
      expect(goalies.rows[1].values.saves).toBe(19);
      expect(warnings.map((w) => w.message)).toEqual(['savePctg: unexpected value ".905" (string), ignored']);
    });

    it("treats a null minor field as absent, without a warning", async () => {
      const { adapter, warnings } = fixtureAdapter((_url, body) => {
        body.games[0].venue = null;
        body.games[0].homeTeam.logo = null;
      });
      const [game] = await adapter.getScores("2026-11-17");
      expect(game.home.team.logoUrl).toBeUndefined();
      expect(warnings).toEqual([]);
    });

    it("drops a broken box score row and keeps the rest", async () => {
      const { adapter, warnings } = fixtureAdapter((url, body) => {
        if (url.endsWith("/boxscore")) delete body.playerByGameStats.homeTeam.forwards[0].playerId;
      });
      const detail = await adapter.getGameDetail("2026020333");
      expect(detail.boxscore.home[0].rows).toHaveLength(11);
      expect(warnings).toHaveLength(1);
      expect(warnings[0].message).toMatch(/^forwards\[0\] dropped: .*playerId/);
    });

    it.each([
      [
        "team abbrev renamed",
        "games[0].homeTeam.abbrev",
        (b: any) => {
          b.games[0].homeTeam.teamAbbrev = b.games[0].homeTeam.abbrev;
          delete b.games[0].homeTeam.abbrev;
        },
      ],
      [
        "score is a string",
        "games[0].homeTeam.score",
        (b: any) => {
          b.games[0].homeTeam.score = "3";
        },
      ],
      [
        "game id missing",
        "games[0].id",
        (b: any) => {
          delete b.games[0].id;
        },
      ],
    ])("throws NhlResponseError when a core field breaks: %s", async (_name, path, edit) => {
      const { adapter } = fixtureAdapter((_url, body) => edit(body));
      const error = await adapter.getScores("2026-11-17").catch((e) => e);
      expect(error).toBeInstanceOf(NhlResponseError);
      expect(error.url).toBe("https://api-web.nhle.com/v1/score/2026-11-17");
      expect(error.message).toContain(path);
    });

    it("throws NhlResponseError when standings lose a core field", async () => {
      const { adapter } = fixtureAdapter((_url, body) => {
        delete body.standings[0].wins;
      });
      await expect(adapter.getStandings()).rejects.toBeInstanceOf(NhlResponseError);
    });
  });

  // ---------- Transport errors ----------

  describe("transport errors", () => {
    it("wraps an HTTP error status", async () => {
      const adapter = new NhlAdapter({ fetch: async () => jsonResponse({}, 503) });
      const error = await adapter.getStandings().catch((e) => e);
      expect(error).toBeInstanceOf(NhlApiError);
      expect(error.status).toBe(503);
    });

    it("wraps a body that is not JSON", async () => {
      const adapter = new NhlAdapter({ fetch: async () => new Response("<html>down</html>") });
      const error = await adapter.getStandings().catch((e) => e);
      expect(error).toBeInstanceOf(NhlApiError);
      expect(error.message).toMatch(/invalid JSON/);
    });

    it("wraps a network failure", async () => {
      const adapter = new NhlAdapter({
        fetch: async () => {
          throw new TypeError("Network request failed");
        },
      });
      await expect(adapter.getScores("2026-11-17")).rejects.toThrow(/NHL API request failed/);
    });

    it("times out a request that never answers, without AbortSignal.timeout (missing in Hermes)", async () => {
      const original = AbortSignal.timeout;
      // @ts-expect-error simulate React Native, where AbortSignal.timeout does not exist
      AbortSignal.timeout = undefined;
      try {
        const adapter = new NhlAdapter({
          timeoutMs: 10,
          fetch: (_url, init) =>
            new Promise((_resolve, reject) => {
              init?.signal?.addEventListener("abort", () => reject(new Error("Aborted")));
            }),
        });
        await expect(adapter.getStandings()).rejects.toThrow("NHL API request failed: timed out after 10 ms");
      } finally {
        AbortSignal.timeout = original;
      }
    });
  });
  describe("play-by-play", () => {
    const plays = async (id: string) => (await fixtureAdapter().adapter.getPlays(id)).plays;

    it("parses both recorded games with no warnings, and asks for one URL", async () => {
      const { adapter, warnings, urls } = fixtureAdapter();
      await adapter.getPlays("2026020333");
      await adapter.getPlays("2026020338");
      expect(warnings).toEqual([]);
      expect(urls).toEqual([
        "https://api-web.nhle.com/v1/gamecenter/2026020333/play-by-play",
        "https://api-web.nhle.com/v1/gamecenter/2026020338/play-by-play",
      ]);
    });

    it("has the game's state and score, and leaves out the period markers", async () => {
      const { game, plays } = await fixtureAdapter().adapter.getPlays("2026020338");
      expect(game).toMatchObject({ id: "2026020338", status: "final", away: { score: 3 }, home: { score: 6 } });
      expect(plays).toHaveLength(300);
      expect(plays.some((p) => /period|game end/i.test(p.text))).toBe(false);
    });

    it("words a goal with season totals, assists and the score after it", async () => {
      const goals = (await plays("2026020338")).filter((p) => p.kind === "score");
      expect(goals).toHaveLength(9);
      expect(goals[0]).toEqual({
        id: "100",
        period: 1,
        periodLabel: "1st",
        time: "03:22",
        kind: "score",
        teamId: "TOR",
        text: "Goal: E. Cowan (8), snap shot. Assists: A. Matthews (18), J. Roslovic (12)",
        awayScore: 1,
        homeScore: 0,
      });
    });

    it("tags power-play and empty-net goals from the situation code", async () => {
      const chi = (await plays("2026020338")).filter((p) => p.kind === "score" && p.tag);
      expect(chi.map((p) => [p.periodLabel, p.time, p.teamId, p.tag])).toEqual([
        ["2nd", "13:17", "CHI", "Power play"],
        ["3rd", "09:07", "CHI", "Power play"],
      ]);
      const lak = (await plays("2026020333")).filter((p) => p.kind === "score");
      expect(lak.map((p) => p.tag)).toEqual([undefined, undefined, "Empty net"]);
    });

    it("names the strength from either side", () => {
      expect(goalTag("1451", true)).toBe("Power play"); // home 5 on 4
      expect(goalTag("1451", false)).toBe("Short-handed"); // away scores 4 on 5
      expect(goalTag("1560", false)).toBe("Empty net"); // home net empty
      expect(goalTag("0651", true)).toBe("Empty net"); // away net empty
      expect(goalTag("1551", true)).toBeUndefined();
      expect(goalTag(undefined, true)).toBeUndefined();
    });

    it("words penalties, a penalty shot and a delayed penalty", async () => {
      const all = await plays("2026020333");
      const penalties = all.filter((p) => p.kind === "penalty").map((p) => [p.teamId, p.text]);
      expect(penalties.slice(0, 3)).toEqual([
        ["BOS", "M. Geekie: Roughing, 2 min, drawn by Q. Byfield"],
        ["LAK", "Q. Byfield: Tripping, 2 min, drawn by C. McAvoy"],
        ["BOS", "M. Lohrei: Tripping on a breakaway, drawn by Q. Byfield"],
      ]);
      expect(all.find((p) => p.text.startsWith("Delayed"))?.text).toBe("Delayed penalty on BOS");
    });

    it("words shots, misses, blocks (by a teammate too), hits, faceoffs and stoppages", async () => {
      const texts = (await plays("2026020333")).map((p) => p.text);
      expect(texts).toContain("Snap shot by M. Lohrei, saved by D. Kuemper");
      expect(texts).toContain("Missed shot by Q. Byfield (over the crossbar)");
      expect(texts).toContain("Shot by J. Peterka blocked by teammate E. Lindholm");
      expect(texts).toContain("M. Eyssimont hit E. Gustafsson");
      expect(texts).toContain("F. Minten won the faceoff against E. Haula");
      expect(texts).toContain("Stoppage: icing");
    });

    it("drops a broken play with a warning and keeps the rest", async () => {
      const { adapter, warnings } = fixtureAdapter((url, body) => {
        if (url.endsWith("/play-by-play")) delete body.plays[5].timeInPeriod;
      });
      const { plays } = await adapter.getPlays("2026020338");
      expect(plays).toHaveLength(299);
      expect(warnings).toHaveLength(1);
      expect(warnings[0].message).toMatch(/^plays\[5\] dropped/);
    });

    it("counts shots on goal by period, matching the box score's totals", async () => {
      const lak = await fixtureAdapter().adapter.getPlays("2026020333");
      expect(lak.periodTallies).toEqual([
        {
          label: "Shots on goal",
          periods: [
            { label: "1st", away: 7, home: 6 },
            { label: "2nd", away: 10, home: 7 },
            { label: "3rd", away: 5, home: 16 },
          ],
          away: 22,
          home: 29,
        },
      ]);
      const tor = await fixtureAdapter().adapter.getPlays("2026020338");
      const [shots] = tor.periodTallies!;
      expect(shots.periods.map((p) => [p.label, p.away, p.home])).toEqual([
        ["1st", 8, 6],
        ["2nd", 14, 9],
        ["3rd", 12, 10],
      ]);
      expect([shots.away, shots.home]).toEqual([34, 25]);
    });

    it("counts a real overtime and leaves out the shootout, matching the box score", async () => {
      const [shots] = (await fixtureAdapter().adapter.getPlays("2026020447")).periodTallies!;
      expect(shots.periods.map((p) => [p.label, p.away, p.home])).toEqual([
        ["1st", 9, 10],
        ["2nd", 11, 17],
        ["3rd", 7, 7],
        ["OT", 5, 5],
      ]);
      expect([shots.away, shots.home]).toEqual([32, 39]);
    });

    it("lists every regulation period from the start, a dash until it is played", async () => {
      // A live game early in the 2nd: plays up to its first shot.
      const { adapter } = fixtureAdapter((url, body) => {
        if (!url.endsWith("/play-by-play")) return;
        type P = { typeDescKey: string; sortOrder: number; periodDescriptor: { number: number } };
        const plays = (body.plays as P[]).sort((a, b) => a.sortOrder - b.sortOrder);
        const cut = plays.findIndex((p) => p.periodDescriptor.number === 2 && p.typeDescKey === "shot-on-goal");
        body.plays = plays.slice(0, cut + 1);
      });
      const [shots] = (await adapter.getPlays("2026020333")).periodTallies!;
      expect(shots.periods.map((p) => p.label)).toEqual(["1st", "2nd", "3rd"]);
      expect(shots.periods[0]).toEqual({ label: "1st", away: 7, home: 6 });
      expect(shots.periods[1].away! + shots.periods[1].home!).toBe(1);
      expect(shots.periods[2]).toEqual({ label: "3rd", away: null, home: null });
      expect(shots.away + shots.home).toBe(14);
    });

    it("adds an overtime column only once there is overtime, and leaves out a shootout's attempts", async () => {
      const { adapter } = fixtureAdapter((url, body) => {
        if (!url.endsWith("/play-by-play")) return;
        const shot = body.plays.find((p: { typeDescKey: string }) => p.typeDescKey === "shot-on-goal");
        const at = (n: number, periodType: string, sortOrder: number) => ({
          ...structuredClone(shot),
          eventId: 9000 + sortOrder,
          sortOrder: 100000 + sortOrder,
          periodDescriptor: { number: n, periodType, maxRegulationPeriods: 3 },
          details: { ...shot.details, eventOwnerTeamId: body.homeTeam.id },
        });
        body.plays.push(at(4, "OT", 1), at(4, "OT", 2), at(5, "SO", 3));
      });
      const [shots] = (await adapter.getPlays("2026020333")).periodTallies!;
      expect(shots.periods.map((p) => p.label)).toEqual(["1st", "2nd", "3rd", "OT"]);
      expect(shots.periods[3]).toEqual({ label: "OT", away: 0, home: 2 });
      expect([shots.away, shots.home]).toEqual([22, 31]);
    });

    it("names a play type it does not know after the type", async () => {
      const { adapter } = fixtureAdapter((url, body) => {
        if (url.endsWith("/play-by-play")) body.plays[5].typeDescKey = "challenge-review";
      });
      const { plays } = await adapter.getPlays("2026020338");
      expect(plays.find((p) => p.text === "Challenge review")).toMatchObject({ kind: "other" });
    });
  });
});
