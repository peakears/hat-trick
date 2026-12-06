import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DiagnosticsLog, MemoryStore, SportsData } from "../data";
import { AdapterRegistry } from "../registry";
import { NewsError, NewsReader } from "./reader";
import { NEWS_SOURCES, newsSourcesFor } from "./sources";

// The fixtures were recorded on 2026-12-04 around 11:30 pm Eastern (see news.test.ts).
const RECORDED = Date.UTC(2026, 11, 5, 4, 30);

function feed(id: string): string {
  return readFileSync(join(__dirname, "__fixtures__", `${id}-2026-12-04.xml`), "utf8");
}

/** Answers each source's URL with its fixture, except those in `fail` (a status, or a thrown network error). */
function fakeFetch(fail: Record<string, number | "network" | "html"> = {}): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = String(input);
    const source = NEWS_SOURCES.find((s) => s.url === url);
    if (!source) return new Response("", { status: 404 });
    const how = fail[source.id];
    if (how === "network") throw new TypeError("Network request failed");
    if (how === "html") return new Response("<!DOCTYPE html><html><body>Moved</body></html>", { status: 200 });
    if (typeof how === "number") return new Response("", { status: how });
    return new Response(feed(source.id), { status: 200 });
  }) as typeof fetch;
}

describe("NewsReader", () => {
  it("reads and merges every NHL feed, and has none for a league without sources", async () => {
    const reader = new NewsReader({ fetch: fakeFetch(), now: () => RECORDED });
    const stories = await reader.read("nhl", { onWarning: () => {} });
    expect(stories.length).toBeGreaterThan(50);
    expect(new Set(stories.map((s) => s.lead.sourceId)).size).toBe(newsSourcesFor("nhl").length);
    expect(reader.hasNews("nhl")).toBe(true);
    expect(reader.hasNews("mlb")).toBe(false);
    expect(await reader.read("mlb")).toEqual([]);
  });

  it("leaves out a feed that fails, with a warning naming it, and shows the rest", async () => {
    const warnings: string[] = [];
    const reader = new NewsReader({
      fetch: fakeFetch({ espn: 503, yahoo: "network", hockeynews: "html" }),
      now: () => RECORDED,
    });
    const stories = await reader.read("nhl", { onWarning: (w) => warnings.push(w.message) });
    expect(stories.length).toBeGreaterThan(20);
    expect(
      stories.some((s) => [s.lead, ...s.also].some((i) => ["espn", "yahoo", "hockeynews"].includes(i.sourceId))),
    ).toBe(false);
    expect(warnings).toEqual([
      "Yahoo Sports left out: Network request failed",
      "ESPN left out: returned 503",
      "The Hockey News left out: did not return a feed",
    ]);
  });

  it("fails only when every feed fails", async () => {
    const all = Object.fromEntries(newsSourcesFor("nhl").map((s) => [s.id, 500 as const]));
    const reader = new NewsReader({ fetch: fakeFetch(all), now: () => RECORDED });
    await expect(reader.read("nhl", { onWarning: () => {} })).rejects.toBeInstanceOf(NewsError);
  });

  it("times out a feed that never answers", async () => {
    const hang = ((_: RequestInfo | URL, init?: RequestInit) =>
      new Promise((_, reject) =>
        init?.signal?.addEventListener("abort", () => reject(new Error("Aborted"))),
      )) as typeof fetch;
    const warnings: string[] = [];
    const reader = new NewsReader({ fetch: hang, timeoutMs: 5, now: () => RECORDED, sources: [NEWS_SOURCES[0]!] });
    await expect(reader.read("nhl", { onWarning: (w) => warnings.push(w.message) })).rejects.toThrow(/timed out/);
    expect(warnings).toEqual(["Daily Faceoff left out: timed out after 5 ms"]);
  });
});

describe("SportsData news", () => {
  it("caches a league's news, logs a failed feed, and falls back to the last news when all fail", async () => {
    const store = new MemoryStore();
    const log = new DiagnosticsLog(store);
    let now = RECORDED;
    let fail: Record<string, number> = { espn: 503 };
    const news = new NewsReader({ fetch: (i, o) => fakeFetch(fail)(i, o), now: () => now });
    const data = new SportsData({ registry: new AdapterRegistry(), store, log, news, now: () => now });

    const first = await data.getNews("nhl");
    expect(first.meta.source).toBe("network");
    expect(first.meta.warnings).toEqual(["ESPN left out: returned 503"]);
    expect((await data.getNews("nhl")).meta.source).toBe("cache");
    await new Promise((r) => setTimeout(r, 0));
    expect((await log.list()).map((e) => [e.kind, e.key, e.message])).toEqual([
      ["warning", "nhl:news", "ESPN left out: returned 503"],
    ]);

    fail = Object.fromEntries(newsSourcesFor("nhl").map((s) => [s.id, 500]));
    now += 31 * 60 * 1000;
    const offline = await data.getNews("nhl");
    expect(offline.data).toEqual(first.data);
    expect(offline.meta.error).toMatch(/No news feed could be read/);
    expect(data.hasNews("nhl")).toBe(true);
    expect(data.hasNews("mlb")).toBe(false);
  });
});
