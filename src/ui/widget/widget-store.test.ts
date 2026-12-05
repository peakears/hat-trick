import { describe, expect, it } from "vitest";
import { MemoryStore } from "../../data/store";
import { removeWidgetTeam, setWidgetTeam, widgetTeam } from "./widget-store";

describe("widget store", () => {
  it("keeps each widget's team by id, with its league", async () => {
    const store = new MemoryStore();
    await setWidgetTeam(store, 12, { league: "nhl", teamId: "BOS" });
    await setWidgetTeam(store, 13, { league: "nba", teamId: "BOS" });
    expect(await widgetTeam(store, 12)).toEqual({ league: "nhl", teamId: "BOS" });
    expect(await widgetTeam(store, 13)).toEqual({ league: "nba", teamId: "BOS" });
    expect(await widgetTeam(store, 14)).toBeUndefined();
  });

  it("changes a widget's team, and forgets a removed widget", async () => {
    const store = new MemoryStore();
    await setWidgetTeam(store, 12, { league: "nhl", teamId: "BOS" });
    await setWidgetTeam(store, 12, { league: "nfl", teamId: "KC" });
    expect(await widgetTeam(store, 12)).toEqual({ league: "nfl", teamId: "KC" });
    await removeWidgetTeam(store, 12);
    await removeWidgetTeam(store, 99);
    expect(await widgetTeam(store, 12)).toBeUndefined();
  });

  it("survives a broken entry or a broken key", async () => {
    const store = new MemoryStore();
    await store.set("widgets:v1", JSON.stringify({ 1: { league: "nhl" }, 2: { league: "nhl", teamId: "TOR" } }));
    expect(await widgetTeam(store, 1)).toBeUndefined();
    expect(await widgetTeam(store, 2)).toEqual({ league: "nhl", teamId: "TOR" });
    await store.set("widgets:v1", "not json");
    expect(await widgetTeam(store, 2)).toBeUndefined();
    await setWidgetTeam(store, 3, { league: "nhl", teamId: "MTL" });
    expect(await widgetTeam(store, 3)).toEqual({ league: "nhl", teamId: "MTL" });
  });
});
