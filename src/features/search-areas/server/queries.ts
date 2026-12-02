import "server-only";

import type { ScopedDb } from "@/server/db/scope/scoped-db";

/**
 * Lists the signed-in user's search areas by label. The scoped client adds
 * the `userId` filter.
 *
 * @param db - The user-scoped client.
 * @returns The user's search areas.
 */
export function listSearchAreas(db: ScopedDb) {
  return db.searchArea.findMany({ orderBy: { label: "asc" } });
}
