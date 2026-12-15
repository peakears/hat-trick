import { describe, expect, it } from "vitest";
import type { Game, GameStatus, Probables } from "../../domain";
import { probablesFor, probablesLine, starterStatus } from "./probables";

const game = (away: string, home: string, status: GameStatus = "scheduled"): Game => {
  const side = (abbrev: string) => ({
    team: { id: abbrev, league: "nhl", name: `${abbrev} name`, abbrev },
    score: null,
  });
  return { id: "1", league: "nhl", startTime: "2026-12-09T00:00:00Z", status, home: side(home), away: side(away) };
};

const hill = { name: "Adin Hill", shortName: "A. Hill", sweaterNumber: 33, confirmed: false };
const fowler = { name: "Jacob Fowler", shortName: "J. Fowler", sweaterNumber: 32, confirmed: true };
const probables: Probables = {
  title: "Probable goalies",
  games: [
    { awayId: "VGK", homeId: "MTL", away: hill, home: fowler },
    { awayId: "ANA", homeId: "OTT", home: fowler },
  ],
};

describe("probablesFor", () => {
  it("finds a game's starters by its teams", () => {
    expect(probablesFor(game("VGK", "MTL"), probables)).toEqual(probables.games[0]);
    expect(probablesFor(game("ANA", "OTT"), probables)?.away).toBeUndefined();
  });

  it("does not mix up home and away", () => {
    expect(probablesFor(game("MTL", "VGK"), probables)).toBeUndefined();
  });

  it("is undefined once the game has started, and with nothing loaded", () => {
    expect(probablesFor(game("VGK", "MTL", "live"), probables)).toBeUndefined();
    expect(probablesFor(game("VGK", "MTL", "final"), probables)).toBeUndefined();
    expect(probablesFor(game("VGK", "MTL"), undefined)).toBeUndefined();
  });
});

describe("probablesLine", () => {
  it("lists the away starter first, as the card does", () => {
    const line = probablesLine(game("VGK", "MTL"), probables.games[0], probables.title);
    expect(line.shown).toBe("VGK A. Hill · MTL J. Fowler");
    expect(line.spoken).toBe("Probable goalies: VGK name, Adin Hill, expected; MTL name, Jacob Fowler, confirmed");
  });

  it("marks a starter not named yet", () => {
    const line = probablesLine(game("ANA", "OTT"), probables.games[1], probables.title);
    expect(line.shown).toBe("ANA TBD · OTT J. Fowler");
    expect(line.spoken).toContain("ANA name, not named yet");
  });
});

describe("starterStatus", () => {
  it("says whether the start is confirmed", () => {
    expect(starterStatus(hill)).toBe("Expected");
    expect(starterStatus(fowler)).toBe("Confirmed");
  });
});
