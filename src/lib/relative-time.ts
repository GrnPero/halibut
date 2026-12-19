// Halibut: "2h ago" text, with the current time passed in so tests control it.

import { messages } from "@/lib/messages";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const WEEK_MS = 7 * DAY_MS;
const MONTH_MS = 30 * DAY_MS;

/** Each unit and its length, largest first. */
const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["month", MONTH_MS],
  ["week", WEEK_MS],
  ["day", DAY_MS],
  ["hour", HOUR_MS],
  ["minute", MINUTE_MS],
];

const format = new Intl.RelativeTimeFormat(messages.jobs.locale, {
  style: "narrow",
  numeric: "always",
});

/**
 * Says how long ago a time was, in its largest whole unit ("5m ago", "2h ago").
 *
 * @param date - The past time.
 * @param now - The current time.
 * @returns The text, or "just now" under a minute (and for future times).
 */
export function relativeTime(date: Date, now: Date): string {
  const elapsed = now.getTime() - date.getTime();

  for (const [unit, length] of UNITS) {
    if (elapsed >= length)
      return format.format(-Math.floor(elapsed / length), unit);
  }

  return messages.time.justNow;
}
