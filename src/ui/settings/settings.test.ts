import { describe, expect, it } from "vitest";
import { MemoryStore, SportsData } from "../../data";
import { AdapterRegistry } from "../../registry";
import {
  DEFAULT_SETTINGS,
  SETTINGS_KEY,
  colorSchemeOverride,
  loadSettings,
  parseSettings,
  saveSettings,
  type Settings,
} from "./settings";

describe("parseSettings", () => {
  it("returns defaults when nothing is stored", () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  it("has betting off, logos on, no favourite teams, reminders off, update checks on and TV region auto by default", () => {
    expect(DEFAULT_SETTINGS).toEqual({
      theme: "system",
      pureBlack: false,
      accent: "blue",
      showLogos: true,
      timeFormat: "auto",
      haptics: true,
      showBetting: false,
      favoriteTeams: [],
      remindersEnabled: false,
      reminderLeadMinutes: 30,
      liveScores: false,
      goalAlerts: true,
      quietHours: false,
      quietStart: 1380,
      quietEnd: 420,
      checkForUpdates: true,
      tvRegion: "auto",
      spoilerShield: false,
      spoilerScope: "all",
      standingsView: "division",
      onboardingComplete: false,
      league: "nhl",
      scoresAllLeagues: true,
      leagueOrder: [],
      hiddenLeagues: [],
      teamAlerts: {},
      favoritePlayers: [],
      playerAlerts: {},
    });
  });

  it("has quiet hours off, 11 pm to 7 am, by default, and drops a time that is not a minute of the day", () => {
    expect(DEFAULT_SETTINGS).toMatchObject({ quietHours: false, quietStart: 23 * 60, quietEnd: 7 * 60 });
    expect(parseSettings(JSON.stringify({ quietHours: true, quietStart: 1320, quietEnd: 1440 }))).toMatchObject({
      quietHours: true,
      quietStart: 1320,
      quietEnd: 7 * 60,
    });
  });

  it("has haptic feedback on by default, and reads a stored choice or a bad value", () => {
    expect(DEFAULT_SETTINGS.haptics).toBe(true);
    expect(parseSettings(JSON.stringify({ haptics: false })).haptics).toBe(false);
    expect(parseSettings(JSON.stringify({ haptics: "no" })).haptics).toBe(true);
  });

  it("returns defaults for corrupt JSON or a non-object, with setup done (something was stored)", () => {
    const returning = { ...DEFAULT_SETTINGS, onboardingComplete: true };
    expect(parseSettings("{not json")).toEqual(returning);
    expect(parseSettings("[]")).toEqual(returning);
    expect(parseSettings("null")).toEqual(returning);
    expect(parseSettings('"dark"')).toEqual(returning);
  });

  it("treats stored settings from before first-run setup as having done it", () => {
    expect(parseSettings(JSON.stringify({ theme: "dark" })).onboardingComplete).toBe(true);
    expect(parseSettings(JSON.stringify({ onboardingComplete: "no" })).onboardingComplete).toBe(true);
    expect(parseSettings(JSON.stringify({ onboardingComplete: false })).onboardingComplete).toBe(false);
    expect(parseSettings(null).onboardingComplete).toBe(false);
  });

  it("keeps valid fields and defaults only the bad or missing ones", () => {
    expect(parseSettings(JSON.stringify({ theme: "dark", showLogos: "no" }))).toEqual({
      theme: "dark",
      pureBlack: false,
      accent: "blue",
      showLogos: true,
      timeFormat: "auto",
      haptics: true,
      showBetting: false,
      favoriteTeams: [],
      remindersEnabled: false,
      reminderLeadMinutes: 30,
      liveScores: false,
      goalAlerts: true,
      quietHours: false,
      quietStart: 1380,
      quietEnd: 420,
      checkForUpdates: true,
      tvRegion: "auto",
      spoilerShield: false,
      spoilerScope: "all",
      standingsView: "division",
      onboardingComplete: true,
      league: "nhl",
      scoresAllLeagues: true,
      leagueOrder: [],
      hiddenLeagues: [],
      teamAlerts: {},
      favoritePlayers: [],
      playerAlerts: {},
    });
    expect(parseSettings(JSON.stringify({ theme: "purple", showBetting: true }))).toEqual({
      theme: "system",
      pureBlack: false,
      accent: "blue",
      showLogos: true,
      timeFormat: "auto",
      haptics: true,
      showBetting: true,
      favoriteTeams: [],
      remindersEnabled: false,
      reminderLeadMinutes: 30,
      liveScores: false,
      goalAlerts: true,
      quietHours: false,
      quietStart: 1380,
      quietEnd: 420,
      checkForUpdates: true,
      tvRegion: "auto",
      spoilerShield: false,
      spoilerScope: "all",
      standingsView: "division",
      onboardingComplete: true,
      league: "nhl",
      scoresAllLeagues: true,
      leagueOrder: [],
      hiddenLeagues: [],
      teamAlerts: {},
      favoritePlayers: [],
      playerAlerts: {},
    });
  });

  it("keeps pure black and the accent, and defaults unknown values", () => {
    expect(parseSettings(JSON.stringify({ pureBlack: true, accent: "teal" }))).toMatchObject({
      pureBlack: true,
      accent: "teal",
    });
    expect(parseSettings(JSON.stringify({ pureBlack: "yes", accent: "chartreuse" }))).toMatchObject({
      pureBlack: false,
      accent: "blue",
    });
  });

  it("keeps a valid reminder lead and defaults an unknown one to 30 minutes", () => {
    expect(parseSettings(JSON.stringify({ reminderLeadMinutes: 60 })).reminderLeadMinutes).toBe(60);
    expect(parseSettings(JSON.stringify({ reminderLeadMinutes: 7 })).reminderLeadMinutes).toBe(30);
    expect(parseSettings(JSON.stringify({ reminderLeadMinutes: "15" })).reminderLeadMinutes).toBe(30);
    expect(parseSettings(JSON.stringify({ liveScores: "yes", goalAlerts: 0 }))).toMatchObject({
      liveScores: false,
      goalAlerts: true,
      quietHours: false,
      quietStart: 1380,
      quietEnd: 420,
    });
  });

  it("keeps stored favourite teams with their league, drops duplicates, and defaults a bad value to none", () => {
    // Bare ids were saved by a version before favourites had a league: they are the NHL's.
    expect(
      parseSettings(JSON.stringify({ favoriteTeams: ["TOR", "MTL", "nhl:TOR", "nba:BOS"] })).favoriteTeams,
    ).toEqual(["nhl:TOR", "nhl:MTL", "nba:BOS"]);
    expect(parseSettings(JSON.stringify({ favoriteTeams: "TOR" })).favoriteTeams).toEqual([]);
    expect(parseSettings(JSON.stringify({ favoriteTeams: ["TOR", 7] })).favoriteTeams).toEqual([]);
  });

  it("keeps a valid TV region and defaults an unknown one to auto", () => {
    expect(DEFAULT_SETTINGS.tvRegion).toBe("auto");
    expect(parseSettings(JSON.stringify({ tvRegion: "CA" })).tvRegion).toBe("CA");
    expect(parseSettings(JSON.stringify({ tvRegion: "US" })).tvRegion).toBe("US");
    expect(parseSettings(JSON.stringify({ tvRegion: "GB" })).tvRegion).toBe("auto");
    expect(parseSettings(JSON.stringify({ tvRegion: 1 })).tvRegion).toBe("auto");
  });

  it("has the spoiler shield off by default and keeps a stored value", () => {
    expect(DEFAULT_SETTINGS.spoilerShield).toBe(false);
    expect(parseSettings(JSON.stringify({ spoilerShield: true })).spoilerShield).toBe(true);
    expect(parseSettings(JSON.stringify({ spoilerShield: "yes" })).spoilerShield).toBe(false);
    expect(DEFAULT_SETTINGS.timeFormat).toBe("auto");
    expect(parseSettings(JSON.stringify({ timeFormat: "24h" })).timeFormat).toBe("24h");
    expect(parseSettings(JSON.stringify({ timeFormat: "military" })).timeFormat).toBe("auto");
    expect(DEFAULT_SETTINGS.spoilerScope).toBe("all");
    expect(parseSettings(JSON.stringify({ spoilerScope: "favorites" })).spoilerScope).toBe("favorites");
    expect(parseSettings(JSON.stringify({ spoilerScope: "mine" })).spoilerScope).toBe("all");
  });

  it("defaults the standings view to Division and keeps a stored one", () => {
    expect(parseSettings(JSON.stringify({ standingsView: "league" })).standingsView).toBe("league");
    expect(parseSettings(JSON.stringify({ standingsView: "wild" })).standingsView).toBe("division");
  });

  it("drops unknown fields", () => {
    expect(parseSettings(JSON.stringify({ ...DEFAULT_SETTINGS, old: 1 }))).toEqual(DEFAULT_SETTINGS);
  });
});

describe("loadSettings / saveSettings", () => {
  it("round-trips through a store", async () => {
    const store = new MemoryStore();
    const settings: Settings = {
      theme: "light",
      pureBlack: true,
      accent: "purple",
      showLogos: false,
      timeFormat: "24h",
      haptics: false,
      showBetting: true,
      favoriteTeams: ["nhl:TOR", "nba:BOS"],
      remindersEnabled: true,
      reminderLeadMinutes: 15,
      liveScores: true,
      goalAlerts: false,
      quietHours: true,
      quietStart: 1320,
      quietEnd: 390,
      checkForUpdates: false,
      tvRegion: "CA",
      spoilerShield: true,
      spoilerScope: "favorites",
      standingsView: "conference",
      onboardingComplete: true,
      league: "nba",
      scoresAllLeagues: false,
      leagueOrder: ["nfl", "nhl", "nba"],
      hiddenLeagues: ["nba"],
      teamAlerts: { "nhl:TOR": { live: false } },
      favoritePlayers: [{ league: "pga", id: "9478", name: "Scottie Scheffler" }],
      playerAlerts: { "pga:9478": { reminders: false } },
    };
    await saveSettings(store, settings);
    expect(await loadSettings(store)).toEqual(settings);
  });

  it("keeps the alerts switched off per team, dropping an entry it cannot read rather than the whole setting", () => {
    const parsed = parseSettings(
      JSON.stringify({
        teamAlerts: { "nhl:TOR": { live: false }, "nba:BOS": { reminders: "nope" }, "nhl:MTL": {} },
      }),
    ).teamAlerts;
    expect(parsed).toEqual({ "nhl:TOR": { live: false } });
    expect(parseSettings(JSON.stringify({ teamAlerts: [1, 2] })).teamAlerts).toEqual({});
  });

  it("keeps favourite players, dropping one it cannot read and repeats", () => {
    const parsed = parseSettings(
      JSON.stringify({
        favoritePlayers: [
          { league: "pga", id: "9478", name: "Scottie Scheffler" },
          { league: "pga", id: "11378" },
          { league: "pga", id: "9478", name: "Scottie Scheffler" },
        ],
      }),
    );
    expect(parsed.favoritePlayers).toEqual([{ league: "pga", id: "9478", name: "Scottie Scheffler" }]);
    expect(parseSettings(JSON.stringify({ favoritePlayers: "x" })).favoritePlayers).toEqual([]);
  });

  it("shows every league on Scores unless one was picked there", () => {
    expect(DEFAULT_SETTINGS.scoresAllLeagues).toBe(true);
    expect(parseSettings(JSON.stringify({ scoresAllLeagues: false })).scoresAllLeagues).toBe(false);
    expect(parseSettings(JSON.stringify({ scoresAllLeagues: "no" })).scoresAllLeagues).toBe(true);
  });

  it("shows every league in the app's order until leagues are chosen, and drops a bad list", () => {
    expect(DEFAULT_SETTINGS.leagueOrder).toEqual([]);
    expect(DEFAULT_SETTINGS.hiddenLeagues).toEqual([]);
    expect(parseSettings(JSON.stringify({ hiddenLeagues: ["nba"] })).hiddenLeagues).toEqual(["nba"]);
    expect(parseSettings(JSON.stringify({ hiddenLeagues: "nba", leagueOrder: [1] }))).toMatchObject({
      hiddenLeagues: [],
      leagueOrder: [],
    });
  });

  it("falls back to defaults, with setup done, when the store throws", async () => {
    const store = new MemoryStore();
    store.get = () => Promise.reject(new Error("disk"));
    expect(await loadSettings(store)).toEqual({ ...DEFAULT_SETTINGS, onboardingComplete: true });
  });

  it("shows first-run setup only on a fresh install", async () => {
    expect((await loadSettings(new MemoryStore())).onboardingComplete).toBe(false);
  });

  it("skips first-run setup for someone who used the app but never changed a setting", async () => {
    const store = new MemoryStore();
    await store.set("cache:v3:standings", "{}");
    expect(await loadSettings(store)).toEqual({ ...DEFAULT_SETTINGS, onboardingComplete: true });
  });

  it("is stored outside the cache, so prune() leaves it alone", async () => {
    const store = new MemoryStore();
    await saveSettings(store, { ...DEFAULT_SETTINGS, theme: "dark" });
    await new SportsData({ registry: new AdapterRegistry(), store }).prune(0);
    expect(await store.get(SETTINGS_KEY)).not.toBeNull();
    expect(SETTINGS_KEY.startsWith("cache:")).toBe(false);
  });
});

describe("colorSchemeOverride", () => {
  it("maps system to auto and passes light/dark through", () => {
    expect(colorSchemeOverride("system")).toBe("auto");
    expect(colorSchemeOverride("light")).toBe("light");
    expect(colorSchemeOverride("dark")).toBe("dark");
  });
});
