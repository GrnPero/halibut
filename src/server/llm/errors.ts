import "server-only";

import { APICallError, NoObjectGeneratedError, RetryError } from "ai";

import { messages } from "@/lib/messages";

/** A model was called without its API key in `.env`. */
export class MissingApiKeyError extends Error {
  /**
   * @param keyName - The env var that isn't set, like `OPENAI_API_KEY`.
   */
  constructor(readonly keyName: string) {
    super(messages.llm.missingKey(keyName));
    this.name = "MissingApiKeyError";
  }
}

/** The embedding model returned vectors that don't fit `vector(1536)`. */
export class EmbeddingDimensionError extends Error {
  /**
   * @param message - What was wrong with the vectors.
   */
  constructor(message: string) {
    super(message);
    this.name = "EmbeddingDimensionError";
  }
}

/** The parts of a model error that are safe to log. */
export type LlmErrorSummary = {
  name: string;
  status: number | null;
  message: string;
};

/**
 * Reduces a model error to its name, HTTP status and message. The full SDK
 * error carries the request body, which holds resume or job text.
 *
 * @param error - What the model call threw.
 * @returns The safe summary.
 */
export function describeLlmError(error: unknown): LlmErrorSummary {
  if (!(error instanceof Error))
    return { name: "UnknownError", status: null, message: String(error) };

  return { name: error.name, status: statusOf(error), message: error.message };
}

/**
 * Tells an answer that didn't fit the schema from a failed call. The next
 * call may still work after the first, but not after a billing or key error.
 *
 * @param error - What the model call threw.
 * @returns True when the model answered but the answer is unusable.
 */
export function isUnusableAnswer(error: unknown): boolean {
  return NoObjectGeneratedError.isInstance(error);
}

/**
 * Logs a model error as its safe summary only.
 *
 * @param context - What was being done, like "Embedding failed".
 * @param error - What the model call threw.
 */
export function logLlmError(context: string, error: unknown): void {
  console.error(context, describeLlmError(error));
}

/**
 * Finds the HTTP status of a failed call, looking past the SDK's retries.
 *
 * @param error - What the model call threw.
 * @returns The status, or null when there was no HTTP response.
 */
function statusOf(error: unknown): number | null {
  if (APICallError.isInstance(error)) return error.statusCode ?? null;

  if (RetryError.isInstance(error)) return statusOf(error.lastError);

  return null;
}
