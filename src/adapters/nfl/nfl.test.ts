import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { runLeagueAdapterContract } from "../../contract/league-adapter.contract";
import type { AdapterWarning, Game } from "../../domain";
import { NflAdapter, EspnApiError, EspnResponseError } from ".";
import { LEADER_CATEGORIES, LEADER_GROUPS } from "./constants";
import { periodLabel, positionName, scorerFromText, split } from "./mappers";

// Recorded from ESPN on 2026-11-26 (about 8:50 am ET; Thanksgiving's scoreboard at 1:18 pm ET), trimmed of fields the
// adapter does not read; see CLAUDE.md.
const FIXTURES: [RegExp, string][] = [
  [/\/scoreboard\?dates=20261125$/, "scoreboard-2026-11-25.json"], // GB at LAR, final (LAR won 26-13)
  // Thanksgiving: CHI at DET live (DET 3-0, 8:31 left in Q1), PHI at DAL and KC at BUF scheduled.
  [/\/scoreboard\?dates=20261126$/, "scoreboard-2026-11-26.json"],
  // Sunday 2026-11-29 at 9:13 pm ET: nine finals (BAL at HOU in overtime) and LV at CLE live.
  [/\/scoreboard\?dates=20261129$/, "scoreboard-2026-11-29.json"],
  [/\/summary\?event=401873085$/, "summary-401873085-final.json"], // BAL 23 at HOU 26, final in overtime
  // Game summaries, recorded at 1:53 pm ET: CHI at DET in the 2nd quarter (DET 10-3, 10:52 left).
  [/\/summary\?event=401873079$/, "summary-401873079-final.json"], // GB 13 at LAR 26
  [/\/summary\?event=401873081$/, "summary-401873081-live.json"], // CHI at DET, live
  [/\/summary\?event=401873082$/, "summary-401873082-pre.json"], // KC at BUF, scheduled
  // After week 12's Wednesday game; NYG 6-3-1 and WSH 4-5-1 tied.
  [/\/standings\?level=3$/, "standings-now.json"],
  // One game's scoreboard entry (the game page's down and distance while live), recorded once LV at CLE was over.
  [/\/scoreboard\/401873086$/, "scoreboard-event-401873086-final.json"],
  // The Rams after 11 games (7-4), recorded 2026-11-27 just after midnight ET.
  [/\/teams\/LAR\/athletes\/statistics$/, "team-LAR-athletes-statistics.json"],
  [/\/teams\/LAR\/schedule$/, "team-LAR-schedule.json"],
  // Players, the same night: Matthew Stafford (QB, 18 seasons, playoffs), Quentin Lake (S), Brandon McManus (K, undrafted).
  ...["12483", "4249128", "16339"].flatMap((id): [RegExp, string][] => [
    [new RegExp(`/athletes/${id}\\?region=us&lang=en$`), `athlete-${id}.json`],
    [new RegExp(`/athletes/${id}/stats\\?region=us&lang=en$`), `athlete-${id}-stats.json`],
    [new RegExp(`/athletes/${id}/gamelog\\?region=us&lang=en$`), `athlete-${id}-gamelog.json`],
  ]),
  [/\/athletes\/12483\/stats\?region=us&lang=en&seasontype=3$/, "athlete-12483-stats-playoffs.json"],
  // Lake and McManus have played in the playoffs too; their playoff stats are not recorded, so the request fails.
  ...LEADER_CATEGORIES.map(({ category }): [RegExp, string] => [
    new RegExp(`/byathlete\\?.*sort=${category.replace(".", "\\.")}:desc`),
    `leaders-${category}.json`,
  ]),
];

function loadFixture(file: string): any {
  return JSON.parse(readFileSync(new URL(`./__fixtures__/${file}`, import.meta.url), "utf8"));
}

function fixtureFor(url: string): any {
  // CHI at DET's own entry was not recorded live: its entry in Thanksgiving's scoreboard (same shape) stands in.
  if (/\/scoreboard\/401873081$/.test(url)) {
    return loadFixture("scoreboard-2026-11-26.json").events.find((e: any) => e.id === "401873081");
  }
  const hit = FIXTURES.find(([pattern]) => pattern.test(url));
  if (!hit) throw new Error(`No fixture for ${url}`);
  const body = loadFixture(hit[1]);
  const limit = Number(new URL(url).searchParams.get("limit"));
  if (/\/byathlete\?/.test(url) && limit > 0) body.athletes = body.athletes.slice(0, limit);
  return body;
}

/** An adapter served from fixtures. `edit` lets a test change a response to simulate API drift. */
function fixtureAdapter(edit?: (url: string, body: any) => void) {
  const warnings: AdapterWarning[] = [];
  const urls: string[] = [];
  const adapter = new NflAdapter({
    fetch: async (input) => {
      const url = String(input);
      urls.push(url);
      const body = fixtureFor(url);
      edit?.(url, body);
      return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
    },
    onWarning: (w) => warnings.push(w),
    now: () => new Date("2026-11-26T13:50:00Z"),
  });
  return { adapter, warnings, urls };
}

runLeagueAdapterContract({
  name: "NFL",
  league: "nfl",
  makeAdapter: () => fixtureAdapter().adapter,
  makeFailingAdapter: () =>
    new NflAdapter({
      fetch: async () => {
        throw new TypeError("Network request failed");
      },
    }),
  inputs: {
    scoreDates: ["2026-11-25", "2026-11-26", "2026-11-29"],
    leaderQueries: [{}, { category: "passing.passingYards", limit: 3 }, { category: "defensive.sacks" }],
    // Not built yet: play-by-play, special events and spotlight.
    gameIds: ["401873079", "401873081", "401873082", "401873085"],
    teamIds: ["LAR"],
    playerIds: ["12483", "4249128", "16339"],
    playGameIds: [],
    specialEventDates: [],
  },
});

const byMatchup = (games: Game[], away: string, home: string) => {
  const game = games.find((g) => g.away.team.id === away && g.home.team.id === home);
  if (!game) throw new Error(`no ${away} at ${home}`);
  return game;
};

/** The final GB at LAR game turned into a live one in `name` (period 3, 7:42 left), with three quarters scored. */
const liveEdit =
  (name = "STATUS_IN_PROGRESS") =>
  (url: string, body: any) => {
    if (!url.includes("dates=20261125")) return;
    const event = body.events[0];
    event.status = { ...event.status, period: 3, displayClock: "7:42", type: { name, state: "in", completed: false } };
    for (const c of event.competitions[0].competitors) {
      c.linescores = c.linescores.slice(0, 3);
      c.score = String(c.linescores.reduce((sum: number, l: any) => sum + l.value, 0));
    }
  };

describe("NFL adapter", () => {
  it("parses every recorded response with no warnings", async () => {
    const { adapter, warnings } = fixtureAdapter();
    await adapter.getScores("2026-11-25");
    await adapter.getScores("2026-11-26");
    await adapter.getStandings();
    await adapter.getLeaders();
    for (const id of ["401873079", "401873081", "401873082"]) await adapter.getGameDetail(id);
    await adapter.getTeam("LAR");
    await adapter.getPlayer("12483");
    expect(warnings).toEqual([]);
  });

  it("names the league and its words, and has game, team and player pages but none of the other optional features", () => {
    const adapter = new NflAdapter();
    expect(adapter).toMatchObject({
      league: "nfl",
      name: "National Football League",
      gameStartTerm: "Kickoff",
      liveAlerts: {
        kind: "pointScores",
        regulationPeriods: 4,
        names: { 6: "Touchdown", 3: "Field goal", 2: "Safety" },
      },
    });
    const methods = adapter as unknown as Record<string, unknown>;
    expect(methods.getGameDetail).toBeTypeOf("function");
    expect(methods.getTeam).toBeTypeOf("function");
    expect(methods.getPlayer).toBeTypeOf("function");
    for (const method of ["getPlays", "getSpecialEvents", "getSpotlight"]) {
      expect(methods[method], method).toBeUndefined();
    }
  });

  it("builds the expected endpoint URLs", async () => {
    const { adapter, urls } = fixtureAdapter();
    await adapter.getScores("2026-11-26");
    await adapter.getStandings();
    await adapter.getLeaders({ category: "defensiveInterceptions.interceptions", limit: 5 });
    await adapter.getGameDetail("401873079");
    expect(urls).toEqual([
      "https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates=20261126",
      "https://site.api.espn.com/apis/v2/sports/football/nfl/standings?level=3",
      "https://site.web.api.espn.com/apis/common/v3/sports/football/nfl/statistics/byathlete?region=us&lang=en&contentorigin=espn&isqualified=true&page=1&limit=5&sort=defensiveInterceptions.interceptions:desc",
      "https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event=401873079",
    ]);
  });

  describe("scores", () => {
    it("maps a final game: scores, each quarter, records and stadium", async () => {
      const [game] = await fixtureAdapter().adapter.getScores("2026-11-25");
      expect(game).toMatchObject({
        id: "401873079",
        league: "nfl",
        status: "final",
        endedIn: "regulation",
        startTime: "2026-11-26T01:00:00.000Z",
        away: {
          team: { id: "GB", abbrev: "GB", name: "Green Bay Packers", shortName: "Packers" },
          score: 13,
          record: "6-5",
        },
        home: { team: { id: "LAR", name: "Los Angeles Rams" }, score: 26, record: "7-4" },
        venue: { name: "SoFi Stadium", city: "Inglewood" },
      });
      expect(game.periods).toEqual([
        { label: "Q1", away: 3, home: 6 },
        { label: "Q2", away: 10, home: 7 },
        { label: "Q3", away: 0, home: 7 },
        { label: "Q4", away: 0, home: 6 },
      ]);
      expect(game.clock).toBeUndefined();
    });

    it("maps a live game from the league: the quarter, its clock and the quarters to come", async () => {
      const games = await fixtureAdapter().adapter.getScores("2026-11-26");
      expect(byMatchup(games, "CHI", "DET")).toMatchObject({
        status: "live",
        clock: { period: 1, label: "Q1", timeRemaining: "8:31" },
        away: { team: { name: "Chicago Bears" }, score: 0 },
        home: { team: { name: "Detroit Lions" }, score: 3 },
        venue: { name: "Ford Field", city: "Detroit" },
        periods: [
          { label: "Q1", away: 0, home: 3 },
          { label: "Q2", away: null, home: null },
          { label: "Q3", away: null, home: null },
          { label: "Q4", away: null, home: null },
        ],
        situation: { text: "2nd & 8 at DET 22", possessionTeamId: "CHI", redZone: false },
      });
    });

    it("says where play stands only while the clock runs, with a real down", async () => {
      const at = async (edit: (event: any) => void) => {
        const { adapter } = fixtureAdapter((url, body) => {
          if (url.includes("dates=20261126")) edit(body.events[0]);
        });
        return byMatchup(await adapter.getScores("2026-11-26"), "CHI", "DET").situation;
      };
      expect(await at(() => {})).toEqual({ text: "2nd & 8 at DET 22", possessionTeamId: "CHI", redZone: false });
      expect(
        await at((e) =>
          Object.assign(e.competitions[0].situation, {
            isRedZone: true,
            possession: "8",
            downDistanceText: "1st & Goal at CHI 4",
            down: 1,
          }),
        ),
      ).toEqual({ text: "1st & Goal at CHI 4", possessionTeamId: "DET", redZone: true });
      expect(await at((e) => delete e.competitions[0].situation)).toBeUndefined();
      // A possession the game's teams do not match leaves the team out, not the situation.
      expect(await at((e) => (e.competitions[0].situation.possession = "99"))).toEqual({
        text: "2nd & 8 at DET 22",
        redZone: false,
      });
      const scheduled = await fixtureAdapter().adapter.getScores("2026-11-26");
      expect(byMatchup(scheduled, "KC", "BUF").situation).toBeUndefined();
    });

    it("follows the situation through the states recorded during LV at CLE", async () => {
      // The game's event from Sunday's scoreboard at three moments of the 2nd quarter (2026-11-29, 9:21 to 9:50 pm ET).
      const at = async (state: "redzone" | "nodown" | "halftime") => {
        const { adapter, warnings } = fixtureAdapter((url, body) => {
          if (!url.includes("dates=20261129")) return;
          const i = body.events.findIndex((e: any) => e.id === "401873086");
          body.events[i] = loadFixture(`event-401873086-${state}.json`);
        });
        const game = byMatchup(await adapter.getScores("2026-11-29"), "LV", "CLE");
        expect(warnings).toEqual([]);
        return game;
      };
      expect(await at("redzone")).toMatchObject({
        status: "live",
        clock: { period: 2, label: "Q2", timeRemaining: "5:38" },
        situation: { text: "3rd & 4 at LV 18", possessionTeamId: "CLE", redZone: true },
      });
      // Between a field goal and the kickoff: down -1, no text or possession, and a red zone left over from the drive.
      const kickoff = await at("nodown");
      expect(kickoff.clock).toMatchObject({ label: "Q2", timeRemaining: "4:50" });
      expect(kickoff.situation).toBeUndefined();
      // At halftime ESPN still sends a situation (1st down, no text); the card shows Halftime instead.
      const halftime = await at("halftime");
      expect(halftime.status).toBe("live");
      expect(halftime.clock).toMatchObject({ period: 2, label: "Halftime" });
      expect(halftime.situation).toBeUndefined();
    });

    it("gives scheduled games no score, clock or quarters", async () => {
      const games = (await fixtureAdapter().adapter.getScores("2026-11-26")).filter((g) => g.status === "scheduled");
      expect(games.map((g) => `${g.away.team.id}@${g.home.team.id}`)).toEqual(["PHI@DAL", "KC@BUF"]);
      for (const game of games) {
        expect(game.status).toBe("scheduled");
        expect([game.home.score, game.away.score]).toEqual([null, null]);
        expect(game.clock).toBeUndefined();
        expect(game.periods).toBeUndefined();
      }
      expect(byMatchup(games, "KC", "BUF").venue?.name).toBe("Highmark Stadium");
    });

    it("maps a live game: the quarter, its clock, and every quarter with those not played yet empty", async () => {
      const [game] = await fixtureAdapter(liveEdit()).adapter.getScores("2026-11-25");
      expect(game).toMatchObject({
        status: "live",
        clock: { period: 3, label: "Q3", timeRemaining: "7:42" },
        away: { score: 13 },
        home: { score: 20 },
      });
      expect(game.periods?.map((p) => [p.label, p.away, p.home])).toEqual([
        ["Q1", 3, 6],
        ["Q2", 10, 7],
        ["Q3", 0, 7],
        ["Q4", null, null],
      ]);
    });

    it("labels halftime, the end of a quarter, overtime and postponed games", async () => {
      const clockOf = async (name: string) => (await fixtureAdapter(liveEdit(name)).adapter.getScores("2026-11-25"))[0];
      expect((await clockOf("STATUS_HALFTIME")).clock).toEqual({ period: 3, label: "Halftime" });
      expect((await clockOf("STATUS_END_PERIOD")).clock).toEqual({ period: 3, label: "End Q3" });
      const overtime = fixtureAdapter((url, body) => (body.events[0].status.period = 5));
      expect((await overtime.adapter.getScores("2026-11-25"))[0].endedIn).toBe("overtime");
      const postponed = fixtureAdapter((url, body) => {
        if (!url.includes("dates=20261126")) return;
        body.events[1].status.type = { name: "STATUS_POSTPONED", state: "pre", completed: false };
      });
      const game = (await postponed.adapter.getScores("2026-11-26"))[1];
      expect(game.status).toBe("postponed");
    });

    it("leaves out quarters that do not add up to the score", async () => {
      const { adapter } = fixtureAdapter((url, body) => body.events[0].competitions[0].competitors[0].linescores.pop());
      expect((await adapter.getScores("2026-11-25"))[0].periods).toBeUndefined();
    });

    it("maps a final in overtime, from the league", async () => {
      const games = await fixtureAdapter().adapter.getScores("2026-11-29");
      expect(games).toHaveLength(10);
      expect(byMatchup(games, "BAL", "HOU")).toMatchObject({
        status: "final",
        endedIn: "overtime",
        away: { score: 23 },
        home: { score: 26 },
        periods: [
          { label: "Q1", away: 7, home: 3 },
          { label: "Q2", away: 6, home: 3 },
          { label: "Q3", away: 7, home: 7 },
          { label: "Q4", away: 3, home: 10 },
          { label: "OT", away: 0, home: 3 },
        ],
      });
      expect(byMatchup(games, "SEA", "SF")).toMatchObject({ status: "final", endedIn: "regulation" });
    });

    it("names quarters and overtimes", () => {
      expect([1, 4, 5, 6].map(periodLabel)).toEqual(["Q1", "Q4", "OT", "2OT"]);
    });

    it("fails on a missing core field, and drops a bad minor one with a warning", async () => {
      const broken = fixtureAdapter((url, body) => delete body.events[0].competitions[0].competitors[0].score);
      await expect(broken.adapter.getScores("2026-11-25")).rejects.toBeInstanceOf(EspnResponseError);
      const minor = fixtureAdapter((url, body) => (body.events[0].competitions[0].competitors[0].team.logo = 7));
      const [game] = await minor.adapter.getScores("2026-11-25");
      expect(game.home.team.logoUrl).toBeUndefined();
      expect(minor.warnings.length).toBeGreaterThan(0);
    });
  });

  describe("standings", () => {
    it("groups teams by division, each in the league's order", async () => {
      const standings = await fixtureAdapter().adapter.getStandings();
      expect(standings.groups.map((g) => g.name)).toEqual([
        "AFC East",
        "AFC North",
        "AFC South",
        "AFC West",
        "NFC East",
        "NFC North",
        "NFC South",
        "NFC West",
      ]);
      for (const group of standings.groups) expect(group.rows).toHaveLength(4);
      // Entries come unsorted; the conference seed orders them (KC and DEN are both 8-2: DEN holds the division).
      expect(standings.groups[0].rows.map((r) => r.team.id)).toEqual(["BUF", "NE", "NYJ", "MIA"]);
      expect(standings.groups[3].rows.map((r) => r.team.id)).toEqual(["DEN", "KC", "LV", "LAC"]);
    });

    it("seeds each conference and bands the seeds: seven make the playoffs", async () => {
      const standings = await fixtureAdapter().adapter.getStandings();
      expect(standings.conferenceBands).toEqual([{ label: "Playoffs", through: 7 }, { label: "Out" }]);
      const afc = standings.groups
        .flatMap((g) => g.rows)
        .filter((r) => r.conferenceName === "American Football Conference")
        .sort((a, b) => a.conferenceRank! - b.conferenceRank!);
      expect(afc.map((r) => r.conferenceRank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
      expect(afc.slice(0, 4).map((r) => r.team.id)).toEqual(["BUF", "DEN", "JAX", "CIN"]);
      expect(standings.wildCardSpots).toBeUndefined();
    });

    it("has points for and against, with the words for them", async () => {
      const standings = await fixtureAdapter().adapter.getStandings();
      expect(standings.scoreTerms).toEqual({ for: "PF", against: "PA", difference: "Point diff" });
      const buf = standings.groups[0].rows[0];
      expect(buf).toMatchObject({ team: { id: "BUF" }, goalsFor: 313, goalsAgainst: 208, goalDifferential: 105 });
      for (const row of standings.groups.flatMap((g) => g.rows)) {
        expect(row.goalDifferential).toBe(row.goalsFor! - row.goalsAgainst!);
      }
    });

    it("has each team's full name and nickname, and does without the nickname", async () => {
      const rows = (await fixtureAdapter().adapter.getStandings()).groups.flatMap((g) => g.rows);
      expect(rows.find((r) => r.team.id === "LV")!.team).toMatchObject({
        name: "Las Vegas Raiders",
        shortName: "Raiders",
      });
      const { adapter, warnings } = fixtureAdapter((_url, body) => {
        for (const c of body.children)
          for (const d of c.children) for (const e of d.standings.entries) delete e.team.shortDisplayName;
      });
      const full = (await adapter.getStandings()).groups.flatMap((g) => g.rows);
      const lv = full.find((r) => r.team.id === "LV")!.team;
      expect(lv.name).toBe("Las Vegas Raiders");
      expect(lv.shortName).toBeUndefined();
      expect(warnings).toEqual([]);
    });

    it("counts ties, in the record and the home and road splits", async () => {
      const rows = (await fixtureAdapter().adapter.getStandings()).groups.flatMap((g) => g.rows);
      const nyg = rows.find((r) => r.team.id === "NYG")!;
      expect(nyg).toMatchObject({
        team: {
          name: "New York Giants",
          shortName: "Giants",
          logoUrl: "https://a.espncdn.com/i/teamlogos/nfl/500/nyg.png",
        },
        wins: 6,
        losses: 3,
        ties: 1,
        gamesPlayed: 10,
        winPercent: 0.65,
        streak: "W1",
        home: { wins: 4, losses: 2, ties: 0 },
        road: { wins: 2, losses: 1, ties: 1 },
        divisionName: "NFC East",
        conferenceName: "National Football Conference",
      });
      expect(rows.find((r) => r.team.id === "BUF")).toMatchObject({ wins: 9, losses: 1, ties: 0, gamesPlayed: 10 });
      for (const key of ["otLosses", "points", "gamesBehind", "last10", "wildCardRank"]) {
        expect(nyg, key).not.toHaveProperty(key);
      }
    });

    it("ranks the whole league by win percentage", async () => {
      const rows = (await fixtureAdapter().adapter.getStandings()).groups.flatMap((g) => g.rows);
      const ordered = [...rows].sort((a, b) => a.leagueRank! - b.leagueRank!);
      expect(ordered.map((r) => r.leagueRank)).toEqual(rows.map((_, i) => i + 1));
      const pct = ordered.map((r) => r.winPercent!);
      expect(pct).toEqual([...pct].sort((a, b) => b - a));
    });

    it("reads W-L and W-L-T splits", () => {
      expect(split("4-2")).toEqual({ wins: 4, losses: 2, ties: 0 });
      expect(split("2-1-1")).toEqual({ wins: 2, losses: 1, ties: 1 });
      expect(split("-")).toBeUndefined();
    });
  });

  describe("leaders", () => {
    it("returns one board per category, in order, with 20 players each by default", async () => {
      const boards = await fixtureAdapter().adapter.getLeaders();
      expect(boards.map((b) => b.label)).toEqual(LEADER_CATEGORIES.map((c) => c.label));
      for (const board of boards) expect(board.entries).toHaveLength(20);
    });

    it("splits the boards into offence and defence", () => {
      expect(LEADER_GROUPS.map((g) => g.label)).toEqual(["Offence", "Defence"]);
      expect(LEADER_GROUPS.flatMap((g) => g.categories)).toEqual(LEADER_CATEGORIES.map((c) => c.category));
    });

    it("maps the player, team and value shown", async () => {
      const [yards] = await fixtureAdapter().adapter.getLeaders({ category: "passing.passingYards", limit: 3 });
      expect(yards).toMatchObject({ label: "Passing yards", decimals: 0 });
      expect(yards.entries[0]).toEqual({
        rank: 1,
        player: {
          id: "3915511",
          league: "nfl",
          name: "Joe Burrow",
          teamId: "CIN",
          position: "QB",
          headshotUrl: "https://a.espncdn.com/i/headshots/nfl/players/full/3915511.png",
        },
        team: {
          id: "CIN",
          league: "nfl",
          name: "CIN",
          abbrev: "CIN",
          logoUrl: "https://a.espncdn.com/i/teamlogos/nfl/500/cin.png",
        },
        value: 3095,
      });
      expect(yards.entries.map((e) => e.value)).toEqual([3095, 3049, 3036]);
    });

    it("rounds rates and half sacks to one decimal", async () => {
      const [rating] = await fixtureAdapter().adapter.getLeaders({ category: "passing.QBRating", limit: 2 });
      expect(rating.entries.map((e) => e.value)).toEqual([125.9, 125.6]);
      const [sacks] = await fixtureAdapter().adapter.getLeaders({ category: "defensive.sacks", limit: 3 });
      expect(sacks).toMatchObject({ decimals: 1 });
      expect(sacks.entries.map((e) => e.value)).toEqual([11.5, 10, 9.5]);
    });

    it("finds a group whose name differs in case from the sort key, and shares ranks on ties", async () => {
      const [ints] = await fixtureAdapter().adapter.getLeaders({ category: "defensiveInterceptions.interceptions" });
      expect(ints.entries.slice(0, 5).map((e) => [e.player.name, e.value, e.rank])).toEqual([
        ["Xavier McKinney", 6, 1],
        ["Amani Hooker", 5, 2],
        ["Alex Anzalone", 4, 3],
        ["Byron Murphy Jr.", 4, 3],
        ["Zyon McCollum", 4, 3],
      ]);
    });

    it("keeps players with null stats in other groups, and leaves out one with no value on the board", async () => {
      // The live response lists every group for every player, with nulls for stats they have none of.
      const { adapter, warnings } = fixtureAdapter((url, body) => {
        if (!url.includes("sort=passing.passingYards")) return;
        body.categories.push({ name: "kicking", names: ["fieldGoalsMade"] });
        for (const a of body.athletes) a.categories.push({ name: "kicking", values: [null] });
        const passing = body.athletes[0].categories.find((c: { name: string }) => c.name === "passing");
        passing.values = passing.values.map(() => null);
      });
      const [yards] = await adapter.getLeaders({ category: "passing.passingYards", limit: 3 });
      expect(yards.entries.map((e) => e.value).slice(0, 2)).toEqual([3049, 3036]);
      expect(yards.entries.map((e) => e.player.name)).not.toContain("Joe Burrow");
      expect(warnings).toEqual([]);
    });

    it("rejects an unknown category", async () => {
      await expect(fixtureAdapter().adapter.getLeaders({ category: "kicking.punts" })).rejects.toThrow(/Unknown NFL/);
    });
  });

  describe("game page", () => {
    it("maps a final game's score card: scores, quarters, stadium and attendance", async () => {
      const detail = await fixtureAdapter().adapter.getGameDetail("401873079");
      expect(detail.game).toMatchObject({
        id: "401873079",
        status: "final",
        endedIn: "regulation",
        away: { team: { id: "GB", name: "Green Bay Packers" }, score: 13 },
        home: { team: { id: "LAR", logoUrl: "https://a.espncdn.com/i/teamlogos/nfl/500/lar.png" }, score: 26 },
        venue: { name: "SoFi Stadium", city: "Inglewood" },
      });
      // The record is the one before the game, so a finished game has none.
      expect(detail.game.away.record).toBeUndefined();
      expect(detail.game.periods?.map((p) => [p.label, p.away, p.home])).toEqual([
        ["Q1", 3, 6],
        ["Q2", 10, 7],
        ["Q3", 0, 7],
        ["Q4", 0, 6],
      ]);
      expect(detail.attendance).toBe(75211);
    });

    it("has a box score table per stat group, with ESPN's columns", async () => {
      const { boxscore } = await fixtureAdapter().adapter.getGameDetail("401873079");
      expect(boxscore.away.map((t) => t.title)).toEqual([
        "Passing",
        "Rushing",
        "Receiving",
        "Defence",
        "Interceptions",
        "Fumbles",
        "Kicking",
        "Punting",
        "Kick returns",
        "Punt returns",
      ]);
      const [passing] = boxscore.away;
      expect(passing.columns.map((c) => c.label)).toEqual(["C/ATT", "YDS", "AVG", "TD", "INT", "SACKS", "QBR", "RTG"]);
      expect(passing.rows).toHaveLength(1);
      expect(passing.rows[0].player).toMatchObject({ name: "Jordan Love", teamId: "GB", league: "nfl" });
      expect(passing.rows[0].values).toMatchObject({ "completions/passingAttempts": "17/29", passingYards: "198" });
      expect(boxscore.home[0].rows[0].player.name).toBe("Matthew Stafford");
    });

    it("compares the teams, with bars only for plain numbers", async () => {
      const { teamStats } = await fixtureAdapter().adapter.getGameDetail("401873079");
      expect(teamStats?.map((s) => s.label)).toEqual([
        "Total yards",
        "Passing yards",
        "Rushing yards",
        "1st downs",
        "3rd down",
        "4th down",
        "Red zone",
        "Turnovers",
        "Sacks allowed",
        "Penalties",
        "Time of possession",
      ]);
      const line = (label: string) => teamStats!.find((s) => s.label === label);
      expect(line("Total yards")).toEqual({
        label: "Total yards",
        away: "244",
        home: "373",
        awayValue: 244,
        homeValue: 373,
      });
      expect(line("3rd down")).toEqual({ label: "3rd down", away: "2-8", home: "8-15" });
      expect(line("Time of possession")).toEqual({ label: "Time of possession", away: "19:20", home: "40:40" });
    });

    it("picks each team's top performer by yards: passing, rushing or receiving", async () => {
      const { performers } = await fixtureAdapter().adapter.getGameDetail("401873079");
      expect(performers).toEqual([
        {
          teamId: "GB",
          line: "17/29, 198 YDS, 1 TD, 2 INT",
          player: expect.objectContaining({ id: "4036378", name: "Jordan Love", position: "QB", teamId: "GB" }),
        },
        // Blake Corum's 184 rushing yards beat Matthew Stafford's 140 passing.
        {
          teamId: "LAR",
          line: "32 CAR, 184 YDS, 1 TD",
          player: expect.objectContaining({ name: "Blake Corum", position: "RB", headshotUrl: expect.any(String) }),
        },
      ]);
    });

    it("lists every score in order, as plays with the score after them", async () => {
      const { scoringPlays } = await fixtureAdapter().adapter.getGameDetail("401873079");
      expect(scoringPlays).toHaveLength(9);
      expect(scoringPlays![0]).toEqual({
        id: expect.any(String),
        period: 1,
        periodLabel: "Q1",
        time: "9:55",
        kind: "score",
        teamId: "LAR",
        text: "Brandon McManus 43 Yd Field Goal",
        tag: "Field goal",
        // ESPN names no player on a score: the text's first name is matched to the team's box score.
        player: {
          id: "16339",
          league: "nfl",
          name: "Brandon McManus",
          teamId: "LAR",
          headshotUrl: "https://a.espncdn.com/i/headshots/nfl/players/full/16339.png",
        },
        awayScore: 0,
        homeScore: 3,
      });
      expect(scoringPlays![3]).toMatchObject({
        periodLabel: "Q2",
        text: "Kyren Williams 7 Yd Rush (Brandon McManus Kick)",
        tag: "Touchdown",
        player: { id: "4430737", name: "Kyren Williams" },
      });
      // A passing touchdown is the receiver's, not the passer's (named after "from").
      expect(scoringPlays![4]).toMatchObject({
        text: "Christian Watson 6 Yd pass from Jordan Love (Trey Smack Kick)",
        player: { id: "4248528", name: "Christian Watson", teamId: "GB" },
      });
      expect(scoringPlays!.every((p) => p.player)).toBe(true);
      // ESPN's text can end in a space; it is trimmed.
      expect(scoringPlays![8]).toMatchObject({
        text: "Brandon McManus 30 Yd Field Goal",
        awayScore: 13,
        homeScore: 26,
      });
    });

    it("names a score's player only from the scoring team, the longest name first, and none it cannot match", () => {
      const p = (id: string, name: string) => ({ id, league: "nfl", name, teamId: "BUF" });
      const roster = [p("1", "Josh Allen"), p("2", "Josh Allen Jr."), p("3", "Ty Johnson")];
      expect(scorerFromText("Josh Allen Jr. 12 Yd Interception Return", roster)?.id).toBe("2");
      expect(scorerFromText("Josh Allen 3 Yd Rush (Tyler Bass Kick)", roster)?.id).toBe("1");
      // "Ty Johnson" must not match "Tyler Johnson".
      expect(scorerFromText("Tyler Johnson 40 Yd pass from Josh Allen", roster)).toBeUndefined();
      expect(scorerFromText("Team Safety", roster)).toBeUndefined();
      expect(scorerFromText("Josh Allen 3 Yd Rush", [])).toBeUndefined();
    });

    it("counts overtime on a final's game page, and labels its scores OT", async () => {
      const detail = await fixtureAdapter().adapter.getGameDetail("401873085");
      expect(detail.game).toMatchObject({
        status: "final",
        endedIn: "overtime",
        away: { score: 23 },
        home: { score: 26 },
      });
      expect(detail.game.periods?.map((p) => p.label)).toEqual(["Q1", "Q2", "Q3", "Q4", "OT"]);
      expect(detail.scoringPlays?.at(-1)).toMatchObject({
        period: 5,
        periodLabel: "OT",
        time: "4:30",
        teamId: "HOU",
        tag: "Field goal",
        text: "Ka'imi Fairbairn 57 Yd Field Goal",
        awayScore: 23,
        homeScore: 26,
      });
    });

    it("maps a live game: the clock, the quarters to come, and what has happened so far", async () => {
      const detail = await fixtureAdapter().adapter.getGameDetail("401873081");
      expect(detail.game).toMatchObject({
        status: "live",
        clock: { period: 2, label: "Q2", timeRemaining: "10:52" },
        away: { team: { id: "CHI" }, score: 3 },
        home: { team: { id: "DET" }, score: 10 },
      });
      expect(detail.game.periods?.map((p) => [p.label, p.away, p.home])).toEqual([
        ["Q1", 0, 3],
        ["Q2", 3, 7],
        ["Q3", null, null],
        ["Q4", null, null],
      ]);
      expect(detail.scoringPlays?.map((p) => [p.time, p.teamId, p.tag])).toEqual([
        ["11:28", "DET", "Field goal"],
        ["12:51", "DET", "Touchdown"],
        ["10:52", "CHI", "Field goal"],
      ]);
      expect(detail.performers?.map((p) => p.player.name)).toEqual(["Caleb Williams", "Jared Goff"]);
      expect(detail.boxscore.home.length).toBeGreaterThan(0);
      expect(detail.attendance).toBeUndefined();
    });

    it("adds the down and distance to a live game from its scoreboard entry, as a best-effort extra", async () => {
      const { adapter, urls, warnings } = fixtureAdapter();
      const detail = await adapter.getGameDetail("401873081");
      expect(detail.game.situation).toEqual({ text: "2nd & 8 at DET 22", possessionTeamId: "CHI", redZone: false });
      expect(urls).toContain("https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard/401873081");
      expect(warnings).toEqual([]);
      // A final or scheduled game asks for nothing more.
      const quiet = fixtureAdapter();
      await quiet.adapter.getGameDetail("401873079");
      await quiet.adapter.getGameDetail("401873082");
      expect(quiet.urls.some((u) => u.includes("/scoreboard/"))).toBe(false);
      // The entry failing leaves the page as it was, with a warning.
      const failing = fixtureAdapter((url) => {
        if (url.includes("/scoreboard/")) throw new Error("offline");
      });
      const without = await failing.adapter.getGameDetail("401873081");
      expect(without.game.situation).toBeUndefined();
      expect(without.game.clock?.label).toBe("Q2");
      expect(failing.warnings.map((w) => w.message)).toEqual([
        "down and distance left out: NFL API request failed: offline",
      ]);
    });

    it("asks for no down and distance at halftime", async () => {
      const { adapter, urls } = fixtureAdapter((url, body) => {
        if (url.includes("/summary?event=401873081")) body.header.competitions[0].status.type.name = "STATUS_HALFTIME";
      });
      const detail = await adapter.getGameDetail("401873081");
      expect(detail.game).toMatchObject({ status: "live", clock: { label: "Halftime" } });
      expect(urls.some((u) => u.includes("/scoreboard/"))).toBe(false);
    });

    it("reads a single game's scoreboard entry: its own shape, recorded", async () => {
      const { adapter, warnings } = fixtureAdapter((url, body) => {
        // LV at CLE's summary is not recorded: the live CHI at DET one stands in, under this game's id.
        if (url.endsWith("/scoreboard/401873081"))
          Object.assign(body, loadFixture("scoreboard-event-401873086-final.json"));
      });
      const detail = await adapter.getGameDetail("401873081");
      // The entry says final, so it has no situation to add; it parsed with no warnings.
      expect(detail.game.situation).toBeUndefined();
      expect(warnings).toEqual([]);
    });

    it("gives a scheduled game the records, and none of the season's stats or leaders", async () => {
      const detail = await fixtureAdapter().adapter.getGameDetail("401873082");
      expect(detail.game).toMatchObject({
        status: "scheduled",
        away: { team: { id: "KC" }, score: null, record: "8-2" },
        home: { team: { id: "BUF" }, score: null, record: "9-1" },
        venue: { name: "Highmark Stadium" },
      });
      expect(detail.boxscore).toEqual({ away: [], home: [] });
      for (const key of ["teamStats", "performers", "scoringPlays", "periods", "attendance"]) {
        expect(detail, key).not.toHaveProperty(key);
      }
    });

    it("still shows the game when the box score, leaders or scoring plays are malformed", async () => {
      const { adapter, warnings } = fixtureAdapter((url, body) => {
        if (!url.includes("summary")) return;
        body.boxscore = "nope";
        body.leaders[0].leaders = 7;
        body.scoringPlays[0].awayScore = "three";
      });
      const detail = await adapter.getGameDetail("401873079");
      expect(detail.game.home.score).toBe(26);
      expect(detail.boxscore).toEqual({ away: [], home: [] });
      expect(detail.teamStats).toBeUndefined();
      expect(detail.performers?.map((p) => p.teamId)).toEqual(["GB"]);
      expect(detail.scoringPlays).toHaveLength(8);
      expect(warnings.length).toBeGreaterThanOrEqual(3);
    });

    it("fails without the header's teams", async () => {
      const { adapter } = fixtureAdapter((url, body) => body.header.competitions[0].competitors.pop());
      await expect(adapter.getGameDetail("401873079")).rejects.toBeInstanceOf(EspnResponseError);
    });
  });

  describe("team page", () => {
    it("has a season table per category, with the players in ESPN's order", async () => {
      const team = await fixtureAdapter().adapter.getTeam("LAR");
      expect(team.teamId).toBe("LAR");
      expect(team.stats.map((t) => [t.title, t.rows.length])).toEqual([
        ["Passing", 2],
        ["Rushing", 8],
        ["Receiving", 14],
        ["Defence", 45],
        ["Kicking", 4],
        ["Punting", 1],
      ]);
      const [passing] = team.stats;
      expect(passing.columns.map((c) => c.label)).toEqual(["GP", "CMP", "ATT", "CMP%", "YDS", "TD", "INT", "RTG"]);
      expect(passing.rows[0]).toEqual({
        player: {
          id: "12483",
          league: "nfl",
          name: "Matthew Stafford",
          teamId: "LAR",
          position: "QB",
          headshotUrl: "https://a.espncdn.com/i/headshots/nfl/players/full/12483.png",
        },
        values: expect.objectContaining({
          gamesPlayed: "11",
          completions: "264",
          passingAttempts: "395",
          passingYards: "2,763",
          QBRating: "91.4",
        }),
      });
    });

    it("takes the defence's interceptions from their own group", async () => {
      const team = await fixtureAdapter().adapter.getTeam("LAR");
      const defence = team.stats.find((t) => t.title === "Defence")!;
      const lake = defence.rows.find((r) => r.player.name === "Quentin Lake")!;
      expect(lake.values).toMatchObject({ gamesPlayed: "11", totalTackles: "69", interceptions: "3" });
    });

    it("lists the last five games newest first, the next five soonest first, and the home stadium", async () => {
      const team = await fixtureAdapter().adapter.getTeam("LAR");
      expect(team.recent?.map((g) => `${g.away.team.id}@${g.home.team.id} ${g.away.score}-${g.home.score}`)).toEqual([
        "GB@LAR 13-26",
        "LAR@ARI 34-6",
        "LAR@WSH 20-13",
        "LAC@LAR 9-24",
        "LAR@LV 35-21",
      ]);
      expect(team.upcoming?.map((g) => g.id)).toEqual([
        "401873096",
        "401873120",
        "401873136",
        "401873143",
        "401873159",
      ]);
      expect(team.upcoming?.[0]).toMatchObject({
        status: "scheduled",
        home: { score: null },
        away: { team: { id: "KC" } },
      });
      // Most home games, not the first: week 1 was played at the Melbourne Cricket Ground.
      expect(team.arena).toBe("SoFi Stadium");
    });

    it("still shows the season stats when the schedule fails", async () => {
      const { adapter, warnings } = fixtureAdapter((url, body) => {
        if (url.includes("/schedule")) throw new Error("offline");
      });
      const team = await adapter.getTeam("LAR");
      expect(team.stats.length).toBe(6);
      expect(team.recent).toBeUndefined();
      expect(team.upcoming).toBeUndefined();
      expect(warnings.length).toBeGreaterThan(0);
    });
  });

  describe("player page", () => {
    it("maps the bio: number, position in words, team, birth, size and draft", async () => {
      const detail = await fixtureAdapter().adapter.getPlayer("12483");
      expect(detail).toMatchObject({
        player: {
          id: "12483",
          league: "nfl",
          name: "Matthew Stafford",
          teamId: "LAR",
          position: "QB",
          headshotUrl: "https://a.espncdn.com/i/headshots/nfl/players/full/12483.png",
        },
        positionName: "Quarterback",
        sweaterNumber: 9,
        team: { id: "LAR", name: "Los Angeles Rams" },
        active: true,
        goalie: false,
        bio: {
          birthDate: "1988-02-07",
          birthPlace: "Dallas, TX",
          heightIn: 75,
          heightCm: 191,
          weightLb: 214,
          weightKg: 97,
          draft: { year: 2009, round: 1, overallPick: 1, teamId: "DET" },
        },
      });
    });

    it("has this season's headline stats for the position", async () => {
      const detail = await fixtureAdapter().adapter.getPlayer("12483");
      expect(detail.seasonLabel).toBe("2026");
      expect(detail.season).toEqual([
        { value: "2,763", label: "YDS" },
        { value: "19", label: "TD" },
        { value: "11", label: "INT" },
        { value: "61.5", label: "QBR" },
      ]);
    });

    it("follows the main stat category: every season, newest first, with the playoffs, and the career", async () => {
      const detail = await fixtureAdapter().adapter.getPlayer("12483");
      expect(detail.seasons.columns.map((c) => c.label)).toEqual([
        "GP",
        "CMP",
        "ATT",
        "CMP%",
        "YDS",
        "TD",
        "INT",
        "RTG",
      ]);
      const rows = detail.seasons.rows;
      expect(rows).toHaveLength(18 + 7);
      expect(rows[0]).toEqual({
        season: "2026",
        team: "Rams",
        league: "NFL",
        inLeague: true,
        playoffs: false,
        values: {
          gamesPlayed: "11",
          completions: "264",
          passingAttempts: "395",
          completionPct: "66.8",
          passingYards: "2,763",
          passingTouchdowns: "19",
          interceptions: "11",
          QBRating: "91.4",
        },
      });
      // A season with playoffs lists its regular season first.
      expect(rows.filter((r) => r.season === "2025").map((r) => r.playoffs)).toEqual([false, true]);
      expect(rows[rows.length - 1]).toMatchObject({ season: "2009", team: "Lions", playoffs: false });
      expect(detail.career.regularSeason).toEqual([
        { value: "250", label: "GP" },
        { value: "67,279", label: "YDS" },
        { value: "442", label: "TD" },
        { value: "207", label: "INT" },
      ]);
      expect(detail.career.playoffs).toEqual([
        { value: "13", label: "GP" },
        { value: "3,932", label: "YDS" },
        { value: "25", label: "TD" },
        { value: "7", label: "INT" },
      ]);
    });

    it("lists the last five games, newest first, with the category's columns the game log has", async () => {
      const { lastGames } = await fixtureAdapter().adapter.getPlayer("12483");
      // The game log has no games played.
      expect(lastGames.columns.map((c) => c.label)).toEqual(["CMP", "ATT", "CMP%", "YDS", "TD", "INT", "RTG"]);
      expect(lastGames.games).toHaveLength(5);
      expect(lastGames.games[0]).toEqual({
        gameId: "401873079",
        date: "2026-11-25",
        teamId: "LAR",
        opponentId: "GB",
        home: true,
        values: {
          completions: "16",
          passingAttempts: "23",
          completionPct: "69.6",
          passingYards: "140",
          passingTouchdowns: "0",
          interceptions: "1",
          QBRating: "67.3",
        },
      });
      expect(lastGames.games[1]).toMatchObject({ opponentId: "ARI", home: false, date: "2026-11-15" });
    });

    it("gives a safety defensive tables", async () => {
      const detail = await fixtureAdapter().adapter.getPlayer("4249128");
      expect(detail).toMatchObject({ positionName: "Safety", sweaterNumber: 37 });
      expect(detail.bio.draft).toEqual({ year: 2022, round: 6, overallPick: 211, teamId: "LAR" });
      expect(detail.seasons.columns.map((c) => c.label)).toEqual(["GP", "TOT", "SOLO", "SACK", "FF", "INT", "PD"]);
      expect(detail.seasons.rows[0].values).toMatchObject({
        totalTackles: "69",
        interceptions: "3",
        passesDefended: "13",
      });
      expect(detail.career.regularSeason.map((s) => s.label)).toEqual(["GP", "TOT", "SACK", "INT"]);
      expect(detail.lastGames.columns.map((c) => c.label)).toEqual(["TOT", "SOLO", "SACK", "FF", "INT", "PD"]);
    });

    it("gives an undrafted kicker kicking tables, and goes on without stats that fail", async () => {
      const { adapter, warnings } = fixtureAdapter();
      const detail = await adapter.getPlayer("16339");
      expect(detail).toMatchObject({ positionName: "Place kicker", sweaterNumber: 19 });
      expect(detail.bio.draft).toBeUndefined();
      expect(detail.seasons.columns.map((c) => c.label)).toEqual(["GP", "FG", "FG%", "LNG", "XPM", "XPA", "PTS"]);
      expect(detail.seasons.rows[0].values).toMatchObject({
        "fieldGoalsMade-fieldGoalAttempts": "9-9",
        fieldGoalPct: "100.0",
      });
      expect(detail.career.regularSeason).toEqual([
        { value: "154", label: "GP" },
        { value: "82.5", label: "FG%" },
        { value: "61", label: "LNG" },
        { value: "1308", label: "PTS" },
      ]);
      expect(detail.lastGames.columns.map((c) => c.label)).toEqual(["FG", "FG%", "LNG", "XP", "PTS"]);
      expect(detail.lastGames.games[0].values).toEqual({
        "fieldGoalsMade-fieldGoalAttempts": "4-4",
        fieldGoalPct: "100.0",
        longFieldGoalMade: "43",
        "extraPointsMade-extraPointAttempts": "2-2",
        totalKickingPoints: "14",
      });
      // His playoff stats are not recorded: the request fails, and the page goes on without them.
      expect(detail.career.playoffs).toEqual([]);
      expect(detail.seasons.rows.every((r) => !r.playoffs)).toBe(true);
      expect(warnings.map((w) => w.message)).toEqual([expect.stringMatching(/^playoff stats left out/)]);
    });

    it("keeps the bio when the season stats and game log fail", async () => {
      const { adapter, warnings } = fixtureAdapter((url) => {
        if (/\/(stats|gamelog)\?/.test(url)) throw new Error("offline");
      });
      const detail = await adapter.getPlayer("12483");
      expect(detail.player.name).toBe("Matthew Stafford");
      expect(detail.season).toHaveLength(4);
      expect(detail.seasons).toEqual({ columns: [], rows: [] });
      expect(detail.lastGames).toEqual({ columns: [], games: [] });
      expect(warnings).toHaveLength(2);
    });

    it("still lists the last games when only the season stats fail", async () => {
      const { adapter, warnings } = fixtureAdapter((url) => {
        if (/\/stats\?/.test(url)) throw new Error("offline");
      });
      for (const [id, first] of [
        ["12483", "CMP"],
        ["4249128", "TOT"],
        ["16339", "FG"],
      ]) {
        const { lastGames } = await adapter.getPlayer(id);
        expect(lastGames.columns[0]?.label).toBe(first);
        expect(lastGames.games).toHaveLength(5);
      }
      expect(warnings.length).toBeGreaterThan(0);
    });

    it("words positions in Canadian spelling and sentence case", () => {
      expect(positionName("Center")).toBe("Centre");
      expect(positionName("Running Back")).toBe("Running back");
      expect(positionName("Defensive End")).toBe("Defensive end");
    });
  });

  it("reports a failed request as an EspnApiError", async () => {
    const adapter = new NflAdapter({ fetch: async () => new Response("nope", { status: 503 }) });
    await expect(adapter.getStandings()).rejects.toBeInstanceOf(EspnApiError);
  });
});
