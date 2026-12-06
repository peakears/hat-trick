// The Standings tab for a sport without teams (pure; tested in points.test.ts): a points list of players (golf's
// FedEx Cup), split by what a position means ("Playoffs" through 70, then the rest).
import type { PointsList, PointsRow } from "../../domain";

export interface PointsSection {
  key: string;
  /** The band's name ("Playoffs"); the list's title when it has no bands. */
  title: string;
  data: PointsRow[];
}

/** The rows under their bands, best first. A band with no one in it is left out. */
export function pointsSections(list: PointsList): PointsSection[] {
  const bands = list.bands ?? [];
  if (bands.length === 0) return [{ key: "all", title: list.title, data: list.rows }];
  const sections: PointsSection[] = [];
  let from = 0;
  bands.forEach((band, i) => {
    const through = band.through ?? Infinity;
    // By position in the list, not rank: players tied on the line are split as the league orders them.
    const data = list.rows.filter((_, index) => index + 1 > from && index + 1 <= through);
    if (data.length > 0) sections.push({ key: `band:${i}`, title: band.label, data });
    from = through;
  });
  return sections;
}

/** 4986 -> "4,986"; points can have a fraction (shared places), shown to one decimal. */
export function pointsLabel(points: number): string {
  const [whole, fraction] = (Number.isInteger(points) ? String(points) : points.toFixed(1)).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return fraction ? `${grouped}.${fraction}` : grouped;
}
