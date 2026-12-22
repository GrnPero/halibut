import { NoObjectGeneratedError } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, test } from "vitest";

import { classifyRoleWithModel } from "@/features/ingestion/server/classify-model";
import { config } from "@/server/config";

const TITLE = "Software Engineer";
const DESCRIPTION = "Build Laravel APIs and React screens.";

// A model that answers every call with the given category.
function roleModel(category: string) {
  return new MockLanguageModelV4({
    doGenerate: async () => ({
      content: [{ type: "text", text: JSON.stringify({ category }) }],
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

// What the model was sent, split by role.
function sent(model: MockLanguageModelV4) {
  const { prompt } = model.doGenerateCalls[0];

  const byRole = (role: string) =>
    JSON.stringify(prompt.filter((message) => message.role === role));

  return { system: byRole("system"), user: byRole("user") };
}

describe("classifyRoleWithModel", () => {
  test("returns the model's category", async () => {
    expect(
      await classifyRoleWithModel(TITLE, DESCRIPTION, roleModel("full_stack")),
    ).toBe("full_stack");
  });

  test("sends the title and description as user text, never as instructions", async () => {
    const model = roleModel("full_stack");

    await classifyRoleWithModel(TITLE, DESCRIPTION, model);

    expect(sent(model).user).toContain(TITLE);
    expect(sent(model).user).toContain(DESCRIPTION);
    expect(sent(model).system).not.toContain(DESCRIPTION);
  });

  test("works from the title alone", async () => {
    const model = roleModel("other");

    expect(await classifyRoleWithModel(TITLE, null, model)).toBe("other");
    expect(sent(model).user).not.toContain("null");
  });

  test("trims a long description", async () => {
    const model = roleModel("other");
    const kept = "x".repeat(config.llm.classifyMaxChars);

    await classifyRoleWithModel(TITLE, `${kept}CUT`, model);

    expect(sent(model).user).toContain(kept);
    expect(sent(model).user).not.toContain("CUT");
  });

  // "unknown" means not classified yet, so it isn't an answer.
  test.each(["manager", "unknown"])("rejects %s", async (category) => {
    await expect(
      classifyRoleWithModel(TITLE, DESCRIPTION, roleModel(category)),
    ).rejects.toSatisfy((error) => NoObjectGeneratedError.isInstance(error));
  });
});
