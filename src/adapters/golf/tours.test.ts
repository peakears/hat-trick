import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { runLeagueAdapterContract } from "../../contract/league-adapter.contract";
import type { AdapterWarning } from "../../domain";
import { DpWorldTourAdapter, LpgaAdapter, type GolfAdapterOptions } from ".";

// The LPGA and DP World tours, from the same ESPN golf endpoints as the PGA Tour under their own slugs ("lpga", "eur");
// pga.test.ts covers the mapping in depth. Recorded on 2026-12-07 (see CLAUDE.md), trimmed like the PGA's, the two
// finals cut to their top 20 plus anyone withdrawn. The LPGA was in its off-season (the 2026 season ended November 22,
// 2027's starts February 4), so its fixtures have no tournament live. The DP World Tour's Australian Open with its cut
// made is the PGA's 2026-12-05 recording.
const FIXTURES: [RegExp, string][] = [
  [/\/lpga\/scoreboard\?dates=20260101$/, "scoreboard-lpga-20260101.json"], // the 2026 season, Jan 29 to Nov 22
  [/\/lpga\/scoreboard\?dates=20270101$/, "scoreboard-lpga-20270101.json"],
  [/\/leaderboard\?league=lpga&event=401835177$/, "leaderboard-lpga-401835177-final.json"], // CME Group Tour Champ.
  [/\/leaderboard\?league=lpga&event=401929307$/, "leaderboard-lpga-401929307-pre.json"], // Tournament of Champions
  [/\/lpga\/leaderboard\/401835177\/playersummary\?player=10982$/, "playersummary-lpga-401835177-10982-final.json"],
  [/\/lpga\/athletes\/9012\?region=us&lang=en$/, "athlete-lpga-9012.json"], // Nelly Korda
  [/\/lpga\/athletes\/9012\/overview\?region=us&lang=en$/, "athlete-lpga-9012-overview.json"],
  [/\/eur\/scoreboard\?dates=20260101$/, "scoreboard-eur-20260101.json"], // the 2026 season, Nov 2025 to Nov 2026
  [/\/eur\/scoreboard\?dates=20270101$/, "scoreboard-eur-20270101.json"], // the 2027 season, from Nov 26 2026
  [/\/leaderboard\?league=eur&event=401921632$/, "leaderboard-eur-401921632-cut.json"], // Australian Open, R2 done
  [/\/leaderboard\?league=eur&event=401921633$/, "leaderboard-eur-401921633-final.json"], // Nedbank, the same week
  [/\/leaderboard\?league=eur&event=401921634$/, "leaderboard-eur-401921634-pre.json"], // Mauritius Open
  [/\/eur\/leaderboard\/401921633\/playersummary\?player=10838$/, "playersummary-eur-401921633-10838-final.json"],
  [/\/eur\/athletes\/10838\?region=us&lang=en$/, "athlete-eur-10838.json"], // Ewen Ferguson
  [/\/eur\/athletes\/10838\/overview\?region=us&lang=en$/, "athlete-eur-10838-overview.json"],
];

function fixtureFor(url: string): unknown {
  const hit = FIXTURES.find(([pattern]) => pattern.test(url));
  if (!hit) throw new Error(`No fixture for ${url}`);
  return JSON.parse(readFileSync(new URL(`./__fixtures__/${hit[1]}`, import.meta.url), "utf8"));
}

function fixtureOptions(urls: string[], warnings: AdapterWarning[]): GolfAdapterOptions {
  return {
    fetch: async (input) => {
      const url = String(input);
      urls.push(url);
      return new Response(JSON.stringify(fixtureFor(url)), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    },
    onWarning: (w) => warnings.push(w),
    now: () => new Date("2026-12-07T17:00:00Z"),
  };
}

const failing: GolfAdapterOptions = {
  fetch: async () => {
    throw new TypeError("Network request failed");
  },
};

function lpga() {
  const urls: string[] = [];
  const warnings: AdapterWarning[] = [];
  return { adapter: new LpgaAdapter(fixtureOptions(urls, warnings)), urls, warnings };
}

function dpWorld() {
  const urls: string[] = [];
  const warnings: AdapterWarning[] = [];
  return { adapter: new DpWorldTourAdapter(fixtureOptions(urls, warnings)), urls, warnings };
}

const NO_GAMES = { scoreDates: ["2026-12-07"], leaderQueries: [], gameIds: [], teamIds: [], playGameIds: [] };

runLeagueAdapterContract({
  name: "LPGA",
  league: "lpga",
  makeAdapter: () => lpga().adapter,
  makeFailingAdapter: () => new LpgaAdapter(failing),
  inputs: {
    ...NO_GAMES,
    playerIds: ["9012"],
    specialEventDates: [],
    tournamentDates: ["2026-11-22", "2027-02-04"],
    tournamentStates: ["scheduled", "final"],
    scorecards: [{ tournamentId: "401835177", playerId: "10982" }],
  },
});

runLeagueAdapterContract({
  name: "DP World Tour",
  league: "dpwt",
  makeAdapter: () => dpWorld().adapter,
  makeFailingAdapter: () => new DpWorldTourAdapter(failing),
  inputs: {
    ...NO_GAMES,
    playerIds: ["10838"],
    specialEventDates: [],
    tournamentDates: ["2026-12-03", "2026-12-10"],
    scorecards: [{ tournamentId: "401921633", playerId: "10838" }],
  },
});

describe("LPGA and DP World Tour adapters", () => {
  it("name the tour and have tournaments, scorecards and player pages, but no standings or leaders", () => {
    expect(new LpgaAdapter()).toMatchObject({ league: "lpga", name: "LPGA Tour", gameStartTerm: "Tee time" });
    expect(new DpWorldTourAdapter()).toMatchObject({ league: "dpwt", name: "DP World Tour" });
    for (const adapter of [new LpgaAdapter(), new DpWorldTourAdapter()]) {
      for (const method of ["getTournaments", "getTournament", "getScorecard", "getPlayer"]) {
        expect(method in adapter, method).toBe(true);
      }
      for (const method of ["getStandings", "getLeaders", "getGameDetail", "getTeam", "getSpecialEvents"]) {
        expect(method in adapter, method).toBe(false);
      }
    }
  });

  it("parses every recorded response with no warnings", async () => {
    const l = lpga();
    await l.adapter.getTournaments("2026-11-22");
    await l.adapter.getTournaments("2027-02-04");
    await l.adapter.getScorecard("401835177", "10982");
    await l.adapter.getPlayer("9012");
    const d = dpWorld();
    await d.adapter.getTournaments("2026-12-03");
    await d.adapter.getTournaments("2026-12-10");
    await d.adapter.getScorecard("401921633", "10838");
    await d.adapter.getPlayer("10838");
    expect([...l.warnings, ...d.warnings]).toEqual([]);
  });

  it("asks ESPN under the tour's slug", async () => {
    const { adapter, urls } = lpga();
    await adapter.getTournaments("2026-11-22");
    await adapter.getScorecard("401835177", "10982");
    expect(urls).toEqual([
      "https://site.api.espn.com/apis/site/v2/sports/golf/lpga/scoreboard?dates=20260101",
      "https://site.web.api.espn.com/apis/site/v2/sports/golf/leaderboard?league=lpga&event=401835177",
      "https://site.web.api.espn.com/apis/site/v2/sports/golf/lpga/leaderboard/401835177/playersummary?player=10982",
    ]);
  });

  it("finds a tournament in the next season's calendar when the season starts the year before", async () => {
    const { adapter, urls } = dpWorld();
    // The 2026 calendar ends November 15; the 2027 season opened November 26, with two events on December 3.
    const week = await adapter.getTournaments("2026-12-03");
    expect(week.map((t) => [t.name, t.status, t.league])).toEqual([
      ["Capital.com Australian Open", "live", "dpwt"],
      ["Nedbank Golf Challenge", "final", "dpwt"],
    ]);
    expect(urls.filter((u) => u.includes("dates="))).toEqual([
      "https://site.api.espn.com/apis/site/v2/sports/golf/eur/scoreboard?dates=20260101",
      "https://site.api.espn.com/apis/site/v2/sports/golf/eur/scoreboard?dates=20270101",
    ]);
  });

  it("finds nothing in an off week, between seasons", async () => {
    expect(await lpga().adapter.getTournaments("2026-12-07")).toEqual([]);
  });

  it("maps an LPGA final: the winner, her rounds and prize money", async () => {
    const [cme] = await lpga().adapter.getTournaments("2026-11-22");
    expect(cme).toMatchObject({
      id: "401835177",
      league: "lpga",
      name: "CME Group Tour Championship",
      status: "final",
      rounds: 4,
      purse: "$11,000,000",
      defendingChampion: "Jeeno Thitikul",
    });
    expect(cme.leaderboard[0]).toMatchObject({
      player: { id: "10982", league: "lpga", name: "Jeeno Thitikul" },
      position: "1",
      toPar: -24,
      earnings: "$4,000,000",
    });
    expect(cme.leaderboard[0].rounds.map((r) => r?.toPar)).toEqual(["-7", "-5", "-5", "-7"]);
  });

  it("maps a three-round LPGA event before it starts", async () => {
    const [toc] = await lpga().adapter.getTournaments("2027-02-04");
    expect(toc).toMatchObject({ status: "scheduled", rounds: 3, defendingChampion: "Nelly Korda" });
  });

  it("maps an LPGA player's page with her LPGA season and the LPGA's recent events", async () => {
    const p = await lpga().adapter.getPlayer("9012");
    expect(p.player).toMatchObject({ id: "9012", league: "lpga", name: "Nelly Korda" });
    expect(p.season).toEqual([
      { label: "Events", value: "16" },
      { label: "Cuts made", value: "15" },
      { label: "Top 10s", value: "12" },
      { label: "Wins", value: "4" },
      { label: "Scoring avg", value: "69.1" },
      { label: "Earnings", value: "$6,844,159" },
    ]);
    // Majors came with no line: left out.
    expect(p.seasonSplits).toBeUndefined();
    expect(p.recentTournaments?.rows[0]).toMatchObject({
      tournamentId: "401835177",
      name: "CME Group Tour Championship",
    });
    // No points race is named for the LPGA, so none is listed.
    expect((p.ranks ?? []).map((r) => r.label)).not.toContain("FedEx Cup points");
  });

  it("maps a DP World Tour player's page: its own recent events, not the PGA Tour's", async () => {
    const p = await dpWorld().adapter.getPlayer("10838");
    expect(p.player).toMatchObject({ id: "10838", league: "dpwt", name: "Ewen Ferguson", country: "Scotland" });
    // ESPN has no DP World Tour season line, and his PGA Tour one is all zeros.
    expect(p.season).toEqual([]);
    expect(p.seasonSplits).toBeUndefined();
    expect(p.recentTournaments?.rows.map((r) => r.name)).toEqual([
      "DP World Tour Championship",
      "Abu Dhabi Aldar Championship",
      "DP World India Championship",
      "Open de España pres. by Madrid",
      "FedEx Open de France",
    ]);
  });

  it("maps a scorecard under the tour's league", async () => {
    const card = await dpWorld().adapter.getScorecard("401921633", "10838");
    expect(card.player).toMatchObject({ id: "10838", league: "dpwt" });
    expect(card.rounds).toHaveLength(4);
  });
});
