import { describe, expect, it } from "vitest";
import type { PointsList, PointsRow } from "../../domain";
import { pointsLabel, pointsSections } from "./points";

const rows = (n: number): PointsRow[] =>
  Array.from({ length: n }, (_, i) => ({
    rank: i + 1,
    player: { id: String(i), league: "pga", name: `P${i}` },
    points: 1000 - i,
  }));

describe("pointsSections", () => {
  it("splits the list by its bands", () => {
    const list: PointsList = {
      title: "FedEx Cup",
      rows: rows(5),
      bands: [{ label: "Playoffs", through: 3 }, { label: "Out" }],
    };
    expect(pointsSections(list).map((s) => [s.title, s.data.length])).toEqual([
      ["Playoffs", 3],
      ["Out", 2],
    ]);
  });

  it("leaves out an empty band, and uses the title with no bands", () => {
    const short: PointsList = {
      title: "FedEx Cup",
      rows: rows(2),
      bands: [{ label: "Playoffs", through: 3 }, { label: "Out" }],
    };
    expect(pointsSections(short).map((s) => s.title)).toEqual(["Playoffs"]);
    expect(pointsSections({ title: "FedEx Cup", rows: rows(2) }).map((s) => s.title)).toEqual(["FedEx Cup"]);
  });
});

it("writes points with thousands separated", () => {
  expect([4986, 12, 1234567, 87.5].map(pointsLabel)).toEqual(["4,986", "12", "1,234,567", "87.5"]);
});
