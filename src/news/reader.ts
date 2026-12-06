// Fetches a league's news feeds and merges them (sources.ts, rss.ts, merge.ts). Each feed is best effort, like an
// adapter's extras: one that fails is left out with a warning (it reaches Settings › Diagnostics) and the rest still
// show; only when every feed fails does the request fail, so SportsData falls back to the last news it had.
import type { LeagueId, RequestOptions } from "../domain";
import { mergeNews } from "./merge";
import { parseFeed } from "./rss";
import { NEWS_SOURCES, newsSourcesFor, teamNewsSourcesFor } from "./sources";
import type { NewsItem, NewsSource, NewsStory } from "./types";

export const NEWS_TIMEOUT_MS = 10_000;
/** The most stories kept: more than anyone scrolls through, and a few days' worth. */
export const NEWS_MAX_STORIES = 100;

/** Every news feed failed, or one answered with something other than a feed. */
export class NewsError extends Error {
  constructor(
    message: string,
    readonly url?: string,
  ) {
    super(message);
    this.name = "NewsError";
  }
}

/** What SportsData needs from news: which leagues and teams have sources, the league's stories, teams' headlines. */
export interface NewsProvider {
  hasNews(league: LeagueId): boolean;
  hasTeamNews(league: LeagueId, teamId: string): boolean;
  read(league: LeagueId, options?: RequestOptions): Promise<NewsStory[]>;
  /** The headlines of the teams' own feeds, unmerged (team.ts merges them with the league's stories). */
  readTeams(league: LeagueId, teamIds: readonly string[], options?: RequestOptions): Promise<NewsItem[]>;
}

export interface NewsReaderOptions {
  fetch?: typeof fetch; // injectable for tests
  timeoutMs?: number;
  now?: () => number;
  sources?: readonly NewsSource[];
}

export class NewsReader implements NewsProvider {
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly now: () => number;
  private readonly sources: readonly NewsSource[];

  constructor(options: NewsReaderOptions = {}) {
    this.fetchImpl = options.fetch ?? fetch;
    this.timeoutMs = options.timeoutMs ?? NEWS_TIMEOUT_MS;
    this.now = options.now ?? Date.now;
    this.sources = options.sources ?? NEWS_SOURCES;
  }

  hasNews(league: LeagueId): boolean {
    return newsSourcesFor(league, this.sources).length > 0;
  }

  hasTeamNews(league: LeagueId, teamId: string): boolean {
    return teamNewsSourcesFor(league, [teamId], this.sources).length > 0;
  }

  async read(league: LeagueId, options: RequestOptions = {}): Promise<NewsStory[]> {
    const items = await this.items(newsSourcesFor(league, this.sources), options);
    return mergeNews(items, this.now()).slice(0, NEWS_MAX_STORIES);
  }

  async readTeams(league: LeagueId, teamIds: readonly string[], options: RequestOptions = {}): Promise<NewsItem[]> {
    return this.items(teamNewsSourcesFor(league, teamIds, this.sources), options);
  }

  /** Every source's headlines; a failed source is left out with a warning, and all failing is an error. */
  private async items(sources: readonly NewsSource[], options: RequestOptions): Promise<NewsItem[]> {
    if (sources.length === 0) return [];
    const warn = options.onWarning ?? ((w) => console.warn(`[news] ${w.message} (${w.url})`));
    const now = this.now();
    const results = await Promise.all(
      sources.map((s) =>
        this.text(s.url).then(
          (xml) => ({ source: s, xml }),
          (err: unknown) => ({ source: s, err }),
        ),
      ),
    );

    const items: NewsItem[] = [];
    const failures: string[] = [];
    for (const r of results) {
      if ("err" in r) {
        const reason = r.err instanceof Error ? r.err.message : String(r.err);
        failures.push(`${r.source.name}: ${reason}`);
        warn({ url: r.source.url, message: `${r.source.name} left out: ${reason}` });
        continue;
      }
      const { items: read, invalid } = parseFeed(r.xml, r.source, now);
      if (invalid > 0) {
        warn({
          url: r.source.url,
          message: `${r.source.name}: ${invalid} headlines left out (no title, link or date)`,
        });
      }
      items.push(...read);
    }
    if (failures.length === sources.length) {
      throw new NewsError(`No news feed could be read (${failures.join("; ")})`, sources[0]?.url);
    }
    return items;
  }

  /** The feed's text. AbortSignal.timeout is missing in React Native (Hermes), so a controller and timer instead. */
  private async text(url: string): Promise<string> {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, this.timeoutMs);
    try {
      let res: Response;
      try {
        res = await this.fetchImpl(url, { signal: controller.signal });
      } catch (err) {
        throw new NewsError(timedOut ? `timed out after ${this.timeoutMs} ms` : errorMessage(err), url);
      }
      if (!res.ok) throw new NewsError(`returned ${res.status}`, url);
      const body = await res.text();
      if (!/<(rss|feed|rdf:RDF)\b/.test(body.slice(0, 2000))) throw new NewsError("did not return a feed", url);
      return body;
    } finally {
      clearTimeout(timer);
    }
  }
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
