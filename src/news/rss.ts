// Reads one outlet's RSS 2.0 or Atom feed into headlines (pure). Lenient like the adapters' lists: an item without a
// title, a usable link or a readable date is dropped and counted, the rest still read.
import type { NewsItem, NewsSource } from "./types";
import { decodeEntities, element, elements, findAll, parseXml, textOf, type XmlElement } from "./xml";

const HOUR = 60 * 60 * 1000;
/** Older items are left out: News is about the last few days. */
export const NEWS_MAX_AGE = 72 * HOUR;

export interface ParsedFeed {
  items: NewsItem[];
  /** Items with no title, no usable link or no readable date: a sign the feed changed shape. */
  invalid: number;
}

/** The feed's items within `NEWS_MAX_AGE` of `now`, on the outlet's own site and paths, in feed order. */
export function parseFeed(xml: string, source: NewsSource, now: number): ParsedFeed {
  const root = parseXml(xml);
  const entries = findAll(root, "item");
  const atom = entries.length === 0;
  const list = atom ? findAll(root, "entry") : entries;
  const items: NewsItem[] = [];
  let invalid = 0;
  for (const entry of list) {
    const title = cleanTitle(textOf(element(entry, "title")));
    const url = atom ? atomLink(entry) : rssLink(entry);
    const time = parseFeedDate(
      textOf(
        element(entry, "pubDate") ??
          element(entry, "published") ??
          element(entry, "updated") ??
          element(entry, "dc:date"),
      ),
    );
    if (!title || !url || !isArticleUrl(url) || time === undefined) {
      invalid++;
      continue;
    }
    if (!onSourceSite(url, source)) continue;
    if (now - time > NEWS_MAX_AGE || time - now > 24 * HOUR) continue;
    const image = feedImage(entry);
    items.push({
      title,
      url,
      publishedAt: new Date(Math.min(time, now)).toISOString(),
      sourceId: source.id,
      sourceName: source.name,
      ...(image && { image }),
    });
  }
  return { items, invalid };
}

/** Photos a feed says are bigger than this are skipped (CBS Sports sends full-size PNGs of several MB). */
export const NEWS_IMAGE_MAX_BYTES = 1_000_000;

/**
 * The item's photo: Media RSS's `media:content` (also inside a `media:group`), then an image `enclosure`, then
 * `media:thumbnail`. Only a whole https:// URL counts, and one the feed says is over `NEWS_IMAGE_MAX_BYTES` is
 * skipped for the next. Undefined when the feed gives none: most of ESPN's and Yahoo's do not.
 */
export function feedImage(entry: XmlElement): string | undefined {
  const group = element(entry, "media:group");
  const candidates = [
    ...elements(entry, "media:content"),
    ...(group ? elements(group, "media:content") : []),
    ...elements(entry, "enclosure"),
    ...elements(entry, "media:thumbnail"),
    ...(group ? elements(group, "media:thumbnail") : []),
  ];
  for (const el of candidates) {
    const url = el.attrs.url?.trim();
    if (!url || !isArticleUrl(url)) continue;
    const type = (el.attrs.type ?? "").toLowerCase();
    const medium = (el.attrs.medium ?? "").toLowerCase();
    const isImage =
      el.name === "media:thumbnail" ||
      type.startsWith("image/") ||
      medium === "image" ||
      (!type && !medium && /\.(jpe?g|png|webp|gif)(?:[?#]|$)/i.test(url));
    if (!isImage) continue;
    const size = Number(el.attrs.length ?? el.attrs.fileSize);
    if (Number.isFinite(size) && size > NEWS_IMAGE_MAX_BYTES) continue;
    return url;
  }
  return undefined;
}

/** A headline as text: entities decoded (feeds encode titles once or twice), tags dropped, spaces collapsed. */
export function cleanTitle(raw: string): string {
  return decodeEntities(raw.replace(/<[^>]*>/g, ""))
    .replace(/\s+/g, " ")
    .trim();
}

function rssLink(item: XmlElement): string | undefined {
  for (const link of elements(item, "link")) {
    const text = textOf(link);
    if (text) return text;
  }
  // Some feeds only give the link as a permalink guid.
  const guid = element(item, "guid");
  return guid && guid.attrs.isPermaLink !== "false" ? textOf(guid) || undefined : undefined;
}

function atomLink(entry: XmlElement): string | undefined {
  const links = elements(entry, "link");
  const link = links.find((l) => !l.attrs.rel || l.attrs.rel === "alternate") ?? links[0];
  return link?.attrs.href?.trim() || undefined;
}

/** A whole https:// URL with a host and no spaces: the only links News opens. */
export function isArticleUrl(url: string): boolean {
  return /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(?::\d+)?(?:[/?#][^\s]*)?$/i.test(url);
}

/** The host's last two labels: "www.sportsnet.ca" -> "sportsnet.ca". */
function siteOf(host: string): string {
  return host.toLowerCase().split(".").slice(-2).join(".");
}

function hostOf(url: string): string {
  return url.slice("https://".length).split(/[/?#:]/)[0]!;
}

function pathOf(url: string): string {
  const rest = url.slice("https://".length);
  const slash = rest.search(/[/?#]/);
  return slash === -1 ? "/" : rest.slice(slash);
}

/**
 * Whether `url` is on the source's own site (a feed cannot send readers elsewhere) and, when the source lists
 * paths, under one of them.
 */
export function onSourceSite(url: string, source: Pick<NewsSource, "url" | "paths">): boolean {
  if (siteOf(hostOf(url)) !== siteOf(hostOf(source.url))) return false;
  if (!source.paths) return true;
  const path = pathOf(url);
  return source.paths.some((p) => path.startsWith(p));
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const ZONES: Record<string, number> = {
  Z: 0,
  UT: 0,
  UTC: 0,
  GMT: 0,
  EST: -5,
  EDT: -4,
  CST: -6,
  CDT: -5,
  MST: -7,
  MDT: -6,
  PST: -8,
  PDT: -7,
};

const RFC822 =
  /^(?:[a-z]{3},?\s*)?(\d{1,2})\s+([a-z]{3})[a-z]*\.?\s+(\d{2,4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([a-z]{1,4}|[+-]\d{2}:?\d{2})?$/i;
const ISO = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/i;

/** Minutes east of UTC for "EST", "+0000", "-05:00" or "Z"; undefined for one it does not know. */
function zoneOffset(zone: string | undefined): number | undefined {
  if (!zone) return 0; // No zone: read as UTC.
  const named = ZONES[zone.toUpperCase()];
  if (named !== undefined) return named * 60;
  const m = /^([+-])(\d{2}):?(\d{2})$/.exec(zone);
  if (!m) return undefined;
  return (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3]));
}

/**
 * A feed's date, as epoch ms: RFC 822 ("Fri, 04 Dec 2026 18:21:18 EST", RSS) or ISO 8601 (Atom). Parsed here, not
 * with Date.parse, which reads time zone names differently between engines (Hermes). Undefined if unreadable.
 */
export function parseFeedDate(text: string): number | undefined {
  const s = text.trim();
  let parts: [number, number, number, number, number, number] | undefined;
  let zone: string | undefined;
  const rfc = RFC822.exec(s);
  if (rfc) {
    const month = MONTHS.indexOf(rfc[2]!.toLowerCase());
    if (month === -1) return undefined;
    let year = Number(rfc[3]);
    if (year < 100) year += 2000;
    parts = [year, month, Number(rfc[1]), Number(rfc[4]), Number(rfc[5]), Number(rfc[6] ?? 0)];
    zone = rfc[7];
  } else {
    const iso = ISO.exec(s);
    if (!iso) return undefined;
    parts = [
      Number(iso[1]),
      Number(iso[2]) - 1,
      Number(iso[3]),
      Number(iso[4] ?? 0),
      Number(iso[5] ?? 0),
      Number(iso[6] ?? 0),
    ];
    zone = iso[7];
  }
  const offset = zoneOffset(zone);
  if (offset === undefined) return undefined;
  const [y, mo, d, h, mi, sec] = parts;
  if (mo > 11 || d < 1 || d > 31 || h > 23 || mi > 59 || sec > 60) return undefined;
  return Date.UTC(y, mo, d, h, mi, sec) - offset * 60 * 1000;
}
