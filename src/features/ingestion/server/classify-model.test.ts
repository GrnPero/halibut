import { NoObjectGeneratedError } from "ai";
import { describe, expect, test } from "vitest";

import { classifyRoleWithModel } from "@/features/ingestion/server/classify-model";
import { config } from "@/server/config";
import { jsonModel, sentTo } from "@tests/helpers/json-model";

const TITLE = "Software Engineer";
const DESCRIPTION = "Build Laravel APIs and React screens.";

const roleModel = (category: string) => jsonModel({ category });

describe("classifyRoleWithModel", () => {
  test("returns the model's category", async () => {
    expect(
      await classifyRoleWithModel(TITLE, DESCRIPTION, roleModel("full_stack")),
    ).toBe("full_stack");
  });

  test("sends the title and description as user text, never as instructions", async () => {
    const model = roleModel("full_stack");

    await classifyRoleWithModel(TITLE, DESCRIPTION, model);

    expect(sentTo(model).user).toContain(TITLE);
    expect(sentTo(model).user).toContain(DESCRIPTION);
    expect(sentTo(model).system).not.toContain(DESCRIPTION);
  });

  test("works from the title alone", async () => {
    const model = roleModel("other");

    expect(await classifyRoleWithModel(TITLE, null, model)).toBe("other");
    expect(sentTo(model).user).not.toContain("null");
  });

  test("trims a long description", async () => {
    const model = roleModel("other");
    const kept = "x".repeat(config.llm.classifyMaxChars);

    await classifyRoleWithModel(TITLE, `${kept}CUT`, model);

    expect(sentTo(model).user).toContain(kept);
    expect(sentTo(model).user).not.toContain("CUT");
  });

  // "unknown" means not classified yet, so it isn't an answer.
  test.each(["manager", "unknown"])("rejects %s", async (category) => {
    await expect(
      classifyRoleWithModel(TITLE, DESCRIPTION, roleModel(category)),
    ).rejects.toSatisfy((error) => NoObjectGeneratedError.isInstance(error));
  });
});
