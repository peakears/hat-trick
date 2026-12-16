// Shared contract every LeagueAdapter must pass, whatever the league.
// It checks domain-level guarantees the cache and UI rely on, not league details.
//
// Usage, from an adapter's own test file:
//   runLeagueAdapterContract({ name: "NHL", league: "nhl", makeAdapter, inputs, makeFailingAdapter });
// makeAdapter should return an adapter wired to recorded fixtures, not the live API.

import { describe, expect, it } from "vitest";
import type {
  Game,
  GameStatus,
  LeaderBoard,
  LeaderQuery,
  LeagueAdapter,
  LeagueId,
  Player,
  PlayerDetail,
  StatColumn,
  StatItem,
  StatTable,
  Team,
  TeamDetail,
  Tournament,
} from "../domain";
import { adapterSupports, type LeagueFeature } from "../domain";

const STATUSES: GameStatus[] = ["scheduled", "live", "final", "postponed"];

export interface ContractInputs {
  /** Dates (YYYY-MM-DD) with recorded score fixtures. Together they should cover scheduled, live and final games. */
  scoreDates: string[];
  /** Game ids with recorded box score fixtures. */
  gameIds: string[];
  /** Game ids with recorded play-by-play fixtures. */
  playGameIds: string[];
  /** Leader queries with recorded fixtures. `{}` (the default boards) should be included. */
  leaderQueries: LeaderQuery[];
  /** Team ids with recorded team fixtures (season stats and schedule). */
  teamIds: string[];
  /** Player ids with recorded player fixtures. With `goalies`, they include a skater and a goalie. */
  playerIds: string[];
  /** The league has goalies (hockey), so the player pages are checked for both kinds of player. */
  goalies?: boolean;
  /** Week start dates (YYYY-MM-DD) with recorded special event fixtures. */
  specialEventDates: string[];
  /** Dates (YYYY-MM-DD) with recorded probable starter fixtures: at least one with starters named. */
  probableDates?: string[];
  /**
   * Dates (YYYY-MM-DD) with recorded tournament fixtures (golf). Together they should cover a tournament before it
   * starts, during a round and final.
   */
  tournamentDates?: string[];
  /**
   * The tournament states the fixtures cover, when not all three: a tour recorded in its off-season had none live.
   * Leave it out where it can be helped: a live leaderboard is where the mapping goes wrong.
   */
  tournamentStates?: ("scheduled" | "live" | "final")[];
  /** Tournament and player ids with recorded scorecard fixtures. */
  scorecards?: { tournamentId: string; playerId: string }[];
}
// Inputs for a feature the adapter lacks (LeagueFeature) are not used: pass [] for them.

export interface ContractOptions {
  name: string;
  league: LeagueId;
  makeAdapter: () => LeagueAdapter;
  inputs: ContractInputs;
  /** An adapter whose transport always fails (network down, HTTP 500). */
  makeFailingAdapter: () => LeagueAdapter;
}

// ---------- Shared assertions ----------

function expectNonEmptyString(value: unknown, what: string): void {
  expect(typeof value, what).toBe("string");
  expect((value as string).length, what).toBeGreaterThan(0);
}

function expectTeam(team: Team, league: LeagueId): void {
  expectNonEmptyString(team.id, "team.id");
  expectNonEmptyString(team.name, "team.name");
  expectNonEmptyString(team.abbrev, "team.abbrev");
  expect(team.league).toBe(league);
}

function expectPlayer(player: Player, league: LeagueId): void {
  expectNonEmptyString(player.id, "player.id");
  expectNonEmptyString(player.name, "player.name");
  expect(player.league).toBe(league);
}

/** The cache stores domain objects as JSON, so they must survive a round trip unchanged. */
function expectJsonSafe(value: unknown): void {
  expect(JSON.parse(JSON.stringify(value))).toEqual(value);
}

function expectGame(game: Game, league: LeagueId): void {
  expectNonEmptyString(game.id, "game.id");
  expect(game.league).toBe(league);
  expect(STATUSES).toContain(game.status);
  expect(Number.isNaN(Date.parse(game.startTime)), `startTime "${game.startTime}"`).toBe(false);
  expectTeam(game.home.team, league);
  expectTeam(game.away.team, league);
  expect(game.home.team.id).not.toBe(game.away.team.id);

  for (const side of [game.home, game.away]) {
    if (game.status === "scheduled") {
      expect(side.score, "scheduled games have no score").toBeNull();
    } else if (game.status === "live" || game.status === "final") {
      expect(Number.isInteger(side.score), "live/final games have an integer score").toBe(true);
      expect(side.score!).toBeGreaterThanOrEqual(0);
    }
  }

  if (game.status === "live") {
    if (game.clock) {
      expect(game.clock.period).toBeGreaterThanOrEqual(1);
      expectNonEmptyString(game.clock.label, "clock.label");
      if (game.clock.intermission) {
        expect(game.clock.timeRemaining, "no period clock during an intermission").toBeUndefined();
      }
    }
  } else {
    expect(game.clock, "clock only while live").toBeUndefined();
  }

  if (game.status !== "final") {
    expect(game.endedIn, "endedIn only when final").toBeUndefined();
  }
}

function expectStatTable(table: StatTable, league: LeagueId): void {
  expectNonEmptyString(table.title, "table.title");
  const keys = table.columns.map((c) => c.key);
  expect(new Set(keys).size, "column keys are unique").toBe(keys.length);
  for (const row of table.rows) {
    expectPlayer(row.player, league);
    for (const key of Object.keys(row.values)) {
      expect(keys, `value "${key}" has a column`).toContain(key);
    }
    for (const v of Object.values(row.values)) {
      expect(v, "missing stats are left out, not null/undefined").not.toBeNull();
      expect(v).not.toBeUndefined();
    }
  }
}

function expectLeaderBoard(board: LeaderBoard, league: LeagueId): void {
  expectNonEmptyString(board.category, "board.category");
  expectNonEmptyString(board.label, "board.label");
  const { entries } = board;
  if (entries.length === 0) return;

  expect(entries[0].rank, "first entry is rank 1").toBe(1);
  // Sorted best-first, but "best" can be high (goals) or low (GAA): just require monotonic.
  const values = entries.map((e) => e.value);
  const asc = values.every((v, i) => i === 0 || v >= values[i - 1]);
  const desc = values.every((v, i) => i === 0 || v <= values[i - 1]);
  expect(asc || desc, `values are sorted: ${values.join(", ")}`).toBe(true);

  entries.forEach((e, i) => {
    expectPlayer(e.player, league);
    if (e.team) expectTeam(e.team, league);
    expect(Number.isFinite(e.value)).toBe(true);
    if (i === 0) return;
    const prev = entries[i - 1];
    // Competition ranking: ties share a rank, the next distinct value skips ahead.
    expect(e.rank, `rank of entry ${i}`).toBe(e.value === prev.value ? prev.rank : i + 1);
  });
}

const ENTRY_STATES = ["scheduled", "playing", "finished", "cut", "withdrawn", "disqualified"];

function expectTournament(t: Tournament, league: LeagueId): void {
  expectNonEmptyString(t.id, "tournament.id");
  expectNonEmptyString(t.name, "tournament.name");
  expect(t.league).toBe(league);
  expect(STATUSES).toContain(t.status);
  expect(t.startDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(t.endDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(t.endDate >= t.startDate, "ends on or after its start").toBe(true);
  expect(t.rounds).toBeGreaterThan(0);
  if (t.currentRound !== undefined) expect(t.currentRound).toBeLessThanOrEqual(t.rounds);
  const ids = t.leaderboard.map((e) => e.player.id);
  expect(new Set(ids).size, "each player appears once").toBe(ids.length);
  for (const e of t.leaderboard) {
    expectPlayer(e.player, league);
    expect(ENTRY_STATES).toContain(e.state);
    expect(e.rounds.length, "one slot per round").toBe(t.rounds);
    if (e.toPar !== undefined) expect(Number.isInteger(e.toPar)).toBe(true);
    if (e.thru !== undefined) expect(e.thru >= 0 && e.thru <= 18, `thru ${e.thru}`).toBe(true);
    if (t.status === "scheduled") expect(e.state, "nobody has played before the start").toBe("scheduled");
  }
  // Players still in the event come before those out of it.
  const out = (e: Tournament["leaderboard"][number]) => ["cut", "withdrawn", "disqualified"].includes(e.state);
  const firstOut = t.leaderboard.findIndex(out);
  if (firstOut >= 0) expect(t.leaderboard.slice(firstOut).every(out), "cut and withdrawn players come last").toBe(true);
}

// ---------- The suite ----------

export function runLeagueAdapterContract(options: ContractOptions): void {
  const { name, league, makeAdapter, inputs, makeFailingAdapter } = options;
  /** Optional features (LeagueFeature) are only checked when the adapter has them. */
  const has = (feature: LeagueFeature) => adapterSupports(makeAdapter(), feature);

  describe(`LeagueAdapter contract: ${name}`, () => {
    it("reports its league id and name", () => {
      expect(makeAdapter().league).toBe(league);
      expectNonEmptyString(makeAdapter().name, "name");
      // Optional, but a reminder's title starts with it, so not a blank one.
      const term = makeAdapter().gameStartTerm;
      if (term !== undefined) expectNonEmptyString(term.trim(), "gameStartTerm");
      // Late lead changes and overtimes count from the last regulation period, so the league must say how many it has.
      const rule = makeAdapter().liveAlerts;
      if (rule?.kind === "lateLeadChanges" || rule?.kind === "pointScores") {
        expect(Number.isInteger(rule.regulationPeriods) && rule.regulationPeriods >= 1, "regulationPeriods").toBe(true);
      }
    });

    describe("getScores", () => {
      it.each(inputs.scoreDates)("returns valid games for %s", async (date) => {
        const games = await makeAdapter().getScores(date);
        expect(Array.isArray(games)).toBe(true);
        for (const game of games) expectGame(game, league);
        expect(new Set(games.map((g) => g.id)).size, "game ids are unique").toBe(games.length);
        expectJsonSafe(games);
      });

      // A league of tournaments has no games.
      it.skipIf(has("tournaments"))("fixtures cover scheduled, live and final games", async () => {
        const adapter = makeAdapter();
        const all = (await Promise.all(inputs.scoreDates.map((d) => adapter.getScores(d)))).flat();
        const seen = new Set(all.map((g) => g.status));
        for (const status of ["scheduled", "live", "final"] as const) {
          expect(seen, `no ${status} game in the score fixtures`).toContain(status);
        }
      });
    });

    describe.runIf(has("standings"))("getStandings", () => {
      it("returns ranked groups of teams", async () => {
        const standings = await makeAdapter().getStandings!();
        expect(standings.league).toBe(league);
        expect(Number.isNaN(Date.parse(standings.updatedAt))).toBe(false);
        // A sport without teams has a points list of players instead (golf's FedEx Cup).
        if (standings.points) {
          expect(standings.groups, "a points list or groups, not both").toEqual([]);
          expectNonEmptyString(standings.points.title, "points.title");
          expect(standings.points.rows.length).toBeGreaterThan(0);
          standings.points.rows.forEach((row, i) => {
            expectPlayer(row.player, league);
            expect(Number.isFinite(row.points)).toBe(true);
            if (i > 0) {
              const prev = standings.points!.rows[i - 1];
              expect(row.points, "best first").toBeLessThanOrEqual(prev.points);
              expect(row.rank).toBe(row.points === prev.points ? prev.rank : i + 1);
            } else expect(row.rank).toBe(1);
          });
          expectJsonSafe(standings);
          return;
        }
        expect(standings.groups.length).toBeGreaterThan(0);

        const teamIds: string[] = [];
        for (const group of standings.groups) {
          expectNonEmptyString(group.name, "group.name");
          expect(group.rows.length).toBeGreaterThan(0);
          group.rows.forEach((row, i) => {
            expectTeam(row.team, league);
            expect(row.rank, `${group.name} ranks are 1..n`).toBe(i + 1);
            const decided = row.wins + row.losses + (row.otLosses ?? 0) + (row.ties ?? 0);
            expect(decided, `${row.team.abbrev} W+L+OTL+T <= GP`).toBeLessThanOrEqual(row.gamesPlayed);
            teamIds.push(row.team.id);
          });
        }
        expect(new Set(teamIds).size, "each team appears once").toBe(teamIds.length);
        expectJsonSafe(standings);
      });
    });

    describe.runIf(has("leaders"))("getLeaders", () => {
      it.each(inputs.leaderQueries.map((q) => [JSON.stringify(q), q] as const))(
        "returns valid leader boards for %s",
        async (_label, query) => {
          const boards = await makeAdapter().getLeaders!(query);
          expect(boards.length).toBeGreaterThan(0);
          if (query.category) expect(boards.map((b) => b.category)).toEqual([query.category]);
          for (const board of boards) {
            expectLeaderBoard(board, league);
            if (query.limit) expect(board.entries.length).toBeLessThanOrEqual(query.limit);
          }
          expectJsonSafe(boards);
        },
      );
    });

    describe.runIf(has("specialEvents"))("getSpecialEvents", () => {
      it.each(inputs.specialEventDates)("returns event names by game id for the week of %s", async (date) => {
        const events = await makeAdapter().getSpecialEvents!(date);
        for (const [gameId, name] of Object.entries(events)) {
          expect(gameId, "game id").not.toBe("");
          expect(typeof name).toBe("string");
          expect(name.trim(), "event name").not.toBe("");
        }
        expectJsonSafe(events);
      });
    });

    describe.runIf(has("probables"))("getProbables", () => {
      it.each(inputs.probableDates ?? [])(
        "returns starters by matchup, in the league's team ids, for %s",
        async (date) => {
          const adapter = makeAdapter();
          const probables = await adapter.getProbables!(date);
          expectNonEmptyString(probables.title, "probables.title");
          // The source may be another site with team codes of its own: the matchups must use the league's ids, which
          // the standings list (a league with probable starters has teams, so it has standings).
          expect(adapterSupports(adapter, "standings"), "a league with probables has standings").toBe(true);
          const standings = await adapter.getStandings!();
          const teamIds = new Set(standings.groups.flatMap((g) => g.rows.map((r) => r.team.id)));
          for (const game of probables.games) {
            expect(teamIds, `away team "${game.awayId}"`).toContain(game.awayId);
            expect(teamIds, `home team "${game.homeId}"`).toContain(game.homeId);
            expect(game.awayId).not.toBe(game.homeId);
            expect(game.away ?? game.home, "a game listed has a starter named").toBeDefined();
            for (const starter of [game.away, game.home]) {
              if (!starter) continue;
              expectNonEmptyString(starter.name, "starter.name");
              expectNonEmptyString(starter.shortName, "starter.shortName");
              expect(typeof starter.confirmed).toBe("boolean");
              if (starter.sweaterNumber !== undefined) expect(Number.isInteger(starter.sweaterNumber)).toBe(true);
            }
          }
          const matchups = probables.games.map((g) => `${g.awayId}@${g.homeId}`);
          expect(new Set(matchups).size, "each matchup once").toBe(matchups.length);
          expectJsonSafe(probables);
        },
      );

      it("names starters on at least one recorded date", async () => {
        const days = await Promise.all((inputs.probableDates ?? []).map((d) => makeAdapter().getProbables!(d)));
        expect(days.some((p) => p.games.length > 0)).toBe(true);
      });
    });

    describe.runIf(has("spotlight"))("getSpotlight", () => {
      it("returns featured players, each once", async () => {
        const entries = await makeAdapter().getSpotlight!();
        for (const e of entries) {
          expectPlayer(e.player, league);
          expectTeam(e.team, league);
          expect(e.player.teamId ?? e.team.id).toBe(e.team.id);
        }
        const ids = entries.map((e) => e.player.id);
        expect(new Set(ids).size, "no player twice").toBe(ids.length);
        expectJsonSafe(entries);
      });
    });

    describe.runIf(has("gameDetail"))("getGameDetail", () => {
      it.each(inputs.gameIds)("returns a valid box score for %s", async (gameId) => {
        const detail = await makeAdapter().getGameDetail!(gameId);
        expectGame(detail.game, league);
        expect(detail.game.id).toBe(gameId);
        for (const side of [detail.boxscore.home, detail.boxscore.away]) {
          for (const table of side) expectStatTable(table, league);
        }
        expectJsonSafe(detail);
      });
    });

    describe.runIf(has("plays"))("getPlays", () => {
      it.each(inputs.playGameIds)("returns the plays of %s in order", async (gameId) => {
        const { game, plays } = await makeAdapter().getPlays!(gameId);
        expectGame(game, league);
        expect(game.id).toBe(gameId);
        expect(plays.length).toBeGreaterThan(0);
        const ids = plays.map((p) => p.id);
        expect(new Set(ids).size, "each play once").toBe(ids.length);
        const teams = [game.home.team.id, game.away.team.id];
        for (const p of plays) {
          expectNonEmptyString(p.text, "play text");
          expectNonEmptyString(p.periodLabel, "period label");
          expect(p.time).toMatch(/^\d{1,2}:\d{2}$/);
          expect(["score", "penalty", "shot", "other"]).toContain(p.kind);
          if (p.teamId !== undefined) expect(teams).toContain(p.teamId);
        }
        // In order: periods never go back, and within a period the clock never does.
        const seconds = (t: string) => Number(t.split(":")[0]) * 60 + Number(t.split(":")[1]);
        for (let i = 1; i < plays.length; i++) {
          const [a, b] = [plays[i - 1], plays[i]];
          expect(b.period, `play ${b.id} after ${a.id}`).toBeGreaterThanOrEqual(a.period);
          if (b.period === a.period) expect(seconds(b.time)).toBeGreaterThanOrEqual(seconds(a.time));
        }
        // The last score's running total is the game's score.
        const scores = plays.filter((p) => p.kind === "score");
        if (game.status === "final" && scores.length > 0) {
          const last = scores[scores.length - 1];
          expect([last.awayScore, last.homeScore]).toEqual([game.away.score, game.home.score]);
        }
        expectJsonSafe({ game, plays });
      });
    });

    describe.runIf(has("team"))("getTeam", () => {
      it.each(inputs.teamIds)("returns season stats and nearby games for %s", async (teamId) => {
        const detail: TeamDetail = await makeAdapter().getTeam!(teamId);
        expect(detail.teamId).toBe(teamId);
        // Season stats, unless the league has no player pages and so no player stats (the PWHL's page is its games).
        if (has("player")) expect(detail.stats.length).toBeGreaterThan(0);
        else expect((detail.recent ?? []).length + (detail.upcoming ?? []).length).toBeGreaterThan(0);
        for (const table of detail.stats) {
          expectStatTable(table, league);
          expect(table.rows.length, `${table.title} has no empty tables`).toBeGreaterThan(0);
        }

        const { recent, upcoming } = detail;
        for (const g of [...(recent ?? []), ...(upcoming ?? [])]) {
          expectGame(g, league);
          expect([g.home.team.id, g.away.team.id], "the team plays in each game").toContain(teamId);
        }
        // Recent games are newest first, upcoming ones soonest first, and nothing sits in both lists.
        const times = (games: Game[] = []) => games.map((g) => Date.parse(g.startTime));
        expect(times(recent)).toEqual([...times(recent)].sort((a, b) => b - a));
        expect(times(upcoming)).toEqual([...times(upcoming)].sort((a, b) => a - b));
        for (const g of recent ?? []) expect(g.status).not.toBe("scheduled");
        for (const g of upcoming ?? []) expect(g.status).toBe("scheduled");
        expectJsonSafe(detail);
      });
    });

    describe.runIf(has("player"))("getPlayer", () => {
      const expectItems = (items: StatItem[], what: string) => {
        for (const item of items) {
          expectNonEmptyString(item.value, `${what} value`);
          expectNonEmptyString(item.label, `${what} label`);
        }
      };
      const expectValues = (values: Record<string, string | number>, columns: StatColumn[], what: string) => {
        const keys = columns.map((c) => c.key);
        for (const key of Object.keys(values)) expect(keys, `${what}: ${key} is one of the columns`).toContain(key);
      };

      it.each(inputs.playerIds)("returns a player page for %s", async (playerId) => {
        const detail: PlayerDetail = await makeAdapter().getPlayer!(playerId);
        expectPlayer(detail.player, league);
        expect(detail.player.id).toBe(playerId);
        if (detail.team) expectTeam(detail.team, league);
        expectItems(detail.season, "season");
        expectItems(detail.career.regularSeason, "career");
        expectItems(detail.career.playoffs, "playoffs");

        expect(detail.lastGames.games.length).toBeLessThanOrEqual(5);
        for (const g of detail.lastGames.games) {
          expectNonEmptyString(g.gameId, "game id");
          expect(g.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
          expectValues(g.values, detail.lastGames.columns, "last games");
        }
        const dates = detail.lastGames.games.map((g) => g.date);
        expect(dates, "last games are newest first").toEqual([...dates].sort().reverse());

        for (const s of detail.seasons.rows) {
          expectNonEmptyString(s.season, "season");
          expectNonEmptyString(s.team, "season team");
          expectValues(s.values, detail.seasons.columns, "seasons");
        }
        const seasons = detail.seasons.rows.map((s) => s.season);
        expect(seasons, "seasons are newest first").toEqual([...seasons].sort().reverse());
        expectJsonSafe(detail);
      });

      it.runIf(inputs.goalies)("covers a skater and a goalie", async () => {
        const goalies = await Promise.all(
          inputs.playerIds.map(async (id) => (await makeAdapter().getPlayer!(id)).goalie),
        );
        expect(goalies).toContain(true);
        expect(goalies).toContain(false);
      });
    });

    describe.runIf(has("tournaments"))("getTournaments", () => {
      it.each(inputs.tournamentDates ?? [])("returns valid tournaments for %s", async (date) => {
        const tournaments = await makeAdapter().getTournaments!(date);
        for (const t of tournaments) {
          expectTournament(t, league);
          expect(t.startDate <= date && date <= t.endDate, `${t.name} is on ${date}`).toBe(true);
        }
        expectJsonSafe(tournaments);
      });

      it("fixtures cover a tournament before it starts, live and final", async () => {
        const adapter = makeAdapter();
        const all = (await Promise.all((inputs.tournamentDates ?? []).map((d) => adapter.getTournaments!(d)))).flat();
        const seen = new Set(all.map((t) => t.status));
        for (const status of inputs.tournamentStates ?? (["scheduled", "live", "final"] as const)) {
          expect(seen, `no ${status} tournament in the fixtures`).toContain(status);
        }
      });

      it("has getTournament, which returns the same tournament", async () => {
        const adapter = makeAdapter();
        expect(typeof adapter.getTournament).toBe("function");
        const [first] = (
          await Promise.all((inputs.tournamentDates ?? []).map((d) => adapter.getTournaments!(d)))
        ).flat();
        expect(first, "a tournament in the fixtures").toBeDefined();
        const one = await adapter.getTournament!(first.id);
        expectTournament(one, league);
        expect(one.id).toBe(first.id);
      });
    });

    describe.runIf(has("scorecard"))("getScorecard", () => {
      it.each((inputs.scorecards ?? []).map((c) => [`${c.tournamentId}/${c.playerId}`, c] as const))(
        "returns a valid scorecard for %s",
        async (_label, { tournamentId, playerId }) => {
          const card = await makeAdapter().getScorecard!(tournamentId, playerId);
          expect(card.tournamentId).toBe(tournamentId);
          expectPlayer(card.player, league);
          expect(card.player.id).toBe(playerId);
          for (const round of card.rounds) {
            expect(round.round).toBeGreaterThanOrEqual(1);
            const holes = round.holes.map((h) => h.hole);
            expect(new Set(holes).size, "each hole once").toBe(holes.length);
            for (const h of round.holes) {
              expect(h.hole >= 1 && h.hole <= 18).toBe(true);
              expect(h.par >= 3 && h.par <= 6, `par ${h.par}`).toBe(true);
              expect(h.strokes).toBeGreaterThan(0);
            }
          }
          expectJsonSafe(card);
        },
      );
    });

    describe("errors", () => {
      it("rejects when the transport fails", async () => {
        const adapter = makeFailingAdapter();
        // A league of tournaments answers its (empty) scores with no request.
        if (!has("tournaments")) await expect(adapter.getScores(inputs.scoreDates[0])).rejects.toThrow();
        if (has("standings")) await expect(adapter.getStandings!()).rejects.toThrow();
        if (has("leaders")) await expect(adapter.getLeaders!()).rejects.toThrow();
        if (has("gameDetail")) await expect(adapter.getGameDetail!(inputs.gameIds[0])).rejects.toThrow();
        if (has("plays")) await expect(adapter.getPlays!(inputs.playGameIds[0])).rejects.toThrow();
        if (has("team")) await expect(adapter.getTeam!(inputs.teamIds[0])).rejects.toThrow();
        if (has("player")) await expect(adapter.getPlayer!(inputs.playerIds[0])).rejects.toThrow();
        if (has("probables")) await expect(adapter.getProbables!(inputs.probableDates![0])).rejects.toThrow();
        if (has("tournaments")) await expect(adapter.getTournaments!(inputs.tournamentDates![0])).rejects.toThrow();
      });
    });
  });
}
