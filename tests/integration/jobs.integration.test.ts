// Halibut: the job lists against the test database. All hide dismissed,
// filtered-out and other users' jobs; the ranked one orders by a resume, and
// the unranked ones hold the jobs it can't place.

import type { User } from "@generated/prisma/client";
import { beforeEach, describe, expect, it } from "vitest";

import {
  listJobs,
  listRankedJobs,
  listUnrankedJobs,
} from "@/features/jobs/server/queries";
import { scopeToUser } from "@/server/db/scope/scoped-client";
import { setJobEmbedding, setResumeEmbedding } from "@/server/db/vectors";
import { createTestUser, testPrisma } from "@tests/helpers/db";
import { axisVector } from "@tests/helpers/embedder";

const RANK_LIMIT = 50;

let user: User;

beforeEach(async () => {
  user = await createTestUser();
});

// Made-up job; no real company or posting.
async function createJob(
  owner: User,
  title: string,
  fields: {
    description?: string | null;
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

describe("listRankedJobs", () => {
  // A job with an embedding; axisVector(1, 0) matches the first resume best.
  async function createEmbeddedJob(
    owner: User,
    title: string,
    vector: number[],
    fields: Parameters<typeof createJob>[2] = {},
  ) {
    const job = await createJob(owner, title, fields);

    await setJobEmbedding(owner.id, job.id, vector);

    return job;
  }

  async function createResume(owner: User, label: string, vector: number[]) {
    const resume = await testPrisma.resume.create({
      data: { userId: owner.id, label, content: "Developer." },
    });

    await setResumeEmbedding(owner.id, resume.id, vector);

    return resume;
  }

  const rank = (resumeId: string, limit = RANK_LIMIT) =>
    listRankedJobs(scopeToUser(testPrisma, user.id), user.id, resumeId, limit);

  it("lists the closest jobs first, with their score and row details", async () => {
    const resume = await createResume(user, "Laravel", axisVector(1, 0));

    // Newest first would give the opposite order.
    await createEmbeddedJob(user, "Close", axisVector(1, 0), {
      postedAt: new Date("2026-12-01"),
    });
    await createEmbeddedJob(user, "Far", axisVector(1, 1), {
      postedAt: new Date("2026-12-08"),
    });

    const jobs = await rank(resume.id);

    expect(titles(jobs)).toEqual(["Close", "Far"]);
    expect(jobs[0]).toMatchObject({ company: { name: "Acme Widgets" } });
    expect(jobs[0].matchScore).toBeCloseTo(1);
    expect(jobs[1].matchScore).toBeCloseTo(Math.SQRT1_2);
  });

  it("shows the same jobs in every tab, each in its own order", async () => {
    const first = await createResume(user, "Laravel", axisVector(1, 0));
    const second = await createResume(user, "AI", axisVector(0, 1));
    const laravel = await createEmbeddedJob(user, "Laravel", axisVector(1, 0));
    const ai = await createEmbeddedJob(user, "AI", axisVector(0, 1));

    const ids = async (resumeId: string) =>
      (await rank(resumeId)).map((job) => job.id);

    expect(await ids(first.id)).toEqual([laravel.id, ai.id]);
    expect(await ids(second.id)).toEqual([ai.id, laravel.id]);
  });

  it("leaves out hidden jobs, jobs with no embedding and other users' jobs", async () => {
    const other = await createTestUser();
    const resume = await createResume(user, "Laravel", axisVector(1, 0));
    const vector = axisVector(1, 0);

    await createEmbeddedJob(user, "Kept", vector);
    await createEmbeddedJob(user, "Dismissed", vector, {
      dismissedAt: new Date(),
    });
    await createEmbeddedJob(user, "Failed", vector, {
      passedHardFilters: false,
    });
    await createEmbeddedJob(other, "Theirs", vector);
    await createJob(user, "No embedding");

    expect(titles(await rank(resume.id))).toEqual(["Kept"]);
  });

  it("returns the closest jobs up to the limit", async () => {
    const resume = await createResume(user, "Laravel", axisVector(1, 0));

    await createEmbeddedJob(user, "Far", axisVector(0, 1));
    await createEmbeddedJob(user, "Close", axisVector(1, 0));

    expect(titles(await rank(resume.id, 1))).toEqual(["Close"]);
  });

  it("returns nothing for another user's resume", async () => {
    const other = await createTestUser();
    const theirs = await createResume(other, "Theirs", axisVector(1, 0));

    await createEmbeddedJob(user, "Mine", axisVector(1, 0));

    expect(await rank(theirs.id)).toEqual([]);
  });
});

describe("listUnrankedJobs", () => {
  const DESCRIPTION = "Build Laravel services.";

  const listUnranked = () =>
    listUnrankedJobs(scopeToUser(testPrisma, user.id), user.id);

  it("splits the jobs by whether they have a description", async () => {
    await createJob(user, "Stub", { description: null });
    await createJob(user, "Described", { description: DESCRIPTION });

    const { needsDescription, notRankedYet } = await listUnranked();

    expect(titles(needsDescription)).toEqual(["Stub"]);
    expect(titles(notRankedYet)).toEqual(["Described"]);
    expect(needsDescription[0]).toMatchObject({
      company: { name: "Acme Widgets" },
    });
  });

  it("puts every visible job in the ranking or in exactly one section", async () => {
    const resume = await testPrisma.resume.create({
      data: { userId: user.id, label: "Laravel", content: "Developer." },
    });

    const ranked = await createJob(user, "Ranked", {
      description: DESCRIPTION,
    });

    await createJob(user, "Null", { description: null });
    await createJob(user, "Empty", { description: "" });
    await createJob(user, "Whitespace", { description: " \n " });
    await createJob(user, "Not embedded", { description: DESCRIPTION });
    await setResumeEmbedding(user.id, resume.id, axisVector(1));
    await setJobEmbedding(user.id, ranked.id, axisVector(1));

    const db = scopeToUser(testPrisma, user.id);
    const visible = await listJobs(db);
    const { needsDescription, notRankedYet } = await listUnranked();

    const shown = [
      ...(await listRankedJobs(db, user.id, resume.id, RANK_LIMIT)),
      ...needsDescription,
      ...notRankedYet,
    ];

    expect(titles(shown).sort()).toEqual(titles(visible).sort());
  });

  it("puts the newest posting first and undated ones last, in both sections", async () => {
    const newestFirst = ["Newer", "Older", "Undated"];

    for (const [section, description] of [
      ["stub", null],
      ["described", DESCRIPTION],
    ]) {
      await createJob(user, `Older ${section}`, {
        description,
        postedAt: new Date("2026-12-01"),
      });
      await createJob(user, `Undated ${section}`, {
        description,
        postedAt: null,
      });
      await createJob(user, `Newer ${section}`, {
        description,
        postedAt: new Date("2026-12-08"),
      });
    }

    const { needsDescription, notRankedYet } = await listUnranked();

    expect(titles(needsDescription)).toEqual(
      newestFirst.map((title) => `${title} stub`),
    );
    expect(titles(notRankedYet)).toEqual(
      newestFirst.map((title) => `${title} described`),
    );
  });

  it("leaves out dismissed, filtered-out and other users' jobs", async () => {
    const other = await createTestUser();

    for (const description of [null, DESCRIPTION]) {
      const kind = description ? "described" : "stub";

      await createJob(user, `Dismissed ${kind}`, {
        description,
        dismissedAt: new Date(),
      });
      await createJob(user, `Failed ${kind}`, {
        description,
        passedHardFilters: false,
      });
      await createJob(other, `Theirs ${kind}`, { description });
    }

    expect(await listUnranked()).toEqual({
      needsDescription: [],
      notRankedYet: [],
    });
  });
});
