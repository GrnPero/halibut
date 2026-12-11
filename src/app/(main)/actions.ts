"use server";

import { revalidatePath } from "next/cache";

import { summarizeRuns } from "@/features/ingestion/search-more";
import { IngestionService } from "@/features/ingestion/server/ingestion.service";
import { larajobsSourceFor } from "@/features/ingestion/server/larajobs/larajobs.factory";
import type { SearchMoreState } from "@/features/ingestion/types";
import { config } from "@/server/config";
import { getDb } from "@/server/db/session-db";

/**
 * Fetches new jobs from every source into the user's pool, then refreshes
 * the Jobs page. Spends Larajobs calls, so only the button calls it.
 * Takes no arguments: useActionState passes the last state, which it doesn't need.
 *
 * @returns What the button shows: counts and any problems.
 */
export async function searchMore(): Promise<SearchMoreState> {
  const db = await getDb();
  const clock = () => new Date();

  const service = new IngestionService(
    db,
    [await larajobsSourceFor(db, clock)],
    clock,
    config.ingestion,
  );

  const results = await service.run(["larajobs"]);

  revalidatePath("/");

  return summarizeRuns(results);
}
