import { describe, expect, test } from "vitest";

import { uniqueTerms } from "@/features/resumes/search-terms";

describe("uniqueTerms", () => {
  test("trims, drops blanks, and keeps the first spelling of each", () => {
    expect(
      uniqueTerms([
        " Laravel developer ",
        "",
        "  ",
        "laravel Developer",
        "PHP",
      ]),
    ).toEqual(["Laravel developer", "PHP"]);
  });
});
