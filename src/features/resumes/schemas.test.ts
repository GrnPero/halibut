// @vitest-environment node
import { describe, expect, test } from "vitest";

import { uploadResumeSchema } from "@/features/resumes/schemas";
import { config } from "@/server/config";

const file = new File(["made up"], "resume.pdf");

const valid = { name: "Laravel", file, isPrimary: false, searchTerms: [] };

const firstIssue = (input: unknown) =>
  uploadResumeSchema.safeParse(input).error?.issues[0].message;

describe("uploadResumeSchema", () => {
  test("trims the name", () => {
    expect(
      uploadResumeSchema.parse({ ...valid, name: "  Laravel " }).name,
    ).toBe("Laravel");
  });

  test.each([
    ["a blank name", { name: "   " }, "NAME_REQUIRED"],
    [
      "a name over the limit",
      { name: "x".repeat(config.resumes.nameMaxLength + 1) },
      "NAME_TOO_LONG",
    ],
    ["a missing file", { file: null }, "FILE_REQUIRED"],
    // What a browser submits for an empty file input.
    ["an unpicked file", { file: new File([], "") }, "FILE_REQUIRED"],
  ])("rejects %s", (_label, fields, code) => {
    expect(firstIssue({ ...valid, ...fields })).toBe(code);
  });

  test("trims terms, drops blanks, and keeps the first of each ignoring case", () => {
    const { searchTerms } = uploadResumeSchema.parse({
      ...valid,
      searchTerms: [" Laravel developer ", "", "laravel Developer", "React"],
    });

    expect(searchTerms).toEqual(["Laravel developer", "React"]);
  });
});
