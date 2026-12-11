import "server-only";

import { messages } from "@/lib/messages";

/** The OAuth callback's state isn't the one this user's link attempt stored. */
export class LarajobsStateMismatchError extends Error {
  /** Names the error; the message carries no state values. */
  constructor() {
    super("The Larajobs callback state doesn't match the stored state.");
    this.name = "LarajobsStateMismatchError";
  }
}

/** The user hasn't linked Larajobs, or the link stopped working. */
export class LarajobsNotLinkedError extends Error {
  /**
   * @param options - The underlying error, if any.
   */
  constructor(options?: ErrorOptions) {
    super(messages.larajobs.notLinkedError, options);
    this.name = "LarajobsNotLinkedError";
  }
}

/** A run needed more search_jobs pages than LARAJOBS_MAX_CALLS allows. */
export class LarajobsPageCapError extends Error {
  /**
   * @param maxCalls - The cap that ran out.
   */
  constructor(maxCalls: number) {
    super(
      `Larajobs had more than ${maxCalls} pages of new jobs; raise LARAJOBS_MAX_CALLS.`,
    );
    this.name = "LarajobsPageCapError";
  }
}
