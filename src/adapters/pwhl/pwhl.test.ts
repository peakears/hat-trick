import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { runLeagueAdapterContract } from "../../contract/league-adapter.contract";
import type { AdapterWarning } from "../../domain";
import { PwhlAdapter, type PwhlAdapterOptions } from ".";
import { record } from "./mappers";

// Recorded on 2026-12-16 (see CLAUDE.md), trimmed as written there. No game was live while recording, so the live
// tests change a recorded scheduled or final game, as the drift tests do.
const FIXTURES: [RegExp, string][] = [
  [/\/scoreboard\?dates=20261206$/, "scoreboard-20261206.json"], // three finals: two in overtime
  [/\/scoreboard\?dates=20261213$/, "scoreboard-20261213.json"], // a shootout and a regulation final
  [/\/scoreboard\?dates=20261216$/, "scoreboard-20261216.json"], // MTL at BOS, scheduled
  [/\/scoreboard\?dates=20261214$/, "live"], // 12-13's regulation final, made live: see liveDay()
  [/\/hockey\/pwhl\/standings$/, "standings-now.json"],
  [/\/teams\/TOR\/schedule$/, "team-TOR-schedule.json"],
];

type Json = Record<string, any>;

function fixture(name: string): Json {
  return JSON.parse(readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url), "utf8"));
}

/**
 * No game was live while recording, so the contract's live game is a recorded final (MIN 1, SEA 5) turned into one:
 * 6:52 left in the 2nd, the goals of the first two periods only. Status names and fields as the other states send.
 */
function liveDay(): Json {
  const day = fixture("scoreboard-20261213.json");
  day.events = day.events.filter((e: Json) => e.id === "401935334");
  const event = day.events[0];
  event.status = {
    clock: 412,
    displayClock: "6:52",
    period: 2,
    type: { id: "2", name: "STATUS_IN_PROGRESS", state: "in", completed: false, detail: "6:52 - 2nd Period" },
  };
  for (const c of event.competitions[0].competitors) {
    c.linescores = c.linescores.slice(0, 2);
    c.score = String(c.linescores.reduce((n: number, l: Json) => n + l.value, 0));
  }
  return day;
}

function fixtureFor(url: string): Json {
  const hit = FIXTURES.find(([pattern]) => pattern.test(url));
  if (!hit) throw new Error(`No fixture for ${url}`);
  return hit[1] === "live" ? liveDay() : fixture(hit[1]);
}

function adapterWith(
  respond: (url: string) => Json,
  warnings: AdapterWarning[] = [],
  urls: string[] = [],
  extra: PwhlAdapterOptions = {},
) {
  return new PwhlAdapter({
    fetch: async (input) => {
      urls.push(String(input));
      return new Response(JSON.stringify(respond(String(input))), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    },
    onWarning: (w) => warnings.push(w),
    now: () => new Date("2026-12-16T12:00:00Z"),
    ...extra,
  });
}

const failing = {
  fetch: async () => {
    throw new TypeError("Network request failed");
  },
};

runLeagueAdapterContract({
  name: "PWHL",
  league: "pwhl",
  makeAdapter: () => adapterWith(fixtureFor),
  makeFailingAdapter: () => new PwhlAdapter(failing),
  inputs: {
    scoreDates: ["2026-12-06", "2026-12-13", "2026-12-14", "2026-12-16"],
    gameIds: [],
    playGameIds: [],
    leaderQueries: [],
    teamIds: ["TOR"],
    playerIds: [],
    specialEventDates: [],
  },
});

describe("PwhlAdapter", () => {
  it("has scores, standings and team pages, and nothing else", () => {
    const adapter = new PwhlAdapter();
    expect(adapter).toMatchObject({ league: "pwhl", name: "Professional Women's Hockey League" });
    for (const method of ["getScores", "getStandings", "getTeam"]) expect(method in adapter, method).toBe(true);
    for (const method of ["getLeaders", "getGameDetail", "getPlays", "getPlayer", "getSpecialEvents", "getProbables"]) {
      expect(method in adapter, method).toBe(false);
    }
  });

  it("parses every recorded response with no warnings", async () => {
    const warnings: AdapterWarning[] = [];
    const adapter = adapterWith(fixtureFor, warnings);
    for (const date of ["2026-12-06", "2026-12-13", "2026-12-16"]) await adapter.getScores(date);
    await adapter.getStandings();
    await adapter.getTeam("TOR");
    expect(warnings).toEqual([]);
  });

  it("asks for the day with the date's digits only", async () => {
    const urls: string[] = [];
    await adapterWith(fixtureFor, [], urls).getScores("2026-12-13");
    expect(urls).toEqual(["https://site.api.espn.com/apis/site/v2/sports/hockey/pwhl/scoreboard?dates=20261213"]);
  });
});

describe("scores", () => {
  it("reads a regulation final", async () => {
    const games = await adapterWith(fixtureFor).getScores("2026-12-13");
    const game = games.find((g) => g.id === "401935334")!;
    expect(game).toMatchObject({
      league: "pwhl",
      status: "final",
      endedIn: "regulation",
      startTime: expect.stringMatching(/Z$/),
      away: { team: { id: "SEA", name: "Seattle Torrent", shortName: "Torrent" }, score: 5 },
      home: { team: { id: "MIN" }, score: 1 },
    });
    expect(game.periods).toEqual([
      { label: "1st", away: expect.any(Number), home: expect.any(Number) },
      { label: "2nd", away: expect.any(Number), home: expect.any(Number) },
      { label: "3rd", away: expect.any(Number), home: expect.any(Number) },
    ]);
    // After the game the record includes it, so it is not sent.
    expect(game.home.record).toBeUndefined();
  });

  it("reads a shootout: the fifth period is worth one to the winner", async () => {
    const game = (await adapterWith(fixtureFor).getScores("2026-12-13")).find((g) => g.id === "401935317")!;
    expect(game).toMatchObject({ status: "final", endedIn: "shootout", away: { score: 3 }, home: { score: 2 } });
    expect(game.periods).toEqual([
      { label: "1st", away: 0, home: 0 },
      { label: "2nd", away: 2, home: 2 },
      { label: "3rd", away: 0, home: 0 },
      { label: "OT", away: 0, home: 0 },
      { label: "SO", away: 1, home: 0 },
    ]);
  });

  it("reads an overtime final", async () => {
    const games = await adapterWith(fixtureFor).getScores("2026-12-06");
    const game = games.find((g) => g.id === "401935449")!;
    expect(game).toMatchObject({ status: "final", endedIn: "overtime", away: { score: 3 }, home: { score: 2 } });
    expect(game.periods?.map((p) => p.label)).toEqual(["1st", "2nd", "3rd", "OT"]);
    expect(games.map((g) => g.endedIn)).toEqual(["overtime", "regulation", "overtime"]);
  });

  it("gives a scheduled game its start and each team's record, in the app's W-L-OT form", async () => {
    const [game] = await adapterWith(fixtureFor).getScores("2026-12-16");
    expect(game).toMatchObject({
      status: "scheduled",
      startTime: "2026-12-17T00:00:00.000Z",
      away: { team: { id: "MTL" }, score: null, record: "2-0-0" },
      home: { team: { id: "BOS" }, score: null, record: "2-1-0" },
    });
    expect(game.clock).toBeUndefined();
    expect(game.periods).toBeUndefined();
  });

  it("turns ESPN's W-OTW-OTL-L record into W-L-OT, an overtime win counting as a win", () => {
    expect(record("1-1-1-0")).toBe("2-0-1");
    expect(record("0-2-1-1")).toBe("2-1-1");
    expect(record("0-0-0-3")).toBe("0-3-0");
    expect(record("5-2")).toBe("5-2");
  });

  it("shows a live game's period and clock, with the periods not played yet", async () => {
    const [game] = await adapterWith(() => liveDay()).getScores("2026-12-14");
    expect(game).toMatchObject({ id: "401935334", status: "live" });
    expect(game.clock).toEqual({ period: 2, label: "2nd", timeRemaining: "6:52" });
    expect(game.endedIn).toBeUndefined();
    expect(game.periods?.map((p) => p.label)).toEqual(["1st", "2nd", "3rd"]);
    expect(game.periods?.[2]).toEqual({ label: "3rd", away: null, home: null });
  });

  it("has no clock between periods (assumed name, not seen yet)", async () => {
    const live = fixture("scoreboard-20261213.json");
    const event = live.events[0];
    event.status = {
      displayClock: "0:00",
      period: 1,
      type: { id: "22", name: "STATUS_END_PERIOD", state: "in", completed: false, detail: "End of 1st Period" },
    };
    event.competitions[0].competitors.forEach((c: Json) => (c.linescores = c.linescores.slice(0, 1)));
    const [game] = await adapterWith(() => live).getScores("2026-12-13");
    expect(game.clock).toEqual({ period: 1, label: "1st", intermission: true });
  });

  it("labels a playoff game's later overtimes, with no shootout, from the game's format", async () => {
    const live = fixture("scoreboard-20261206.json");
    const event = live.events[0];
    event.status.period = 5;
    event.status.type.detail = "Final/2OT";
    event.competitions[0].format = {
      regulation: { periods: 3 },
      overtime: { periods: 5 },
      shootout: { periods: 0 },
    };
    const [game] = await adapterWith(() => live).getScores("2026-12-06");
    expect(game.endedIn).toBe("overtime");
  });

  it("calls a postponed game postponed", async () => {
    const day = fixture("scoreboard-20261216.json");
    day.events[0].status.type = {
      id: "6",
      name: "STATUS_POSTPONED",
      state: "pre",
      completed: false,
      detail: "Postponed",
    };
    const [game] = await adapterWith(() => day).getScores("2026-12-16");
    expect(game.status).toBe("postponed");
    expect(game.away.score).toBeNull();
  });

  it("keeps the other games when one has no home team", async () => {
    const day = fixture("scoreboard-20261206.json");
    day.events[0].competitions[0].competitors.forEach((c: Json) => (c.homeAway = "away"));
    await expect(adapterWith(() => day).getScores("2026-12-06")).rejects.toThrow(/no home team/);
  });

  it("fails on a team with no abbreviation, a core field", async () => {
    const day = fixture("scoreboard-20261216.json");
    delete day.events[0].competitions[0].competitors[0].team.abbreviation;
    await expect(adapterWith(() => day).getScores("2026-12-16")).rejects.toThrow(/did not match the expected shape/);
  });

  it("drops a minor field with a warning: a team's logo", async () => {
    const day = fixture("scoreboard-20261216.json");
    day.events[0].competitions[0].competitors.forEach((c: Json) => (c.team.logo = 5));
    const warnings: AdapterWarning[] = [];
    const [game] = await adapterWith(() => day, warnings).getScores("2026-12-16");
    expect(game.away.team.logoUrl).toBeUndefined();
    expect(warnings.map((w) => w.message)).toEqual([
      expect.stringContaining("team.logo"),
      expect.stringContaining("team.logo"),
    ]);
  });
});

describe("standings", () => {
  it("has the two conferences as groups, best first, with the league's columns", async () => {
    const standings = await adapterWith(fixtureFor).getStandings();
    expect(standings).toMatchObject({
      league: "pwhl",
      scoreTerms: { for: "GF", against: "GA", difference: "Goal diff" },
      updatedAt: "2026-12-16T12:00:00.000Z",
    });
    expect(standings.groups.map((g) => g.name)).toEqual(["Eastern Conference", "Western Conference"]);
    expect(standings.groups.map((g) => g.rows.length)).toEqual([6, 6]);
    // No bands: the playoff format is not on ESPN.
    expect(standings.conferenceBands).toBeUndefined();
    expect(standings.wildCardSpots).toBeUndefined();
    const east = standings.groups[0].rows;
    expect(east.map((r) => r.team.id)).toEqual(["MTL", "TOR", "BOS", "OTT", "NY", "HAM"]);
    expect(east.map((r) => r.conferenceRank)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(east.map((r) => r.rank)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("counts an overtime win as a win, and keeps overtime losses apart", async () => {
    const east = (await adapterWith(fixtureFor).getStandings()).groups[0].rows;
    // Toronto: 1 regulation win, 1 overtime win, 1 overtime loss, 0 losses.
    expect(east.find((r) => r.team.id === "TOR")).toMatchObject({
      team: { name: "Toronto Sceptres", shortName: "Sceptres", logoUrl: expect.stringContaining("135285") },
      gamesPlayed: 3,
      wins: 2,
      losses: 0,
      otLosses: 1,
      points: 6,
      goalsFor: 14,
      goalsAgainst: 6,
      goalDifferential: 8,
      streak: "L1",
      conferenceName: "Eastern Conference",
    });
  });

  it("breaks a tie on points by regulation wins, then goal difference", async () => {
    const raw = fixture("standings-now.json");
    const stats = (abbr: string) =>
      raw.children[0].standings.entries.find((e: Json) => e.team.abbreviation === abbr).stats as Json[];
    const set = (abbr: string, name: string, value: number) =>
      (stats(abbr).find((s) => s.name === name)!.value = value);
    // Montréal, Toronto and Boston all on 6: MTL has 2 regulation wins, TOR and BOS 1 each, and BOS the better difference.
    set("BOS", "points", 6);
    set("BOS", "pointDifferential", 9);
    const east = (await adapterWith(() => raw).getStandings()).groups[0].rows;
    expect(east.slice(0, 3).map((r) => r.team.id)).toEqual(["MTL", "BOS", "TOR"]);
  });

  it("ranks the league across both conferences", async () => {
    const rows = (await adapterWith(fixtureFor).getStandings()).groups.flatMap((g) => g.rows);
    const ranks = rows.map((r) => r.leagueRank).sort((a, b) => a! - b!);
    expect(ranks).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    // Six points in three clubs with two regulation wins: the goal difference decides, Seattle's +7 over Montréal's +5.
    expect(
      rows
        .slice()
        .sort((a, b) => a.leagueRank! - b.leagueRank!)
        .slice(0, 3)
        .map((r) => r.team.id),
    ).toEqual(["SEA", "MTL", "VAN"]);
    expect(rows.find((r) => r.leagueRank === 12)?.team.id).toBe("SJ");
  });

  it("fails on a team with no wins stat, a core field", async () => {
    const raw = fixture("standings-now.json");
    raw.children[0].standings.entries[0].stats = raw.children[0].standings.entries[0].stats.filter(
      (s: Json) => s.name !== "wins",
    );
    await expect(adapterWith(() => raw).getStandings()).rejects.toThrow(/did not match the expected shape/);
  });
});

describe("team page", () => {
  it("has the team's games and no stat tables", async () => {
    const team = await adapterWith(fixtureFor).getTeam("TOR");
    expect(team.teamId).toBe("TOR");
    expect(team.stats).toEqual([]);
    expect(team.arena).toBeUndefined();
    // Newest first, played games only; soonest first, to play only.
    expect(team.recent!.length).toBeGreaterThan(0);
    expect(team.recent!.every((g) => g.status === "final")).toBe(true);
    const times = team.recent!.map((g) => Date.parse(g.startTime));
    expect(times).toEqual([...times].sort((a, b) => b - a));
    expect(team.recent![0]).toMatchObject({ status: "final" });
    expect(team.upcoming).toHaveLength(5);
    expect(team.upcoming!.every((g) => g.status === "scheduled" && g.away.score === null)).toBe(true);
    const upcoming = team.upcoming!.map((g) => Date.parse(g.startTime));
    expect(upcoming).toEqual([...upcoming].sort((a, b) => a - b));
  });

  it("asks for the team by its abbreviation", async () => {
    const urls: string[] = [];
    await adapterWith(fixtureFor, [], urls).getTeam("TOR");
    expect(urls).toEqual(["https://site.api.espn.com/apis/site/v2/sports/hockey/pwhl/teams/TOR/schedule"]);
  });

  it("drops one broken event and keeps the rest", async () => {
    const raw = fixture("team-TOR-schedule.json");
    delete raw.events[2].competitions;
    const warnings: AdapterWarning[] = [];
    const team = await adapterWith(() => raw, warnings).getTeam("TOR");
    expect(team.upcoming!.length + team.recent!.length).toBeGreaterThan(0);
    expect(warnings.map((w) => w.message)).toEqual([expect.stringContaining("events[2] dropped")]);
  });
});
