// Halibut: RoleClassificationService's backfill (npm run jobs:classify)
// against the test database, with a fake model.

import type { User } from "@generated/prisma/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  RoleClassificationService,
  type RoleModel,
} from "@/features/ingestion/server/role-classification.service";
import { RoleCategory } from "@/lib/enums";
import { scopeToUser } from "@/server/db/scope/scoped-client";
import { createTestUser, testPrisma } from "@tests/helpers/db";
import { fakeRoleModel, unusableAnswer } from "@tests/helpers/role-model";

const MAX_CALLS = 2;

let alice: User;
let bob: User;

beforeEach(async () => {
  alice = await createTestUser();
  bob = await createTestUser();
  // Failures log a line; keep the test output quiet.
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

const service = (model: RoleModel, owner: User = alice) =>
  new RoleClassificationService(
    scopeToUser(testPrisma, owner.id),
    model,
    MAX_CALLS,
  );

// Made-up jobs, each found a day after the one before it.
async function createJobs(
  owner: User,
  titles: string[],
  roleCategory: RoleCategory = "unknown",
) {
  const company = await testPrisma.company.create({
    data: {
      userId: owner.id,
      name: "Acme Widgets",
      normalizedName: `acme-${titles.join("-")}`,
    },
  });

  await testPrisma.job.createMany({
    data: titles.map((title, i) => ({
      userId: owner.id,
      companyId: company.id,
      title,
      fingerprint: `fp-${title}`,
      roleCategory,
      firstFoundAt: new Date(Date.UTC(2026, 11, i + 1)),
    })),
  });
}

async function roles(owner: User) {
  const jobs = await testPrisma.job.findMany({ where: { userId: owner.id } });

  return Object.fromEntries(jobs.map((job) => [job.title, job.roleCategory]));
}

describe("backfill", () => {
  it("classifies unknown jobs, newest first, up to the limit", async () => {
    await createJobs(alice, ["A", "B", "C"]);

    const model = fakeRoleModel("backend");

    expect(await service(model).backfill()).toEqual({
      classified: 2,
      remaining: 1,
      stopped: false,
    });
    expect(model.calls).toEqual(["C", "B"]);
    expect(await roles(alice)).toEqual({
      A: "unknown",
      B: "backend",
      C: "backend",
    });
  });

  it("leaves jobs that already have a category alone", async () => {
    await createJobs(alice, ["A"], "mobile");

    const model = fakeRoleModel("backend");

    await service(model).backfill();

    expect(model.calls).toEqual([]);
    expect(await roles(alice)).toEqual({ A: "mobile" });
  });

  it("stops at the first failed call", async () => {
    await createJobs(alice, ["A", "B"]);

    const model = fakeRoleModel(new Error("Your credit balance is too low."));

    expect(await service(model).backfill()).toEqual({
      classified: 0,
      remaining: 2,
      stopped: true,
    });
    expect(model.calls).toHaveLength(1);
  });

  it("an unusable answer leaves that job unknown and moves on", async () => {
    await createJobs(alice, ["A", "B"]);

    const model = fakeRoleModel((title) =>
      title === "B" ? unusableAnswer() : "backend",
    );

    expect(await service(model).backfill()).toEqual({
      classified: 1,
      remaining: 1,
      stopped: false,
    });
    expect(await roles(alice)).toEqual({ A: "backend", B: "unknown" });
  });

  it("only touches the given user's jobs", async () => {
    await createJobs(alice, ["A"]);
    await createJobs(bob, ["B"]);

    await service(fakeRoleModel("backend")).backfill();

    expect(await roles(alice)).toEqual({ A: "backend" });
    expect(await roles(bob)).toEqual({ B: "unknown" });
  });
});
