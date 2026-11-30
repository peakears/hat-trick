// Helpers more than one of the NHL mapper files uses. Imports no other mapper file, so there are no import cycles.

export function ordinal(n: number): string {
  const rem100 = n % 100;
  if (rem100 >= 11 && rem100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

export function periodLabel(
  period: number,
  pd: { periodType: string; maxRegulationPeriods?: number } | undefined,
): string {
  if (pd?.periodType === "SO") return "SO";
  if (pd?.periodType === "OT") {
    // Playoff overtimes carry on from the regulation count: period 4 is OT, 5 is 2OT.
    const n = period - (pd.maxRegulationPeriods ?? 3);
    return n > 1 ? `${n}OT` : "OT";
  }
  return ordinal(period);
}

/** Seconds as "17:16" (minutes are not wrapped, so a goalie's season total reads "838:22"). */
export function clock(seconds: number): string {
  const total = Math.round(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export const pct = (n: number) => `${(n * 100).toFixed(1)}%`;

export const words = (key: string) => key.replace(/-/g, " ").trim();

/** "M. Geekie", the same short form the goals use. */
export function shortName(raw: { firstName: { default: string }; lastName: { default: string } } | undefined) {
  if (!raw) return undefined;
  const first = raw.firstName.default.trim();
  return first ? `${first.charAt(0)}. ${raw.lastName.default}` : raw.lastName.default;
}

/** ".905", or "1.000" for a perfect game (hockey writes save percentage without the leading zero). */
export function savePctLabel(value: number): string {
  return value >= 1 ? "1.000" : value.toFixed(3).replace(/^0/, "");
}
