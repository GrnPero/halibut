import { describe, expect, test } from "vitest";

import {
  HOME_PATH,
  LOGIN_PATH,
  loginPath,
  NEXT_PARAM,
  safeNextPath,
} from "@/features/auth/redirect";

describe("loginPath", () => {
  test("carries the page to return to in ?next=", () => {
    const url = new URL(loginPath("/jobs/123?tab=notes"), "http://x.test");

    expect(url.pathname).toBe(LOGIN_PATH);
    expect(url.searchParams.get(NEXT_PARAM)).toBe("/jobs/123?tab=notes");
  });

  test("leaves ?next= off for the home path, where sign-in goes anyway", () => {
    expect(loginPath(HOME_PATH)).toBe(LOGIN_PATH);
  });

  test("round-trips through safeNextPath", () => {
    const next = "/applications?status=open";
    const url = new URL(loginPath(next), "http://x.test");

    expect(safeNextPath(url.searchParams.get(NEXT_PARAM))).toBe(next);
  });
});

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
