import "server-only";

import type { NormalizedListing } from "@/features/ingestion/schemas";
import type { RunStatus, SourceKind } from "@/lib/enums";

/** What a source gets on each fetch. */
export type FetchContext = {
  // When the last successful run of this source started; null on the first run.
  since: Date | null;
};

/**
 * A place jobs come from. Each source gets its own dependencies (clients,
 * tokens) through its constructor, so `fetch` only needs the context.
 */
export interface JobSource {
  /** Which source this is; stored on its runs and sightings. */
  readonly kind: SourceKind;

  /**
   * Fetches the source's current listings.
   *
   * @param ctx - The fetch context.
   * @returns The listings, mapped to the common shape.
   * @throws {PartialFetchError} If it failed partway; the run saves the
   *   listings it carries, then records the failure.
   * @throws Whatever else the source fails with; the run records its message.
   */
  fetch(ctx: FetchContext): Promise<NormalizedListing[]>;
}

/** Returns the current time; injected so tests can control it. */
export type Clock = () => Date;

/** Tunable values the ingestion service needs. */
export type IngestionSettings = {
  // A running run older than this counts as crashed and no longer blocks.
  staleRunMinutes: number;
};

/** What happened to one source in a run. */
export type SourceRunResult = {
  source: SourceKind;
  // "skipped": another run of this source was still running.
  status: RunStatus | "skipped";
  fetched: number;
  inserted: number;
  duplicates: number;
  error: string | null;
};
