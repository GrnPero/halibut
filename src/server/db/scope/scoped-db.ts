import "server-only";

import type { Prisma, PrismaClient } from "@generated/prisma/client";

import type { OWNER_FIELD, OWNER_RELATION, ScopedModelName } from "./models";

// What TypeScript accepts on a scoped client. Runtime scoping is in
// apply-scope.ts; these types only stop feature code from writing `userId`.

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

/** The Halibut models' clients, scoped. Better Auth's tables go through `auth.api`. */
type ScopedModels = {
  [M in ScopedModelName as ModelKey<M>]: ScopedDelegate<M>;
};

/** The scoped client inside a `$transaction`, for helpers that join one. */
export type ScopedTransaction = ScopedModels;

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
    fn: (tx: ScopedTransaction) => Promise<R>,
    options?: TransactionOptions,
  ): Promise<R>;
};
