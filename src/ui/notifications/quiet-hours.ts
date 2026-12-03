// Quiet hours (pure; tested in quiet-hours.test.ts): a nightly window, in the phone's local time, with no game start
// reminders and no scoring alerts. The live score notification itself keeps updating, silently as always.

export interface QuietHours {
  quietHours: boolean;
  /** Minutes after local midnight: when the window starts and ends. The end may be the next morning. */
  quietStart: number;
  quietEnd: number;
}

const DAY_MINUTES = 24 * 60;

/** Whether `at` falls in the window. A window that starts and ends at the same minute is empty. */
export function inQuietHours(at: Date, quiet: QuietHours): boolean {
  if (!quiet.quietHours || quiet.quietStart === quiet.quietEnd) return false;
  const minute = at.getHours() * 60 + at.getMinutes();
  return quiet.quietStart < quiet.quietEnd
    ? minute >= quiet.quietStart && minute < quiet.quietEnd
    : minute >= quiet.quietStart || minute < quiet.quietEnd;
}

/** The reminders to schedule: those that would fire in quiet hours are left out. */
export function outsideQuietHours<T extends { fireAt: number }>(reminders: readonly T[], quiet: QuietHours): T[] {
  return reminders.filter((r) => !inQuietHours(new Date(r.fireAt), quiet));
}

/** A time of day as a Date today, for the time picker. */
export function minutesToDate(minutes: number, today = new Date()): Date {
  const d = new Date(today);
  d.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
  return d;
}

/** The time the picker returned, as minutes after midnight. */
export function dateToMinutes(date: Date): number {
  return (date.getHours() * 60 + date.getMinutes()) % DAY_MINUTES;
}
