import { describe, expect, it } from "vitest";
import type { Game } from "../../domain";
import {
  dayCount,
  leagueChipLabel,
  leagueChipSpoken,
  leagueOptions,
  pickedOption,
  showLeagueRow,
  sumCounts,
} from "./league-row";

const game = (status: Game["status"]) => ({ status }) as Game;

describe("league row", () => {
  it("is drawn only when there is more than one league to pick", () => {
    expect(showLeagueRow(["nhl"])).toBe(false);
    expect(showLeagueRow(["nhl", "nba"])).toBe(true);
  });

  it("counts a day's games and the live ones, and nothing before the day loads", () => {
    expect(dayCount(undefined)).toBeUndefined();
    expect(dayCount([])).toEqual({ games: 0, live: 0 });
    expect(dayCount([game("live"), game("final"), game("live"), game("scheduled")])).toEqual({ games: 4, live: 2 });
  });

  it("labels a chip with the league's abbreviation", () => {
    expect(leagueChipLabel("nba")).toBe("NBA");
  });

  it("says the full name, then the day's games and live ones when known", () => {
    expect(leagueChipSpoken("National Basketball Association")).toBe("National Basketball Association");
    expect(leagueChipSpoken("National Hockey League", { games: 1, live: 0 })).toBe("National Hockey League, 1 game");
    expect(leagueChipSpoken("National Basketball Association", { games: 7, live: 2 })).toBe(
      "National Basketball Association, 7 games, 2 live",
    );
  });

  const NAMES: Record<string, string> = { nhl: "National Hockey League", nba: "National Basketball Association" };
  const name = (id: string) => NAMES[id] ?? id;

  it("lists the shown leagues in order, the picked one selected", () => {
    const options = leagueOptions({ leagues: ["nba", "nhl"], picked: "nhl", name });
    expect(options.map((o) => [o.id, o.label, o.name, o.selected])).toEqual([
      ["nba", "NBA", "National Basketball Association", false],
      ["nhl", "NHL", "National Hockey League", true],
    ]);
    expect(pickedOption(options)?.id).toBe("nhl");
  });

  it("puts All first on Scores, with every league's games once all have loaded", () => {
    const counts = { nhl: { games: 12, live: 2 }, nba: { games: 9, live: 0 } };
    const all = leagueOptions({ leagues: ["nhl", "nba"], picked: "nhl", name, counts, all: { selected: true } });
    expect(all.map((o) => [o.id, o.selected])).toEqual([
      ["all", true],
      ["nhl", false],
      ["nba", false],
    ]);
    expect(all[0]).toMatchObject({ label: "All", name: "All leagues", count: { games: 21, live: 2 } });
    expect(pickedOption(all)?.id).toBe("all");
    const one = leagueOptions({ leagues: ["nhl", "nba"], picked: "nba", name, counts, all: { selected: false } });
    expect(pickedOption(one)).toMatchObject({ id: "nba", count: { games: 9, live: 0 } });
    // Until every league's day has loaded, All has no count.
    expect(
      leagueOptions({
        leagues: ["nhl", "nba"],
        picked: "nhl",
        name,
        counts: { nhl: counts.nhl },
        all: { selected: true },
      })[0].count,
    ).toBeUndefined();
  });

  it("shows the first league when the picked one is no longer shown", () => {
    expect(pickedOption(leagueOptions({ leagues: ["nba"], picked: "nhl", name }))?.id).toBe("nba");
  });

  it("adds up the day's games and live ones across leagues", () => {
    expect(sumCounts([])).toEqual({ games: 0, live: 0 });
    expect(
      sumCounts([
        { games: 3, live: 1 },
        { games: 2, live: 2, tournaments: true },
      ]),
    ).toEqual({ games: 5, live: 3 });
    expect(sumCounts([{ games: 3, live: 1 }, undefined])).toBeUndefined();
  });
});
