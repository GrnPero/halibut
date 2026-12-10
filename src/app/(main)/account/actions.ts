"use server";

import { redirect } from "next/navigation";

import { accountPathWithResult } from "@/features/ingestion/larajobs-link";
import { larajobsOAuthFor } from "@/features/ingestion/server/larajobs/larajobs-oauth.factory";
import type { LinkLarajobsState } from "@/features/ingestion/types";
import { messages } from "@/lib/messages";
import { getDb } from "@/server/db/session-db";

/**
 * Starts linking Larajobs from the Account page and sends the user to its
 * authorize page. If the stored tokens still work, goes back to the page as linked.
 * Takes no arguments: useActionState passes the last state, which it doesn't need.
 *
 * @returns The error to show; on success it redirects instead.
 */
export async function linkLarajobs(): Promise<LinkLarajobsState> {
  const service = await larajobsOAuthFor(await getDb());
  let authorizationUrl: URL | null;

  try {
    authorizationUrl = await service.startLink();
  } catch (error) {
    console.error("Couldn't start the Larajobs link:", error);

    return { error: messages.larajobs.startFailed };
  }

  // Outside the try: redirect() throws to do its work.
  redirect(authorizationUrl?.href ?? accountPathWithResult("linked"));
}
