import { describe, expect, test } from "vitest";

import { messages } from "@/lib/messages";
import { relativeTime } from "@/lib/relative-time";

const NOW = new Date("2026-12-10T12:00:00.000Z");
const MINUTE_MS = 60_000;

const ago = (minutes: number) => new Date(NOW.getTime() - minutes * MINUTE_MS);

describe("relativeTime", () => {
  test.each([
    ["under a minute", 0.5, messages.time.justNow],
    ["minutes", 5, "5m ago"],
    ["hours", 2 * 60, "2h ago"],
    ["days", 3 * 24 * 60, "3d ago"],
    ["weeks", 15 * 24 * 60, "2w ago"],
    ["months", 70 * 24 * 60, "2mo ago"],
  ])("%s", (_label, minutes, expected) => {
    expect(relativeTime(ago(minutes), NOW)).toBe(expected);
  });

  test("rounds down, so 59 minutes is still minutes", () => {
    expect(relativeTime(ago(59), NOW)).toBe("59m ago");
  });

  test("a time in the future reads as just now", () => {
    expect(relativeTime(ago(-5), NOW)).toBe(messages.time.justNow);
  });
});
