import type { IngestRun } from "@generated/prisma/client";

/** What the Link Larajobs button shows after a failed start. */
export type LinkLarajobsState = { error: string | null };

/** What the Search more button shows after a click. */
export type SearchMoreState = {
  // New and already-found jobs across the sources that ran; null before any did.
  summary: { inserted: number; duplicates: number } | null;
  // Larajobs needs linking first.
  notLinked: boolean;
  // A source failed for another reason.
  failed: boolean;
  // A source was skipped because another search of it was still running.
  alreadyRunning: boolean;
};

/** The Search more Server Action, as the button calls it. */
export type SearchMoreAction = (
  previous: SearchMoreState,
) => Promise<SearchMoreState>;

/** The Link Larajobs Server Action, as the button calls it. */
export type LinkLarajobsAction = (
  previous: LinkLarajobsState,
) => Promise<LinkLarajobsState>;

/** A source's newest finished run, as the "Last fetched" line shows it. */
export type LatestRun = Pick<
  IngestRun,
  "source" | "status" | "finishedAt" | "inserted" | "error"
>;
