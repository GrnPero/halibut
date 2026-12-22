// Halibut: a fake role model for integration tests, standing in for
// classifyRoleWithModel() so no test calls Claude.

import { NoObjectGeneratedError } from "ai";

import type { ClassifiedRole } from "@/features/ingestion/server/classify";
import type { RoleModel } from "@/features/ingestion/server/role-classification.service";

/** A fake role model plus every title it was asked about. */
export type FakeRoleModel = RoleModel & { calls: string[] };

/**
 * A role model that gives the same answer every time.
 *
 * @param answer - The category, or an error to throw; a function picks one by title.
 * @returns The fake, recording each call's title.
 */
export function fakeRoleModel(
  answer: ClassifiedRole | Error | ((title: string) => ClassifiedRole | Error),
): FakeRoleModel {
  const calls: string[] = [];

  const classify = async (title: string) => {
    calls.push(title);

    const result = typeof answer === "function" ? answer(title) : answer;

    if (result instanceof Error) throw result;

    return result;
  };

  return Object.assign(classify, { calls });
}

/**
 * The SDK's error for an answer outside the schema.
 *
 * @returns The error.
 */
export function unusableAnswer(): NoObjectGeneratedError {
  return new NoObjectGeneratedError({
    message: "No object generated: response did not match schema.",
    response: { id: "r", timestamp: new Date(0), modelId: "mock" },
    usage: {
      inputTokens: undefined,
      inputTokenDetails: {
        noCacheTokens: undefined,
        cacheReadTokens: undefined,
        cacheWriteTokens: undefined,
      },
      outputTokens: undefined,
      outputTokenDetails: {
        textTokens: undefined,
        reasoningTokens: undefined,
      },
      totalTokens: undefined,
    },
    finishReason: "stop",
  });
}
