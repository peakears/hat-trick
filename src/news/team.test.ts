import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Team } from "../domain";
import { mergeNews } from "./merge";
import { NewsReader } from "./reader";
import { parseFeed } from "./rss";
import { NEWS_SOURCES, NEWS_TEAM_ALIASES, newsSourcesFor, teamNewsSourcesFor } from "./sources";
import { mentions, teamStories, teamTerms } from "./team";

// The league feeds were recorded at 4:30 UTC on 2026-12-05, the team feeds half an hour later.
const NOW = Date.UTC(2026, 11, 5, 5, 0);
/** The recorded feed for source `id` (`<id>-<recording date>.xml`). */
function feed(id: string): string {
  const dir = join(__dirname, "__fixtures__");
  const file = readdirSync(dir).find((f) => f.startsWith(`${id}-`) && f.endsWith(".xml"));
  if (!file) throw new Error(`No fixture for ${id}`);
  return readFileSync(join(dir, file), "utf8");
}

const team = (id: string, name: string, shortName: string): Team => ({
  id,
  league: "nhl",
  name,
  shortName,
  abbrev: id,
});
const TEAMS = [
  team("TOR", "Toronto Maple Leafs", "Maple Leafs"),
  team("MTL", "Montréal Canadiens", "Canadiens"),
  team("EDM", "Edmonton Oilers", "Oilers"),
  team("WPG", "Winnipeg Jets", "Jets"),
  team("NYR", "New York Rangers", "Rangers"),
  team("NYI", "New York Islanders", "Islanders"),
  team("DET", "Detroit Red Wings", "Red Wings"),
  team("VGK", "Vegas Golden Knights", "Golden Knights"),
  team("MIN", "Minnesota Wild", "Wild"),
  team("CBJ", "Columbus Blue Jackets", "Blue Jackets"),
];
const terms = (id: string) =>
  teamTerms(
    TEAMS.find((t) => t.id === id)!,
    TEAMS,
    NEWS_TEAM_ALIASES.nhl?.[id],
  );

describe("teamTerms", () => {
  it("names a team by nickname, its last word, its city when it is the only team there, and aliases", () => {
    expect(terms("TOR")).toEqual(["Maple Leafs", "Leafs", "Toronto"]);
    expect(terms("MTL")).toEqual(["Canadiens", "Montréal", "Habs"]);
    expect(terms("DET")).toEqual(["Red Wings", "Wings", "Detroit"]);
    expect(terms("CBJ")).toEqual(["Blue Jackets", "Jackets", "Columbus"]);
    // Two teams in New York: neither is named by the city.
    expect(terms("NYR")).toEqual(["Rangers"]);
    expect(terms("NYI")).toEqual(["Islanders", "Isles"]);
    // A nickname with no other word, and none from the league: its name's last word.
    expect(teamTerms({ id: "X", name: "Utah Mammoth" }, [])).toEqual(["Mammoth", "Utah"]);
  });

  it("matches whole words in the headline's own capitals, accents or not", () => {
    expect(mentions("Habs headlines: Montreal offence stalls", terms("MTL"))).toBe(true);
    expect(mentions("Wild's Hughes extends point streak", terms("MIN"))).toBe(true);
    expect(mentions("A wild night in Calgary", terms("MIN"))).toBe(false);
    expect(mentions("Leafsfan blog roundup", terms("TOR"))).toBe(false);
    expect(mentions("Torontonians react", terms("TOR"))).toBe(false);
  });
});

describe("team sources", () => {
  it("lists each team feed under its team, never with the league's outlets", () => {
    expect(teamNewsSourcesFor("nhl", ["MTL", "TOR"]).map((s) => s.id)).toEqual(["leafsnation", "habseotp"]);
    expect(newsSourcesFor("nhl").some((s) => s.team)).toBe(false);
    expect(teamNewsSourcesFor("nhl", ["BOS"])).toEqual([]);
  });

  it("reads every team feed recorded, with the SB Nation sites' blank line before the XML", () => {
    for (const s of NEWS_SOURCES.filter((x) => x.team)) {
      const xml = feed(s.id);
      const { items, invalid } = parseFeed(xml, s, NOW);
      expect(invalid, s.id).toBe(0);
      expect(items.length, s.id).toBeGreaterThan(0);
    }
    expect(feed("habseotp").startsWith("\n")).toBe(true);
  });
});

describe("teamStories", () => {
  const league = () =>
    mergeNews(
      newsSourcesFor("nhl").flatMap((s) => parseFeed(feed(s.id), s, NOW).items),
      NOW,
    );

  it("keeps the team feed's headlines and the league's stories that name the team", () => {
    const leafs = parseFeed(
      feed("leafsnation"),
      NEWS_SOURCES.find((s) => s.id === "leafsnation")!,
      NOW,
    ).items;
    const stories = teamStories(league(), leafs, [terms("TOR")], NOW);
    const all = stories.flatMap((s) => [s.lead, ...s.also]);
    expect(all.filter((i) => i.sourceId === "leafsnation")).toHaveLength(leafs.length);
    // From the league's outlets, only those naming the Leafs.
    const others = all.filter((i) => i.sourceId !== "leafsnation");
    expect(others.length).toBeGreaterThan(0);
    for (const i of others) {
      const story = stories.find((s) => s.lead === i || s.also.includes(i))!;
      const named = [story.lead, ...story.also].some(
        (x) => x.sourceId === "leafsnation" || mentions(x.title, terms("TOR")),
      );
      expect(named, i.title).toBe(true);
    }
    expect(all.some((i) => /Tarasenko/.test(i.title))).toBe(false);
  });

  it("covers several teams at once, for Your teams", () => {
    const stories = teamStories(league(), [], [terms("NYR"), terms("WPG")], NOW);
    const titles = stories.map((s) => s.lead.title).join(" | ");
    expect(titles).toMatch(/Tarasenko/);
    expect(titles).toMatch(/Niederreiter|Lyubushkin/);
  });
});

describe("NewsReader team feeds", () => {
  it("reads only the asked teams' feeds", async () => {
    const asked: string[] = [];
    const fetchFeed = (async (input: RequestInfo | URL) => {
      const url = String(input);
      asked.push(url);
      const s = NEWS_SOURCES.find((x) => x.url === url)!;
      return new Response(feed(s.id), { status: 200 });
    }) as typeof fetch;
    const reader = new NewsReader({ fetch: fetchFeed, now: () => NOW });
    const items = await reader.readTeams("nhl", ["EDM", "BOS"]);
    expect(asked).toEqual(["https://oilersnation.com/feed/"]);
    expect(new Set(items.map((i) => i.sourceId))).toEqual(new Set(["oilersnation"]));
    expect(reader.hasTeamNews("nhl", "EDM")).toBe(true);
    expect(reader.hasTeamNews("nhl", "BOS")).toBe(false);
    expect(await reader.readTeams("nhl", ["BOS"])).toEqual([]);
  });
});
