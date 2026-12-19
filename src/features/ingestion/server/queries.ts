import "server-only";

import type { JSearchSearchInputs } from "@/features/ingestion/server/jsearch/jsearch.source";
import type { ScopedDb } from "@/server/db/scope/scoped-db";

/**
 * Reads what a JSearch run searches: every resume's search terms and every
 * search area's label.
 *
 * @param db - The user's scoped client.
 * @returns The terms, possibly repeated, and the area labels.
 */
export async function jsearchSearchInputs(
  db: ScopedDb,
): Promise<JSearchSearchInputs> {
  const [resumes, areas] = await Promise.all([
    db.resume.findMany({ select: { searchTerms: true } }),
    db.searchArea.findMany({
      orderBy: { label: "asc" },
      select: { label: true },
    }),
  ]);

  return {
    terms: resumes.flatMap((resume) => resume.searchTerms),
    areas: areas.map((area) => area.label),
  };
}
