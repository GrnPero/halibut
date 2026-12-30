import { describe, expect, test } from "vitest";

import { activeTab, resumeTabPath } from "@/features/resumes/tabs";

const primary = { id: "id-primary", label: "Laravel" };
const other = { id: "id-other", label: "AI" };
const tabs = [primary, other];

describe("activeTab", () => {
  test("picks the requested resume", () => {
    expect(activeTab(tabs, other.id)).toEqual(other);
  });

  // Tabs come primary first, so the first one is the fallback.
  test.each([
    ["nothing is requested", undefined],
    ["the ID is unknown", "someone-elses-id"],
    ["the ID is malformed", "'; DROP TABLE"],
    ["the parameter is repeated", [other.id, primary.id]],
  ])("falls back to the primary when %s", (_label, requested) => {
    expect(activeTab(tabs, requested)).toEqual(primary);
  });

  test("is null when there are no resumes", () => {
    expect(activeTab([], primary.id)).toBeNull();
  });
});

describe("resumeTabPath", () => {
  test("links to the Jobs page with the resume's ID", () => {
    expect(resumeTabPath(other.id)).toBe(`/?resume=${other.id}`);
  });
});
