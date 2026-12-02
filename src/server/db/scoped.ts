import "server-only";

import { Prisma, type PrismaClient } from "@generated/prisma/client";

import { prisma } from "./prisma";

/** Better Auth's tables. Keep in step with `AUTH_MODELS`. */
type AuthModelName = "User" | "Session" | "Account" | "Verification";

/** A Halibut model, which has a `userId` column. */
type ScopedModelName = Exclude<Prisma.ModelName, AuthModelName>;

/** Better Auth's tables: looked up before anyone signs in, so never scoped. */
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

/** The column every Halibut model is owned by. */
const OWNER_FIELD = "userId";

/** The relation to the owner; writing it could connect another user. */
const OWNER_RELATION = "user";

/**
 * Thrown when a query through a scoped client names another user, or uses an
 * operation the scope doesn't cover.
 */
export class ScopeViolationError extends Error {
  /**
   * @param model - The model the query ran on.
   * @param detail - What the query did wrong.
   */
  constructor(model: string, detail: string) {
    super(`Scoped ${model} query refused: ${detail}`);
    this.name = "ScopeViolationError";
  }
}

type Fields = Record<string, unknown>;

/**
 * Builds a client that adds `userId` to every query on Halibut models
 * (≈ a Laravel global scope on every model).
 *
 * Covered: every find, `count`, `aggregate`, `groupBy`, `update(Many)`,
 * `delete(Many)`, `create(Many)`, `createManyAndReturn`,
 * `updateManyAndReturn` and `upsert`. Any other operation on a Halibut model
 * throws.
 *
 * Not covered: raw SQL (`$queryRaw`, `$executeRaw`), nested writes
 * (`create: { sightings: { create } }`) and related rows loaded with
 * `include`/`select`, which are scoped only through their parent.
 *
 * @param client - The plain client to extend.
 * @param userId - The signed-in user's ID.
 * @returns The scoped client.
 * @throws ScopeViolationError, from each query, if it names another user.
 */
export function scopeToUser(client: PrismaClient, userId: string): ScopedDb {
  const scoped = client.$extends({
    query: {
      $allModels: {
        $allOperations({ model, operation, args, query }) {
          if (!SCOPED_MODELS.has(model)) return query(args);

          return query(scopeArgs(model, operation, args as Fields, userId));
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

// Returns args with the user's ID added where the operation needs it.
function scopeArgs(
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

// ---- Types: what TypeScript accepts on a scoped client ----

/** A model's client property name, like `searchArea`. */
type ModelKey<M extends Prisma.ModelName> = Uncapitalize<M>;

type Delegate<M extends Prisma.ModelName> = PrismaClient[ModelKey<M>];

/** Bans the owner keys outright; generic args would otherwise let them through. */
type NoOwner = {
  [K in typeof OWNER_FIELD | typeof OWNER_RELATION]?: never;
};

/** One flat row of a model, without its owner (`createMany`'s row shape). */
type OwnedRow<M extends ScopedModelName> = Omit<
  Exclude<Prisma.Args<Delegate<M>, "createMany">["data"], readonly unknown[]>,
  typeof OWNER_FIELD
> &
  NoOwner;

/** Update data, without the owner. */
type OwnedUpdate<M extends ScopedModelName> = Omit<
  Prisma.Args<Delegate<M>, "updateMany">["data"],
  typeof OWNER_FIELD | typeof OWNER_RELATION
> &
  NoOwner;

/** A Halibut model's client: creates and updates don't take `userId`. */
type ScopedDelegate<M extends ScopedModelName> = Omit<
  Delegate<M>,
  "create" | "createMany" | "createManyAndReturn" | "upsert" | "update"
> & {
  create<A extends Omit<Prisma.Args<Delegate<M>, "create">, "data">>(
    args: A & { data: OwnedRow<M> },
  ): Prisma.PrismaPromise<Prisma.Result<Delegate<M>, A, "create">>;

  createMany(args: {
    data: OwnedRow<M> | OwnedRow<M>[];
    skipDuplicates?: boolean;
  }): Prisma.PrismaPromise<Prisma.BatchPayload>;

  createManyAndReturn<
    A extends Omit<Prisma.Args<Delegate<M>, "createManyAndReturn">, "data">,
  >(
    args: A & { data: OwnedRow<M> | OwnedRow<M>[] },
  ): Prisma.PrismaPromise<Prisma.Result<Delegate<M>, A, "createManyAndReturn">>;

  update<A extends Omit<Prisma.Args<Delegate<M>, "update">, "data">>(
    args: A & { data: OwnedUpdate<M> },
  ): Prisma.PrismaPromise<Prisma.Result<Delegate<M>, A, "update">>;

  upsert<
    A extends Omit<Prisma.Args<Delegate<M>, "upsert">, "create" | "update">,
  >(
    args: A & { create: OwnedRow<M>; update: OwnedUpdate<M> },
  ): Prisma.PrismaPromise<Prisma.Result<Delegate<M>, A, "upsert">>;
};

/** Every model's client, with the Halibut ones scoped. */
type ScopedModels = {
  [M in Prisma.ModelName as ModelKey<M>]: M extends ScopedModelName
    ? ScopedDelegate<M>
    : Delegate<M>;
};

/** Options for an interactive transaction. */
type TransactionOptions = {
  maxWait?: number;
  timeout?: number;
  isolationLevel?: Prisma.TransactionIsolationLevel;
};

/**
 * The user-scoped client's type. Pass it to services and queries.
 * It leaves out raw SQL: that lives in `vectors.ts` with an explicit `userId`.
 */
export type ScopedDb = ScopedModels & {
  /**
   * Runs `fn` in one transaction; `tx` is scoped like this client.
   *
   * @param fn - The steps to run.
   * @param options - Prisma's transaction options.
   * @returns What `fn` returns.
   */
  $transaction<R>(
    fn: (tx: ScopedModels) => Promise<R>,
    options?: TransactionOptions,
  ): Promise<R>;
};
