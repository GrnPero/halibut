import "server-only";

import { JSearchSource } from "@/features/ingestion/server/jsearch/jsearch.source";
import { jsearchSearchInputs } from "@/features/ingestion/server/queries";
import type { Clock } from "@/features/ingestion/server/types";
import { config } from "@/server/config";
import type { ScopedDb } from "@/server/db/scope/scoped-db";

/**
 * Builds the JSearch source for the app, searching the user's resume terms
 * and search areas with the shared key.
 *
 * @param db - The user's scoped client.
 * @param clock - Returns the current time.
 * @returns The source.
 */
export function jsearchSourceFor(db: ScopedDb, clock: Clock): JSearchSource {
  return new JSearchSource(
    fetch,
    () => jsearchSearchInputs(db),
    clock,
    config.jsearch,
  );
}
