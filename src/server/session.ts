import "server-only";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import { LOGIN_PATH } from "@/features/auth/redirect";
import { auth } from "@/server/auth";

/** The signed-in user, as pages and Server Actions need it. */
export type VerifiedSession = { userId: string };

/**
 * Checks the session against the database (≈ Laravel's `auth()->id()` behind
 * the `auth` middleware). Every page, Server Action and Route Handler calls it,
 * because `proxy.ts` only checks that a cookie exists. Cached, so one request
 * makes one lookup.
 *
 * @returns The signed-in user's ID.
 * @throws Next's redirect to the login page when there's no valid session.
 */
export const verifySession = cache(async (): Promise<VerifiedSession> => {
  const session = await auth.api.getSession({ headers: await headers() });

  if (!session) redirect(LOGIN_PATH);

  return { userId: session.user.id };
});
