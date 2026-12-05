import { useMemo } from "react";
import type { LeagueId } from "../../domain";
import { NEWS_TEAM_ALIASES } from "../../news/sources";
import { teamStories, teamTerms } from "../../news/team";
import type { NewsStory } from "../../news/types";
import type { DataMeta } from "../../data";
import { useSportsData } from "../data/sports-data-context";
import { usePolled } from "../data/use-polled";

export interface TeamNews {
  /** Undefined until both sources have answered (or failed). */
  stories?: NewsStory[];
  loading: boolean;
  /** Set when neither the league's news nor the teams' feeds loaded. */
  error?: Error;
  refreshing: boolean;
  refresh: () => void;
  meta?: DataMeta;
}

/**
 * The news for `teamIds` in `league` (src/news/team.ts): the league's stories naming them, plus their own feeds.
 * Three sources that can each fail on their own, each its own usePolled: the league's news (the News tab's entry),
 * the teams' feeds, and the standings (the Standings tab's entry), for the names headlines use. `enabled` false
 * makes no request (the News tab's filter is on All).
 */
export function useTeamNews(league: LeagueId, teamIds: readonly string[], enabled = true): TeamNews {
  const sports = useSportsData();
  const withFeeds = teamIds.filter((id) => sports.hasTeamNews(league, id)).sort();
  const leagueOn = enabled && teamIds.length > 0 && sports.hasNews(league);
  const feedsOn = enabled && withFeeds.length > 0;
  const news = usePolled(`${league}:news`, (o) => sports.getNews(league, o), leagueOn);
  const feeds = usePolled(
    `${league}:news:teams:${withFeeds.join(",")}`,
    (o) => sports.getTeamFeeds(league, withFeeds, o),
    feedsOn,
  );
  // Only for the names: news shows without it, from the teams' feeds.
  const standings = usePolled(`${league}:standings`, (o) => sports.getStandings(league, o), leagueOn);

  const any = leagueOn || feedsOn;
  const waiting = (leagueOn && (news.loading || standings.loading)) || (feedsOn && feeds.loading);
  const key = teamIds.join(",");
  const stories = useMemo(() => {
    if (waiting) return undefined;
    if (!any) return [];
    const teams = standings.data?.groups.flatMap((g) => g.rows.map((r) => r.team)) ?? [];
    const terms = teamIds.flatMap((id) => {
      const team = teams.find((t) => t.id === id);
      return team ? [teamTerms(team, teams, NEWS_TEAM_ALIASES[league]?.[id])] : [];
    });
    return teamStories(news.data ?? [], feeds.data ?? [], terms, Date.now());
    // teamIds by value: a new array each render must not recompute.
  }, [waiting, any, news.data, feeds.data, standings.data, league, key]);

  // Both sources that were asked failed with nothing cached.
  const failed = any && (!leagueOn || (!news.data && !!news.error)) && (!feedsOn || (!feeds.data && !!feeds.error));
  return {
    stories: failed ? undefined : stories,
    loading: waiting,
    error: failed ? (news.error ?? feeds.error) : undefined,
    refreshing: news.refreshing || feeds.refreshing,
    refresh: () => {
      if (leagueOn) news.refresh();
      if (feedsOn) feeds.refresh();
    },
    meta: news.meta ?? feeds.meta,
  };
}
