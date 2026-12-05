import { describe, expect, it } from "vitest";
import type { NewsItem, NewsStory } from "../../news/types";
import { alsoLine, isBigStory, mayGiveAwayResult, newsAge, otherOutlets, storyImage, storySpoken } from "./news-view";

const NOW = Date.UTC(2026, 11, 5, 4, 30);
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();

function item(sourceName: string, minutes: number, title = "Leafs acquire defenceman from Predators"): NewsItem {
  return { title, url: `https://x.com/${sourceName}`, publishedAt: ago(minutes), sourceId: sourceName, sourceName };
}

function story(lead: NewsItem, ...also: NewsItem[]): NewsStory {
  return { lead, also };
}

describe("newsAge", () => {
  it("says how long ago, from minutes to days", () => {
    expect(newsAge(ago(0.5), NOW)).toBe("Just now");
    expect(newsAge(ago(12), NOW)).toBe("12m");
    expect(newsAge(ago(125), NOW)).toBe("2h");
    expect(newsAge(ago(60 * 50), NOW)).toBe("2d");
    // A clock a little behind the outlet's: never "in the future".
    expect(newsAge(ago(-3), NOW)).toBe("Just now");
  });
});

describe("other outlets", () => {
  it("names each other outlet once, not the lead's, and counts the rest", () => {
    const big = story(
      item("Sportsnet", 120),
      item("ESPN", 30),
      item("Sportsnet", 40),
      item("Daily Faceoff", 50),
      item("ESPN", 60),
      item("Yahoo Sports", 70),
    );
    expect(otherOutlets(big)).toEqual(["ESPN", "Daily Faceoff", "Yahoo Sports"]);
    expect(alsoLine(big)).toBe("Also ESPN, Daily Faceoff +1");
    expect(alsoLine(story(item("Sportsnet", 1), item("Sportsnet", 2)))).toBeUndefined();
    expect(alsoLine(story(item("Sportsnet", 1)))).toBeUndefined();
  });

  it("reads a story aloud, hidden or not", () => {
    const s = story(item("Sportsnet", 120), item("ESPN", 30), item("Daily Faceoff", 50));
    expect(storySpoken(s, NOW, false)).toBe(
      "Sportsnet, 2 hours ago: Leafs acquire defenceman from Predators. Also on ESPN and Daily Faceoff.",
    );
    expect(storySpoken(story(item("ESPN", 1)), NOW, true)).toBe(
      "ESPN, 1 minute ago: Headline hidden by the spoiler shield, tap to show.",
    );
  });
});

describe("mayGiveAwayResult", () => {
  it("hides headlines with a score or a word for how a game ended", () => {
    for (const title of [
      "Snuggerud, Hofer spark the Blues in a 3-0 win over the Blackhawks",
      "Marchment scores twice to help Sharks beat Islanders",
      "Sharks 3, Islanders 2: Too little, just result",
      "Golden Knights 4, Maple Leafs 1",
      "Wild goalie Jesper Wallstedt scores in 5–3 victory over the Kings",
      "Oilers rally past Flames in overtime",
      "Canucks edge Sabres",
      "Recap: Leafs at Habs",
    ]) {
      expect(mayGiveAwayResult(title), title).toBe(true);
    }
  });

  it("leaves news that is not a result alone", () => {
    for (const title of [
      "Vladimir Tarasenko Signs a 1-Year Contract With the Rangers",
      "Sabres’ Mattias Samuelsson out at least a month with lower-body injury",
      "Montreal Victoire set 2026-27 season-opening roster",
      "Jets acquire defenseman Lyubushkin from Predators for forward Niederreiter",
    ]) {
      expect(mayGiveAwayResult(title), title).toBe(false);
    }
  });
});

describe("big stories", () => {
  const photo = (i: NewsItem, image: string): NewsItem => ({ ...i, image });

  it("is a story three or more outlets have, counting an outlet once", () => {
    expect(isBigStory(story(item("ESPN", 10), item("Sportsnet", 20), item("Yahoo Sports", 30)))).toBe(true);
    expect(isBigStory(story(item("ESPN", 10), item("Sportsnet", 20)))).toBe(false);
    expect(isBigStory(story(item("ESPN", 10), item("Sportsnet", 20), item("Sportsnet", 30)))).toBe(false);
  });

  it("shows the lead's photo, else borrows another outlet's, and none for a smaller story", () => {
    const lead = photo(item("Sportsnet", 10), "https://img.com/lead.jpg");
    const other = photo(item("Daily Faceoff", 20), "https://img.com/other.jpg");
    expect(storyImage(story(lead, other, item("ESPN", 30)))).toBe("https://img.com/lead.jpg");
    expect(storyImage(story(item("ESPN", 10), item("Yahoo Sports", 20), other))).toBe("https://img.com/other.jpg");
    expect(storyImage(story(item("ESPN", 10), item("Yahoo Sports", 20), item("The Hockey Writers", 30)))).toBe(
      undefined,
    );
    expect(storyImage(story(lead, other))).toBeUndefined();
  });
});
