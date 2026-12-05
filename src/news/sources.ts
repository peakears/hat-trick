// The curated news sources: the outlets News reads, by league. Adding or fixing one is a change to this list.
// Each feed was checked and recorded as a fixture (__fixtures__/<id>-<date>.xml, article text removed) on the date
// in its comment. Feeds checked and left out (2026-12-04): NHL.com (403), TSN (404), Yahoo's team feeds (404),
// CBS Sports (slow, mostly other leagues' betting picks), Reddit (needs a login, 429 without one).
import type { LeagueId } from "../domain";
import type { NewsSource } from "./types";

export const NEWS_SOURCES: readonly NewsSource[] = [
  // Verified on 2026-12-04: injuries, lineups and signings, updated through the day.
  { id: "dailyfaceoff", name: "Daily Faceoff", url: "https://www.dailyfaceoff.com/feed", league: "nhl" },
  // Verified on 2026-12-04: game stories and trades (the Associated Press's among them).
  { id: "yahoo", name: "Yahoo Sports", url: "https://sports.yahoo.com/nhl/rss.xml", league: "nhl" },
  // Verified on 2026-12-04: also lists collection pages ("/?sn-collection=") and year-old items, so only articles
  // and videos under /nhl/ are kept (and old items go by age, as for every feed).
  {
    id: "sportsnet",
    name: "Sportsnet",
    url: "https://www.sportsnet.ca/hockey/nhl/feed/",
    league: "nhl",
    paths: ["/nhl/"],
  },
  // Verified on 2026-12-04: mixes in college hockey, so only /nhl/ stories are kept.
  { id: "espn", name: "ESPN", url: "https://www.espn.com/espn/rss/nhl/news", league: "nhl", paths: ["/nhl/"] },
  // Verified on 2026-12-04.
  { id: "hockeynews", name: "The Hockey News", url: "https://thehockeynews.com/.rss/full/", league: "nhl" },
  // Verified on 2026-12-04.
  { id: "hockeywriters", name: "The Hockey Writers", url: "https://thehockeywriters.com/feed/", league: "nhl" },

  // Team feeds: a well-known site for one team, shown on its team page and under Your teams. Verified on 2026-12-05.
  { id: "leafsnation", name: "Leafs Nation", url: "https://theleafsnation.com/feed/", league: "nhl", team: "TOR" },
  { id: "oilersnation", name: "Oilers Nation", url: "https://oilersnation.com/feed/", league: "nhl", team: "EDM" },
  // SB Nation sites put a blank line before the XML declaration (xml.ts reads past it).
  {
    id: "habseotp",
    name: "Habs Eyes on the Prize",
    url: "https://www.habseyesontheprize.com/rss/current.xml",
    league: "nhl",
    team: "MTL",
  },
  {
    id: "arcticice",
    name: "Arctic Ice Hockey",
    url: "https://www.arcticicehockey.com/rss/current.xml",
    league: "nhl",
    team: "WPG",
  },
];

/**
 * What headlines call a team besides its name, nickname and city ("Habs"), by league and team id: a league headline
 * that says one is about that team. Short forms of a nickname ("Leafs" for "Maple Leafs") are found without a list.
 */
export const NEWS_TEAM_ALIASES: Partial<Record<LeagueId, Record<string, readonly string[]>>> = {
  nhl: {
    MTL: ["Habs"],
    TBL: ["Bolts"],
    WSH: ["Caps"],
    PIT: ["Pens"],
    CAR: ["Canes"],
    OTT: ["Sens"],
    VAN: ["Nucks"],
    NSH: ["Preds"],
    COL: ["Avs"],
    NYI: ["Isles"],
    CBJ: ["CBJ"],
    VGK: ["Vegas"],
  },
};

/** The team feeds for `teamIds` in `league`, in the list's order. */
export function teamNewsSourcesFor(
  league: LeagueId,
  teamIds: readonly string[],
  sources: readonly NewsSource[] = NEWS_SOURCES,
): NewsSource[] {
  return sources.filter((s) => s.league === league && s.team !== undefined && teamIds.includes(s.team));
}

/** The league-wide sources for `league`; empty for a league with none yet. */
export function newsSourcesFor(league: LeagueId, sources: readonly NewsSource[] = NEWS_SOURCES): NewsSource[] {
  return sources.filter((s) => s.league === league && s.team === undefined);
}
