import { getCalendars } from "expo-localization";
import { resolveUse24h, setUse24h, type TimeFormat } from "./format";

/** Whether the phone is set to the 24-hour clock (Android's own switch); null when it cannot say. */
function phoneUses24h(): boolean | null {
  try {
    return getCalendars()[0]?.uses24hourClock ?? null;
  } catch {
    return null;
  }
}

/** Makes every time the app writes follow the setting. The only expo-localization clock code. */
export function applyTimeFormat(format: TimeFormat): void {
  setUse24h(resolveUse24h(format, phoneUses24h()));
}
