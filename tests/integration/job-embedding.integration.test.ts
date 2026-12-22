// Halibut: JobEmbeddingService against pgvector, with a fake embedder.
// Embeds jobs in batches, skips blank descriptions, stops after a failure,
// and backfills only the given user's jobs.

import type { User } from "@generated/prisma/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { JobEmbeddingService } from "@/features/ingestion/server/job-embedding.service";
import { jobsMissingEmbedding } from "@/server/db/vectors";
import { createTestUser, testPrisma } from "@tests/helpers/db";
import { fakeEmbedder } from "@tests/helpers/embedder";

const BATCH_SIZE = 2;
const LIST_LIMIT = 50;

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

// Made-up jobs, created one at a time so the company upserts don't race.
async function createJobs(
  owner: User,
  titles: string[],
  description: string | null = "Build Laravel services.",
) {
  const company = await testPrisma.company.upsert({
    where: {
      userId_normalizedName: { userId: owner.id, normalizedName: "acme" },
    },
    create: { userId: owner.id, name: "Acme Widgets", normalizedName: "acme" },
    update: {},
  });

  const jobs = [];

  for (const title of titles)
    jobs.push(
      await testPrisma.job.create({
        data: {
          userId: owner.id,
          companyId: company.id,
          title,
          fingerprint: `fp-${title}`,
          description: description === null ? null : `${title}: ${description}`,
        },
      }),
    );

  return jobs;
}

const missingIds = async (owner: User) =>
  (await jobsMissingEmbedding(owner.id, LIST_LIMIT)).map((job) => job.id);

describe("embedJobs", () => {
  it("embeds the jobs in batches and writes their vectors", async () => {
    const jobs = await createJobs(alice, ["A", "B", "C"]);
    const embed = fakeEmbedder();
    const service = new JobEmbeddingService(alice.id, embed, BATCH_SIZE);

    const result = await service.embedJobs(
      jobs.map((job) => ({ id: job.id, description: job.description! })),
    );

    expect(result).toEqual({ embedded: 3, missed: 0 });
    expect(embed.calls.map((batch) => batch.length)).toEqual([2, 1]);
    expect(embed.calls.flat()).toEqual(jobs.map((job) => job.description));
    expect(await missingIds(alice)).toEqual([]);
  });

  it("skips blank descriptions without counting them as missed", async () => {
    const [job] = await createJobs(alice, ["A"]);
    const embed = fakeEmbedder();
    const service = new JobEmbeddingService(alice.id, embed, BATCH_SIZE);

    const result = await service.embedJobs([{ id: job.id, description: "  " }]);

    expect(result).toEqual({ embedded: 0, missed: 0 });
    expect(embed.calls).toEqual([]);
  });

  it("counts every job as missed after a failure, and stops calling the model", async () => {
    const jobs = await createJobs(alice, ["A", "B", "C"]);
    const embed = fakeEmbedder(new Error("Your credit balance is too low."));
    const service = new JobEmbeddingService(alice.id, embed, BATCH_SIZE);

    const result = await service.embedJobs(
      jobs.map((job) => ({ id: job.id, description: job.description! })),
    );

    expect(result).toEqual({ embedded: 0, missed: 3 });
    expect(embed.calls).toHaveLength(1);
    expect((await missingIds(alice)).sort()).toEqual(
      jobs.map((job) => job.id).sort(),
    );
  });

  it("logs a failure without the job text", async () => {
    const [job] = await createJobs(alice, ["A"]);

    const service = new JobEmbeddingService(
      alice.id,
      fakeEmbedder(new Error("Quota exceeded.")),
      BATCH_SIZE,
    );

    await service.embedJobs([{ id: job.id, description: job.description! }]);

    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain(
      job.description,
    );
  });
});

describe("backfill", () => {
  it("embeds every job missing an embedding, batch by batch", async () => {
    await createJobs(alice, ["A", "B", "C"]);
    await createJobs(alice, ["Stub"], null);

    const embed = fakeEmbedder();
    const service = new JobEmbeddingService(alice.id, embed, BATCH_SIZE);

    expect(await service.backfill()).toEqual({ embedded: 3, missed: 0 });
    expect(embed.calls.map((batch) => batch.length)).toEqual([2, 1]);
    expect(await missingIds(alice)).toEqual([]);
  });

  it("stops at the first failure instead of retrying the same jobs", async () => {
    await createJobs(alice, ["A", "B", "C"]);

    const embed = fakeEmbedder(new Error("Quota exceeded."));
    const service = new JobEmbeddingService(alice.id, embed, BATCH_SIZE);

    expect(await service.backfill()).toEqual({ embedded: 0, missed: 2 });
    expect(embed.calls).toHaveLength(1);
  });

  it("only touches the given user's jobs", async () => {
    await createJobs(alice, ["A"]);

    const [bobs] = await createJobs(bob, ["B"]);

    const service = new JobEmbeddingService(
      alice.id,
      fakeEmbedder(),
      BATCH_SIZE,
    );

    await service.backfill();

    expect(await missingIds(alice)).toEqual([]);
    expect(await missingIds(bob)).toEqual([bobs.id]);
  });
});
