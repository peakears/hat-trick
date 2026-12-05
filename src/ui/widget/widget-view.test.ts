import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Game, GameStatus } from "../../domain";
import { setUse24h } from "../common/format";
import {
  SETUP_VIEW,
  detailLine,
  offlineView,
  startLabel,
  widgetGame,
  widgetLink,
  widgetView,
  type WidgetTeam,
} from "./widget-view";

// Local times, so the tests hold in any time zone. "Now" is Thursday 2026-12-03, 8pm.
const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute);
const NOW = at(3, 20);
const TEAM: WidgetTeam = { league: "nhl", teamId: "UTA" };

function game(id: string, status: GameStatus, start: Date, scores: [number, number] | null = null): Game {
  return {
    id,
    league: "nhl",
    startTime: start.toISOString(),
    status,
    away: { team: { id: "WPG", league: "nhl", name: "Winnipeg Jets", abbrev: "WPG" }, score: scores?.[0] ?? null },
    home: { team: { id: "UTA", league: "nhl", name: "Utah Mammoth", abbrev: "UTA" }, score: scores?.[1] ?? null },
  };
}

beforeAll(() => setUse24h(false));
afterAll(() => setUse24h(undefined));

describe("widgetGame", () => {
  const lastWeek = game("old", "final", at(1, 19), [2, 1]);
  const yesterday = game("yday", "final", at(2, 19), [5, 6]);
  const tonight = game("tonight", "scheduled", at(3, 21));
  const later = game("later", "scheduled", at(6, 19));

  it("shows a live game first, wherever the schedule lists it", () => {
    const live = game("live", "live", at(3, 19), [1, 0]);
    expect(widgetGame({ recent: [live, yesterday], upcoming: [later] }, NOW)).toBe(live);
    expect(widgetGame({ recent: [yesterday], upcoming: [live, later] }, NOW)).toBe(live);
  });

  it("keeps today's result up until the 5am rollover, then moves on to the next game", () => {
    const earlier = game("today", "final", at(3, 13), [3, 2]);
    expect(widgetGame({ recent: [earlier], upcoming: [later] }, NOW)).toBe(earlier);
    // Last night's game at 1am the next day: still "today" on Scores.
    expect(widgetGame({ recent: [yesterday], upcoming: [later] }, at(3, 1))).toBe(yesterday);
    expect(widgetGame({ recent: [yesterday], upcoming: [later] }, at(3, 6))).toBe(later);
  });

  it("shows the next game ahead of an older result, skipping a postponed one", () => {
    const postponed = game("pp", "postponed", at(4, 19));
    expect(widgetGame({ recent: [yesterday], upcoming: [tonight] }, NOW)).toBe(tonight);
    expect(widgetGame({ recent: [yesterday], upcoming: [postponed, later] }, NOW)).toBe(later);
    expect(widgetGame({ recent: [], upcoming: [postponed] }, NOW)).toBe(postponed);
  });

  it("falls back to the last result with nothing scheduled, and to nothing at all", () => {
    expect(widgetGame({ recent: [yesterday, lastWeek], upcoming: [] }, NOW)).toBe(yesterday);
    expect(widgetGame({}, NOW)).toBeUndefined();
  });
});

describe("widgetView", () => {
  it("shows a live game's score and clock", () => {
    const live = {
      ...game("1", "live", at(3, 19), [2, 3]),
      clock: { period: 2, label: "2nd", timeRemaining: "12:34" },
    };
    expect(widgetView(TEAM, live, { now: NOW, hidden: false, region: null })).toEqual({
      kind: "game",
      league: "nhl",
      gameId: "1",
      live: true,
      status: "2nd 12:34",
      away: { abbrev: "WPG", score: "2", lost: false, own: false },
      home: { abbrev: "UTA", score: "3", lost: false, own: true },
      spoken: "Winnipeg Jets 2, Utah Mammoth 3, 2nd 12:34",
    });
  });

  it("dims the loser of a final and says how and when it ended", () => {
    const so = { ...game("2", "final", at(2, 19), [5, 6]), endedIn: "shootout" as const };
    const view = widgetView(TEAM, so, { now: NOW, hidden: false, region: null });
    expect(view).toMatchObject({
      live: false,
      status: "Final/SO · Yesterday",
      away: { score: "5", lost: true },
      home: { score: "6", lost: false },
    });
    expect(
      widgetView(TEAM, { ...so, startTime: at(3, 13).toISOString() }, { now: NOW, hidden: false, region: null }),
    ).toMatchObject({
      status: "Final/SO",
    });
  });

  it("hides the score, the loser and how it ended behind the spoiler shield", () => {
    const so = { ...game("2", "final", at(3, 13), [5, 6]), endedIn: "shootout" as const };
    expect(widgetView(TEAM, so, { now: NOW, hidden: true, region: null })).toMatchObject({
      status: "Final",
      away: { score: undefined, lost: false },
      home: { score: undefined, lost: false },
      spoken: "Winnipeg Jets, Utah Mammoth, Final",
    });
  });

  // The 12-hour suffix is the phone's ("PM", "p.m."), so only the time is checked.
  it("says when a game starts: tonight, today, tomorrow or a date", () => {
    expect(
      widgetView(TEAM, game("3", "scheduled", at(3, 21)), { now: at(3, 9), hidden: false, region: null }),
    ).toMatchObject({
      status: expect.stringMatching(/^Tonight 9:00\b/),
      away: { score: undefined },
    });
    expect(startLabel(game("4", "scheduled", at(3, 13)), at(3, 9))).toMatch(/^Today 1:00\b/);
    expect(startLabel(game("5", "scheduled", at(4, 19)), NOW)).toMatch(/^Tomorrow · 7:00\b/);
    expect(startLabel(game("6", "scheduled", at(9, 19, 30)), NOW)).toMatch(/^\w{3}, Dec 9 · 7:30\b/);
  });

  it("says Postponed, and has a message with no games", () => {
    expect(
      widgetView(TEAM, game("7", "postponed", at(4, 19)), { now: NOW, hidden: false, region: null }),
    ).toMatchObject({ status: "Postponed" });
    expect(widgetView(TEAM, undefined, { now: NOW, hidden: false, region: null })).toEqual({
      kind: "message",
      title: "UTA",
      detail: "No games scheduled",
      team: TEAM,
    });
  });
});

describe("detailLine", () => {
  const live = game("1", "live", at(3, 19), [2, 3]);
  const withShots = { ...live, away: { ...live.away, shotsOnGoal: 18 }, home: { ...live.home, shotsOnGoal: 22 } };

  it("shows shots on goal once the game has started, and hides them behind the shield", () => {
    expect(detailLine(withShots, false, null)).toBe("SOG 18–22");
    expect(detailLine({ ...withShots, status: "final" }, false, null)).toBe("SOG 18–22");
    expect(detailLine(withShots, true, null)).toBeUndefined();
  });

  it("shows football's down and distance while live, else the top performer", () => {
    const situation = { text: "2nd & 8 at DET 22", possessionTeamId: "UTA" };
    expect(detailLine({ ...live, situation }, false, null)).toBe("UTA ball · 2nd & 8 at DET 22");
    const standout = { name: "J. Brunson", teamId: "UTA", line: "31 PTS, 8 AST" };
    expect(detailLine({ ...live, status: "final", situation, standout }, false, null)).toBe(
      "J. Brunson · 31 PTS, 8 AST",
    );
    expect(detailLine(live, false, null)).toBeUndefined();
  });

  it("names the first two TV channels in the region before the game, and each side's record", () => {
    const next = {
      ...game("2", "scheduled", at(3, 21)),
      broadcasts: [
        { network: "SN", country: "CA", market: "national" as const },
        { network: "TVAS", country: "CA", market: "national" as const },
        { network: "TSN3", country: "CA", market: "away" as const },
        { network: "ESPN+", country: "US", market: "national" as const },
      ],
    };
    expect(detailLine(next, false, "CA")).toBe("SN · TVAS");
    expect(detailLine(next, false, null)).toBeUndefined();
    const withRecords = { ...next, home: { ...next.home, record: "15-8-2" } };
    const view = widgetView(TEAM, withRecords, { now: NOW, hidden: false, region: "CA" });
    expect(view).toMatchObject({
      detail: "SN · TVAS",
      home: { record: "15-8-2", own: true },
      spoken: expect.stringMatching(/, SN · TVAS$/),
    });
    expect(view.kind === "game" && view.away.record).toBeFalsy();
  });
});

describe("widgetLink", () => {
  it("opens the game, the team page or the app, with the league", () => {
    const view = widgetView(
      { league: "nba", teamId: "GS" },
      { ...game("40123", "live", NOW), league: "nba" },
      { now: NOW, hidden: false, region: null },
    );
    expect(widgetLink(view)).toBe("hattrick://game/40123?league=nba");
    expect(widgetLink(offlineView({ league: "nba", teamId: "GS" }))).toBe("hattrick://team/GS?league=nba");
    expect(widgetLink(SETUP_VIEW)).toBeUndefined();
  });
});
