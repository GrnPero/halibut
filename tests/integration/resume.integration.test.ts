// Halibut: ResumeService against pgvector, with a fake embedder. A resume is
// saved whole (row, embedding, default switch) or not at all.

import type { User } from "@generated/prisma/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  ResumeService,
  type NewResume,
} from "@/features/resumes/server/resume.service";
import { prismaForUser } from "@/server/db/scope/scoped-client";
import { createTestUser, testPrisma } from "@tests/helpers/db";
import { axisVector } from "@tests/helpers/embedder";
import {
  RESUME_FIXTURE_LINES,
  resumeFile,
} from "@tests/helpers/resume-fixtures";

let alice: User;
let bob: User;

beforeEach(async () => {
  alice = await createTestUser();
  bob = await createTestUser();
  // Failures log a line; keep the test output quiet.
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

const fakeEmbed = () => vi.fn(async () => axisVector(1));

const serviceFor = (user: User, embed = fakeEmbed()) =>
  new ResumeService(prismaForUser(user.id), user.id, embed);

const newResume = (fields: Partial<NewResume> = {}): NewResume => ({
  name: "Laravel",
  file: resumeFile("resume.pdf"),
  isPrimary: false,
  searchTerms: [],
  ...fields,
});

const resumesOf = (user: User) =>
  testPrisma.resume.findMany({
    where: { userId: user.id },
    orderBy: { label: "asc" },
  });

const defaultLabels = async (user: User) =>
  (await resumesOf(user)).filter((r) => r.isDefault).map((r) => r.label);

async function embeddedCount(user: User): Promise<number> {
  const [{ count }] = await testPrisma.$queryRaw<{ count: number }[]>`
    SELECT count("embedding")::int AS count FROM "Resume"
    WHERE "userId" = ${user.id}::uuid
  `;

  return count;
}

describe("create", () => {
  it("saves the text, terms and embedding", async () => {
    const embed = fakeEmbed();

    const id = await serviceFor(alice, embed).create(
      newResume({ searchTerms: ["laravel developer"] }),
    );

    const [resume] = await resumesOf(alice);

    expect(resume).toMatchObject({
      id,
      label: "Laravel",
      searchTerms: ["laravel developer"],
    });
    expect(resume.content).toContain(RESUME_FIXTURE_LINES[0]);
    expect(embed).toHaveBeenCalledExactlyOnceWith(resume.content);
    expect(await embeddedCount(alice)).toBe(1);
  });

  it("makes the first resume the primary, and leaves it so after a second", async () => {
    await serviceFor(alice).create(newResume());
    await serviceFor(alice).create(newResume({ name: "AI" }));

    expect(await defaultLabels(alice)).toEqual(["Laravel"]);
  });

  it("makes a new primary the only one, without touching other users", async () => {
    await serviceFor(bob).create(newResume());
    await serviceFor(alice).create(newResume());
    await serviceFor(alice).create(newResume({ name: "AI", isPrimary: true }));

    expect(await defaultLabels(alice)).toEqual(["AI"]);
    expect(await defaultLabels(bob)).toEqual(["Laravel"]);
  });

  it("rejects a taken name before paying for an embedding", async () => {
    await serviceFor(alice).create(newResume());

    const embed = fakeEmbed();

    await expect(
      serviceFor(alice, embed).create(newResume({ isPrimary: true })),
    ).rejects.toMatchObject({ code: "NAME_TAKEN" });
    expect(embed).not.toHaveBeenCalled();
    expect(await resumesOf(alice)).toHaveLength(1);
  });

  it("reports a name taken while it was embedding", async () => {
    // The same name lands between the name check and the save.
    const embed = vi.fn(async () => {
      await serviceFor(alice).create(newResume());

      return axisVector(1);
    });

    await expect(
      serviceFor(alice, embed).create(newResume()),
    ).rejects.toMatchObject({ code: "NAME_TAKEN" });
    expect(await resumesOf(alice)).toHaveLength(1);
  });

  it("lets two users use the same name", async () => {
    await serviceFor(alice).create(newResume());
    await serviceFor(bob).create(newResume());

    expect(await resumesOf(bob)).toHaveLength(1);
  });

  it("saves nothing when the embedding fails", async () => {
    await serviceFor(alice).create(newResume());

    const embed = vi.fn(async () => {
      throw new Error("no balance");
    });

    await expect(
      serviceFor(alice, embed).create(
        newResume({ name: "AI", isPrimary: true }),
      ),
    ).rejects.toMatchObject({ code: "EMBEDDING_FAILED" });
    expect(await defaultLabels(alice)).toEqual(["Laravel"]);
    expect(await resumesOf(alice)).toHaveLength(1);
  });

  it("rolls everything back when the vector can't be written", async () => {
    await serviceFor(alice).create(newResume());

    // Too short for vector(1536), so Postgres rejects it after the insert.
    const embed = vi.fn(async () => [1, 2, 3]);

    await expect(
      serviceFor(alice, embed).create(
        newResume({ name: "AI", isPrimary: true }),
      ),
    ).rejects.toThrow();
    expect(await defaultLabels(alice)).toEqual(["Laravel"]);
    expect(await resumesOf(alice)).toHaveLength(1);
  });
});
