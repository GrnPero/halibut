import "server-only";

import { Prisma } from "@generated/prisma/client";

import { NormalizedListing } from "@/features/ingestion/schemas";
import { classifyRole } from "@/features/ingestion/server/classify";
import { PartialFetchError } from "@/features/ingestion/server/errors";
import {
  jobFingerprint,
  normalizeCompanyName,
} from "@/features/ingestion/server/normalize";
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
   */
  constructor(
    private readonly db: ScopedDb,
    private readonly sources: readonly JobSource[],
    private readonly clock: Clock,
    private readonly settings: IngestionSettings,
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

    try {
      const { listings, failure } = await fetchListings(source, since);

      await this.saveAll(listings, source.kind, runId, counts);

      // Saved what arrived; the run still fails, so `since` stays put.
      if (failure) throw failure;
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : messages.ingestion.unknownError;

      await this.finishRun(runId, RunStatus.enum.failed, counts, message);

      return {
        source: source.kind,
        status: RunStatus.enum.failed,
        ...counts,
        error: message,
      };
    }

    await this.finishRun(runId, RunStatus.enum.succeeded, counts, null);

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
   */
  private async saveAll(
    listings: NormalizedListing[],
    source: SourceKind,
    runId: string,
    counts: Counts,
  ): Promise<void> {
    counts.fetched = listings.length;

    for (const raw of listings) {
      const prepared = prepare(raw);

      // A malformed listing is skipped, not fatal.
      if (!prepared) continue;

      const outcome = await this.save(prepared, source, runId);

      counts[outcome] += 1;
    }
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
   * @returns Whether it added a job or matched one.
   */
  private save(
    prepared: PreparedListing,
    source: SourceKind,
    runId: string,
  ): Promise<"inserted" | "duplicates"> {
    const { listing } = prepared;
    const now = this.clock();

    const sighting = {
      url: listing.url,
      publisher: listing.publisher,
      ingestRunId: runId,
      seenAt: now,
    };

    return this.db.$transaction(async (tx) => {
      // The source's own ID wins: it still matches after the board edits the title.
      const seen = await tx.jobSighting.findFirst({
        where: { source, externalId: listing.externalId },
        select: { id: true, jobId: true },
      });

      const existing = seen
        ? { id: seen.jobId }
        : await tx.job.findFirst({
            where: { fingerprint: prepared.fingerprint },
            select: { id: true },
          });

      if (existing) {
        // roleCategory is set once and never touched here.
        await tx.job.update({
          where: { id: existing.id },
          data: { lastFoundAt: now },
        });

        if (seen)
          await tx.jobSighting.update({
            where: { id: seen.id },
            data: sighting,
          });
        else
          await tx.jobSighting.create({
            data: {
              jobId: existing.id,
              source,
              externalId: listing.externalId,
              ...sighting,
            },
          });

        return "duplicates";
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

      // Later stories add their steps for a new job here: geocode, hard
      // filters, embed.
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

      return "inserted";
    });
  }

  /**
   * Records how a run ended.
   *
   * @param runId - The run.
   * @param status - Succeeded or failed.
   * @param counts - Its totals so far.
   * @param error - The error message, for a failed run.
   */
  private async finishRun(
    runId: string,
    status: RunStatus,
    counts: Counts,
    error: string | null,
  ): Promise<void> {
    await this.db.$transaction((tx) =>
      tx.ingestRun.update({
        where: { id: runId },
        data: { status, finishedAt: this.clock(), ...counts, error },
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
