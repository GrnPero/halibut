import "server-only";

import type { NormalizedListing } from "@/features/ingestion/schemas";
import { messages } from "@/lib/messages";

/**
 * A source failed partway through. Carries the listings it fetched before the
 * failure, so the run saves them and is still recorded as failed.
 */
export class PartialFetchError extends Error {
  /**
   * @param listings - The listings fetched before the failure.
   * @param cause - The error that stopped the fetch; its message is kept.
   */
  constructor(
    readonly listings: NormalizedListing[],
    cause: unknown,
  ) {
    super(
      cause instanceof Error ? cause.message : messages.ingestion.unknownError,
      { cause },
    );
    this.name = "PartialFetchError";
  }
}
