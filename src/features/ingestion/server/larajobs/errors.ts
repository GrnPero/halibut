import "server-only";

/** The OAuth callback's state isn't the one this user's link attempt stored. */
export class LarajobsStateMismatchError extends Error {
  /** Names the error; the message carries no state values. */
  constructor() {
    super("The Larajobs callback state doesn't match the stored state.");
    this.name = "LarajobsStateMismatchError";
  }
}
