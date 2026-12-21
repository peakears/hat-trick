import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { colorsFor, contrastRatio, type Scheme } from "./palette";
import { teamAccent } from "./team-colors";
import { TEAM_COLORS } from "./team-colors-data";

const SCHEMES: Scheme[] = ["light", "dark", "black"];
const fixture = (path: string) => JSON.parse(readFileSync(new URL(`../../adapters/${path}`, import.meta.url), "utf8"));

describe("team colours", () => {
  it("are all #rrggbb, a main and an alternate each", () => {
    for (const [key, colors] of Object.entries(TEAM_COLORS)) {
      expect(colors, key).toHaveLength(2);
      for (const color of colors) expect(color, key).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it("cover every team of the NHL, NBA and NFL (32, 30 and 32)", () => {
    const count = (league: string) => Object.keys(TEAM_COLORS).filter((k) => k.startsWith(`${league}:`)).length;
    expect([count("nhl"), count("nba"), count("nfl")]).toEqual([32, 30, 32]);
  });

  it("have an entry for every team in the recorded standings, under the app's team ids", () => {
    const nhl: { teamAbbrev: { default: string } }[] = fixture("nhl/__fixtures__/standings-now.json").standings;
    expect(nhl.length).toBeGreaterThan(0);
    for (const t of nhl) expect(TEAM_COLORS[`nhl:${t.teamAbbrev.default}`], t.teamAbbrev.default).toBeDefined();
    for (const [league, file] of [
      ["nba", "nba/__fixtures__/standings-now.json"],
      ["nfl", "nfl/__fixtures__/standings-now.json"],
    ]) {
      const ids: string[] = [];
      const walk = (node: any) => {
        if (node?.team?.abbreviation) ids.push(node.team.abbreviation);
        for (const child of Object.values(node ?? {})) if (child && typeof child === "object") walk(child);
      };
      walk(fixture(file));
      expect(ids.length, league).toBeGreaterThan(0);
      for (const id of ids) expect(TEAM_COLORS[`${league}:${id}`], `${league}:${id}`).toBeDefined();
    }
  });

  it("give every team a mark that reads on the card in every scheme", () => {
    for (const scheme of SCHEMES) {
      const card = colorsFor(scheme, "blue").card;
      for (const key of Object.keys(TEAM_COLORS)) {
        const [league, id] = key.split(":");
        const mark = teamAccent(league, id, card);
        expect(mark, `${key} on ${scheme}`).toMatch(/^#[0-9a-f]{6}$/);
        expect(contrastRatio(mark!, card), `${key} on ${scheme}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it("use the alternate when the main colour is lost on the card", () => {
    // The Bruins' black on a dark card is gold; on a white card the black reads.
    expect(teamAccent("nhl", "BOS", colorsFor("dark", "blue").card)).toBe("#fdb71a");
    expect(teamAccent("nhl", "BOS", colorsFor("light", "blue").card)).toBe("#231f20");
  });

  it("lighten a dark main colour that has no alternate to fall back on, keeping its hue", () => {
    // Colorado's burgundy on a dark card (its alternate, a dark blue, is lost too): a lighter red, not blue or grey.
    const mark = teamAccent("nhl", "COL", colorsFor("dark", "blue").card)!;
    expect(mark).not.toBe(TEAM_COLORS["nhl:COL"][0]);
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(mark.slice(i, i + 2), 16));
    expect(r).toBeGreaterThan(g);
    expect(r).toBeGreaterThan(b);
  });

  it("have nothing for a team or league with no colours", () => {
    expect(teamAccent("pwhl", "TOR", "#ffffff")).toBeUndefined();
    expect(teamAccent("nhl", "XXX", "#ffffff")).toBeUndefined();
  });
});
