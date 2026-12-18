// Halibut: turns a Search more run into what its button shows. Shared by the
// Server Action (which builds it) and the button (which starts from idle).

import type { SourceRunResult } from "@/features/ingestion/server/types";
import type { SearchMoreState } from "@/features/ingestion/types";
import { messages } from "@/lib/messages";

/** The button's state before the first click. */
export const SEARCH_MORE_IDLE: SearchMoreState = {
  summary: null,
  notLinked: false,
  failed: false,
  alreadyRunning: false,
};

/**
 * Sums a run's results into what the Search more button shows.
 *
 * @param results - One result per source that ran.
 * @returns The counts, plus a flag for each kind of problem.
 */
export function summarizeRuns(
  results: readonly SourceRunResult[],
): SearchMoreState {
  const state: SearchMoreState = { ...SEARCH_MORE_IDLE };

  // Counts every run: a failed one may have saved jobs before it failed.
  const inserted = results.reduce((sum, r) => sum + r.inserted, 0);
  const duplicates = results.reduce((sum, r) => sum + r.duplicates, 0);

  if (results.some((r) => r.status === "succeeded"))
    state.summary = { inserted, duplicates };

  for (const result of results) {
    if (result.status === "skipped") state.alreadyRunning = true;

    if (result.status !== "failed") continue;

    // The source's not-linked error carries this exact message.
    if (result.error === messages.larajobs.notLinkedError)
      state.notLinked = true;
    else state.failed = true;
  }

  return state;
}
