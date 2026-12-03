import "server-only";

import { cache } from "react";

import { verifySession } from "@/server/session";

import { prismaForUser } from "./scope/scoped-client";
import type { ScopedDb } from "./scope/scoped-db";

/**
 * The signed-in user's scoped Prisma client. Pages and Server Actions use
 * this; services take a `ScopedDb` in their constructor. Redirects to the
 * login page without a session. Cached, so one request builds one client.
 *
 * @returns The client scoped to the signed-in user.
 */
export const getDb = cache(async (): Promise<ScopedDb> => {
  const { userId } = await verifySession();

  return prismaForUser(userId);
});
