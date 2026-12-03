import { describe, expect, it } from "vitest";
import type { LeaderboardEntry, Player } from "../../domain";
import {
  favoriteEntries,
  favoritePlayerIds,
  favoritePlayersLabel,
  filterPlayers,
  isFavoritePlayer,
  leaguesWithFavoritePlayers,
  playerKey,
  surname,
  toggleFavoritePlayer,
} from "./favorite-players";

const scheffler: Player = { id: "9478", league: "pga", name: "Scottie Scheffler", country: "USA" };
const macintyre: Player = { id: "11378", league: "pga", name: "Robert MacIntyre" };

describe("favourite players", () => {
  it("stars and un-stars a player, keeping their name", () => {
    const one = toggleFavoritePlayer([], scheffler);
    expect(one).toEqual([{ league: "pga", id: "9478", name: "Scottie Scheffler" }]);
    const two = toggleFavoritePlayer(one, macintyre);
    expect(favoritePlayerIds("pga", two)).toEqual(["9478", "11378"]);
    expect(favoritePlayerIds("nhl", two)).toEqual([]);
    expect(isFavoritePlayer(two, scheffler)).toBe(true);
    expect(toggleFavoritePlayer(two, scheffler)).toEqual([{ league: "pga", id: "11378", name: "Robert MacIntyre" }]);
    expect(leaguesWithFavoritePlayers(two)).toEqual(["pga"]);
    expect(playerKey(scheffler)).toBe("pga:9478");
  });

  it("lists favourite players by surname, by league with more than one", () => {
    const pga = toggleFavoritePlayer(toggleFavoritePlayer([], scheffler), macintyre);
    expect(favoritePlayersLabel(pga)).toBe("Scheffler, MacIntyre");
    const lpga = toggleFavoritePlayer(pga, { id: "1", league: "lpga", name: "Lydia Ko" });
    expect(favoritePlayersLabel(lpga)).toBe("PGA: Scheffler, MacIntyre · LPGA: Ko");
    expect(surname("Ludvig Åberg")).toBe("Åberg");
  });

  it("searches players by every word typed, ignoring case and accents", () => {
    const rows = [scheffler, macintyre, { id: "2", league: "pga", name: "Ludvig Åberg" }].map((player) => ({ player }));
    expect(filterPlayers(rows, "").length).toBe(3);
    expect(filterPlayers(rows, "  mac ").map((r) => r.player.id)).toEqual(["11378"]);
    expect(filterPlayers(rows, "aberg").map((r) => r.player.id)).toEqual(["2"]);
    expect(filterPlayers(rows, "scottie scheff").map((r) => r.player.id)).toEqual(["9478"]);
    expect(filterPlayers(rows, "tiger")).toEqual([]);
  });

  it("finds the favourites on a leaderboard, in its order", () => {
    const entry = (player: Player): LeaderboardEntry => ({ player, state: "playing", rounds: [] });
    const t = { leaderboard: [entry(macintyre), entry({ ...scheffler, id: "1" }), entry(scheffler)] };
    expect(favoriteEntries(t, ["9478", "11378"]).map((e) => e.player.id)).toEqual(["11378", "9478"]);
  });
});
