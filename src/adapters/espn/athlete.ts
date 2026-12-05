import type { PlayerBio } from "../../domain";

// A player's bio as ESPN's athlete endpoints write it, shared by its leagues (asked for with region=us).

/** "2/7/1988" (month first, as sent for region=us) as "1988-02-07"; undefined for anything else. */
export function birthDate(display: string | undefined): string | undefined {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(display ?? "");
  if (!m) return undefined;
  const [month, day] = [Number(m[1]), Number(m[2])];
  if (month < 1 || month > 12 || day < 1 || day > 31) return undefined;
  return `${m[3]}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Height and weight in both systems: `6' 3"` is 75 in (191 cm), "214 lbs" is 214 lb (97 kg). Either may be missing. */
export function bodySize(height: string | undefined, weight: string | undefined): Partial<PlayerBio> {
  const bio: Partial<PlayerBio> = {};
  const h = /^(\d+)' (\d+)"$/.exec(height ?? "");
  if (h) {
    bio.heightIn = Number(h[1]) * 12 + Number(h[2]);
    bio.heightCm = Math.round(bio.heightIn * 2.54);
  }
  const w = /^(\d+) lbs$/.exec(weight ?? "");
  if (w) {
    bio.weightLb = Number(w[1]);
    bio.weightKg = Math.round(bio.weightLb * 0.45359237);
  }
  return bio;
}
