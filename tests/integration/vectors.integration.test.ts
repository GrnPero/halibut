// Halibut: the raw-SQL vector module against pgvector. Writes embeddings,
// finds jobs missing one, ranks a user's jobs against a resume and lists the
// ones it can't rank, never touching another user's rows.

import type { User } from "@generated/prisma/client";
import { beforeEach, describe, expect, it } from "vitest";

import {
  jobsMissingEmbedding,
  rankJobsForResume,
  setJobEmbedding,
  setJobEmbeddings,
  setResumeEmbedding,
  unrankedJobs,
} from "@/server/db/vectors";
import { createTestUser, testPrisma } from "@tests/helpers/db";

// Matches vector(1536) in the schema.
const DIMENSIONS = 1536;
const RANK_LIMIT = 50;

/**
 * A made-up unit-ish vector: weight on the first two axes, zeros elsewhere.
 * Cosine similarity to axis(1, 0) is x / sqrt(x² + y²).
 */
function axis(x: number, y: number): number[] {
  const vector = new Array<number>(DIMENSIONS).fill(0);

  vector[0] = x;
  vector[1] = y;

  return vector;
}

let alice: User;
let bob: User;

beforeEach(async () => {
  alice = await createTestUser();
  bob = await createTestUser();
});

// Made-up job; no real company or posting.
async function createJob(
  owner: User,
  title: string,
  fields: {
    description?: string | null;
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
      description: "Build Laravel services.",
      ...fields,
    },
  });
}

// One at a time: in parallel, the company upserts race on its unique key.
async function createJobs(owner: User, titles: string[]) {
  const jobs = [];

  for (const title of titles) jobs.push(await createJob(owner, title));

  return jobs;
}

// Made-up resume text.
function createResume(owner: User, label = "Laravel") {
  return testPrisma.resume.create({
    data: { userId: owner.id, label, content: "Laravel developer." },
  });
}

describe("rankJobsForResume", () => {
  it("orders jobs by cosine similarity to the resume", async () => {
    const resume = await createResume(alice);
    const far = await createJob(alice, "Far");
    const near = await createJob(alice, "Near");
    const middle = await createJob(alice, "Middle");

    await setResumeEmbedding(alice.id, resume.id, axis(1, 0));
    await setJobEmbeddings(alice.id, [
      { jobId: far.id, vector: axis(0, 1) },
      { jobId: near.id, vector: axis(1, 0) },
      { jobId: middle.id, vector: axis(1, 1) },
    ]);

    const ranked = await rankJobsForResume(alice.id, resume.id, {
      limit: RANK_LIMIT,
    });

    expect(ranked.map((r) => r.id)).toEqual([near.id, middle.id, far.id]);
    expect(ranked[0].matchScore).toBeCloseTo(1);
    expect(ranked[1].matchScore).toBeCloseTo(Math.SQRT1_2);
    expect(ranked[2].matchScore).toBeCloseTo(0);
  });

  it("leaves out dismissed jobs, jobs that failed the filters and jobs without an embedding", async () => {
    const resume = await createResume(alice);
    const kept = await createJob(alice, "Kept");

    const unchecked = await createJob(alice, "Unchecked", {
      passedHardFilters: null,
    });

    const dismissed = await createJob(alice, "Dismissed", {
      dismissedAt: new Date(),
    });

    const filtered = await createJob(alice, "Filtered", {
      passedHardFilters: false,
    });

    await createJob(alice, "No embedding");
    await setResumeEmbedding(alice.id, resume.id, axis(1, 0));
    await setJobEmbeddings(
      alice.id,
      [kept, unchecked, dismissed, filtered].map((job) => ({
        jobId: job.id,
        vector: axis(1, 0),
      })),
    );

    const ranked = await rankJobsForResume(alice.id, resume.id, {
      limit: RANK_LIMIT,
    });

    expect(ranked.map((r) => r.id).sort()).toEqual(
      [kept.id, unchecked.id].sort(),
    );
  });

  it("returns at most the limit", async () => {
    const resume = await createResume(alice);
    const jobs = await createJobs(alice, ["A", "B", "C"]);

    await setResumeEmbedding(alice.id, resume.id, axis(1, 0));
    await setJobEmbeddings(
      alice.id,
      jobs.map((job) => ({ jobId: job.id, vector: axis(1, 0) })),
    );

    expect(
      await rankJobsForResume(alice.id, resume.id, { limit: 2 }),
    ).toHaveLength(2);
  });

  it("returns nothing while the resume has no embedding", async () => {
    const resume = await createResume(alice);
    const job = await createJob(alice, "Job");

    await setJobEmbedding(alice.id, job.id, axis(1, 0));

    expect(
      await rankJobsForResume(alice.id, resume.id, { limit: RANK_LIMIT }),
    ).toEqual([]);
  });

  it("never returns another user's jobs, even more similar ones", async () => {
    const resume = await createResume(alice);
    const own = await createJob(alice, "Own");
    const theirs = await createJob(bob, "Theirs");

    await setResumeEmbedding(alice.id, resume.id, axis(1, 0));
    await setJobEmbedding(alice.id, own.id, axis(1, 1));
    await setJobEmbedding(bob.id, theirs.id, axis(1, 0));

    const ranked = await rankJobsForResume(alice.id, resume.id, {
      limit: RANK_LIMIT,
    });

    expect(ranked.map((r) => r.id)).toEqual([own.id]);
  });

  it("can't rank against another user's resume", async () => {
    const bobsResume = await createResume(bob);
    const own = await createJob(alice, "Own");

    await setResumeEmbedding(bob.id, bobsResume.id, axis(1, 0));
    await setJobEmbedding(alice.id, own.id, axis(1, 0));

    expect(
      await rankJobsForResume(alice.id, bobsResume.id, { limit: RANK_LIMIT }),
    ).toEqual([]);
  });
});

describe("writing embeddings", () => {
  it("writes nothing to another user's job", async () => {
    const theirs = await createJob(bob, "Theirs");

    expect(await setJobEmbedding(alice.id, theirs.id, axis(1, 0))).toBe(false);
    expect(
      await setJobEmbeddings(alice.id, [
        { jobId: theirs.id, vector: axis(1, 0) },
      ]),
    ).toBe(0);
    expect(
      (await jobsMissingEmbedding(bob.id, RANK_LIMIT)).map((j) => j.id),
    ).toEqual([theirs.id]);
  });

  it("writes nothing to another user's resume", async () => {
    const bobsResume = await createResume(bob);
    const theirJob = await createJob(bob, "Theirs");

    expect(await setResumeEmbedding(alice.id, bobsResume.id, axis(1, 0))).toBe(
      false,
    );

    await setJobEmbedding(bob.id, theirJob.id, axis(1, 0));

    // Still no resume embedding, so Bob's own ranking is empty.
    expect(
      await rankJobsForResume(bob.id, bobsResume.id, { limit: RANK_LIMIT }),
    ).toEqual([]);
  });

  it("rejects a vector with a number that isn't finite", async () => {
    const job = await createJob(alice, "Job");

    await expect(
      setJobEmbedding(alice.id, job.id, axis(Number.NaN, 0)),
    ).rejects.toThrow();
  });
});

describe("jobsMissingEmbedding", () => {
  it("lists the user's jobs with a description and no embedding", async () => {
    const missing = await createJob(alice, "Missing");
    const embedded = await createJob(alice, "Embedded");

    await createJob(alice, "Stub", { description: null });
    // Nothing to embed, so the backfill must not keep picking it up.
    await createJob(alice, "Blank", { description: "  \n " });
    await createJob(bob, "Bob's");
    await setJobEmbedding(alice.id, embedded.id, axis(1, 0));

    expect(await jobsMissingEmbedding(alice.id, RANK_LIMIT)).toEqual([
      { id: missing.id, description: "Build Laravel services." },
    ]);
  });

  it("returns at most the limit", async () => {
    await createJobs(alice, ["A", "B", "C"]);

    expect(await jobsMissingEmbedding(alice.id, 2)).toHaveLength(2);
  });
});

describe("unrankedJobs", () => {
  it.each([
    ["no description", null, false],
    ["an empty description", "", false],
    ["a whitespace-only description", "  \n\t ", false],
    ["a description", "Build Laravel services.", true],
  ])("flags a job with %s", async (_case, description, hasDescription) => {
    const job = await createJob(alice, "Job", { description });

    expect(await unrankedJobs(alice.id)).toEqual([
      { id: job.id, hasDescription },
    ]);
  });

  it("leaves out jobs that have an embedding, whatever their description", async () => {
    const described = await createJob(alice, "Described");
    const blank = await createJob(alice, "Blank", { description: "" });

    await setJobEmbeddings(
      alice.id,
      [described, blank].map((job) => ({ jobId: job.id, vector: axis(1, 0) })),
    );

    expect(await unrankedJobs(alice.id)).toEqual([]);
  });

  it("keeps unchecked jobs, and leaves out dismissed and filtered-out ones", async () => {
    const unchecked = await createJob(alice, "Unchecked", {
      passedHardFilters: null,
    });

    await createJob(alice, "Dismissed", { dismissedAt: new Date() });
    await createJob(alice, "Filtered", { passedHardFilters: false });

    expect((await unrankedJobs(alice.id)).map((job) => job.id)).toEqual([
      unchecked.id,
    ]);
  });

  it("never returns another user's jobs", async () => {
    const own = await createJob(alice, "Own");

    await createJob(bob, "Theirs");

    expect((await unrankedJobs(alice.id)).map((job) => job.id)).toEqual([
      own.id,
    ]);
  });
});
