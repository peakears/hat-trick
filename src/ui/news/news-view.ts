// What a News row shows (pure; tested in news-view.test.ts). The screen is app/(tabs)/news.tsx.
import type { NewsStory } from "../../news/types";

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

/** How long ago a story was posted: "Just now", "12m", "3h", "2d". */
export function newsAge(publishedAt: string, now: number): string {
  const ago = Math.max(0, now - Date.parse(publishedAt));
  if (ago < MINUTE) return "Just now";
  if (ago < HOUR) return `${Math.floor(ago / MINUTE)}m`;
  if (ago < 24 * HOUR) return `${Math.floor(ago / HOUR)}h`;
  return `${Math.floor(ago / (24 * HOUR))}d`;
}

/** The other outlets with the story, each once, without the lead's: ["ESPN", "Daily Faceoff"]. */
export function otherOutlets(story: NewsStory): string[] {
  const names: string[] = [];
  for (const item of story.also) {
    if (item.sourceName !== story.lead.sourceName && !names.includes(item.sourceName)) names.push(item.sourceName);
  }
  return names;
}

/** A story at least this many outlets have is a big story: its row shows a photo. */
export const BIG_STORY_OUTLETS = 3;

/** Whether `story` is carried by `BIG_STORY_OUTLETS` or more outlets. */
export function isBigStory(story: NewsStory): boolean {
  return 1 + otherOutlets(story).length >= BIG_STORY_OUTLETS;
}

/**
 * The photo a big story's row shows: the lead outlet's, else the first other outlet's that has one (ESPN and Yahoo
 * send none, so a story they lead borrows another outlet's). Undefined for a smaller story or one with no photo.
 */
export function storyImage(story: NewsStory): string | undefined {
  if (!isBigStory(story)) return undefined;
  return story.lead.image ?? story.also.find((item) => item.image)?.image;
}

/** The line under a story several outlets have: "Also ESPN, Daily Faceoff +1". Undefined for a lone outlet. */
export function alsoLine(story: NewsStory, shown = 2): string | undefined {
  const others = otherOutlets(story);
  if (others.length === 0) return undefined;
  const more = others.length - shown;
  return `Also ${others.slice(0, shown).join(", ")}${more > 0 ? ` +${more}` : ""}`;
}

// A score ("4-2", "3–2 OT"), or a word that says how a game ended. Errs toward hiding: a headline about a contract
// that says "wins" is hidden too, and revealed with a tap.
const SCORE = /\b\d{1,2}\s?[-–]\s?\d{1,2}\b/;
// The Associated Press's way: "Sharks 3, Islanders 2".
const AP_SCORE = /\b\d{1,2}, (?:[A-Z][\w.'’]*\s)+\d{1,2}\b/;
const RESULT_WORDS =
  /\b(beat|beats|beaten|defeat|defeats|defeated|edge|edges|edged|top|tops|topped|down|downs|downed|rout|routs|routed|blank|blanks|blanked|shut ?out|shuts out|shutout|blowout|win|wins|won|winning|victory|loss|lose|loses|lost|falls?|fell|rally|rallies|rallied|comeback|sweep|sweeps|swept|clinch|clinches|clinched|eliminat\w*|recap|highlights|takeaways|overtime winner|ot winner)\b/i;

/** Whether a headline may give away a result, so the spoiler shield hides it until tapped. */
export function mayGiveAwayResult(title: string): boolean {
  return SCORE.test(title) || AP_SCORE.test(title) || RESULT_WORDS.test(title);
}

/** For a screen reader: "Sportsnet, 2 hours ago: Leafs acquire defenceman. Also on ESPN and Daily Faceoff." */
export function storySpoken(story: NewsStory, now: number, hidden: boolean): string {
  const age = newsAge(story.lead.publishedAt, now);
  const when =
    age === "Just now"
      ? "just now"
      : age.replace(/^(\d+)([mhd])$/, (_, n: string, unit: string) => {
          const word = unit === "m" ? "minute" : unit === "h" ? "hour" : "day";
          return `${n} ${word}${n === "1" ? "" : "s"} ago`;
        });
  const headline = hidden ? "Headline hidden by the spoiler shield, tap to show" : story.lead.title;
  const others = otherOutlets(story);
  const also =
    others.length === 0
      ? ""
      : ` Also on ${others.length === 1 ? others[0] : `${others.slice(0, -1).join(", ")} and ${others[others.length - 1]}`}.`;
  return `${story.lead.sourceName}, ${when}: ${headline}.${also}`;
}
