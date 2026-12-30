import "server-only";

import type { ResumeTab } from "@/features/resumes/types";
import type { ScopedDb } from "@/server/db/scope/scoped-db";

/**
 * Lists the user's resumes as tabs: the primary first, then by name.
 *
 * @param db - The user's scoped client.
 * @returns The tabs.
 */
export function listResumeTabs(db: ScopedDb): Promise<ResumeTab[]> {
  return db.resume.findMany({
    orderBy: [{ isDefault: "desc" }, { label: "asc" }],
    select: { id: true, label: true },
  });
}
