// The curated news sources: the outlets News reads, by league. Adding or fixing one is a change to this list.
// Each feed was checked and recorded as a fixture (__fixtures__/<id>-<date>.xml, article text removed) on the date
// in its comment. Feeds checked and left out (2026-12-04): NHL.com (403), TSN (404), Yahoo's team feeds (404),
// CBS Sports' NHL feed (slow, mostly other leagues' betting picks), Reddit (needs a login, 429 without one). Ids are
// unique across leagues (the NHL's came first, without a prefix).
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

  // NBA, verified on 2026-12-05. Left out: NBA.com (403), HoopsHype (402), Basketball News (404), SB Nation (a
  // few posts a week). ESPN, Yahoo and CBS mix in fantasy, betting and other sports: only /nba/ links are kept.
  { id: "nba-espn", name: "ESPN", url: "https://www.espn.com/espn/rss/nba/news", league: "nba", paths: ["/nba/"] },
  {
    id: "nba-yahoo",
    name: "Yahoo Sports",
    url: "https://sports.yahoo.com/nba/rss.xml",
    league: "nba",
    paths: ["/nba/"],
  },
  {
    id: "nba-sportsnet",
    name: "Sportsnet",
    url: "https://www.sportsnet.ca/basketball/nba/feed/",
    league: "nba",
    paths: ["/nba/"],
  },
  {
    id: "nba-cbs",
    name: "CBS Sports",
    url: "https://www.cbssports.com/rss/headlines/nba/",
    league: "nba",
    paths: ["/nba/"],
  },
  { id: "nba-hoopsrumors", name: "Hoops Rumors", url: "https://www.hoopsrumors.com/feed", league: "nba" },
  {
    id: "nba-realgm",
    name: "RealGM",
    url: "https://basketball.realgm.com/rss/wiretap/0/0.xml",
    league: "nba",
    paths: ["/wiretap/"],
  },

  // NFL, verified on 2026-12-05. Left out: NFL.com (an empty feed), TSN (404).
  { id: "nfl-espn", name: "ESPN", url: "https://www.espn.com/espn/rss/nfl/news", league: "nfl", paths: ["/nfl/"] },
  {
    id: "nfl-yahoo",
    name: "Yahoo Sports",
    url: "https://sports.yahoo.com/nfl/rss.xml",
    league: "nfl",
    paths: ["/nfl/"],
  },
  {
    id: "nfl-sportsnet",
    name: "Sportsnet",
    url: "https://www.sportsnet.ca/football/nfl/feed/",
    league: "nfl",
    paths: ["/nfl/"],
  },
  {
    id: "nfl-cbs",
    name: "CBS Sports",
    url: "https://www.cbssports.com/rss/headlines/nfl/",
    league: "nfl",
    paths: ["/nfl/"],
  },
  {
    id: "nfl-pft",
    name: "ProFootballTalk",
    url: "https://www.nbcsports.com/profootballtalk.rss",
    league: "nfl",
    paths: ["/nfl/profootballtalk/"],
  },
  { id: "nfl-pfr", name: "Pro Football Rumors", url: "https://www.profootballrumors.com/feed", league: "nfl" },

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
  nba: {
    PHI: ["Sixers"],
    CLE: ["Cavs"],
    DAL: ["Mavs"],
    MIN: ["Wolves"],
    NO: ["Pels"],
  },
  nfl: {
    SF: ["Niners"],
    NE: ["Pats"],
    TB: ["Bucs"],
    JAX: ["Jags"],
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
