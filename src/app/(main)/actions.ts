"use server";

import { revalidatePath } from "next/cache";

import { summarizeRuns } from "@/features/ingestion/search-more";
import { classifyRoleWithModel } from "@/features/ingestion/server/classify-model";
import { IngestionService } from "@/features/ingestion/server/ingestion.service";
import { JobEmbeddingService } from "@/features/ingestion/server/job-embedding.service";
import { jsearchSourceFor } from "@/features/ingestion/server/jsearch/jsearch.factory";
import { larajobsSourceFor } from "@/features/ingestion/server/larajobs/larajobs.factory";
import { RoleClassificationService } from "@/features/ingestion/server/role-classification.service";
import type { SearchMoreState } from "@/features/ingestion/types";
import { config } from "@/server/config";
import { getDb } from "@/server/db/session-db";
import { embedTexts } from "@/server/llm/embed";
import { verifySession } from "@/server/session";

/**
 * Fetches new jobs from every source into the user's pool, then refreshes
 * the Jobs page. Spends JSearch requests and Larajobs calls, so only the
 * button calls it.
 * Takes no arguments: useActionState passes the last state, which it doesn't need.
 *
 * @returns What the button shows: counts and any problems.
 */
export async function searchMore(): Promise<SearchMoreState> {
  const { userId } = await verifySession();
  const db = await getDb();
  const clock = () => new Date();

  const service = new IngestionService(
    db,
    [await larajobsSourceFor(db, clock), jsearchSourceFor(db, clock)],
    clock,
    config.ingestion,
    {
      embedder: new JobEmbeddingService(
        userId,
        embedTexts,
        config.llm.embeddingBatchSize,
      ),
      roleClassifier: new RoleClassificationService(
        db,
        classifyRoleWithModel,
        config.llm.classifyMaxPerRun,
      ),
    },
  );

  const results = await service.run(["larajobs", "jsearch"]);

  revalidatePath("/");

  return summarizeRuns(results);
}
