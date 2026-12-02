import "server-only";

import { OWNER_FIELD, OWNER_RELATION } from "./models";
import { ScopeViolationError } from "./scope-violation-error";

/** Operations whose `where` gets the user's ID merged in. */
const WHERE_OPERATIONS = new Set([
  "findUnique",
  "findUniqueOrThrow",
  "findFirst",
  "findFirstOrThrow",
  "findMany",
  "count",
  "aggregate",
  "groupBy",
  "delete",
  "deleteMany",
]);

/** Operations with both a `where` and a `data` that must not change the owner. */
const UPDATE_OPERATIONS = new Set([
  "update",
  "updateMany",
  "updateManyAndReturn",
]);

/** Operations whose `data` gets the user's ID stamped on (every row). */
const CREATE_OPERATIONS = new Set([
  "create",
  "createMany",
  "createManyAndReturn",
]);

const UPSERT = "upsert";

/** A query's arguments, as Prisma passes them to an extension. */
export type Fields = Record<string, unknown>;

/**
 * Adds the user's ID to a Halibut model query's arguments (≈ Laravel's
 * `Scope::apply()` plus a `creating` hook).
 *
 * @param model - The model the query runs on.
 * @param operation - The Prisma operation, like `findMany`.
 * @param args - The query's arguments.
 * @param userId - The signed-in user's ID.
 * @returns The arguments, scoped to the user.
 * @throws ScopeViolationError if the query names another user or the
 *   operation isn't covered.
 */
export function applyScope(
  model: string,
  operation: string,
  args: Fields | undefined,
  userId: string,
): Fields {
  const given = args ?? {};

  if (WHERE_OPERATIONS.has(operation)) {
    return { ...given, where: scopeWhere(model, given.where, userId) };
  }

  if (UPDATE_OPERATIONS.has(operation)) {
    checkData(model, given.data, userId);

    return { ...given, where: scopeWhere(model, given.where, userId) };
  }

  if (CREATE_OPERATIONS.has(operation)) {
    return { ...given, data: stampData(model, given.data, userId) };
  }

  if (operation === UPSERT) {
    checkData(model, given.update, userId);

    return {
      ...given,
      where: scopeWhere(model, given.where, userId),
      create: stampData(model, given.create, userId),
    };
  }

  throw new ScopeViolationError(model, `${operation} isn't covered`);
}

function scopeWhere(model: string, where: unknown, userId: string): Fields {
  const fields = (where ?? {}) as Fields;

  checkOwner(model, fields, userId);

  return { ...fields, [OWNER_FIELD]: userId };
}

function stampData(model: string, data: unknown, userId: string): unknown {
  if (Array.isArray(data)) {
    return data.map((row) => stampData(model, row, userId));
  }

  const fields = (data ?? {}) as Fields;

  checkData(model, fields, userId);

  return { ...fields, [OWNER_FIELD]: userId };
}

// Refuses data that would give a row to another user.
function checkData(model: string, data: unknown, userId: string): void {
  const fields = (data ?? {}) as Fields;

  if (OWNER_RELATION in fields) {
    throw new ScopeViolationError(model, `data sets ${OWNER_RELATION}`);
  }

  checkOwner(model, fields, userId);
}

function checkOwner(model: string, fields: Fields, userId: string): void {
  if (OWNER_FIELD in fields && fields[OWNER_FIELD] !== userId) {
    throw new ScopeViolationError(model, `${OWNER_FIELD} names another user`);
  }
}
