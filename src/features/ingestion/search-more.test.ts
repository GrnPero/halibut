import { describe, expect, test } from "vitest";

import {
  SEARCH_MORE_IDLE,
  summarizeRuns,
} from "@/features/ingestion/search-more";
import type { SourceRunResult } from "@/features/ingestion/server/types";
import { messages } from "@/lib/messages";

function result(overrides: Partial<SourceRunResult> = {}): SourceRunResult {
  return {
    source: "larajobs",
    status: "succeeded",
    fetched: 0,
    inserted: 0,
    duplicates: 0,
    error: null,
    ...overrides,
  };
}

describe("summarizeRuns", () => {
  test("counts new and already-found jobs from a successful run", () => {
    const state = summarizeRuns([
      result({ fetched: 5, inserted: 3, duplicates: 2 }),
    ]);

    expect(state).toEqual({
      ...SEARCH_MORE_IDLE,
      summary: { inserted: 3, duplicates: 2 },
    });
  });

  test("adds up the counts of every source", () => {
    const state = summarizeRuns([
      result({ inserted: 3, duplicates: 2 }),
      result({ source: "jsearch", inserted: 1, duplicates: 4 }),
    ]);

    expect(state.summary).toEqual({ inserted: 4, duplicates: 6 });
  });

  test("flags a source that isn't linked, with no summary", () => {
    const state = summarizeRuns([
      result({ status: "failed", error: messages.larajobs.notLinkedError }),
    ]);

    expect(state).toEqual({ ...SEARCH_MORE_IDLE, notLinked: true });
  });

  test("flags any other failure", () => {
    const state = summarizeRuns([
      result({ status: "failed", error: "Larajobs returned 500" }),
    ]);

    expect(state).toEqual({ ...SEARCH_MORE_IDLE, failed: true });
  });

  test("flags a source that was already running", () => {
    const state = summarizeRuns([result({ status: "skipped" })]);

    expect(state).toEqual({ ...SEARCH_MORE_IDLE, alreadyRunning: true });
  });

  test("keeps the summary when only some sources failed", () => {
    const state = summarizeRuns([
      result({ inserted: 2, duplicates: 1 }),
      result({ source: "jsearch", status: "failed", error: "timeout" }),
    ]);

    expect(state.summary).toEqual({ inserted: 2, duplicates: 1 });
    expect(state.failed).toBe(true);
  });
});
