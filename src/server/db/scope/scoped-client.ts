import "server-only";

import type { PrismaClient } from "@generated/prisma/client";

import { prisma } from "../prisma";
import { SCOPED_MODELS } from "./models";
import { applyScope, type Fields } from "./apply-scope";
import { ScopeViolationError } from "./scope-violation-error";
import type { ScopedDb } from "./scoped-db";

/**
 * Builds a client that adds `userId` to every query on Halibut models
 * (≈ a Laravel global scope on every model).
 *
 * Covered: every find, `count`, `aggregate`, `groupBy`, `update(Many)`,
 * `delete(Many)`, `create(Many)`, `createManyAndReturn`,
 * `updateManyAndReturn` and `upsert`. Any other operation on a Halibut model
 * throws, and so does any query on Better Auth's tables (use `auth.api`).
 *
 * Not covered: raw SQL (`$queryRaw`, `$executeRaw`), nested writes
 * (`create: { sightings: { create } }`) and related rows loaded with
 * `include`/`select`, which are scoped only through their parent.
 *
 * @param client - The plain client to extend.
 * @param userId - The signed-in user's ID.
 * @returns The scoped client.
 * @throws ScopeViolationError, from each query, if it names another user or
 * a Better Auth table.
 */
export function scopeToUser(client: PrismaClient, userId: string): ScopedDb {
  const scoped = client.$extends({
    query: {
      $allModels: {
        $allOperations({ model, operation, args, query }) {
          if (!SCOPED_MODELS.has(model)) {
            throw new ScopeViolationError(
              model,
              "Better Auth tables go through auth.api",
            );
          }

          return query(applyScope(model, operation, args as Fields, userId));
        },
      },
    },
  });

  // Same runtime client; ScopedDb only changes what TypeScript accepts.
  return scoped as unknown as ScopedDb;
}

/**
 * The scoped client for one user, built on the app's Prisma client.
 *
 * @param userId - The signed-in user's ID.
 * @returns The scoped client.
 */
export function prismaForUser(userId: string): ScopedDb {
  return scopeToUser(prisma, userId);
}
