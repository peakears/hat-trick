// A team's news (pure): its own feeds' headlines, plus the league's stories whose headlines name it.
import type { Team } from "../domain";
import { mergeNews } from "./merge";
import type { NewsItem, NewsStory } from "./types";

const plain = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "");

/** The team's nickname: the league's (`shortName`), else its name's last word. */
function nickname(team: Pick<Team, "name" | "shortName">): string {
  return team.shortName?.trim() || team.name.split(" ").slice(-1)[0]!;
}

/**
 * The words a headline names `team` by: its nickname ("Maple Leafs"), that nickname's last word when no other team's
 * ends with it ("Leafs", "Knights"), its city when no other team has it ("Toronto"; never "New York"), and `aliases`
 * ("Habs"). `teams` is every team in the league.
 */
export function teamTerms(
  team: Pick<Team, "id" | "name" | "shortName">,
  teams: readonly Pick<Team, "id" | "name" | "shortName">[],
  aliases: readonly string[] = [],
): string[] {
  const others = teams.filter((t) => t.id !== team.id);
  const nick = nickname(team);
  const terms = [nick];
  const last = nick.split(" ").slice(-1)[0]!;
  if (last !== nick && last.length >= 4 && !others.some((t) => nickname(t).split(" ").slice(-1)[0] === last)) {
    terms.push(last);
  }
  const city = team.name.endsWith(nick) ? team.name.slice(0, -nick.length).trim() : "";
  if (city && !others.some((t) => t.name.startsWith(`${city} `))) terms.push(city);
  return [...terms, ...aliases];
}

/** Whether `title` names one of `terms`, as a whole word, in its own capitals (so "Wild" is the team, not "wild"). */
export function mentions(title: string, terms: readonly string[]): boolean {
  const text = plain(title);
  return terms.some((term) => {
    const escaped = plain(term).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(^|[^A-Za-z0-9])${escaped}($|[^A-Za-z0-9])`).test(text);
  });
}

/**
 * The stories for some teams: the league's (`league`, already merged) and the teams' own feeds (`teamItems`) merged
 * together, keeping a story that a team's feed has or whose headlines name one of the teams (`terms`, one list each).
 */
export function teamStories(
  league: readonly NewsStory[],
  teamItems: readonly NewsItem[],
  terms: readonly (readonly string[])[],
  now: number,
): NewsStory[] {
  const teamSources = new Set(teamItems.map((i) => i.sourceId));
  const items = [...league.flatMap((s) => [s.lead, ...s.also]), ...teamItems];
  return mergeNews(items, now).filter((story) =>
    [story.lead, ...story.also].some((i) => teamSources.has(i.sourceId) || terms.some((t) => mentions(i.title, t))),
  );
}
