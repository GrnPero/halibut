import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";

import { accountPathWithResult } from "@/features/ingestion/larajobs-link";
import type { LarajobsLinkResult } from "@/features/ingestion/schemas";
import { LarajobsStateMismatchError } from "@/features/ingestion/server/larajobs/errors";
import { larajobsOAuthFor } from "@/features/ingestion/server/larajobs/larajobs-oauth.factory";
import type { ScopedDb } from "@/server/db/scope/scoped-db";
import { getDb } from "@/server/db/session-db";

/**
 * Where Larajobs sends the user back after they approve or cancel linking.
 * Checks the state, trades the code for tokens, then returns to the Account
 * page with the result.
 *
 * @param request - The callback request, with `code` and `state`, or `error`.
 * @returns Nothing; it always redirects.
 */
export async function GET(request: NextRequest): Promise<never> {
  const db = await getDb();
  const params = request.nextUrl.searchParams;
  const code = params.get("code");
  const state = params.get("state");
  let result: LarajobsLinkResult;

  if (params.has("error") || !code || !state) {
    result = "denied";
  } else {
    result = await finishLink(db, { code, state });
  }

  redirect(accountPathWithResult(result));
}

// Maps how the link ended to the result the Account page shows.
async function finishLink(
  db: ScopedDb,
  params: { code: string; state: string },
): Promise<LarajobsLinkResult> {
  try {
    await (await larajobsOAuthFor(db)).completeLink(params);

    return "linked";
  } catch (error) {
    if (error instanceof LarajobsStateMismatchError) return "state_mismatch";

    console.error("Couldn't finish the Larajobs link:", error);

    return "failed";
  }
}
