import "server-only";

import type { JSearchSearchInputs } from "@/features/ingestion/server/jsearch/jsearch.source";
import type { LatestRun } from "@/features/ingestion/types";
import { RunStatus } from "@/lib/enums";
import { config } from "@/server/config";
import type { ScopedDb } from "@/server/db/scope/scoped-db";

/**
 * Reads what a JSearch run searches: every resume's search terms and every
 * search area's label and radius.
 *
 * @param db - The user's scoped client.
 * @returns The terms, possibly repeated, and the areas.
 */
export async function jsearchSearchInputs(
  db: ScopedDb,
): Promise<JSearchSearchInputs> {
  const [resumes, areas] = await Promise.all([
    db.resume.findMany({ select: { searchTerms: true } }),
    db.searchArea.findMany({
      orderBy: { label: "asc" },
      select: { label: true, radiusMiles: true },
    }),
  ]);

  return {
    terms: resumes.flatMap((resume) => resume.searchTerms),
    areas,
  };
}

/**
 * Counts the JSearch credits one term spends per Search more: a search in each
 * area plus one remote, as `JSearchSource` sends them, times the pages each reads.
 *
 * @param db - The user's scoped client.
 * @returns The credits.
 */
export async function jsearchCreditsPerTerm(db: ScopedDb): Promise<number> {
  const areas = await db.searchArea.count();

  return (areas + 1) * config.jsearch.pagesPerQuery;
}

/**
 * Finds each source's newest finished run. A run still marked running is
 * left out, so one that crashed never sticks.
 *
 * @param db - The user's scoped client.
 * @returns At most one run per source, in no set order.
 */
export function latestRunsBySource(db: ScopedDb): Promise<LatestRun[]> {
  return db.ingestRun.findMany({
    where: {
      status: { in: [RunStatus.enum.succeeded, RunStatus.enum.failed] },
    },
    // With distinct, the first row of each source in this order is kept.
    distinct: ["source"],
    orderBy: [{ source: "asc" }, { startedAt: "desc" }],
    select: {
      source: true,
      status: true,
      finishedAt: true,
      inserted: true,
      error: true,
    },
  });
}
