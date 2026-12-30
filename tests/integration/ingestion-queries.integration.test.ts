// Halibut: the ingestion feature's queries against the test database.

import type { User } from "@generated/prisma/client";
import { beforeEach, describe, expect, it } from "vitest";

import {
  jsearchCreditsPerTerm,
  jsearchSearchInputs,
  latestRunsBySource,
} from "@/features/ingestion/server/queries";
import { RunStatus, type SourceKind } from "@/lib/enums";
import { scopeToUser } from "@/server/db/scope/scoped-client";
import { config } from "@/server/config";
import { createTestUser, testPrisma } from "@tests/helpers/db";

const START = new Date("2026-12-10T12:00:00Z");
const MINUTE_MS = 60_000;

let user: User;

beforeEach(async () => {
  user = await createTestUser();
});

const minutesAfterStart = (minutes: number) =>
  new Date(START.getTime() + minutes * MINUTE_MS);

// One finished (or running) run, written straight to the table.
async function run(
  owner: User,
  source: SourceKind,
  status: RunStatus,
  minutes: number,
  extra: { inserted?: number; error?: string | null } = {},
) {
  return testPrisma.ingestRun.create({
    data: {
      userId: owner.id,
      source,
      status,
      startedAt: minutesAfterStart(minutes),
      finishedAt:
        status === RunStatus.enum.running
          ? null
          : minutesAfterStart(minutes + 1),
      inserted: extra.inserted ?? 0,
      error: extra.error ?? null,
    },
  });
}

describe("jsearchSearchInputs", () => {
  it("returns this user's area labels and radii", async () => {
    const other = await createTestUser();
    const center = { latitude: 34.06, longitude: -117.75 };

    await testPrisma.searchArea.createMany({
      data: [
        { ...center, userId: user.id, label: "Pomona", radiusMiles: 50 },
        { ...center, userId: user.id, label: "Ontario", radiusMiles: 10 },
        { ...center, userId: other.id, label: "Theirs", radiusMiles: 25 },
      ],
    });

    expect(await jsearchSearchInputs(scopeToUser(testPrisma, user.id))).toEqual(
      {
        terms: [],
        areas: [
          { label: "Ontario", radiusMiles: 10 },
          { label: "Pomona", radiusMiles: 50 },
        ],
      },
    );
  });
});

describe("jsearchCreditsPerTerm", () => {
  it("counts one search per area of this user's, plus one remote", async () => {
    const other = await createTestUser();
    const area = { latitude: 34.06, longitude: -117.75, radiusMiles: 50 };
    const { pagesPerQuery } = config.jsearch;

    await testPrisma.searchArea.createMany({
      data: [
        { ...area, userId: user.id, label: "Pomona" },
        { ...area, userId: user.id, label: "Ontario" },
        { ...area, userId: other.id, label: "Theirs" },
      ],
    });

    expect(await jsearchCreditsPerTerm(scopeToUser(testPrisma, user.id))).toBe(
      3 * pagesPerQuery,
    );
  });
});

describe("latestRunsBySource", () => {
  it("returns nothing before any run", async () => {
    expect(await latestRunsBySource(scopeToUser(testPrisma, user.id))).toEqual(
      [],
    );
  });

  it("returns the newest finished run of each source, one row each", async () => {
    await run(user, "larajobs", RunStatus.enum.succeeded, 0, { inserted: 9 });
    await run(user, "larajobs", RunStatus.enum.succeeded, 10, { inserted: 3 });
    await run(user, "jsearch", RunStatus.enum.succeeded, 0, { inserted: 5 });
    await run(user, "jsearch", RunStatus.enum.failed, 10, { error: "down" });

    const rows = await latestRunsBySource(scopeToUser(testPrisma, user.id));

    expect(rows).toHaveLength(2);
    expect(rows).toEqual(
      expect.arrayContaining([
        {
          source: "larajobs",
          status: RunStatus.enum.succeeded,
          finishedAt: minutesAfterStart(11),
          inserted: 3,
          error: null,
        },
        {
          source: "jsearch",
          status: RunStatus.enum.failed,
          finishedAt: minutesAfterStart(11),
          inserted: 0,
          error: "down",
        },
      ]),
    );
  });

  it("skips a run still marked running", async () => {
    await run(user, "jsearch", RunStatus.enum.succeeded, 0, { inserted: 5 });
    await run(user, "jsearch", RunStatus.enum.running, 10);

    const rows = await latestRunsBySource(scopeToUser(testPrisma, user.id));

    expect(rows).toMatchObject([
      { source: "jsearch", status: RunStatus.enum.succeeded, inserted: 5 },
    ]);
  });

  it("returns only this user's runs", async () => {
    const other = await createTestUser();

    await run(user, "jsearch", RunStatus.enum.succeeded, 0, { inserted: 1 });
    await run(other, "jsearch", RunStatus.enum.failed, 10, { error: "theirs" });
    await run(other, "larajobs", RunStatus.enum.succeeded, 10);

    const rows = await latestRunsBySource(scopeToUser(testPrisma, user.id));

    expect(rows).toMatchObject([
      { source: "jsearch", status: RunStatus.enum.succeeded, inserted: 1 },
    ]);
  });
});
