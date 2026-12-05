import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { articleKey, headlineWords, mergeNews, sameStory } from "./merge";
import { cleanTitle, feedImage, isArticleUrl, NEWS_MAX_AGE, onSourceSite, parseFeed, parseFeedDate } from "./rss";
import { NEWS_SOURCES, newsSourcesFor } from "./sources";
import type { NewsItem, NewsSource } from "./types";
import { decodeEntities, element, parseXml, textOf } from "./xml";

// The league outlets' feeds, recorded on 2026-12-04 around 11:30 pm Eastern, article text removed (see sources.ts).
const LEAGUE_SOURCES = newsSourcesFor("nhl");
const RECORDED = Date.UTC(2026, 11, 5, 4, 30);

/** The recorded feed for source `id` (`<id>-<recording date>.xml`). */
function fixture(id: string): string {
  const dir = join(__dirname, "__fixtures__");
  const file = readdirSync(dir).find((f) => f.startsWith(`${id}-`) && f.endsWith(".xml"));
  if (!file) throw new Error(`No fixture for ${id}`);
  return readFileSync(join(dir, file), "utf8");
}

function source(id: string): NewsSource {
  return NEWS_SOURCES.find((s) => s.id === id)!;
}

function allItems(now = RECORDED): NewsItem[] {
  return LEAGUE_SOURCES.flatMap((s) => parseFeed(fixture(s.id), s, now).items);
}

describe("parseXml", () => {
  it("reads CDATA, entities and attributes, after whitespace before the declaration", () => {
    const root = parseXml(
      `\n  <?xml version="1.0"?><!-- note --><rss><channel><item a="1 > 0" b='x'>` +
        `<title><![CDATA[Sabres&#8217; <b>win</b>]]></title><link> https://x.com/a </link>` +
        `<t2>Leafs &amp; Habs &rsquo;26 &#x2014; &bogus;</t2><empty/></item></channel></rss>`,
    );
    const item = element(element(element(root, "rss")!, "channel")!, "item")!;
    expect(item.attrs).toEqual({ a: "1 > 0", b: "x" });
    expect(textOf(element(item, "title"))).toBe("Sabres&#8217; <b>win</b>");
    expect(textOf(element(item, "link"))).toBe("https://x.com/a");
    expect(textOf(element(item, "t2"))).toBe("Leafs & Habs ’26 — &bogus;");
    expect(element(item, "empty")).toMatchObject({ children: [] });
  });

  it("shrugs off a stray closing tag and a closing tag with a space", () => {
    const root = parseXml("<a><b>one</c></b ><d>two</d></a>");
    const a = element(root, "a")!;
    expect(textOf(element(a, "b"))).toBe("one");
    expect(textOf(element(a, "d"))).toBe("two");
  });

  it("decodes a headline's entities once more and drops its tags", () => {
    expect(decodeEntities("A &amp;amp; B")).toBe("A &amp; B");
    expect(cleanTitle("Sabres&#8217; <b>win</b>\n  big")).toBe("Sabres’ win big");
  });
});

describe("parseFeedDate", () => {
  it("reads RSS dates with any zone, and Atom's ISO dates", () => {
    const at = Date.UTC(2026, 11, 4, 23, 21, 18);
    expect(parseFeedDate("Fri, 4 Dec 2026 18:21:18 EST")).toBe(at);
    expect(parseFeedDate("Fri, 04 Dec 2026 23:21:18 +0000")).toBe(at);
    expect(parseFeedDate("Fri, 04 Dec 2026 23:21:18 GMT")).toBe(at);
    expect(parseFeedDate("04 Dec 26 15:21:18 PST")).toBe(at);
    expect(parseFeedDate("2026-12-04T23:21:18Z")).toBe(at);
    expect(parseFeedDate("2026-12-04T18:21:18.000-05:00")).toBe(at);
  });

  it("gives up on a date it cannot read", () => {
    expect(parseFeedDate("")).toBeUndefined();
    expect(parseFeedDate("yesterday")).toBeUndefined();
    expect(parseFeedDate("Fri, 04 Foo 2026 23:21:18 GMT")).toBeUndefined();
    expect(parseFeedDate("Fri, 04 Dec 2026 23:21:18 XYZ")).toBeUndefined();
  });
});

describe("links", () => {
  it("opens only whole https links on the outlet's own site and paths", () => {
    expect(isArticleUrl("https://www.espn.com/nhl/story/_/id/1")).toBe(true);
    expect(isArticleUrl("http://www.espn.com/nhl/story")).toBe(false);
    expect(isArticleUrl("javascript:alert(1)")).toBe(false);
    expect(isArticleUrl("https://www.espn.com/nhl/a b")).toBe(false);
    const espn = source("espn");
    expect(onSourceSite("https://www.espn.com/nhl/story/_/id/1", espn)).toBe(true);
    expect(onSourceSite("https://www.espn.com/college-sports/story/_/id/1", espn)).toBe(false);
    expect(onSourceSite("https://espn.com.evil.net/nhl/story", espn)).toBe(false);
    expect(onSourceSite("https://sports.yahoo.com/nhl/articles/x", source("yahoo"))).toBe(true);
  });
});

describe("parseFeed", () => {
  it("reads every recorded feed, each link on the outlet's site, nothing older than three days", () => {
    for (const s of LEAGUE_SOURCES) {
      const { items, invalid } = parseFeed(fixture(s.id), s, RECORDED);
      expect(items.length, s.id).toBeGreaterThan(5);
      expect(invalid, s.id).toBe(0);
      for (const item of items) {
        expect(item.title, s.id).not.toBe("");
        expect(item.title, s.id).not.toMatch(/&#?\w+;|<\w/);
        expect(isArticleUrl(item.url) && onSourceSite(item.url, s), item.url).toBe(true);
        expect(RECORDED - Date.parse(item.publishedAt), item.url).toBeLessThanOrEqual(NEWS_MAX_AGE);
      }
    }
  });

  it("leaves out Sportsnet's collection pages and ESPN's college stories", () => {
    const sportsnet = parseFeed(fixture("sportsnet"), source("sportsnet"), RECORDED).items;
    expect(sportsnet.some((i) => i.url.includes("sn-collection"))).toBe(false);
    const espn = parseFeed(fixture("espn"), source("espn"), RECORDED).items;
    expect(espn.some((i) => i.title.startsWith("Parents of ASU hockey player"))).toBe(false);
    expect(espn.some((i) => i.title.startsWith("'Got lucky'"))).toBe(true);
  });

  it("drops everything once it is all too old", () => {
    expect(parseFeed(fixture("dailyfaceoff"), source("dailyfaceoff"), RECORDED + 5 * NEWS_MAX_AGE).items).toEqual([]);
  });

  it("reads Atom, and counts items it cannot read", () => {
    const atom = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom">
      <entry><title>Leafs win</title><link rel="replies" href="https://example.com/c"/>
        <link href="https://example.com/a"/><updated>2026-12-05T01:00:00Z</updated></entry>
      <entry><title>No link</title><updated>2026-12-05T01:00:00Z</updated></entry>
      <entry><title>Bad date</title><link href="https://example.com/b"/><updated>soon</updated></entry></feed>`;
    const s: NewsSource = { id: "ex", name: "Example", url: "https://www.example.com/feed", league: "nhl" };
    expect(parseFeed(atom, s, RECORDED)).toEqual({
      items: [
        {
          title: "Leafs win",
          url: "https://example.com/a",
          publishedAt: "2026-12-05T01:00:00.000Z",
          sourceId: "ex",
          sourceName: "Example",
        },
      ],
      invalid: 2,
    });
  });
});

describe("photos", () => {
  const imageOf = (xml: string) => feedImage(element(parseXml(xml), "item")!);

  it("reads each outlet's photo from its feed, and none from ESPN and Yahoo, which send none", () => {
    const withPhotos = (id: string) => {
      const items = parseFeed(fixture(id), source(id), RECORDED).items;
      return items.filter((i) => i.image).length / items.length;
    };
    expect(withPhotos("dailyfaceoff")).toBe(1); // media:content
    expect(withPhotos("hockeynews")).toBe(1); // media:content, another host (its CDN)
    expect(withPhotos("sportsnet")).toBeGreaterThan(0.8);
    expect(withPhotos("espn")).toBe(0);
    expect(withPhotos("yahoo")).toBe(0);
    for (const s of LEAGUE_SOURCES) {
      for (const i of parseFeed(fixture(s.id), s, RECORDED).items) {
        if (i.image) expect(isArticleUrl(i.image), i.image).toBe(true);
      }
    }
  });

  it("skips a photo the feed says is over 1 MB (CBS's full-size PNGs), and takes a smaller one", () => {
    const cbs = (league: string) => {
      const src = newsSourcesFor(league).find((s) => s.id === `${league}-cbs`)!;
      return parseFeed(fixture(src.id), src, Date.UTC(2026, 11, 5, 5, 10)).items;
    };
    // The NBA feed's photos were all over 1 MB that night (the Sixers' one is 3.7 MB); half the NFL feed's were under.
    expect(cbs("nba").some((i) => i.image)).toBe(false);
    expect(cbs("nfl").some((i) => i.image)).toBe(true);
    expect(
      imageOf(
        `<item><enclosure url="https://a.com/big.png" type="image/png" length="3753331"/>` +
          `<media:thumbnail url="https://a.com/small.jpg"/></item>`,
      ),
    ).toBe("https://a.com/small.jpg");
  });

  it("takes only https images, from a media:group too, and never an audio or video enclosure", () => {
    expect(imageOf(`<item><media:content url="http://a.com/p.jpg" medium="image"/></item>`)).toBeUndefined();
    expect(imageOf(`<item><enclosure url="https://a.com/clip.mp3" type="audio/mpeg"/></item>`)).toBeUndefined();
    expect(imageOf(`<item><media:content url="https://a.com/clip.mp4" medium="video"/></item>`)).toBeUndefined();
    expect(
      imageOf(`<item><media:group><media:content url="https://a.com/g.jpg" medium="image"/></media:group></item>`),
    ).toBe("https://a.com/g.jpg");
    expect(imageOf(`<item><media:content url="https://a.com/p.webp"/></item>`)).toBe("https://a.com/p.webp");
    expect(imageOf(`<item><title>No photo</title></item>`)).toBeUndefined();
  });
});

describe("mergeNews", () => {
  const stories = mergeNews(allItems(), RECORDED);
  const storyWith = (start: string) =>
    stories.find((s) => s.lead.title.startsWith(start) || s.also.some((a) => a.title.startsWith(start)));

  it("makes one story of the same news from several outlets, led by the first to have it", () => {
    const trade = storyWith("Jets acquire Lyubushkin")!;
    expect(1 + trade.also.length).toBeGreaterThanOrEqual(4);
    const tarasenko = storyWith("Report: Rangers sign Vladimir Tarasenko")!;
    expect([tarasenko.lead, ...tarasenko.also].map((i) => i.sourceId).sort()).toEqual(
      expect.arrayContaining(["dailyfaceoff", "hockeynews", "sportsnet"]),
    );
    // An outlet's second article on the story joins it, but its same headline under another link does not.
    const wallstedt = storyWith("WATCH: Jesper Wallstedt scores")!;
    expect(new Set([wallstedt.lead, ...wallstedt.also].map((i) => i.sourceId)).size).toBeGreaterThanOrEqual(4);
    for (const story of stories) {
      const titles = [story.lead, ...story.also].map((i) => `${i.sourceId}|${i.title}`);
      expect(new Set(titles).size, story.lead.title).toBe(titles.length);
      for (const other of story.also) expect(other.publishedAt >= story.lead.publishedAt).toBe(true);
    }
  });

  it("keeps stories apart that only share common words", () => {
    const tenGoals = storyWith("Rangers become first team in 2026-27 to score 10 goals")!;
    expect(tenGoals.also.some((a) => a.title.includes("Wallstedt"))).toBe(false);
    expect(tenGoals.lead.title.includes("Wallstedt")).toBe(false);
    const clutch = storyWith("Clutch sign seven players")!;
    expect([clutch.lead, ...clutch.also].some((i) => i.title.includes("Tarasenko"))).toBe(false);
  });

  it("ranks a story more outlets have above a lone headline of the same age", () => {
    const at = (h: number) => new Date(RECORDED - h * 3_600_000).toISOString();
    const item = (title: string, sourceId: string, hours: number, url = `https://x.com/${sourceId}/${hours}`) => ({
      title,
      url,
      publishedAt: at(hours),
      sourceId,
      sourceName: sourceId,
    });
    const merged = mergeNews(
      [
        item("Maple Leafs trade Morgan Rielly to Canucks", "a", 6),
        item("Canucks acquire Morgan Rielly from Maple Leafs", "b", 5),
        item("Rielly traded: Leafs send Morgan Rielly to Vancouver Canucks", "c", 5),
        item("Oilers recall goaltender from Bakersfield", "a", 2),
        // The same article twice: once.
        item("Oilers recall goaltender from Bakersfield", "a", 2, "https://x.com/a/2/?utm=feed"),
      ],
      RECORDED,
    );
    expect(merged.map((s) => [s.lead.sourceId, s.also.length])).toEqual([
      ["a", 2],
      ["a", 0],
    ]);
  });

  it("finds a headline's telling words, and matches on at least three", () => {
    expect([...headlineWords("Sabres’ Mattias Samuelsson out at least a month with lower-body injuries")]).toEqual([
      "sabre",
      "mattia",
      "samuelsson",
      "least",
      "month",
      "lower",
      "body",
      "injurie",
    ]);
    expect(sameStory(new Set(["leafs", "trade"]), new Set(["leafs", "trade"]))).toBe(false);
    expect(articleKey("https://X.com/a/b/?utm=1#c")).toBe("https://x.com/a/b");
  });
});

describe("sources", () => {
  it("lists six outlets for each league, unique ids, and none for a league without", () => {
    expect(newsSourcesFor("nhl").map((s) => s.id)).toEqual([
      "dailyfaceoff",
      "yahoo",
      "sportsnet",
      "espn",
      "hockeynews",
      "hockeywriters",
    ]);
    expect(newsSourcesFor("nba")).toHaveLength(6);
    expect(newsSourcesFor("nfl")).toHaveLength(6);
    expect(newsSourcesFor("mlb")).toEqual([]);
    expect(new Set(NEWS_SOURCES.map((s) => s.id)).size).toBe(NEWS_SOURCES.length);
    for (const s of NEWS_SOURCES) expect(isArticleUrl(s.url), s.id).toBe(true);
  });
});

describe("NBA and NFL", () => {
  // Recorded on 2026-12-05 around 5 am UTC.
  const AT = Date.UTC(2026, 11, 5, 5, 10);
  const stories = (league: string) =>
    mergeNews(
      newsSourcesFor(league).flatMap((s) => parseFeed(fixture(s.id), s, AT).items),
      AT,
    );
  const outletsOf = (list: ReturnType<typeof stories>, start: string) => {
    const story = list.find((s) => [s.lead, ...s.also].some((i) => i.title.startsWith(start)))!;
    return new Set([story.lead, ...story.also].map((i) => i.sourceId));
  };

  it("reads every recorded feed, keeping only the league's own links", () => {
    for (const league of ["nba", "nfl"]) {
      for (const s of newsSourcesFor(league)) {
        const { items, invalid } = parseFeed(fixture(s.id), s, AT);
        expect(invalid, s.id).toBe(0);
        expect(items.length, s.id).toBeGreaterThan(5);
        for (const i of items) expect(onSourceSite(i.url, s), i.url).toBe(true);
      }
    }
    // CBS's betting picks and ESPN's fantasy columns are left out.
    const nba = stories("nba").flatMap((s) => [s.lead, ...s.also]);
    expect(nba.some((i) => /\/(betting|fantasy)\//.test(i.url))).toBe(false);
  });

  it("makes one story of the same news from several outlets", () => {
    expect(outletsOf(stories("nba"), "Dejounte Murray-Jalen Green trade grades").size).toBeGreaterThanOrEqual(4);
    expect(outletsOf(stories("nba"), "Kings fire head coach Doug Christie").size).toBeGreaterThanOrEqual(3);
    expect(outletsOf(stories("nfl"), "Myles Garrett week-to-week").size).toBeGreaterThanOrEqual(3);
    expect(outletsOf(stories("nfl"), "Illinois Legislature Passes Bears-Endorsed Stadium Bill").size).toBe(3);
  });
});
