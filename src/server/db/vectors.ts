import "server-only";

import type { Prisma } from "@generated/prisma/client";

import { prisma } from "./prisma";
import type { ScopedTransaction } from "./scope/scoped-db";

// Halibut: every SQL statement that touches a vector column. Prisma 7 can't
// read or write `vector` (the columns are `Unsupported`), so this is raw SQL,
// and raw SQL skips the user scope: every function takes `userId` and every
// statement filters on it. Tagged templates only, so values are parameters.

/** One job's new embedding. */
export type JobVector = { jobId: string; vector: number[] };

/** A job with the description to embed. */
export type JobToEmbed = { id: string; description: string };

/** A job's place in a resume's ranking. */
export type RankedJob = { id: string; matchScore: number };

/** A job no resume can rank yet, and whether it has a description to embed. */
export type UnrankedJob = { id: string; hasDescription: boolean };

/**
 * Writes embeddings onto the user's jobs, in one transaction. Jobs that
 * belong to another user, or don't exist, are skipped.
 *
 * @param userId - The owner of the jobs.
 * @param rows - Each job and its vector.
 * @returns How many jobs were updated.
 * @throws If a vector holds a number that isn't finite.
 */
export async function setJobEmbeddings(
  userId: string,
  rows: readonly JobVector[],
): Promise<number> {
  if (rows.length === 0) return 0;

  const literals = rows.map((row) => toVectorLiteral(row.vector));

  return prisma.$transaction(async (tx) => {
    let updated = 0;

    for (const [i, row] of rows.entries())
      updated += await tx.$executeRaw`
        UPDATE "Job" SET "embedding" = ${literals[i]}::vector
        WHERE "id" = ${row.jobId}::uuid AND "userId" = ${userId}::uuid
      `;

    return updated;
  });
}

/**
 * Writes one job's embedding.
 *
 * @param userId - The owner of the job.
 * @param jobId - The job.
 * @param vector - Its embedding.
 * @returns False when the job isn't the user's.
 * @throws If the vector holds a number that isn't finite.
 */
export async function setJobEmbedding(
  userId: string,
  jobId: string,
  vector: number[],
): Promise<boolean> {
  return (await setJobEmbeddings(userId, [{ jobId, vector }])) === 1;
}

/**
 * Writes a resume's embedding.
 *
 * @param userId - The owner of the resume.
 * @param resumeId - The resume.
 * @param vector - Its embedding.
 * @param scopedTx - The transaction to join; without it, the write gets its own.
 * @returns False when the resume isn't the user's.
 * @throws If the vector holds a number that isn't finite.
 */
export async function setResumeEmbedding(
  userId: string,
  resumeId: string,
  vector: number[],
  scopedTx?: ScopedTransaction,
): Promise<boolean> {
  const literal = toVectorLiteral(vector);

  const write = (tx: Prisma.TransactionClient) => tx.$executeRaw`
    UPDATE "Resume" SET "embedding" = ${literal}::vector
    WHERE "id" = ${resumeId}::uuid AND "userId" = ${userId}::uuid
  `;

  // A scoped transaction can run raw SQL; its type hides that from feature code.
  const updated = scopedTx
    ? await write(scopedTx as unknown as Prisma.TransactionClient)
    : await prisma.$transaction(write);

  return updated === 1;
}

/**
 * Finds the user's jobs that have a description but no embedding yet,
 * oldest first.
 *
 * @param userId - The owner of the jobs.
 * @param limit - The most to return.
 * @returns The jobs and their descriptions.
 */
export function jobsMissingEmbedding(
  userId: string,
  limit: number,
): Promise<JobToEmbed[]> {
  return prisma.$queryRaw<JobToEmbed[]>`
    SELECT "id", "description" FROM "Job"
    WHERE "userId" = ${userId}::uuid
      AND "description" ~ '[^[:space:]]'
      AND "embedding" IS NULL
    ORDER BY "firstFoundAt", "id"
    LIMIT ${limit}
  `;
}

/**
 * Ranks the user's visible jobs by how close they are to a resume (design
 * section 7). Leaves out dismissed jobs, jobs that failed the hard filters and
 * jobs without an embedding. Empty when the resume isn't the user's or has no
 * embedding yet.
 *
 * @param userId - The owner of the jobs and the resume.
 * @param resumeId - The resume to rank against.
 * @param options - `limit`: the most jobs to return.
 * @returns The jobs, closest first, with their cosine similarity.
 */
export function rankJobsForResume(
  userId: string,
  resumeId: string,
  options: { limit: number },
): Promise<RankedJob[]> {
  // `<=>` is pgvector's cosine distance, so 1 minus it is the similarity.
  return prisma.$queryRaw<RankedJob[]>`
    SELECT j."id", 1 - (j."embedding" <=> r."embedding") AS "matchScore"
    FROM "Job" j
    CROSS JOIN (
      SELECT "embedding" FROM "Resume"
      WHERE "id" = ${resumeId}::uuid
        AND "userId" = ${userId}::uuid
        AND "embedding" IS NOT NULL
    ) r
    WHERE j."userId" = ${userId}::uuid
      AND j."embedding" IS NOT NULL
      AND j."passedHardFilters" IS NOT FALSE
      AND j."dismissedAt" IS NULL
    ORDER BY j."embedding" <=> r."embedding", j."id"
    LIMIT ${options.limit}
  `;
}

/**
 * Finds the user's visible jobs without an embedding, which
 * {@link rankJobsForResume} leaves out. A blank description counts as none.
 *
 * @param userId - The owner of the jobs.
 * @returns The jobs, in no particular order.
 */
export function unrankedJobs(userId: string): Promise<UnrankedJob[]> {
  // `~` gives null for a null description, hence the COALESCE.
  return prisma.$queryRaw<UnrankedJob[]>`
    SELECT "id",
      COALESCE("description" ~ '[^[:space:]]', FALSE) AS "hasDescription"
    FROM "Job"
    WHERE "userId" = ${userId}::uuid
      AND "embedding" IS NULL
      AND "passedHardFilters" IS NOT FALSE
      AND "dismissedAt" IS NULL
  `;
}

/**
 * Formats a vector as pgvector's text form, `[0.1,0.2,…]`, sent as a
 * parameter and cast with `::vector`.
 *
 * @param vector - The numbers.
 * @returns The text form.
 * @throws If a number isn't finite; pgvector can't store NaN or Infinity.
 */
function toVectorLiteral(vector: readonly number[]): string {
  if (!vector.every(Number.isFinite))
    throw new RangeError("An embedding holds a number that isn't finite.");

  return `[${vector.join(",")}]`;
}
