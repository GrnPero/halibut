import "server-only";

/**
 * Thrown when a query through a scoped client names another user, or uses an
 * operation the scope doesn't cover.
 */
export class ScopeViolationError extends Error {
  /**
   * @param model - The model the query ran on.
   * @param detail - What the query did wrong.
   */
  constructor(model: string, detail: string) {
    super(`Scoped ${model} query refused: ${detail}`);
    this.name = "ScopeViolationError";
  }
}
