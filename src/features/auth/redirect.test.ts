import { describe, expect, test } from "vitest";

import { HOME_PATH, safeNextPath } from "@/features/auth/redirect";

describe("safeNextPath", () => {
  test.each(["/", "/applications", "/jobs/123?tab=notes#top"])(
    "keeps the same-origin path %s",
    (next) => {
      expect(safeNextPath(next)).toBe(next);
    },
  );

  test.each([
    ["missing", null],
    ["empty", ""],
    ["protocol-relative", "//evil.com"],
    ["backslash protocol-relative", "/\\evil.com"],
    // The URL parser strips tab, LF and CR, leaving "//evil.com".
    ["tab-smuggled protocol-relative", "/\t/evil.com"],
    ["newline-smuggled protocol-relative", "/\n/evil.com"],
    ["carriage-return-smuggled protocol-relative", "/\r/evil.com"],
    ["absolute https", "https://evil.com"],
    ["absolute http", "http://evil.com/applications"],
    ["javascript", "javascript:alert(1)"],
    ["relative without a slash", "applications"],
  ])("falls back to home for a %s value", (_label, next) => {
    expect(safeNextPath(next)).toBe(HOME_PATH);
  });
});
