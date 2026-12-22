// Halibut: IngestionService against the test database, with fake sources.
// One run log per source, dedupe by sighting and fingerprint, and an overlap
// guard per source.

import type { User } from "@generated/prisma/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { NormalizedListing } from "@/features/ingestion/schemas";
import { classifyRole } from "@/features/ingestion/server/classify";
import {
  IngestionService,
  type IngestionDeps,
} from "@/features/ingestion/server/ingestion.service";
import { JobEmbeddingService } from "@/features/ingestion/server/job-embedding.service";
import { JSearchSource } from "@/features/ingestion/server/jsearch/jsearch.source";
import {
  jobFingerprint,
  normalizeCompanyName,
} from "@/features/ingestion/server/normalize";
import { RoleClassificationService } from "@/features/ingestion/server/role-classification.service";
import { parseSalary } from "@/features/ingestion/server/salary";
import { PartialFetchError } from "@/features/ingestion/server/errors";
import type {
  FetchContext,
  JobSource,
} from "@/features/ingestion/server/types";
import { RoleCategory, RunStatus, type SourceKind } from "@/lib/enums";
import { messages } from "@/lib/messages";
import { config } from "@/server/config";
import { scopeToUser } from "@/server/db/scope/scoped-client";
import { jobsMissingEmbedding } from "@/server/db/vectors";
import { createTestUser, testPrisma } from "@tests/helpers/db";
import { fakeEmbedder, type FakeEmbedder } from "@tests/helpers/embedder";
import {
  fakeRoleModel,
  unusableAnswer,
  type FakeRoleModel,
} from "@tests/helpers/role-model";

const MINUTE_MS = 60_000;
const EMBED_BATCH_SIZE = config.llm.embeddingBatchSize;
const START = new Date("2026-12-10T12:00:00Z");
const SETTINGS = config.ingestion;

// Made-up listing; no real company or posting.
function listing(
  overrides: Partial<NormalizedListing> = {},
): NormalizedListing {
  return {
    title: "Senior Laravel Developer",
    company: "Acme Widgets, Inc.",
    locationRaw: "Pomona, CA",
    workMode: "hybrid",
    employmentType: "w2_full_time",
    salaryRaw: "$120,000 - $150,000",
    postedAt: new Date("2026-12-01"),
    url: "https://jobs.example.test/acme/1",
    description: "Build and run Laravel services.",
    latitude: 34.06,
    longitude: -117.75,
    externalId: "acme-1",
    publisher: "Example Board",
    ...overrides,
  };
}

type FakeSource = JobSource & { calls: FetchContext[] };

// A source that returns the given listings, or throws the given error.
function fakeSource(
  kind: SourceKind,
  result: NormalizedListing[] | Error,
): FakeSource {
  const calls: FetchContext[] = [];

  return {
    kind,
    calls,
    async fetch(ctx) {
      calls.push(ctx);

      if (result instanceof Error) throw result;

      return result;
    },
  };
}

let user: User;
let now: Date;

beforeEach(async () => {
  user = await createTestUser();
  now = START;
});

const clock = () => now;

function service(
  sources: JobSource[],
  owner: User = user,
  deps: IngestionDeps = {},
) {
  return new IngestionService(
    scopeToUser(testPrisma, owner.id),
    sources,
    clock,
    SETTINGS,
    deps,
  );
}

// The service with a fake embedder in place of OpenAI.
function embeddingService(embed: FakeEmbedder, owner: User = user) {
  return (sources: JobSource[]) =>
    service(sources, owner, {
      embedder: new JobEmbeddingService(owner.id, embed, EMBED_BATCH_SIZE),
    });
}

const minutesAfterStart = (minutes: number) =>
  new Date(START.getTime() + minutes * MINUTE_MS);

describe("a new listing", () => {
  it("creates a Company, a Job and a JobSighting, and logs the run", async () => {
    const source = fakeSource("jsearch", [listing()]);

    const [result] = await service([source]).run(["jsearch"]);

    expect(result).toEqual({
      source: "jsearch",
      status: RunStatus.enum.succeeded,
      fetched: 1,
      inserted: 1,
      duplicates: 0,
      error: null,
    });

    const company = await testPrisma.company.findFirstOrThrow({
      where: { userId: user.id },
    });

    expect(company.name).toBe(listing().company);
    expect(company.normalizedName).toBe(
      normalizeCompanyName(listing().company),
    );

    const job = await testPrisma.job.findFirstOrThrow({
      where: { userId: user.id },
      include: { sightings: true },
    });

    const salary = parseSalary(listing().salaryRaw);

    expect(job).toMatchObject({
      companyId: company.id,
      title: listing().title,
      roleCategory:
        classifyRole(listing().title).category ?? RoleCategory.enum.unknown,
      fingerprint: jobFingerprint({
        company: listing().company,
        title: listing().title,
        location: listing().locationRaw,
      }),
      locationRaw: listing().locationRaw,
      workMode: listing().workMode,
      employmentType: listing().employmentType,
      salaryRaw: salary.salaryRaw,
      salaryMin: salary.salaryMin,
      salaryMax: salary.salaryMax,
      salaryPeriod: salary.salaryPeriod,
      annualizedMin: salary.annualMin,
      annualizedMax: salary.annualMax,
      originalPostingUrl: listing().url,
      description: listing().description,
      latitude: listing().latitude,
      longitude: listing().longitude,
      firstFoundAt: START,
      lastFoundAt: START,
    });

    const run = await testPrisma.ingestRun.findFirstOrThrow({
      where: { userId: user.id },
    });

    expect(run).toMatchObject({
      source: "jsearch",
      status: RunStatus.enum.succeeded,
      startedAt: START,
      finishedAt: START,
      fetched: 1,
      inserted: 1,
      duplicates: 0,
      error: null,
    });
    expect(job.sightings).toHaveLength(1);
    expect(job.sightings[0]).toMatchObject({
      source: "jsearch",
      externalId: listing().externalId,
      url: listing().url,
      publisher: listing().publisher,
      ingestRunId: run.id,
      seenAt: START,
      rawPayload: null,
    });
  });

  it("skips a listing that fails validation and keeps the rest", async () => {
    const invalid = listing({ externalId: "acme-2", title: "  " });
    const source = fakeSource("jsearch", [invalid, listing()]);

    const [result] = await service([source]).run(["jsearch"]);

    expect(result).toMatchObject({ fetched: 2, inserted: 1, duplicates: 0 });
    expect(await testPrisma.job.count()).toBe(1);
  });
});

describe("dedupe", () => {
  it("the same listing again adds no job, bumps lastFoundAt and counts a duplicate", async () => {
    await service([fakeSource("jsearch", [listing()])]).run(["jsearch"]);
    now = minutesAfterStart(60);

    const [result] = await service([fakeSource("jsearch", [listing()])]).run([
      "jsearch",
    ]);

    expect(result).toMatchObject({ fetched: 1, inserted: 0, duplicates: 1 });

    const jobs = await testPrisma.job.findMany({
      include: { sightings: true },
    });

    expect(jobs).toHaveLength(1);
    expect(jobs[0].firstFoundAt).toEqual(START);
    expect(jobs[0].lastFoundAt).toEqual(now);
    expect(jobs[0].sightings).toHaveLength(1);
    expect(jobs[0].sightings[0].seenAt).toEqual(now);
  });

  it("the same job from a second source adds a second sighting to the same job", async () => {
    const fromBoard = fakeSource("jsearch", [listing()]);

    const fromEmail = fakeSource("email_alert", [
      listing({ externalId: "email-77", publisher: null }),
    ]);

    const results = await service([fromBoard, fromEmail]).run([
      "jsearch",
      "email_alert",
    ]);

    expect(results.map((r) => [r.inserted, r.duplicates])).toEqual([
      [1, 0],
      [0, 1],
    ]);

    const job = await testPrisma.job.findFirstOrThrow({
      include: { sightings: { orderBy: { source: "asc" } } },
    });

    expect(await testPrisma.job.count()).toBe(1);
    expect(job.sightings.map((s) => [s.source, s.externalId])).toEqual([
      ["email_alert", "email-77"],
      ["jsearch", "acme-1"],
    ]);
  });

  it("a known sighting maps to its job even when the source edits the title", async () => {
    await service([fakeSource("jsearch", [listing()])]).run(["jsearch"]);

    const edited = listing({ title: "Sr. Laravel Engineer" });

    const [result] = await service([fakeSource("jsearch", [edited])]).run([
      "jsearch",
    ]);

    expect(result).toMatchObject({ inserted: 0, duplicates: 1 });
    expect(await testPrisma.job.count()).toBe(1);
  });

  it("a re-fetch never changes roleCategory", async () => {
    await service([fakeSource("jsearch", [listing()])]).run(["jsearch"]);
    // As if a later step (the Haiku fallback) had set it.
    await testPrisma.job.updateMany({
      data: { roleCategory: RoleCategory.enum.frontend },
    });

    await service([fakeSource("jsearch", [listing()])]).run(["jsearch"]);

    const job = await testPrisma.job.findFirstOrThrow();

    expect(job.roleCategory).toBe(RoleCategory.enum.frontend);
  });

  it("reuses the company for a second job from it", async () => {
    const source = fakeSource("jsearch", [
      listing(),
      listing({ title: "Vue Developer", externalId: "acme-2" }),
    ]);

    await service([source]).run(["jsearch"]);

    expect(await testPrisma.company.count()).toBe(1);
    expect(await testPrisma.job.count()).toBe(2);
  });
});

describe("overlap guard", () => {
  async function runningRunStartedMinutesAgo(minutes: number) {
    await testPrisma.ingestRun.create({
      data: {
        userId: user.id,
        source: "jsearch",
        status: RunStatus.enum.running,
        startedAt: new Date(now.getTime() - minutes * MINUTE_MS),
      },
    });
  }

  it("a running run younger than the stale limit blocks the source", async () => {
    await runningRunStartedMinutesAgo(SETTINGS.staleRunMinutes - 1);
    const source = fakeSource("jsearch", [listing()]);

    const [result] = await service([source]).run(["jsearch"]);

    expect(result).toMatchObject({ status: "skipped", fetched: 0 });
    expect(source.calls).toHaveLength(0);
    expect(await testPrisma.ingestRun.count()).toBe(1);
  });

  it("a running run older than the stale limit counts as crashed and doesn't block", async () => {
    await runningRunStartedMinutesAgo(SETTINGS.staleRunMinutes + 1);
    const source = fakeSource("jsearch", [listing()]);

    const [result] = await service([source]).run(["jsearch"]);

    expect(result.status).toBe(RunStatus.enum.succeeded);
    expect(source.calls).toHaveLength(1);
  });

  it("two overlapping runs of the same source: one runs, the other is skipped", async () => {
    let release: () => void = () => {};

    const held = new Promise<void>((resolve) => (release = resolve));

    const slow: JobSource = {
      kind: "jsearch",
      async fetch() {
        await held;

        return [listing()];
      },
    };

    const first = service([slow]).run(["jsearch"]);
    const second = service([slow]).run(["jsearch"]);
    // Whichever started its run is now waiting on the fetch; the other was
    // blocked by it or lost the serializable race.
    const settledFirst = await Promise.race([first, second]);

    release();
    const both = await Promise.all([first, second]);

    expect(settledFirst[0].status).toBe("skipped");
    expect(both.map(([r]) => r.status).sort()).toEqual([
      "skipped",
      RunStatus.enum.succeeded,
    ]);
    expect(await testPrisma.ingestRun.count()).toBe(1);
  });

  it("a running run of another source doesn't block", async () => {
    await runningRunStartedMinutesAgo(1);
    const source = fakeSource("email_alert", [listing()]);

    const [result] = await service([source]).run(["email_alert"]);

    expect(result.status).toBe(RunStatus.enum.succeeded);
  });
});

describe("sources", () => {
  it("a source that throws gives a failed run, and the other sources still run", async () => {
    const broken = fakeSource("jsearch", new Error("upstream returned 503"));
    const working = fakeSource("email_alert", [listing()]);

    const results = await service([broken, working]).run([
      "jsearch",
      "email_alert",
    ]);

    expect(results[0]).toMatchObject({
      source: "jsearch",
      status: RunStatus.enum.failed,
      error: "upstream returned 503",
    });
    expect(results[1]).toMatchObject({
      source: "email_alert",
      status: RunStatus.enum.succeeded,
      inserted: 1,
    });

    const failed = await testPrisma.ingestRun.findFirstOrThrow({
      where: { source: "jsearch" },
    });

    expect(failed).toMatchObject({
      status: RunStatus.enum.failed,
      error: "upstream returned 503",
      finishedAt: START,
    });
  });

  it("a source that fails partway saves the listings it got and still fails the run", async () => {
    const cause = new Error(messages.jsearch.quotaReached);

    const partial = fakeSource(
      "jsearch",
      new PartialFetchError([listing()], cause),
    );

    const [result] = await service([partial]).run(["jsearch"]);

    expect(result).toEqual({
      source: "jsearch",
      status: RunStatus.enum.failed,
      fetched: 1,
      inserted: 1,
      duplicates: 0,
      error: messages.jsearch.quotaReached,
    });

    const run = await testPrisma.ingestRun.findFirstOrThrow({
      where: { source: "jsearch" },
    });

    expect(run).toMatchObject({
      status: RunStatus.enum.failed,
      inserted: 1,
      error: messages.jsearch.quotaReached,
    });
    expect(
      await testPrisma.jobSighting.count({
        where: { userId: user.id, externalId: listing().externalId },
      }),
    ).toBe(1);
  });

  it("JSearch without a key gives a failed run with its message, and Larajobs still runs", async () => {
    const fetchFn = vi.fn<typeof fetch>();

    const jsearch = new JSearchSource(
      fetchFn,
      async () => ({ terms: [], areas: [] }),
      clock,
      { ...config.jsearch, apiKey: null },
    );

    const results = await service([
      jsearch,
      fakeSource("larajobs", [listing()]),
    ]).run(["jsearch", "larajobs"]);

    expect(results.map((r) => [r.source, r.status, r.error])).toEqual([
      ["jsearch", RunStatus.enum.failed, messages.jsearch.missingKey],
      ["larajobs", RunStatus.enum.succeeded, null],
    ]);
    expect(fetchFn).not.toHaveBeenCalled();

    const run = await testPrisma.ingestRun.findFirstOrThrow({
      where: { source: "jsearch" },
    });

    expect(run).toMatchObject({
      status: RunStatus.enum.failed,
      error: messages.jsearch.missingKey,
    });
  });

  it("runs only the requested kinds", async () => {
    const asked = fakeSource("jsearch", [listing()]);
    const notAsked = fakeSource("email_alert", [listing()]);

    const results = await service([asked, notAsked]).run(["jsearch"]);

    expect(results.map((r) => r.source)).toEqual(["jsearch"]);
    expect(notAsked.calls).toHaveLength(0);
  });

  it("passes the start of the last successful run as since", async () => {
    const first = fakeSource("jsearch", [listing()]);

    await service([first]).run(["jsearch"]);
    expect(first.calls[0].since).toBeNull();

    now = minutesAfterStart(30);
    await service([fakeSource("jsearch", new Error("down"))]).run(["jsearch"]);

    now = minutesAfterStart(60);
    const third = fakeSource("jsearch", [listing()]);

    await service([third]).run(["jsearch"]);
    // The failed run at +30 doesn't count.
    expect(third.calls[0].since).toEqual(START);
  });
});

describe("user scoping", () => {
  it("user B's run never touches user A's rows", async () => {
    const userB = await createTestUser();

    await service([fakeSource("jsearch", [listing()])], user).run(["jsearch"]);
    const jobA = await testPrisma.job.findFirstOrThrow({
      where: { userId: user.id },
    });

    now = minutesAfterStart(60);
    const [result] = await service(
      [fakeSource("jsearch", [listing()])],
      userB,
    ).run(["jsearch"]);

    expect(result).toMatchObject({ inserted: 1, duplicates: 0 });
    expect(
      await testPrisma.job.findUniqueOrThrow({ where: { id: jobA.id } }),
    ).toEqual(jobA);
    expect(await testPrisma.company.count({ where: { userId: user.id } })).toBe(
      1,
    );
    expect(
      await testPrisma.company.count({ where: { userId: userB.id } }),
    ).toBe(1);
    expect(
      await testPrisma.jobSighting.count({ where: { userId: user.id } }),
    ).toBe(1);
  });

  it("user A's running run doesn't block user B", async () => {
    const userB = await createTestUser();

    await testPrisma.ingestRun.create({
      data: {
        userId: user.id,
        source: "jsearch",
        status: RunStatus.enum.running,
        startedAt: now,
      },
    });

    const [result] = await service(
      [fakeSource("jsearch", [listing()])],
      userB,
    ).run(["jsearch"]);

    expect(result.status).toBe(RunStatus.enum.succeeded);
  });
});

describe("embedding new jobs", () => {
  const missing = async () =>
    (await jobsMissingEmbedding(user.id, EMBED_BATCH_SIZE)).map((j) => j.id);

  it("embeds a new job's description in one batch per run", async () => {
    const embed = fakeEmbedder();

    const second = listing({
      externalId: "acme-2",
      title: "Laravel Engineer",
      description: "Ship Laravel features.",
    });

    await embeddingService(embed)([
      fakeSource("jsearch", [listing(), second]),
    ]).run(["jsearch"]);

    expect(embed.calls).toEqual([[listing().description, second.description]]);
    expect(await missing()).toEqual([]);
  });

  it("doesn't send a stub without a description", async () => {
    const embed = fakeEmbedder();

    const [result] = await embeddingService(embed)([
      fakeSource("jsearch", [listing({ description: null })]),
    ]).run(["jsearch"]);

    expect(result.inserted).toBe(1);
    expect(embed.calls).toEqual([]);
  });

  it("doesn't re-embed a duplicate listing", async () => {
    const embed = fakeEmbedder();
    const run = embeddingService(embed);

    await run([fakeSource("jsearch", [listing()])]).run(["jsearch"]);
    now = minutesAfterStart(1);
    await run([fakeSource("jsearch", [listing()])]).run(["jsearch"]);

    expect(embed.calls).toHaveLength(1);
  });

  it("an embedder that throws still gives a succeeded run, with the missed count recorded", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    const embed = fakeEmbedder(new Error("Quota exceeded."));

    const [result] = await embeddingService(embed)([
      fakeSource("jsearch", [listing()]),
    ]).run(["jsearch"]);

    expect(result).toMatchObject({
      status: RunStatus.enum.succeeded,
      inserted: 1,
      error: null,
    });
    expect(await testPrisma.job.count()).toBe(1);
    expect(await missing()).toHaveLength(1);

    const run = await testPrisma.ingestRun.findFirstOrThrow({
      where: { userId: user.id },
    });

    expect(run.embeddingsMissed).toBe(1);

    vi.mocked(console.error).mockRestore();
  });

  it("embeds what a partly failed fetch saved", async () => {
    const embed = fakeEmbedder();

    const source: JobSource = {
      kind: "jsearch",
      async fetch() {
        throw new PartialFetchError([listing()], new Error("Timed out."));
      },
    };

    const [result] = await embeddingService(embed)([source]).run(["jsearch"]);

    expect(result.status).toBe(RunStatus.enum.failed);
    expect(embed.calls).toHaveLength(1);
    expect(await missing()).toEqual([]);
  });
});

describe("classifying ambiguous titles", () => {
  const MAX_CALLS = 2;

  // No title rule matches it.
  const ambiguous = (n: number) =>
    listing({ externalId: `amb-${n}`, title: `Software Engineer ${n}` });

  // One service per click, so each gets its own call limit.
  const search = (model: FakeRoleModel, sources: JobSource[]) =>
    service(sources, user, {
      roleClassifier: new RoleClassificationService(
        scopeToUser(testPrisma, user.id),
        model,
        MAX_CALLS,
      ),
    }).run(sources.map((source) => source.kind));

  const roles = async () =>
    (await testPrisma.job.findMany({ orderBy: { title: "asc" } })).map(
      (job) => job.roleCategory,
    );

  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("saves the model's category", async () => {
    const model = fakeRoleModel("backend");

    await search(model, [fakeSource("jsearch", [ambiguous(1)])]);

    expect(model.calls).toEqual([ambiguous(1).title]);
    expect(await roles()).toEqual(["backend"]);
  });

  it("never asks about a title the rules decide", async () => {
    const model = fakeRoleModel("mobile");
    const clear = listing({ title: "Backend Engineer" });

    await search(model, [fakeSource("jsearch", [clear])]);

    expect(model.calls).toEqual([]);
    expect(await roles()).toEqual(["backend"]);
  });

  it("never asks about a duplicate, and keeps its category", async () => {
    await search(fakeRoleModel("backend"), [
      fakeSource("jsearch", [ambiguous(1)]),
    ]);

    const again = fakeRoleModel("mobile");

    // The same listing, then the same job from another board.
    await search(again, [
      fakeSource("jsearch", [ambiguous(1)]),
      fakeSource("larajobs", [ambiguous(1)]),
    ]);

    expect(again.calls).toEqual([]);
    expect(await roles()).toEqual(["backend"]);
  });

  it("stops at the call limit, counted across sources", async () => {
    const model = fakeRoleModel("backend");

    await search(model, [
      fakeSource("jsearch", [ambiguous(1)]),
      fakeSource("larajobs", [ambiguous(2), ambiguous(3)]),
    ]);

    expect(model.calls).toHaveLength(MAX_CALLS);
    expect(await roles()).toEqual(["backend", "backend", "unknown"]);
  });

  it("a failed call keeps the jobs as unknown and stops further calls", async () => {
    const model = fakeRoleModel(new Error("Your credit balance is too low."));

    const [result] = await search(model, [
      fakeSource("jsearch", [ambiguous(1), ambiguous(2)]),
    ]);

    expect(result).toMatchObject({
      status: RunStatus.enum.succeeded,
      inserted: 2,
    });
    expect(model.calls).toHaveLength(1);
    expect(await roles()).toEqual(["unknown", "unknown"]);
  });

  it("an unusable answer leaves only that job unknown", async () => {
    const model = fakeRoleModel((title) =>
      title === ambiguous(1).title ? unusableAnswer() : "backend",
    );

    await search(model, [fakeSource("jsearch", [ambiguous(1), ambiguous(2)])]);

    expect(await roles()).toEqual(["unknown", "backend"]);
  });
});
