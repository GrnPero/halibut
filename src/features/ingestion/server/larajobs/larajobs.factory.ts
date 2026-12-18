import "server-only";

import { connectLarajobs } from "@/features/ingestion/server/larajobs/larajobs-client";
import { LarajobsOAuthService } from "@/features/ingestion/server/larajobs/larajobs-oauth.service";
import { LarajobsSource } from "@/features/ingestion/server/larajobs/larajobs.source";
import type { Clock } from "@/features/ingestion/server/types";
import { auth } from "@/server/auth";
import { config } from "@/server/config";
import type { ScopedDb } from "@/server/db/scope/scoped-db";

/**
 * Builds the Larajobs OAuth service for the app, keyed by Better Auth's
 * secret, so changing `BETTER_AUTH_SECRET` unlinks Larajobs too.
 *
 * @param db - The user's scoped client.
 * @returns The service.
 */
export async function larajobsOAuthFor(
  db: ScopedDb,
): Promise<LarajobsOAuthService> {
  const { secretConfig } = await auth.$context;

  return new LarajobsOAuthService(db, {
    key: secretConfig,
    serverUrl: config.larajobs.mcpUrl,
    redirectUrl: config.larajobs.callbackUrl,
    scope: config.larajobs.scope,
  });
}

/**
 * Builds the Larajobs source for the app, connecting as the user.
 *
 * @param db - The user's scoped client.
 * @param clock - Returns the current time.
 * @returns The source.
 */
export async function larajobsSourceFor(
  db: ScopedDb,
  clock: Clock,
): Promise<LarajobsSource> {
  const oauth = await larajobsOAuthFor(db);

  return new LarajobsSource(
    () => connectLarajobs(oauth, config.larajobs.mcpUrl),
    clock,
    config.larajobs,
  );
}
