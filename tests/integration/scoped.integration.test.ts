// Halibut: the user-scoped Prisma client (≈ a Laravel global scope on every
// model). Two users each own a search area labeled "Pomona"; a client scoped
// to A must never see, change or create B's rows.

import type { SearchArea, User } from "@generated/prisma/client";
import { beforeEach, describe, expect, it } from "vitest";

import { ScopeViolationError } from "@/server/db/scope/scope-violation-error";
import { scopeToUser } from "@/server/db/scope/scoped-client";
import { createTestUser, testPrisma } from "@tests/helpers/db";

// Made-up coordinates.
const POMONA = { label: "Pomona", latitude: 34.06, longitude: -117.75 };
const ONTARIO = { label: "Ontario", latitude: 34.06, longitude: -117.65 };

let userA: User;
let userB: User;
let areaA: SearchArea;
let areaB: SearchArea;

beforeEach(async () => {
  userA = await createTestUser();
  userB = await createTestUser();
  areaA = await testPrisma.searchArea.create({
    data: { ...POMONA, userId: userA.id },
  });
  areaB = await testPrisma.searchArea.create({
    data: { ...POMONA, userId: userB.id },
  });
});

const scopedToA = () => scopeToUser(testPrisma, userA.id);

// B's row, read through the plain client.
const areaBNow = () =>
  testPrisma.searchArea.findUniqueOrThrow({ where: { id: areaB.id } });

describe("reads", () => {
  it("findMany returns only the user's rows", async () => {
    const areas = await scopedToA().searchArea.findMany();

    expect(areas.map((area) => area.id)).toEqual([areaA.id]);
  });

  it("findFirst and findUnique don't find another user's row", async () => {
    const db = scopedToA();

    expect(
      await db.searchArea.findFirst({ where: { id: areaB.id } }),
    ).toBeNull();
    expect(
      await db.searchArea.findUnique({ where: { id: areaB.id } }),
    ).toBeNull();
  });

  it("count, aggregate and groupBy see only the user's rows", async () => {
    const db = scopedToA();

    expect(await db.searchArea.count()).toBe(1);

    const aggregate = await db.searchArea.aggregate({ _count: true });

    expect(aggregate._count).toBe(1);

    const groups = await db.searchArea.groupBy({
      by: ["label"],
      _count: true,
    });

    expect(groups).toEqual([{ label: POMONA.label, _count: 1 }]);
  });

  it("throws when the where asks for another user", async () => {
    await expect(
      scopedToA().searchArea.findMany({ where: { userId: userB.id } }),
    ).rejects.toBeInstanceOf(ScopeViolationError);
  });
});

describe("updates and deletes", () => {
  it("updateMany and deleteMany affect 0 of another user's rows", async () => {
    const db = scopedToA();

    const updated = await db.searchArea.updateMany({
      where: { id: areaB.id },
      data: { label: ONTARIO.label },
    });

    const deleted = await db.searchArea.deleteMany({
      where: { id: areaB.id },
    });

    expect(updated.count).toBe(0);
    expect(deleted.count).toBe(0);
    expect(await areaBNow()).toEqual(areaB);
  });

  it("update and delete don't find another user's row", async () => {
    const db = scopedToA();

    await expect(
      db.searchArea.update({
        where: { id: areaB.id },
        data: { label: ONTARIO.label },
      }),
    ).rejects.toMatchObject({ code: "P2025" });

    await expect(
      db.searchArea.delete({ where: { id: areaB.id } }),
    ).rejects.toMatchObject({ code: "P2025" });

    expect(await areaBNow()).toEqual(areaB);
  });

  it("update works on the user's own row", async () => {
    const updated = await scopedToA().searchArea.update({
      where: { id: areaA.id },
      data: { label: ONTARIO.label },
    });

    expect(updated.label).toBe(ONTARIO.label);
  });

  it("throws when an update would move a row to another user", async () => {
    await expect(
      scopedToA().searchArea.update({
        where: { id: areaA.id },
        // @ts-expect-error ScopedDb doesn't accept userId in data.
        data: { userId: userB.id },
      }),
    ).rejects.toBeInstanceOf(ScopeViolationError);
  });
});

describe("creates", () => {
  it("create stores the scoped user's ID", async () => {
    const area = await scopedToA().searchArea.create({ data: ONTARIO });

    expect(area.userId).toBe(userA.id);
  });

  it("create throws when given another user's ID", async () => {
    await expect(
      scopedToA().searchArea.create({
        // @ts-expect-error ScopedDb doesn't accept userId in data.
        data: { ...ONTARIO, userId: userB.id },
      }),
    ).rejects.toBeInstanceOf(ScopeViolationError);

    expect(await testPrisma.searchArea.count()).toBe(2);
  });

  it("create throws when connecting another user", async () => {
    await expect(
      scopedToA().searchArea.create({
        // @ts-expect-error ScopedDb doesn't accept the user relation in data.
        data: { ...ONTARIO, user: { connect: { id: userB.id } } },
      }),
    ).rejects.toBeInstanceOf(ScopeViolationError);
  });

  it("createMany stores the scoped user's ID on every row", async () => {
    await scopedToA().searchArea.createMany({
      data: [ONTARIO, { ...ONTARIO, label: "Claremont" }],
    });

    expect(
      await testPrisma.searchArea.count({ where: { userId: userA.id } }),
    ).toBe(3);
    expect(
      await testPrisma.searchArea.count({ where: { userId: userB.id } }),
    ).toBe(1);
  });

  it("createManyAndReturn stores the scoped user's ID", async () => {
    const areas = await scopedToA().searchArea.createManyAndReturn({
      data: [ONTARIO],
    });

    expect(areas.map((area) => area.userId)).toEqual([userA.id]);
  });
});

describe("upsert", () => {
  it("creates under the scoped user", async () => {
    const area = await scopedToA().searchArea.upsert({
      where: { userId_label: { userId: userA.id, label: ONTARIO.label } },
      create: ONTARIO,
      update: {},
    });

    expect(area.userId).toBe(userA.id);
  });

  it("can't update another user's row", async () => {
    // B's row id with A's scope matches nothing, so this creates A's row.
    await expect(
      scopedToA().searchArea.upsert({
        where: { id: areaB.id },
        create: ONTARIO,
        update: { label: "Hijacked" },
      }),
    ).resolves.toMatchObject({ userId: userA.id, label: ONTARIO.label });

    expect(await areaBNow()).toEqual(areaB);
  });
});

describe("Better Auth models", () => {
  it("are refused", async () => {
    await expect(
      // @ts-expect-error ScopedDb has no Better Auth tables
      scopedToA().user.count(),
    ).rejects.toThrow(ScopeViolationError);
  });
});

describe("transactions", () => {
  it("scope the transaction client too", async () => {
    const areas = await scopedToA().$transaction((tx) =>
      tx.searchArea.findMany(),
    );

    expect(areas.map((area) => area.id)).toEqual([areaA.id]);
  });
});
