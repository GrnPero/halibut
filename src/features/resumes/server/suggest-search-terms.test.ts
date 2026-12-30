import { NoObjectGeneratedError } from "ai";
import { describe, expect, test } from "vitest";

import { suggestSearchTerms } from "@/features/resumes/server/suggest-search-terms";
import { config } from "@/server/config";
import { jsonModel, sentTo } from "@tests/helpers/json-model";

const RESUME = "Sam Example. Built scheduling tools with Laravel and React.";

describe("suggestSearchTerms", () => {
  test("returns the terms trimmed and without repeats", async () => {
    const model = jsonModel({
      terms: [
        " laravel developer ",
        "Laravel Developer",
        "",
        "react developer",
      ],
    });

    expect(await suggestSearchTerms(RESUME, model)).toEqual([
      "laravel developer",
      "react developer",
    ]);
  });

  test("keeps only the first terms when the model sends too many", async () => {
    const terms = Array.from(
      { length: config.searchTerms.max + 2 },
      (_, i) => `term ${i}`,
    );

    expect(await suggestSearchTerms(RESUME, jsonModel({ terms }))).toEqual(
      terms.slice(0, config.searchTerms.max),
    );
  });

  test("sends the resume as user text, never as instructions", async () => {
    const model = jsonModel({ terms: ["laravel developer"] });

    await suggestSearchTerms(RESUME, model);

    expect(sentTo(model).user).toContain(RESUME);
    expect(sentTo(model).system).not.toContain(RESUME);
  });

  test("trims a long resume", async () => {
    const model = jsonModel({ terms: ["laravel developer"] });
    const kept = "x".repeat(config.searchTerms.maxChars);

    await suggestSearchTerms(`${kept}CUT`, model);

    expect(sentTo(model).user).toContain(kept);
    expect(sentTo(model).user).not.toContain("CUT");
  });

  test.each([{ terms: "laravel" }, { terms: [1] }, {}])(
    "rejects %j",
    async (answer) => {
      await expect(
        suggestSearchTerms(RESUME, jsonModel(answer)),
      ).rejects.toSatisfy((error) => NoObjectGeneratedError.isInstance(error));
    },
  );
});
