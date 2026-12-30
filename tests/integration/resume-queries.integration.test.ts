// Halibut: the resumes feature's queries against the test database.

import type { User } from "@generated/prisma/client";
import { beforeEach, describe, expect, it } from "vitest";

import { listResumeTabs } from "@/features/resumes/server/queries";
import { scopeToUser } from "@/server/db/scope/scoped-client";
import { createTestUser, testPrisma } from "@tests/helpers/db";

let user: User;

beforeEach(async () => {
  user = await createTestUser();
});

// Made-up resume text.
const createResume = (owner: User, label: string, isDefault = false) =>
  testPrisma.resume.create({
    data: { userId: owner.id, label, content: "Developer.", isDefault },
  });

describe("listResumeTabs", () => {
  it("lists the primary first, then the rest by name", async () => {
    await createResume(user, "Laravel");
    await createResume(user, "AI");
    await createResume(user, "Python", true);

    const tabs = await listResumeTabs(scopeToUser(testPrisma, user.id));

    expect(tabs.map((tab) => tab.label)).toEqual(["Python", "AI", "Laravel"]);
  });

  it("returns only what a tab needs, never the resume's text", async () => {
    const { id } = await createResume(user, "Laravel", true);

    expect(await listResumeTabs(scopeToUser(testPrisma, user.id))).toEqual([
      { id, label: "Laravel" },
    ]);
  });

  it("leaves out other users' resumes", async () => {
    await createResume(await createTestUser(), "Theirs", true);

    expect(await listResumeTabs(scopeToUser(testPrisma, user.id))).toEqual([]);
  });
});
