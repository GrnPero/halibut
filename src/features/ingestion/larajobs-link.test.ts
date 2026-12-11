import { describe, expect, test } from "vitest";

import {
  ACCOUNT_PATH,
  LINK_RESULT_PARAM,
  accountPathWithResult,
  parseLinkResult,
} from "@/features/ingestion/larajobs-link";
import { LarajobsLinkResult } from "@/features/ingestion/schemas";

describe("accountPathWithResult", () => {
  test("puts the result on the Account page's query string", () => {
    const url = new URL(accountPathWithResult("linked"), "http://x.test");

    expect(url.pathname).toBe(ACCOUNT_PATH);
    expect(url.searchParams.get(LINK_RESULT_PARAM)).toBe("linked");
  });
});

describe("parseLinkResult", () => {
  test.each(LarajobsLinkResult.options)("accepts %s", (result) => {
    expect(parseLinkResult(result)).toBe(result);
  });

  test("ignores an unknown value", () => {
    expect(parseLinkResult("<script>")).toBeNull();
  });

  test("ignores a missing or repeated param", () => {
    expect(parseLinkResult(undefined)).toBeNull();
    expect(parseLinkResult(["linked", "failed"])).toBeNull();
  });
});
