// News: headlines from a curated list of outlets' RSS and Atom feeds (sources.ts), merged on the phone. Not from a
// league's API, so it sits beside the adapters rather than in one. Headline, outlet, link and photo only: never article text.
import type { LeagueId } from "../domain";

/** One outlet's feed, in the curated list. */
export interface NewsSource {
  /** Stable id, for diagnostics and a future per-source setting: "dailyfaceoff". */
  id: string;
  /** The outlet's name as rows show it: "Daily Faceoff". */
  name: string;
  /** The feed's URL (RSS 2.0 or Atom). */
  url: string;
  league: LeagueId;
  /** A team's own feed (its id in the league), absent for a league-wide outlet. */
  team?: string;
  /**
   * Only links whose path starts with one of these are kept ("/nhl/"), for a feed that mixes in other sports or
   * pages that are not articles. Absent keeps every link on the outlet's site.
   */
  paths?: string[];
}

/** One headline from one feed. */
export interface NewsItem {
  title: string;
  /** The article, a whole https:// URL. */
  url: string;
  /** ISO time. */
  publishedAt: string;
  sourceId: string;
  sourceName: string;
  /**
   * The photo the feed gives with the headline, a whole https:// URL on the outlet's image server (best effort: left
   * out when there is none, it is not https, or the feed says it is too big to load on mobile data).
   */
  image?: string;
}

/** A story: one headline, or the same story from several outlets shown as one row. */
export interface NewsStory {
  /** The first outlet to have it (its headline, link and time lead the row). */
  lead: NewsItem;
  /** The other outlets with the same story, newest first. */
  also: NewsItem[];
}
