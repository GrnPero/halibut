// Halibut: a mock language model for unit tests of structured answers, so no
// test calls Claude.

import { MockLanguageModelV4 } from "ai/test";

/**
 * A model that answers every call with the same JSON.
 *
 * @param answer - What the model answers, before it's checked by a schema.
 * @returns The mock.
 */
export function jsonModel(answer: unknown): MockLanguageModelV4 {
  return new MockLanguageModelV4({
    doGenerate: async () => ({
      content: [{ type: "text", text: JSON.stringify(answer) }],
      finishReason: { unified: "stop", raw: undefined },
      usage: {
        inputTokens: {
          total: 1,
          noCache: 1,
          cacheRead: undefined,
          cacheWrite: undefined,
        },
        outputTokens: { total: 1, text: 1, reasoning: undefined },
      },
      warnings: [],
    }),
  });
}

/**
 * What the model was sent on its first call, split by role.
 *
 * @param model - The mock.
 * @returns The system and user messages, as JSON text.
 */
export function sentTo(model: MockLanguageModelV4): {
  system: string;
  user: string;
} {
  const { prompt } = model.doGenerateCalls[0];

  const byRole = (role: string) =>
    JSON.stringify(prompt.filter((message) => message.role === role));

  return { system: byRole("system"), user: byRole("user") };
}
