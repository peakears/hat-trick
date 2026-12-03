import { describe, expect, it } from "vitest";
import { dateToMinutes, inQuietHours, minutesToDate, outsideQuietHours } from "./quiet-hours";

const at = (h: number, m = 0) => new Date(2026, 11, 2, h, m);
const NIGHT = { quietHours: true, quietStart: 23 * 60, quietEnd: 7 * 60 };

describe("quiet hours", () => {
  it("covers a window past midnight, start included and end not", () => {
    expect(inQuietHours(at(23), NIGHT)).toBe(true);
    expect(inQuietHours(at(2, 30), NIGHT)).toBe(true);
    expect(inQuietHours(at(6, 59), NIGHT)).toBe(true);
    expect(inQuietHours(at(7), NIGHT)).toBe(false);
    expect(inQuietHours(at(22, 59), NIGHT)).toBe(false);
  });

  it("covers a window within one day", () => {
    const afternoon = { quietHours: true, quietStart: 13 * 60, quietEnd: 15 * 60 };
    expect(inQuietHours(at(14), afternoon)).toBe(true);
    expect(inQuietHours(at(15), afternoon)).toBe(false);
    expect(inQuietHours(at(23), afternoon)).toBe(false);
  });

  it("is never quiet while switched off, or with an empty window", () => {
    expect(inQuietHours(at(2), { ...NIGHT, quietHours: false })).toBe(false);
    expect(inQuietHours(at(2), { quietHours: true, quietStart: 120, quietEnd: 120 })).toBe(false);
  });

  it("leaves out reminders that would fire in quiet hours", () => {
    const reminders = [
      { id: "a", fireAt: at(19).getTime() },
      { id: "b", fireAt: at(23, 30).getTime() },
    ];
    expect(outsideQuietHours(reminders, NIGHT).map((r) => r.id)).toEqual(["a"]);
    expect(outsideQuietHours(reminders, { ...NIGHT, quietHours: false })).toHaveLength(2);
  });

  it("turns minutes into a time for the picker and back", () => {
    expect(dateToMinutes(minutesToDate(23 * 60 + 15))).toBe(23 * 60 + 15);
  });
});
