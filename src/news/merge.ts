// Merges every outlet's headlines into one list of stories (pure): the same article once, the same story from several
// outlets as one row, and the big stories (covered by more outlets) ranked up, which stands in for votes.
import type { NewsItem, NewsStory } from "./types";

const HOUR = 60 * 60 * 1000;
/** Headlines this far apart are never the same story. */
const SAME_STORY_WINDOW = 36 * HOUR;
/** Each other outlet with the story ranks it as if it were this much newer (up to three of them). */
const OUTLET_BOOST = 6 * HOUR;
const MAX_BOOSTED_OUTLETS = 3;

// Words that say nothing about which story it is.
const STOPWORDS = new Set(
  (
    "the and for with from that this after into over will his her their its has have are was were not but how why " +
    "what who when where than then out off about against amid ahead new nhl report reports says said season game " +
    "games night tonight team teams vs one two three first last more could would should may might can get gets"
  ).split(" "),
);

/** A headline's telling words: lower case, accents and possessives dropped, a plural's "s" trimmed. */
export function headlineWords(title: string): Set<string> {
  const words = title
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/['’]s\b/g, "")
    .split(/[^a-z0-9]+/);
  const out = new Set<string>();
  for (let w of words) {
    if (w.length < 3 || STOPWORDS.has(w) || /^\d+$/.test(w)) continue;
    if (w.length > 4 && w.endsWith("s") && !w.endsWith("ss")) w = w.slice(0, -1);
    out.add(w);
  }
  return out;
}

/** How far two headlines' shared words must weigh, out of all their words, to be the same story. */
const SAME_STORY_SHARE = 0.33;

/**
 * Two headlines tell the same story when they share at least three telling words and those weigh a third of all
 * their words. `weight` makes a rare word (a name: "Tarasenko") count for more than a common one ("goal",
 * "contract"), so "Rangers score 10 goals" and "Wallstedt becomes a goalie to score a goal" stay apart.
 */
export function sameStory(a: Set<string>, b: Set<string>, weight: (word: string) => number = () => 1): boolean {
  return storyLikeness(a, b, weight) >= SAME_STORY_SHARE;
}

/** The weight of the words two headlines share, out of all their words; 0 when they share fewer than three. */
function storyLikeness(a: Set<string>, b: Set<string>, weight: (word: string) => number): number {
  let shared = 0;
  let sharedWeight = 0;
  let allWeight = 0;
  for (const w of new Set([...a, ...b])) {
    allWeight += weight(w);
    if (a.has(w) && b.has(w)) {
      shared++;
      sharedWeight += weight(w);
    }
  }
  return shared >= 3 && allWeight > 0 ? sharedWeight / allWeight : 0;
}

/** Each word's weight in a batch of headlines: the rarer, the heavier (inverse document frequency). */
export function wordWeights(headlines: readonly Set<string>[]): (word: string) => number {
  const count = new Map<string, number>();
  for (const words of headlines) for (const w of words) count.set(w, (count.get(w) ?? 0) + 1);
  // A small batch reads as a day's worth (about 150 headlines from six outlets), so its few words do not all look
  // common.
  const n = Math.max(headlines.length, 50);
  return (w) => Math.log(n / (count.get(w) ?? 1));
}

/** The same article whatever the tracking query or trailing slash: "https://site.com/a/b". */
export function articleKey(url: string): string {
  const cut = url.search(/[?#]/);
  const bare = cut === -1 ? url : url.slice(0, cut);
  return bare.replace(/\/+$/, "").toLowerCase();
}

const timeOf = (item: NewsItem) => Date.parse(item.publishedAt);

/**
 * Every outlet's items as stories, best first: an article listed twice (or an outlet's headline twice) counts once; headlines that tell the same
 * story (sameStory) make one story led by the first outlet to have it, with no more than a day and a half between
 * the first and last (an outlet's follow-up joins its own story); and stories rank by how recently any outlet had them, each other
 * outlet counting as `OUTLET_BOOST` newer. The closest pairs of headlines join first, so the result does not depend
 * on the order the feeds listed them in.
 */
export function mergeNews(items: readonly NewsItem[], now: number): NewsStory[] {
  const seen = new Set<string>();
  const unique = [...items]
    .sort((a, b) => timeOf(a) - timeOf(b))
    .filter((item) => {
      // The same link, or the same headline from the same outlet (Yahoo lists some stories under two links).
      const keys = [articleKey(item.url), `${item.sourceId}|${item.title.toLowerCase()}`];
      if (keys.some((k) => seen.has(k))) return false;
      for (const k of keys) seen.add(k);
      return true;
    });

  const words = unique.map((item) => headlineWords(item.title));
  const times = unique.map(timeOf);
  const weight = wordWeights(words);

  const pairs: { a: number; b: number; likeness: number }[] = [];
  for (let a = 0; a < unique.length; a++) {
    for (let b = a + 1; b < unique.length; b++) {
      if (Math.abs(times[a]! - times[b]!) > SAME_STORY_WINDOW) continue;
      const likeness = storyLikeness(words[a]!, words[b]!, weight);
      if (likeness >= SAME_STORY_SHARE) pairs.push({ a, b, likeness });
    }
  }
  pairs.sort((x, y) => y.likeness - x.likeness);

  // Each item's story, as lists of item indexes (oldest first, as `unique` is).
  const storyOf = unique.map((_, i) => [i]);
  for (const { a, b } of pairs) {
    const one = storyOf[a]!;
    const other = storyOf[b]!;
    if (one === other) continue;
    const joined = [...one, ...other].sort((x, y) => x - y);
    if (times[joined[joined.length - 1]!]! - times[joined[0]!]! > SAME_STORY_WINDOW) continue;
    for (const i of joined) storyOf[i] = joined;
  }
  const groups = [...new Set(storyOf)].map((story) => story.map((i) => unique[i]!));

  const scored = groups.map((g) => {
    const newest = timeOf(g[g.length - 1]!);
    const outlets = new Set(g.map((i) => i.sourceId)).size;
    const boost = Math.min(outlets - 1, MAX_BOOSTED_OUTLETS) * OUTLET_BOOST;
    return { g, newest, score: now - newest - boost };
  });
  scored.sort((a, b) => a.score - b.score || b.newest - a.newest);
  return scored.map(({ g }) => ({ lead: g[0]!, also: g.slice(1).reverse() }));
}
