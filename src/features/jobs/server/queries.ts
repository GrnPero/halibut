import "server-only";

import type { JobListItem } from "@/features/jobs/types";
import type { ScopedDb } from "@/server/db/scope/scoped-db";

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
    select: {
      id: true,
      title: true,
      locationRaw: true,
      workMode: true,
      salaryRaw: true,
      postedAt: true,
      company: { select: { name: true } },
    },
  });
}
