import { MockLanguageModelV4 } from "ai/test";
import { afterEach, describe, expect, test, vi } from "vitest";
import { z } from "zod";

import { MissingApiKeyError } from "@/server/llm/errors";
import { API_KEY_ENV } from "@/server/llm/models";
import { generateStructured } from "@/server/llm/structured";

const Answer = z.object({ color: z.enum(["red", "blue"]) });

// A model that answers every call with the given text.
function textModel(text: string) {
  return new MockLanguageModelV4({
    doGenerate: async () => ({
      content: [{ type: "text", text }],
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

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("generateStructured", () => {
  test("returns the model's answer, parsed by the schema", async () => {
    const answer = await generateStructured({
      schema: Answer,
      system: "Pick a color.",
      prompt: "The sky",
      model: textModel('{"color":"blue"}'),
    });

    expect(answer).toEqual({ color: "blue" });
  });

  test("sends the system prompt and the user text", async () => {
    const model = textModel('{"color":"red"}');

    await generateStructured({
      schema: Answer,
      system: "Pick a color.",
      prompt: "A fire truck",
      model,
    });

    const sent = JSON.stringify(model.doGenerateCalls[0].prompt);

    expect(sent).toContain("Pick a color.");
    expect(sent).toContain("A fire truck");
  });

  test("rejects an answer outside the schema", async () => {
    await expect(
      generateStructured({
        schema: Answer,
        system: "Pick a color.",
        prompt: "Grass",
        model: textModel('{"color":"green"}'),
      }),
    ).rejects.toThrow();
  });

  test("throws the typed error when the Anthropic key is missing", async () => {
    vi.stubEnv(API_KEY_ENV.anthropic, "");

    await expect(
      generateStructured({ schema: Answer, system: "s", prompt: "p" }),
    ).rejects.toBeInstanceOf(MissingApiKeyError);
  });
});
