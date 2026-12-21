import { APICallError, RetryError } from "ai";
import { afterEach, describe, expect, test, vi } from "vitest";

import { describeLlmError, logLlmError } from "@/server/llm/errors";

// Made-up prompt text standing in for resume or job text.
const PROMPT_TEXT = "PRIVATE-PROMPT-TEXT";

function billingError() {
  return new APICallError({
    message: "Your credit balance is too low.",
    url: "https://api.example.test/v1/messages",
    requestBodyValues: { messages: [{ content: PROMPT_TEXT }] },
    statusCode: 402,
    responseBody: `{"echo":"${PROMPT_TEXT}"}`,
    isRetryable: false,
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("describeLlmError", () => {
  test("keeps only the name, status and message of an API error", () => {
    expect(describeLlmError(billingError())).toEqual({
      name: "AI_APICallError",
      status: 402,
      message: "Your credit balance is too low.",
    });
  });

  test("reads the status from the last error of a retry error", () => {
    const error = new RetryError({
      message: "Failed after 3 attempts.",
      reason: "maxRetriesExceeded",
      errors: [billingError()],
    });

    expect(describeLlmError(error).status).toBe(402);
  });

  test("handles a value that isn't an Error", () => {
    expect(describeLlmError("boom")).toEqual({
      name: "UnknownError",
      status: null,
      message: "boom",
    });
  });
});

describe("logLlmError", () => {
  test("never logs the request or response body", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    logLlmError("Embedding failed", billingError());

    expect(JSON.stringify(spy.mock.calls)).not.toContain(PROMPT_TEXT);
  });
});
