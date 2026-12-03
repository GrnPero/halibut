import "server-only";

import { Prisma } from "@generated/prisma/client";

/** Better Auth's tables. Keep in step with `AUTH_MODELS`. */
export type AuthModelName = "User" | "Session" | "Account" | "Verification";

/** A Halibut model, which has a `userId` column. */
export type ScopedModelName = Exclude<Prisma.ModelName, AuthModelName>;

/**
 * Better Auth's tables: looked up before anyone signs in, so never reachable
 * through the scoped client.
 */
const AUTH_MODELS: ReadonlySet<string> = new Set([
  "User",
  "Session",
  "Account",
  "Verification",
] satisfies AuthModelName[]);

/**
 * Every Halibut model. Derived from the schema, so a new model is scoped
 * unless it's added to `AUTH_MODELS`.
 */
export const SCOPED_MODELS: ReadonlySet<string> = new Set(
  Object.values(Prisma.ModelName).filter((model) => !AUTH_MODELS.has(model)),
);

/** The column every Halibut model is owned by. */
export const OWNER_FIELD = "userId";

/** The relation to the owner; writing it could connect another user. */
export const OWNER_RELATION = "user";
