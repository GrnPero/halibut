import "server-only";

import type { Prisma } from "@generated/prisma/client";

import type { JobListItem, RankedJobListItem } from "@/features/jobs/types";
import type { ScopedDb } from "@/server/db/scope/scoped-db";
import { rankJobsForResume } from "@/server/db/vectors";

// What a job row shows.
const LIST_ITEM_SELECT = {
  id: true,
  title: true,
  locationRaw: true,
  workMode: true,
  salaryRaw: true,
  postedAt: true,
  company: { select: { name: true } },
} satisfies Prisma.JobSelect;

/**
 * Lists the user's visible jobs, newest posting first. Hides jobs that failed
 * the hard filters or were dismissed; jobs not checked yet still show.
 *
 * @param db - The user's scoped client.
 * @returns The jobs, with their company name.
 */
export function listJobs(db: ScopedDb): Promise<JobListItem[]> {
  return db.job.findMany({
    where: {
      // Not `{ not: false }`: SQL's `<> false` drops the unchecked (null) jobs too.
      OR: [{ passedHardFilters: true }, { passedHardFilters: null }],
      dismissedAt: null,
    },
    // Email stubs may have no posted date; they go last.
    orderBy: [
      { postedAt: { sort: "desc", nulls: "last" } },
      { firstFoundAt: "desc" },
    ],
    select: LIST_ITEM_SELECT,
  });
}

/**
 * Lists the user's visible jobs by how well they match a resume, closest
 * first. Jobs without an embedding can't be ranked, so they're left out.
 *
 * @param db - The user's scoped client.
 * @param userId - The same user; the vector SQL filters on it.
 * @param resumeId - The resume to rank against.
 * @param limit - The most jobs to return.
 * @returns The jobs with their scores; none if the resume isn't the user's.
 */
export async function listRankedJobs(
  db: ScopedDb,
  userId: string,
  resumeId: string,
  limit: number,
): Promise<RankedJobListItem[]> {
  const ranking = await rankJobsForResume(userId, resumeId, { limit });

  const jobs = await db.job.findMany({
    where: { id: { in: ranking.map((ranked) => ranked.id) } },
    select: LIST_ITEM_SELECT,
  });

  const byId = new Map(jobs.map((job) => [job.id, job]));

  // The database returns them in any order, so follow the ranking.
  return ranking.flatMap(({ id, matchScore }) => {
    const job = byId.get(id);

    return job ? [{ ...job, matchScore }] : [];
  });
}
