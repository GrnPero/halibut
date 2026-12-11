// Halibut: listJobs against the test database. Shows the user's visible jobs,
// newest first, and hides dismissed, filtered-out and other users' jobs.

import type { User } from "@generated/prisma/client";
import { beforeEach, describe, expect, it } from "vitest";

import { listJobs } from "@/features/jobs/server/queries";
import { scopeToUser } from "@/server/db/scope/scoped-client";
import { createTestUser, testPrisma } from "@tests/helpers/db";

let user: User;

beforeEach(async () => {
  user = await createTestUser();
});

// Made-up job; no real company or posting.
async function createJob(
  owner: User,
  title: string,
  fields: {
    postedAt?: Date | null;
    firstFoundAt?: Date;
    passedHardFilters?: boolean | null;
    dismissedAt?: Date | null;
  } = {},
) {
  const company = await testPrisma.company.upsert({
    where: {
      userId_normalizedName: { userId: owner.id, normalizedName: "acme" },
    },
    create: { userId: owner.id, name: "Acme Widgets", normalizedName: "acme" },
    update: {},
  });

  return testPrisma.job.create({
    data: {
      userId: owner.id,
      companyId: company.id,
      title,
      fingerprint: `fp-${title}`,
      ...fields,
    },
  });
}

function titles(jobs: { title: string }[]) {
  return jobs.map((job) => job.title);
}

describe("listJobs", () => {
  it("lists the user's jobs with the company name", async () => {
    await createJob(user, "Laravel Developer");

    const jobs = await listJobs(scopeToUser(testPrisma, user.id));

    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      title: "Laravel Developer",
      company: { name: "Acme Widgets" },
    });
  });

  it("puts the newest posting first and undated ones last", async () => {
    await createJob(user, "Older", { postedAt: new Date("2026-12-01") });
    await createJob(user, "Undated", { postedAt: null });
    await createJob(user, "Newer", { postedAt: new Date("2026-12-08") });

    const jobs = await listJobs(scopeToUser(testPrisma, user.id));

    expect(titles(jobs)).toEqual(["Newer", "Older", "Undated"]);
  });

  it("breaks a tie on the posted date by when the job was found", async () => {
    const day = new Date("2026-12-05");

    await createJob(user, "Found first", {
      postedAt: day,
      firstFoundAt: new Date("2026-12-06T08:00:00Z"),
    });
    await createJob(user, "Found later", {
      postedAt: day,
      firstFoundAt: new Date("2026-12-06T09:00:00Z"),
    });

    const jobs = await listJobs(scopeToUser(testPrisma, user.id));

    expect(titles(jobs)).toEqual(["Found later", "Found first"]);
  });

  it("keeps jobs that passed or weren't checked yet, and hides ones that failed", async () => {
    await createJob(user, "Passed", { passedHardFilters: true });
    await createJob(user, "Unchecked", { passedHardFilters: null });
    await createJob(user, "Failed", { passedHardFilters: false });

    const jobs = await listJobs(scopeToUser(testPrisma, user.id));

    expect(titles(jobs).sort()).toEqual(["Passed", "Unchecked"]);
  });

  it("hides dismissed jobs", async () => {
    await createJob(user, "Kept");
    await createJob(user, "Dismissed", { dismissedAt: new Date() });

    const jobs = await listJobs(scopeToUser(testPrisma, user.id));

    expect(titles(jobs)).toEqual(["Kept"]);
  });

  it("hides other users' jobs", async () => {
    const other = await createTestUser();

    await createJob(user, "Mine");
    await createJob(other, "Theirs");

    const jobs = await listJobs(scopeToUser(testPrisma, user.id));

    expect(titles(jobs)).toEqual(["Mine"]);
  });
});
