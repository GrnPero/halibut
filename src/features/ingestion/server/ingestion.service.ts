import "server-only";

import { Prisma } from "@generated/prisma/client";

import { NormalizedListing } from "@/features/ingestion/schemas";
import { classifyRole } from "@/features/ingestion/server/classify";
import { PartialFetchError } from "@/features/ingestion/server/errors";
import type { JobEmbeddingService } from "@/features/ingestion/server/job-embedding.service";
import {
  jobFingerprint,
  normalizeCompanyName,
} from "@/features/ingestion/server/normalize";
import type { RoleClassificationService } from "@/features/ingestion/server/role-classification.service";
import {
  parseSalary,
  type ParsedSalary,
} from "@/features/ingestion/server/salary";
import type {
  Clock,
  FetchContext,
  IngestionSettings,
  JobSource,
  SourceRunResult,
} from "@/features/ingestion/server/types";
import { RoleCategory, RunStatus, type SourceKind } from "@/lib/enums";
import { messages } from "@/lib/messages";
import type { ScopedDb } from "@/server/db/scope/scoped-db";
import type { JobToEmbed } from "@/server/db/vectors";

const MINUTE_MS = 60_000;

// Prisma's code for a transaction Postgres aborted on a serialization conflict.
const SERIALIZATION_FAILURE = "P2034";

/** A listing with everything computed that doesn't need the database. */
type PreparedListing = {
  listing: NormalizedListing;
  normalizedCompany: string;
  fingerprint: string;
  salary: ParsedSalary;
  roleCategory: RoleCategory;
};

/** Running totals for one source's run. */
type Counts = { fetched: number; inserted: number; duplicates: number };

/** What saving one listing did; `jobId` is the new or matched job. */
type SaveResult = { outcome: "inserted" | "duplicates"; jobId: string };

/** The model-backed steps of a run. A missing one is skipped. */
export type IngestionDeps = {
  embedder?: Pick<JobEmbeddingService, "embedJobs">;
  roleClassifier?: Pick<RoleClassificationService, "classify">;
};

/**
 * Fetches every source into the user's job pool (≈ a Laravel action class
 * behind both the Search more button and the scheduler).
 */
export class IngestionService {
  /**
   * @param db - The user's scoped client.
   * @param sources - Every source that can run.
   * @param clock - Returns the current time.
   * @param settings - The stale-run limit.
   * @param deps - The model-backed steps.
   */
  constructor(
    private readonly db: ScopedDb,
    private readonly sources: readonly JobSource[],
    private readonly clock: Clock,
    private readonly settings: IngestionSettings,
    private readonly deps: IngestionDeps = {},
  ) {}

  /**
   * Runs the given sources one after another. One failing doesn't stop the rest.
   *
   * @param kinds - Which sources to run.
   * @returns One result per source run, in the order of `sources`.
   */
  async run(kinds: readonly SourceKind[]): Promise<SourceRunResult[]> {
    const results: SourceRunResult[] = [];

    for (const source of this.sources) {
      if (!kinds.includes(source.kind)) continue;

      results.push(await this.runSource(source));
    }

    return results;
  }

  /**
   * Runs one source and logs it as an `IngestRun`.
   *
   * @param source - The source to run.
   * @returns What happened.
   */
  private async runSource(source: JobSource): Promise<SourceRunResult> {
    const counts: Counts = { fetched: 0, inserted: 0, duplicates: 0 };
    const runId = await this.startRun(source.kind);

    if (runId === null)
      return { source: source.kind, status: "skipped", ...counts, error: null };

    const since = await this.lastSuccessStart(source.kind, runId);
    let embeddingsMissed = 0;

    try {
      const { listings, failure } = await fetchListings(source, since);

      const toEmbed = await this.saveAll(listings, source.kind, runId, counts);

      embeddingsMissed = await this.embedNew(toEmbed);

      // Saved what arrived; the run still fails, so `since` stays put.
      if (failure) throw failure;
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : messages.ingestion.unknownError;

      await this.finishRun(runId, RunStatus.enum.failed, {
        ...counts,
        embeddingsMissed,
        error: message,
      });

      return {
        source: source.kind,
        status: RunStatus.enum.failed,
        ...counts,
        error: message,
      };
    }

    await this.finishRun(runId, RunStatus.enum.succeeded, {
      ...counts,
      embeddingsMissed,
      error: null,
    });

    return {
      source: source.kind,
      status: RunStatus.enum.succeeded,
      ...counts,
      error: null,
    };
  }

  /**
   * Saves a run's listings one by one, counting what happened to each.
   *
   * @param listings - The fetched listings.
   * @param source - The source they came from.
   * @param runId - The run they belong to.
   * @param counts - The run's counts, updated in place.
   * @returns The new jobs that have a description to embed.
   */
  private async saveAll(
    listings: NormalizedListing[],
    source: SourceKind,
    runId: string,
    counts: Counts,
  ): Promise<JobToEmbed[]> {
    const toEmbed: JobToEmbed[] = [];

    counts.fetched = listings.length;

    for (const raw of listings) {
      const prepared = prepare(raw);

      // A malformed listing is skipped, not fatal.
      if (!prepared) continue;

      await this.classifyIfNew(prepared, source);

      const { outcome, jobId } = await this.save(prepared, source, runId);
      const { description } = prepared.listing;

      counts[outcome] += 1;

      if (outcome === "inserted" && description)
        toEmbed.push({ id: jobId, description });
    }

    return toEmbed;
  }

  /**
   * Asks the model for the role of a new job the title rules couldn't decide,
   * before the save's transaction. A job already in the pool keeps its role.
   *
   * @param prepared - The listing; its `roleCategory` is updated in place.
   * @param source - The source it came from.
   */
  private async classifyIfNew(
    prepared: PreparedListing,
    source: SourceKind,
  ): Promise<void> {
    const { roleClassifier } = this.deps;

    if (!roleClassifier) return;

    if (prepared.roleCategory !== RoleCategory.enum.unknown) return;

    if (await findExisting(this.db, prepared, source)) return;

    prepared.roleCategory = await roleClassifier.classify(
      prepared.listing.title,
      prepared.listing.description,
    );
  }

  /**
   * Embeds a run's new jobs, outside any transaction. A model failure is
   * counted, not thrown.
   *
   * @param jobs - The new jobs and their descriptions.
   * @returns How many were left without an embedding.
   */
  private async embedNew(jobs: JobToEmbed[]): Promise<number> {
    if (!this.deps.embedder || jobs.length === 0) return 0;

    return (await this.deps.embedder.embedJobs(jobs)).missed;
  }

  /**
   * Starts a run unless a live one of the same source is still running.
   *
   * @param source - The source about to run.
   * @returns The new run's ID, or null when another run blocks it.
   */
  private async startRun(source: SourceKind): Promise<string | null> {
    const now = this.clock();

    const staleBefore = new Date(
      now.getTime() - this.settings.staleRunMinutes * MINUTE_MS,
    );

    try {
      // Serializable, so two overlapping clicks can't both pass the check.
      return await this.db.$transaction(
        async (tx) => {
          const live = await tx.ingestRun.findFirst({
            where: {
              source,
              status: RunStatus.enum.running,
              startedAt: { gt: staleBefore },
            },
            select: { id: true },
          });

          if (live) return null;

          const run = await tx.ingestRun.create({
            data: { source, status: RunStatus.enum.running, startedAt: now },
            select: { id: true },
          });

          return run.id;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      // The other transaction won the race, so its run is the live one.
      if (isSerializationFailure(error)) return null;

      throw error;
    }
  }

  /**
   * Finds when the last successful run of a source started.
   *
   * @param source - The source.
   * @param currentRunId - The run in progress, left out.
   * @returns Its start time, or null if the source never succeeded.
   */
  private async lastSuccessStart(
    source: SourceKind,
    currentRunId: string,
  ): Promise<Date | null> {
    const last = await this.db.ingestRun.findFirst({
      where: {
        source,
        status: RunStatus.enum.succeeded,
        id: { not: currentRunId },
      },
      orderBy: { startedAt: "desc" },
      select: { startedAt: true },
    });

    return last?.startedAt ?? null;
  }

  /**
   * Saves one listing: a new job with its sighting, or a sighting on a job
   * already in the pool.
   *
   * @param prepared - The listing and its computed fields.
   * @param source - The source it came from.
   * @param runId - The run it belongs to.
   * @returns Whether it added a job or matched one, and which job.
   */
  private save(
    prepared: PreparedListing,
    source: SourceKind,
    runId: string,
  ): Promise<SaveResult> {
    const { listing } = prepared;
    const now = this.clock();

    const sighting = {
      url: listing.url,
      publisher: listing.publisher,
      ingestRunId: runId,
      seenAt: now,
    };

    return this.db.$transaction(async (tx) => {
      const existing = await findExisting(tx, prepared, source);

      if (existing) {
        // roleCategory is set once and never touched here.
        await tx.job.update({
          where: { id: existing.jobId },
          data: { lastFoundAt: now },
        });

        if (existing.sightingId)
          await tx.jobSighting.update({
            where: { id: existing.sightingId },
            data: sighting,
          });
        else
          await tx.jobSighting.create({
            data: {
              jobId: existing.jobId,
              source,
              externalId: listing.externalId,
              ...sighting,
            },
          });

        return { outcome: "duplicates", jobId: existing.jobId };
      }

      const company =
        (await tx.company.findFirst({
          where: { normalizedName: prepared.normalizedCompany },
          select: { id: true },
        })) ??
        (await tx.company.create({
          data: {
            name: listing.company,
            normalizedName: prepared.normalizedCompany,
          },
          select: { id: true },
        }));

      // Later stories add their steps for a new job here: geocode, hard filters.
      const job = await tx.job.create({
        data: {
          companyId: company.id,
          title: listing.title,
          roleCategory: prepared.roleCategory,
          description: listing.description,
          locationRaw: listing.locationRaw,
          workMode: listing.workMode,
          latitude: listing.latitude,
          longitude: listing.longitude,
          salaryRaw: prepared.salary.salaryRaw,
          salaryMin: prepared.salary.salaryMin,
          salaryMax: prepared.salary.salaryMax,
          salaryPeriod: prepared.salary.salaryPeriod,
          annualizedMin: prepared.salary.annualMin,
          annualizedMax: prepared.salary.annualMax,
          employmentType: listing.employmentType,
          postedAt: listing.postedAt,
          originalPostingUrl: listing.url,
          fingerprint: prepared.fingerprint,
          firstFoundAt: now,
          lastFoundAt: now,
        },
        select: { id: true },
      });

      // Its own scoped create: nested writes skip the user scope.
      await tx.jobSighting.create({
        data: {
          jobId: job.id,
          source,
          externalId: listing.externalId,
          ...sighting,
        },
      });

      return { outcome: "inserted", jobId: job.id };
    });
  }

  /**
   * Records how a run ended.
   *
   * @param runId - The run.
   * @param status - Succeeded or failed.
   * @param totals - Its counts, missed embeddings, and error message if it failed.
   */
  private async finishRun(
    runId: string,
    status: RunStatus,
    totals: Counts & { embeddingsMissed: number; error: string | null },
  ): Promise<void> {
    await this.db.$transaction((tx) =>
      tx.ingestRun.update({
        where: { id: runId },
        data: { status, finishedAt: this.clock(), ...totals },
      }),
    );
  }
}

/**
 * Validates a listing and computes its fingerprint, salary and role, outside
 * any transaction.
 *
 * @param raw - The listing as the source returned it.
 * @returns The prepared listing, or null if it fails validation.
 */
function prepare(raw: NormalizedListing): PreparedListing | null {
  const parsed = NormalizedListing.safeParse(raw);

  if (!parsed.success) return null;

  const listing = parsed.data;

  return {
    listing,
    normalizedCompany: normalizeCompanyName(listing.company),
    fingerprint: jobFingerprint({
      company: listing.company,
      title: listing.title,
      location: listing.locationRaw,
    }),
    salary: parseSalary(listing.salaryRaw),
    roleCategory:
      classifyRole(listing.title).category ?? RoleCategory.enum.unknown,
  };
}

/**
 * Finds the job a listing already has in the pool.
 *
 * @param db - The scoped client, or a transaction on it.
 * @param prepared - The listing and its fingerprint.
 * @param source - The source it came from.
 * @returns The job, with its sighting from this source if there is one; null for a new job.
 */
async function findExisting(
  db: Pick<ScopedDb, "job" | "jobSighting">,
  prepared: PreparedListing,
  source: SourceKind,
): Promise<{ jobId: string; sightingId: string | null } | null> {
  // The source's own ID wins: it still matches after the board edits the title.
  const seen = await db.jobSighting.findFirst({
    where: { source, externalId: prepared.listing.externalId },
    select: { id: true, jobId: true },
  });

  if (seen) return { jobId: seen.jobId, sightingId: seen.id };

  const job = await db.job.findFirst({
    where: { fingerprint: prepared.fingerprint },
    select: { id: true },
  });

  return job && { jobId: job.id, sightingId: null };
}

/**
 * Checks for Postgres aborting a serializable transaction on a conflict.
 *
 * @param error - What the transaction threw.
 * @returns True for a serialization failure.
 */
function isSerializationFailure(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === SERIALIZATION_FAILURE
  );
}

/**
 * Fetches a source's listings, keeping the ones a partial failure carries.
 *
 * @param source - The source to fetch.
 * @param since - When its last successful run started.
 * @returns The listings, and the partial failure if there was one.
 * @throws Any other error the source throws.
 */
async function fetchListings(
  source: JobSource,
  since: FetchContext["since"],
): Promise<{
  listings: NormalizedListing[];
  failure: PartialFetchError | null;
}> {
  try {
    return { listings: await source.fetch({ since }), failure: null };
  } catch (error) {
    if (!(error instanceof PartialFetchError)) throw error;

    return { listings: error.listings, failure: error };
  }
}
