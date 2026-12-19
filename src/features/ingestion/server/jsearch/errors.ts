import "server-only";

import { messages } from "@/lib/messages";

/** JSEARCH_API_KEY isn't set, so no request can be made. */
export class JSearchKeyMissingError extends Error {
  /** Carries the message the failed run records. */
  constructor() {
    super(messages.jsearch.missingKey);
    this.name = "JSearchKeyMissingError";
  }
}
