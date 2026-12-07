import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { runLeagueAdapterContract } from "../../contract/league-adapter.contract";
import type { AdapterWarning } from "../../domain";
import { EspnApiError, EspnResponseError, PgaAdapter } from ".";
import { LEADER_CATEGORIES } from "./constants";
import { eventsOn, holeResult, parseToPar, toParText } from "./mappers";

// Recorded from ESPN on 2026-12-03, trimmed of fields the adapter does not read (see CLAUDE.md): the Hero World
// Challenge (401850982, 20 players, no cut) before round 1 and about an hour into it, and the Austin Championship
// (401850980, 2026-11-12 to 15) final, with 55 missed cuts and 5 withdrawals. On 2026-12-04, the Hero between rounds 1
// and 2 (the first four players on holes 1 and 2, the rest waiting); on 2026-12-05, after round 2's play was complete,
// and the DP World Tour's Australian Open with its cut made; on 2026-12-05 during round 3, with a withdrawal, and later with 7 players done with round 3. All five are swapped in by the tests that use them.
const FIXTURES: [RegExp, string][] = [
  [/\/scoreboard\?dates=20260101$/, "scoreboard-20260101.json"], // the 2026 season's calendar, no event
  [/\/leaderboard\?league=pga&event=401850982$/, "leaderboard-401850982-live.json"],
  [/\/leaderboard\?league=pga&event=401850980$/, "leaderboard-401850980-final.json"],
  [/\/401850982\/playersummary\?player=11378$/, "playersummary-401850982-11378-live.json"], // MacIntyre, thru 2
  [/\/401850982\/playersummary\?player=10140$/, "playersummary-401850982-10140-pre.json"], // Schauffele, not started
  [/\/401850982\/playersummary\?player=9478$/, "playersummary-401850982-9478-between.json"], // Scheffler, R1 done
  [/\/401850982\/playersummary\?player=4848$/, "playersummary-401850982-4848-wd.json"], // Thomas, WD before R3
  [/\/401850980\/playersummary\?player=10057$/, "playersummary-401850980-10057-final.json"], // Ramey, the winner
  [/\/401850980\/playersummary\?player=10048$/, "playersummary-401850980-10048-cut.json"], // missed the cut
  [/\/401850980\/playersummary\?player=6017$/, "playersummary-401850980-6017-wd.json"], // C.T. Pan, withdrew in R2
  [/\/athletes\/9478\?region=us&lang=en$/, "athlete-9478.json"], // Scottie Scheffler
  [/\/athletes\/9478\/overview\?region=us&lang=en$/, "athlete-9478-overview.json"],
  [/\/athletes\/11378\?region=us&lang=en$/, "athlete-11378.json"], // Robert MacIntyre: no weight
  [/\/athletes\/11378\/overview\?region=us&lang=en$/, "athlete-11378-overview.json"],
  [/sort=general\.cupPoints:desc/, "stats-cupPoints.json"],
  ...LEADER_CATEGORIES.map(({ category }): [RegExp, string] => [
    new RegExp(`sort=general\\.${category}:`),
    `stats-${category}.json`,
  ]),
];

/** Q-School (401909147, December 10 to 13) is in the calendar but was not recorded: the Hero's leaderboard from
 * before round 1 stands in for it, as a tournament that has not started. */
const PRE_EVENT = "401909147";

function loadFixture(file: string): any {
  return JSON.parse(readFileSync(new URL(`./__fixtures__/${file}`, import.meta.url), "utf8"));
}

function fixtureFor(url: string): any {
  if (url.endsWith(`event=${PRE_EVENT}`)) {
    const body = loadFixture("leaderboard-401850982-pre.json");
    Object.assign(body.events[0], {
      id: PRE_EVENT,
      name: "PGA TOUR Q-School presented by Korn Ferry",
      date: "2026-12-10T05:00Z",
      endDate: "2026-12-13T05:00Z",
    });
    return body;
  }
  const hit = FIXTURES.find(([pattern]) => pattern.test(url));
  if (!hit) throw new Error(`No fixture for ${url}`);
  const body = loadFixture(hit[1]);
  const limit = Number(new URL(url).searchParams.get("limit"));
  if (/\/byathlete\?/.test(url) && limit > 0) body.athletes = body.athletes.slice(0, limit);
  return body;
}

/** An adapter served from fixtures. `edit` lets a test change a response to simulate API drift. */
function fixtureAdapter(edit?: (url: string, body: any) => void, now = "2026-12-03T17:00:00Z") {
  const warnings: AdapterWarning[] = [];
  const urls: string[] = [];
  const adapter = new PgaAdapter({
    fetch: async (input) => {
      const url = String(input);
      urls.push(url);
      const body = fixtureFor(url);
      edit?.(url, body);
      return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
    },
    onWarning: (w) => warnings.push(w),
    now: () => new Date(now),
  });
  return { adapter, warnings, urls };
}

runLeagueAdapterContract({
  name: "PGA",
  league: "pga",
  makeAdapter: () => fixtureAdapter().adapter,
  makeFailingAdapter: () =>
    new PgaAdapter({
      fetch: async () => {
        throw new TypeError("Network request failed");
      },
    }),
  inputs: {
    // Golf has no games: every day's scores are empty.
    scoreDates: ["2026-12-03"],
    leaderQueries: [{}, { category: "scoringAverage", limit: 3 }, { category: "greensInRegPct" }],
    gameIds: [],
    teamIds: [],
    playerIds: ["9478", "11378"],
    playGameIds: [],
    specialEventDates: [],
    tournamentDates: ["2026-12-03", "2026-11-15", "2026-12-10", "2026-12-01"],
    scorecards: [
      { tournamentId: "401850982", playerId: "11378" },
      { tournamentId: "401850982", playerId: "10140" },
      { tournamentId: "401850982", playerId: "9478" },
      { tournamentId: "401850982", playerId: "4848" },
      { tournamentId: "401850980", playerId: "10057" },
      { tournamentId: "401850980", playerId: "10048" },
      { tournamentId: "401850980", playerId: "6017" },
    ],
  },
});

describe("PGA adapter", () => {
  it("parses every recorded response with no warnings", async () => {
    const { adapter, warnings } = fixtureAdapter();
    await adapter.getTournaments("2026-12-03");
    await adapter.getTournaments("2026-11-15");
    await adapter.getTournaments("2026-12-10");
    await adapter.getStandings();
    await adapter.getLeaders();
    await adapter.getScorecard("401850980", "10057");
    await adapter.getScorecard("401850980", "6017");
    await adapter.getScorecard("401850982", "10140");
    await adapter.getScorecard("401850982", "9478");
    await adapter.getScorecard("401850982", "4848");
    await adapter.getPlayer("9478");
    await adapter.getPlayer("11378");
    expect(warnings).toEqual([]);
  });

  it("names the league and has tournaments, scorecards and player pages, and none of the team sports' pages", () => {
    const adapter = new PgaAdapter();
    expect(adapter).toMatchObject({ league: "pga", name: "PGA Tour", gameStartTerm: "Tee time" });
    expect("liveAlerts" in adapter).toBe(false);
    for (const method of ["getGameDetail", "getPlays", "getTeam", "getSpotlight", "getSpecialEvents"]) {
      expect(method in adapter, method).toBe(false);
    }
  });

  it("builds the expected endpoint URLs", async () => {
    const { adapter, urls } = fixtureAdapter();
    await adapter.getTournaments("2026-12-03");
    await adapter.getScorecard("401850982", "11378");
    await adapter.getStandings();
    await adapter.getLeaders({ category: "scoringAverage", limit: 5 });
    expect(urls).toEqual([
      "https://site.api.espn.com/apis/site/v2/sports/golf/pga/scoreboard?dates=20260101",
      "https://site.web.api.espn.com/apis/site/v2/sports/golf/leaderboard?league=pga&event=401850982",
      "https://site.web.api.espn.com/apis/site/v2/sports/golf/pga/leaderboard/401850982/playersummary?player=11378",
      "https://site.web.api.espn.com/apis/common/v3/sports/golf/pga/statistics/byathlete?limit=100&sort=general.cupPoints:desc",
      "https://site.web.api.espn.com/apis/common/v3/sports/golf/pga/statistics/byathlete?limit=5&sort=general.scoringAverage:asc",
    ]);
  });

  it("has no games: Scores shows tournaments", async () => {
    const { adapter, urls } = fixtureAdapter();
    expect(await adapter.getScores()).toEqual([]);
    expect(urls).toEqual([]);
  });

  describe("tournaments", () => {
    it("finds a day's tournaments in the calendar, and none in an off week", async () => {
      const calendar = loadFixture("scoreboard-20260101.json");
      expect(eventsOn(calendar, "2026-12-03")).toEqual(["401850982"]);
      expect(eventsOn(calendar, "2026-12-06")).toEqual(["401850982"]);
      expect(eventsOn(calendar, "2026-12-07")).toEqual([]);
      const { adapter } = fixtureAdapter();
      expect(await adapter.getTournaments("2026-12-01")).toEqual([]);
    });

    it("asks for the calendar once while it is kept, and again after a failure", async () => {
      let fail = true;
      const { adapter, urls } = fixtureAdapter((url) => {
        if (url.includes("dates=") && fail) {
          fail = false;
          throw new TypeError("Network request failed");
        }
      });
      await expect(adapter.getTournaments("2026-12-03")).rejects.toThrow();
      await adapter.getTournaments("2026-12-03");
      await adapter.getTournaments("2026-12-04");
      expect(urls.filter((u) => u.includes("dates=")).length).toBe(2);
    });

    it("maps a tournament during round 1", async () => {
      const [hero] = await fixtureAdapter().adapter.getTournaments("2026-12-03");
      expect(hero).toMatchObject({
        id: "401850982",
        league: "pga",
        name: "Hero World Challenge",
        startDate: "2026-12-03",
        endDate: "2026-12-06",
        status: "live",
        currentRound: 1,
        rounds: 4,
        detail: "Round 1 - In Progress",
        course: "Albany GC",
        par: 72,
        purse: "$5,000,000",
        defendingChampion: "Hideki Matsuyama",
      });
      // No cut at the Hero.
      expect(hero.cut).toBeUndefined();
      expect(hero.leaderboard).toHaveLength(20);
      // In the leaderboard's order (sortOrder), not the response's.
      expect(hero.leaderboard[0]).toMatchObject({
        player: { id: "4921329", name: "Michael Brennan", country: "USA" },
        position: "1",
        state: "playing",
        toPar: -2,
        today: "-2",
        thru: 3,
        teeTime: "2026-12-03T16:02Z",
        startHole: 1,
        rounds: [null, null, null, null],
        strokes: 10,
      });
      expect(hero.leaderboard[0].player.flagUrl).toMatch(/countries\/500\/usa\.png$/);
      expect(hero.leaderboard[2]).toMatchObject({ position: "T3", toPar: 0, today: "E" });
      // Not yet started: a tee time, no score, no position.
      const waiting = hero.leaderboard.find((e) => e.player.name === "Xander Schauffele")!;
      expect(waiting).toMatchObject({ state: "scheduled", teeTime: "2026-12-03T17:19Z", startHole: 1 });
      for (const field of ["toPar", "today", "thru", "position", "strokes"] as const) {
        expect(waiting[field], field).toBeUndefined();
      }
    });

    it("maps a tournament before it starts", async () => {
      const [pre] = await fixtureAdapter().adapter.getTournaments("2026-12-10");
      expect(pre).toMatchObject({ id: PRE_EVENT, status: "scheduled", startDate: "2026-12-10" });
      expect(pre.currentRound).toBeUndefined();
      expect(pre.leaderboard.every((e) => e.state === "scheduled" && e.toPar === undefined && e.teeTime)).toBe(true);
    });

    it("maps a tournament between rounds: the first groups out, the rest scheduled again with their total", async () => {
      const { adapter, warnings } = fixtureAdapter((url, body) => {
        if (url.endsWith("event=401850982")) Object.assign(body, loadFixture("leaderboard-401850982-between.json"));
      });
      const t = await adapter.getTournament("401850982");
      expect(warnings).toEqual([]);
      expect(t).toMatchObject({ status: "live", currentRound: 2 });
      expect(t.leaderboard).toHaveLength(20);
      // The first groups are out: 4 players on holes 1 and 2 of round 2, 16 still to tee off.
      expect(t.leaderboard.filter((e) => e.state === "playing")).toHaveLength(4);
      expect(t.leaderboard.every((e) => e.teeTime?.startsWith("2026-12-04"))).toBe(true);
      const woods = t.leaderboard.find((e) => e.player.name === "Tiger Woods")!;
      expect(woods).toMatchObject({ state: "playing", thru: 2 });
      expect(woods.today).toBeDefined();
      expect(woods.rounds[0]).not.toBeNull();
      expect(woods.rounds[1]).toBeNull();
      const scheffler = t.leaderboard.find((e) => e.player.id === "9478")!;
      expect(scheffler).toMatchObject({ position: "T3", toPar: -5, strokes: 67, teeTime: "2026-12-04T17:14Z" });
      // Round 2 is sent as 0 strokes, "-", before it starts: not a round played.
      expect(scheffler.rounds).toEqual([{ strokes: 67, toPar: "-5" }, null, null, null]);
      expect(scheffler.today).toBeUndefined();
      expect(scheffler.thru).toBeUndefined();
    });

    it("keeps a tournament live overnight once a round's play is complete, players set for the next round", async () => {
      // ESPN marks the competition "post" (Round 2 - Play Complete) but the event stays in progress.
      const { adapter, warnings } = fixtureAdapter((url, body) => {
        if (url.endsWith("event=401850982")) {
          Object.assign(body, loadFixture("leaderboard-401850982-round2-complete.json"));
        }
      });
      const t = await adapter.getTournament("401850982");
      expect(warnings).toEqual([]);
      // On, but nobody on the course: not shown as live.
      expect(t).toMatchObject({
        status: "live",
        currentRound: 2,
        roundComplete: true,
        detail: "Round 2 - Play Complete",
      });
      expect(t.cut).toBeUndefined(); // the Hero has no cut
      expect(t.leaderboard.every((e) => e.state === "scheduled" && e.teeTime?.startsWith("2026-12-05"))).toBe(true);
      expect(t.leaderboard[0]).toMatchObject({
        player: { name: "Scottie Scheffler" },
        position: "1",
        toPar: -10,
        teeTime: "2026-12-05T17:55Z",
        rounds: [{ strokes: 67, toPar: "-5" }, { strokes: 67, toPar: "-5" }, null, null],
      });
    });

    it("shows the cut as soon as players are marked as having missed it, before the next round starts", async () => {
      // The DP World Tour's Australian Open on 2026-12-05 (the same API, league=eur): round 2 complete, 72 of 156
      // made the cut at +2. Trimmed to the top 5, both sides of the cut line and the last two.
      const { adapter, warnings } = fixtureAdapter((url, body) => {
        if (url.endsWith("event=401850982")) Object.assign(body, loadFixture("leaderboard-eur-401921632-cut.json"));
      });
      const t = await adapter.getTournament("401850982");
      expect(warnings).toEqual([]);
      expect(t).toMatchObject({ status: "live", currentRound: 2, cut: { round: 2, score: "+2", count: 72 } });
      const out = t.leaderboard.filter((e) => e.state === "cut");
      expect(out).toHaveLength(5);
      expect(t.leaderboard.slice(-5)).toEqual(out); // below everyone still in it
      expect(out[0]).toMatchObject({
        toPar: 3,
        rounds: [{ strokes: 78, toPar: "+7" }, { strokes: 67, toPar: "-4" }, null, null],
      });
      expect(out[0].position).toBeUndefined();
      expect(out[0].teeTime).toBeUndefined();
      const lastIn = t.leaderboard[7];
      expect(lastIn).toMatchObject({ state: "scheduled", position: "T63", toPar: 2 });
    });

    it("maps a withdrawal between rounds: out of the field, with the rounds played", async () => {
      // 2026-12-05 16:43 UTC: round 3's first group on hole 3, Justin Thomas withdrawn before his tee time.
      const { adapter, warnings } = fixtureAdapter((url, body) => {
        if (url.endsWith("event=401850982")) Object.assign(body, loadFixture("leaderboard-401850982-round3-wd.json"));
      });
      const t = await adapter.getTournament("401850982");
      expect(warnings).toEqual([]);
      expect(t).toMatchObject({ status: "live", currentRound: 3 });
      expect(t.cut).toBeUndefined(); // a withdrawal is not a cut
      expect(t.leaderboard.at(-1)).toMatchObject({
        player: { name: "Justin Thomas" },
        state: "withdrawn",
        toPar: 2,
        rounds: [{ strokes: 75, toPar: "+3" }, { strokes: 71, toPar: "-1" }, null, null],
      });
      expect(t.leaderboard.at(-1)!.position).toBeUndefined();
      expect(t.leaderboard.at(-1)!.teeTime).toBeUndefined();
      expect(t.leaderboard.filter((e) => e.state === "playing").map((e) => e.thru)).toEqual([2, 2, 2]);
      const card = await adapter.getScorecard("401850982", "4848");
      expect(card.rounds.map((r) => r.holes.length)).toEqual([18, 18, 0]);
    });

    it("maps a round in progress after round 1: those done with it finished, the rest on the course", async () => {
      // 2026-12-05 20:30 UTC: 7 players done with round 3 ("F", thru 18, no round 4 tee time yet), 12 on holes 11-16.
      const { adapter, warnings } = fixtureAdapter((url, body) => {
        if (url.endsWith("event=401850982")) Object.assign(body, loadFixture("leaderboard-401850982-round3-live.json"));
        if (url.includes("playersummary?player=11378")) {
          Object.assign(body, loadFixture("playersummary-401850982-11378-round3.json"));
        }
      });
      const t = await adapter.getTournament("401850982");
      expect(warnings).toEqual([]);
      expect(t).toMatchObject({ status: "live", currentRound: 3 });
      expect(t.roundComplete).toBeUndefined();
      expect(t.leaderboard.filter((e) => e.state === "finished")).toHaveLength(7);
      const macintyre = t.leaderboard.find((e) => e.player.id === "11378")!;
      expect(macintyre).toMatchObject({ state: "finished", position: "18", toPar: 3, today: "+1", thru: 18 });
      expect(macintyre.teeTime).toBeUndefined();
      expect(macintyre.rounds).toEqual([
        { strokes: 71, toPar: "-1" },
        { strokes: 75, toPar: "+3" },
        { strokes: 73, toPar: "+1" },
        null,
      ]);
      expect(macintyre.strokes).toBe(219);
      // ESPN's score.value (134) leaves out the round in progress; the rounds' strokes do not.
      const scheffler = t.leaderboard.find((e) => e.player.id === "9478")!;
      expect(scheffler).toMatchObject({ state: "playing", toPar: -14, today: "-4", thru: 11, strokes: 175 });
      expect(scheffler.rounds.slice(2)).toEqual([null, null]);
      const card = await adapter.getScorecard("401850982", "11378");
      expect(card.rounds.map((r) => [r.strokes, r.holes.length])).toEqual([
        [71, 18],
        [75, 18],
        [73, 18],
        [undefined, 0],
      ]);
    });

    it("maps a final, with the cut, the winner's rounds and prize money, and those out of it last", async () => {
      const [austin] = await fixtureAdapter().adapter.getTournaments("2026-11-15");
      expect(austin).toMatchObject({
        name: "Austin Championship pres. by Compliance Solutions",
        status: "final",
        currentRound: 4,
        detail: "Final",
        purse: "$6,000,000",
        cut: { round: 2, score: "-4", count: 67 },
      });
      expect(austin.leaderboard).toHaveLength(120);
      expect(austin.leaderboard[0]).toMatchObject({
        player: { name: "Chad Ramey" },
        position: "1",
        state: "finished",
        toPar: -20,
        strokes: 268,
        earnings: "$1,080,000",
        rounds: [
          { strokes: 68, toPar: "-4" },
          { strokes: 68, toPar: "-4" },
          { strokes: 67, toPar: "-5" },
          { strokes: 65, toPar: "-7" },
        ],
      });
      // A finished player shows no tee time.
      expect(austin.leaderboard[0].teeTime).toBeUndefined();
      const states = austin.leaderboard.map((e) => e.state);
      expect(states.filter((s) => s === "finished")).toHaveLength(65);
      expect(states.filter((s) => s === "cut")).toHaveLength(50);
      expect(states.filter((s) => s === "withdrawn")).toHaveLength(5);
      // Pan withdrew six holes into round 2: that round is not counted, the total to par is.
      const pan = austin.leaderboard.find((e) => e.player.name === "C.T. Pan")!;
      expect(pan).toMatchObject({
        state: "withdrawn",
        toPar: -1,
        rounds: [{ strokes: 70, toPar: "-2" }, null, null, null],
      });
      expect(pan.position).toBeUndefined();
      // Power withdrew before teeing off: no score at all.
      const power = austin.leaderboard.find((e) => e.player.name === "Séamus Power")!;
      expect(power).toMatchObject({ state: "withdrawn", rounds: [null, null, null, null] });
      expect(power.toPar).toBeUndefined();
    });

    it("drops a broken player, not the leaderboard", async () => {
      const { adapter, warnings } = fixtureAdapter((url, body) => {
        if (url.includes("event=401850982")) delete body.events[0].competitions[0].competitors[0].athlete.id;
      });
      const hero = await adapter.getTournament("401850982");
      expect(hero.leaderboard).toHaveLength(19);
      expect(warnings.map((w) => w.message).join()).toMatch(/competitors\[0\] dropped/);
    });

    it("fails on a leaderboard with no event", async () => {
      const { adapter } = fixtureAdapter((url, body) => {
        if (url.includes("event=401850982")) body.events = [];
      });
      await expect(adapter.getTournament("401850982")).rejects.toBeInstanceOf(EspnResponseError);
    });
  });

  describe("scorecards", () => {
    it("maps every hole of the winner's last round, against par", async () => {
      const card = await fixtureAdapter().adapter.getScorecard("401850980", "10057");
      expect(card.player).toMatchObject({ id: "10057", name: "Chad Ramey" });
      expect(card.rounds.map((r) => r.toPar)).toEqual(["-4", "-4", "-5", "-7"]);
      const last = card.rounds[3];
      expect(last.strokes).toBe(65);
      expect(last.holes).toHaveLength(18);
      expect(last.holes.slice(0, 3)).toEqual([
        { hole: 1, par: 4, strokes: 3, result: "birdie" },
        { hole: 2, par: 4, strokes: 4, result: "par" },
        { hole: 3, par: 3, strokes: 3, result: "par" },
      ]);
      expect(last.holes.reduce((sum, h) => sum + h.strokes, 0)).toBe(65);
    });

    it("keeps a round in progress to the holes played, and a round not started empty", async () => {
      const live = await fixtureAdapter().adapter.getScorecard("401850982", "11378");
      expect(live.rounds[0]).toMatchObject({ round: 1, strokes: 7, toPar: "E" });
      expect(live.rounds[0].holes.map((h) => h.hole)).toEqual([1, 2]);
      expect(live.rounds[1]).toMatchObject({ round: 2, holes: [] });
      const pre = await fixtureAdapter().adapter.getScorecard("401850982", "10140");
      expect(pre.rounds[0]).toMatchObject({ round: 1, holes: [], teeTime: "2026-12-03T17:19Z" });
      expect(pre.rounds[0].strokes).toBeUndefined();
      const between = await fixtureAdapter().adapter.getScorecard("401850982", "9478");
      expect(between.rounds[0]).toMatchObject({ round: 1, strokes: 67, toPar: "-5" });
      expect(between.rounds[0].holes).toHaveLength(18);
      expect(between.rounds[1]).toMatchObject({ round: 2, holes: [], teeTime: "2026-12-04T17:14Z" });
      const wd = await fixtureAdapter().adapter.getScorecard("401850980", "6017");
      expect(wd.rounds.map((r) => r.holes.length)).toEqual([18, 6, 0]);
    });

    it("names each hole's result from strokes and par", () => {
      expect([1, 2, 3, 4, 5, 6, 7].map((s) => holeResult(s, 4))).toEqual([
        "albatross",
        "eagle",
        "birdie",
        "par",
        "bogey",
        "doubleBogey",
        "worse",
      ]);
    });
  });

  describe("FedEx Cup", () => {
    it("is the Standings: players by points, the top 70 marked for the playoffs", async () => {
      const standings = await fixtureAdapter().adapter.getStandings();
      expect(standings.groups).toEqual([]);
      const points = standings.points!;
      expect(points).toMatchObject({
        title: "FedEx Cup",
        season: "2026",
        bands: [{ label: "Playoffs", through: 70 }, { label: "Out" }],
      });
      // The fixture holds 50 of the 221 players (the first page).
      expect(points.rows).toHaveLength(50);
      expect(points.rows[0]).toEqual({
        rank: 1,
        player: expect.objectContaining({ id: "9478", name: "Scottie Scheffler", country: "USA" }),
        points: 4986,
        events: 20,
        wins: 3,
        topTens: 13,
        earnings: "$30,937,524",
      });
      expect(standings.updatedAt).toBe("2026-12-03T17:00:00.000Z");
    });
  });

  describe("leaders", () => {
    it("asks for every board, lowest scoring average first", async () => {
      const boards = await fixtureAdapter().adapter.getLeaders();
      expect(boards.map((b) => b.category)).toEqual(LEADER_CATEGORIES.map((c) => c.category));
      const average = boards[0];
      expect(average).toMatchObject({ label: "Scoring average", decimals: 2 });
      expect(average.entries.slice(0, 2).map((e) => [e.player.name, e.value])).toEqual([
        ["Ben James", 67.77],
        ["Scottie Scheffler", 67.86],
      ]);
      expect(average.entries[0].team).toBeUndefined();
      expect(average.entries[0].player.flagUrl).toBeDefined();
    });

    it("sends percentages as fractions", async () => {
      const [gir] = await fixtureAdapter().adapter.getLeaders({ category: "greensInRegPct", limit: 1 });
      expect(gir).toMatchObject({ format: "percent", entries: [{ rank: 1, value: expect.closeTo(0.747, 3) }] });
    });

    it("rejects an unknown category", async () => {
      await expect(fixtureAdapter().adapter.getLeaders({ category: "putts" })).rejects.toThrow(/Unknown PGA/);
    });
  });

  it("maps a golfer's page: bio, season, majors, ranks and recent events", async () => {
    const { adapter, urls } = fixtureAdapter();
    const p = await adapter.getPlayer("9478");
    expect(urls).toEqual([
      "https://site.web.api.espn.com/apis/common/v3/sports/golf/pga/athletes/9478?region=us&lang=en",
      "https://site.web.api.espn.com/apis/common/v3/sports/golf/pga/athletes/9478/overview?region=us&lang=en",
    ]);
    expect(p.player).toMatchObject({ id: "9478", league: "pga", name: "Scottie Scheffler", country: "USA" });
    expect(p.bio).toEqual({
      birthDate: "1996-06-21",
      birthPlace: "Dallas, Texas",
      heightIn: 75,
      heightCm: 191,
      weightLb: 200,
      weightKg: 91,
      handedness: "R",
      handednessTerm: "Plays",
      draftless: true,
      turnedPro: 2018,
      college: "Texas",
    });
    expect(p.seasonLabel).toBe("2026");
    expect(p.season).toEqual([
      { label: "Events", value: "20" },
      { label: "Cuts made", value: "19" },
      { label: "Top 10s", value: "13" },
      { label: "Wins", value: "3" },
      { label: "Scoring avg", value: "67.9" },
      { label: "Earnings", value: "$30,937,524" },
    ]);
    expect(p.seasonSplits?.map((s) => s.label)).toEqual(["Majors"]);
    expect(p.ranks?.slice(0, 3)).toEqual([
      { label: "FedEx Cup points", value: expect.any(String), rank: expect.stringMatching(/^\d+(st|nd|rd|th)$/) },
      { label: "Scoring average", value: "67.9", rank: "1st" },
      { label: "Earnings", value: "$30,937,524", rank: "1st" },
    ]);
    expect(p.ranks?.find((r) => r.label === "Driving accuracy")?.value).toMatch(/%$/);
    const recent = p.recentTournaments!.rows;
    expect(recent[0]).toMatchObject({ tournamentId: "401850982", name: "Hero World Challenge", date: "2026-12-03" });
    expect(recent.map((r) => r.date)).toEqual([...recent.map((r) => r.date)].sort().reverse());
    expect(p.lastGames.games).toEqual([]);
  });

  it("writes a withdrawal in a golfer's recent events, and keeps the page when the overview fails", async () => {
    const p = await fixtureAdapter().adapter.getPlayer("11378");
    expect(p.bio.weightLb).toBeUndefined();
    expect(p.recentTournaments!.rows.find((r) => r.name === "FedEx St. Jude Championship")?.values).toEqual({
      pos: "WD",
      toPar: "+12",
    });
    expect(p.recentTournaments!.rows.find((r) => r.name === "BMW Championship")?.values).toEqual({
      pos: "T7",
      toPar: "-10",
      earnings: "$667,500",
    });

    const { adapter, warnings } = fixtureAdapter((url) => {
      if (url.includes("/overview")) throw new Error("offline");
    });
    const bare = await adapter.getPlayer("11378");
    expect(bare.player.name).toBe("Robert MacIntyre");
    expect(bare.recentTournaments).toBeUndefined();
    expect(bare.ranks?.map((r) => r.label)).toEqual(["FedEx Cup points", "Scoring average", "Earnings"]);
    expect(warnings.some((w) => w.url.includes("/overview"))).toBe(true);
  });

  it("reads to par in words", () => {
    expect(["-12", "+3", "E", "-", "", undefined].map(parseToPar)).toEqual([
      -12,
      3,
      0,
      undefined,
      undefined,
      undefined,
    ]);
    expect([-4, 0, 2].map(toParText)).toEqual(["-4", "E", "+2"]);
  });

  it("reports a failed request as an EspnApiError", async () => {
    const adapter = new PgaAdapter({ fetch: async () => new Response("", { status: 503 }) });
    await expect(adapter.getStandings()).rejects.toBeInstanceOf(EspnApiError);
    await expect(adapter.getStandings()).rejects.toThrow("PGA API returned 503");
  });
});
