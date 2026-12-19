import { describe, expect, test, vi } from "vitest";

import { LarajobsPageCapError } from "@/features/ingestion/server/larajobs/errors";
import type { LarajobsSession } from "@/features/ingestion/server/larajobs/larajobs-client";
import {
  LarajobsSource,
  type LarajobsSourceSettings,
} from "@/features/ingestion/server/larajobs/larajobs.source";
import { messages } from "@/lib/messages";
import { config } from "@/server/config";
import {
  directJob,
  importedJob,
  type LarajobsJobFixture,
  searchPage,
} from "@tests/helpers/larajobs-fixtures";

const NOW = new Date("2026-12-10T12:00:00.000Z");
const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

const SETTINGS: LarajobsSourceSettings = {
  ...config.larajobs,
  includeImported: false,
};

type ToolCall = { name: string; args: Record<string, unknown> };

/**
 * A fake MCP session that returns the given pages in order.
 *
 * @param pages - What each search_jobs call returns.
 * @returns The session, with the calls it received.
 */
function fakeSession(pages: unknown[]) {
  const calls: ToolCall[] = [];
  const close = vi.fn(async () => {});

  const session: LarajobsSession = {
    async callTool(name, args) {
      calls.push({ name, args });

      return pages[calls.length - 1] ?? searchPage([]);
    },
    close,
  };

  return { session, calls, close };
}

/**
 * Builds the source over a fake session.
 *
 * @param pages - What each search_jobs call returns.
 * @param overrides - Settings to change.
 * @returns The source and the fake session's records.
 */
function sourceWith(
  pages: unknown[],
  overrides: Partial<LarajobsSourceSettings> = {},
) {
  const fake = fakeSession(pages);

  const source = new LarajobsSource(
    async () => fake.session,
    () => NOW,
    { ...SETTINGS, ...overrides },
  );

  return { source, ...fake };
}

/**
 * Formats a time the way search_jobs takes `since`: microseconds, UTC.
 *
 * @param date - The time.
 * @returns The `since` string.
 */
function sinceString(date: Date): string {
  return date.toISOString().replace(/\.(\d{3})Z$/, ".$1000Z");
}

async function fetchJobs(
  jobs: LarajobsJobFixture[],
  overrides: Partial<LarajobsSourceSettings> = {},
) {
  const { source } = sourceWith([searchPage(jobs)], overrides);

  return source.fetch({ since: null });
}

describe("LarajobsSource mapping", () => {
  test("maps a direct job to a listing", async () => {
    const [listing] = await fetchJobs([directJob()]);

    expect(listing).toEqual({
      title: "Senior Laravel Developer",
      company: "Example Co",
      locationRaw: "Remote / United States",
      workMode: "remote",
      employmentType: "w2_full_time",
      salaryRaw: "$150,000 - $170,000 / year",
      postedAt: new Date("2026-12-08T00:00:00.000Z"),
      url: "https://jobs.example.test/v3-1/apply",
      description: null,
      latitude: null,
      longitude: null,
      externalId: "v3-1-example-co-senior-laravel-developer",
      publisher: messages.larajobs.publisher,
    });
  });

  test("falls back to the detail URL when there is no apply URL", async () => {
    const [listing] = await fetchJobs([
      directJob({
        application_url: null,
        details_url: "https://jobs.example.test/v3-1",
      }),
    ]);

    expect(listing.url).toBe("https://jobs.example.test/v3-1");
  });

  test("reads remote eligibility as remote when the workplace is unknown", async () => {
    const [listing] = await fetchJobs([directJob({ workplace: [] })]);

    expect(listing.workMode).toBe("remote");
  });

  test("maps hybrid and on-site workplaces", async () => {
    const [hybrid, onsite] = await fetchJobs([
      directJob({ id: "v3-2", workplace: ["hybrid"], locations: [] }),
      directJob({ id: "v3-3", workplace: ["on_site"], locations: [] }),
    ]);

    expect(hybrid.workMode).toBe("hybrid");
    expect(onsite.workMode).toBe("onsite");
  });

  test("reads contract before full-time", async () => {
    const [listing] = await fetchJobs([
      directJob({ employment: ["contract", "full_time"] }),
    ]);

    expect(listing.employmentType).toBe("contract");
  });

  test("writes an hourly USD rate the salary parser can read", async () => {
    const [listing] = await fetchJobs([
      directJob({
        salary: {
          min: "60.00",
          max: "75.00",
          currency: "USD",
          period: "hour",
          annual_max_usd: "156000.00",
        },
      }),
    ]);

    expect(listing.salaryRaw).toBe("$60 - $75 / hour");
  });

  test("leaves a non-USD or monthly salary unknown", async () => {
    const [euro, monthly] = await fetchJobs([
      directJob({
        id: "v3-2",
        salary: {
          min: "80000.00",
          max: "100000.00",
          currency: "EUR",
          period: "year",
          annual_max_usd: "108000.00",
        },
      }),
      directJob({
        id: "v3-3",
        salary: {
          min: "9000.00",
          max: "11000.00",
          currency: "USD",
          period: "month",
          annual_max_usd: "132000.00",
        },
      }),
    ]);

    expect(euro.salaryRaw).toBeNull();
    expect(monthly.salaryRaw).toBeNull();
  });

  test("leaves a missing posted date unknown", async () => {
    const [listing] = await fetchJobs([directJob({ posted_on: null })]);

    expect(listing.postedAt).toBeNull();
  });

  test("skips a malformed job and keeps the rest", async () => {
    const listings = await fetchJobs([
      directJob({ id: "v3-bad", title: undefined }),
      directJob(),
    ]);

    expect(listings.map((l) => l.externalId)).toEqual([
      "v3-1-example-co-senior-laravel-developer",
    ]);
  });
});

describe("LarajobsSource imported jobs", () => {
  test("drops imported jobs when the flag is off", async () => {
    const { source, calls } = sourceWith([
      searchPage([directJob(), importedJob()]),
    ]);

    const listings = await source.fetch({ since: null });

    expect(listings.map((l) => l.publisher)).toEqual([
      messages.larajobs.publisher,
    ]);
    expect(calls.map((c) => c.name)).toEqual(["search_jobs"]);
  });

  test("keeps US remote Laravel imports when the flag is on, with the board as publisher", async () => {
    const listings = await fetchJobs([directJob(), importedJob()], {
      includeImported: true,
    });

    expect(listings.map((l) => l.publisher)).toEqual([
      messages.larajobs.publisher,
      "board.example.test",
    ]);
  });

  test("drops imports that aren't US, remote and Laravel, even with the flag on", async () => {
    const notUs = importedJob({
      id: "not-us",
      locations: [
        { label: "Sofia, Bulgaria", country: "BG", kind: "workplace" },
      ],
    });

    const worldwideOnly = importedJob({
      id: "worldwide",
      locations: [{ label: "Anywhere", country: null, kind: "workplace" }],
      remote_worldwide: true,
    });

    const onSite = importedJob({
      id: "on-site",
      workplace: ["on_site"],
      locations: [{ label: "Austin, TX", country: "US", kind: "workplace" }],
    });

    const notLaravel = importedJob({
      id: "not-laravel",
      skills: ["wordpress"],
    });

    const listings = await fetchJobs(
      [notUs, worldwideOnly, onSite, notLaravel],
      { includeImported: true },
    );

    expect(listings).toEqual([]);
  });

  test("keeps every direct job, whatever its location", async () => {
    const listings = await fetchJobs([
      directJob({
        locations: [{ label: "London, UK", country: "GB", kind: "workplace" }],
        workplace: ["hybrid"],
        skills: [],
      }),
    ]);

    expect(listings).toHaveLength(1);
  });
});

describe("LarajobsSource paging", () => {
  test("looks back the first-run window on the first run", async () => {
    const { source, calls } = sourceWith([searchPage([])]);

    await source.fetch({ since: null });

    expect(calls[0]).toEqual({
      name: "search_jobs",
      args: {
        since: sinceString(
          new Date(NOW.getTime() - SETTINGS.firstRunDays * DAY_MS),
        ),
        limit: SETTINGS.pageLimit,
        group_repeats: false,
      },
    });
  });

  test("rewinds the last run's start by the overlap", async () => {
    const { source, calls } = sourceWith([searchPage([])]);
    const lastRun = new Date("2026-12-09T08:00:00.000Z");

    await source.fetch({ since: lastRun });

    expect(calls[0].args.since).toBe(
      sinceString(
        new Date(lastRun.getTime() - SETTINGS.sinceOverlapMinutes * MINUTE_MS),
      ),
    );
  });

  test("never asks further back than search_jobs allows", async () => {
    const { source, calls } = sourceWith([searchPage([])]);

    await source.fetch({ since: new Date("2026-01-01T00:00:00.000Z") });

    expect(calls[0].args.since).toBe(
      sinceString(new Date(NOW.getTime() - SETTINGS.maxSinceDays * DAY_MS)),
    );
  });

  test("follows the cursor, passing only the cursor, until the last page", async () => {
    const { source, calls } = sourceWith([
      searchPage([directJob({ id: "v3-1" })], "cursor-1"),
      searchPage([directJob({ id: "v3-2" })], "cursor-2"),
      searchPage([directJob({ id: "v3-3" })]),
    ]);

    const listings = await source.fetch({ since: null });

    expect(calls.slice(1).map((c) => c.args)).toEqual([
      { cursor: "cursor-1" },
      { cursor: "cursor-2" },
    ]);
    expect(listings.map((l) => l.externalId)).toEqual(["v3-1", "v3-2", "v3-3"]);
  });

  test("counts a job on two pages once", async () => {
    const { source } = sourceWith([
      searchPage([directJob({ id: "v3-1" })], "cursor-1"),
      searchPage([directJob({ id: "v3-1" }), directJob({ id: "v3-2" })]),
    ]);

    const listings = await source.fetch({ since: null });

    expect(listings.map((l) => l.externalId)).toEqual(["v3-1", "v3-2"]);
  });

  test("fails rather than skip jobs when the call cap runs out", async () => {
    const { source, calls } = sourceWith(
      [
        searchPage([directJob({ id: "v3-1" })], "cursor-1"),
        searchPage([directJob({ id: "v3-2" })], "cursor-2"),
      ],
      { maxCalls: 2 },
    );

    await expect(source.fetch({ since: null })).rejects.toBeInstanceOf(
      LarajobsPageCapError,
    );
    expect(calls).toHaveLength(2);
  });

  test("fails on a page that isn't a search_jobs result", async () => {
    const { source } = sourceWith([{ unexpected: true }]);

    await expect(source.fetch({ since: null })).rejects.toThrow();
  });

  test("closes the session, even when a call fails", async () => {
    const close = vi.fn(async () => {});

    const source = new LarajobsSource(
      async () => ({
        callTool: async () => {
          throw new Error("Larajobs is down");
        },
        close,
      }),
      () => NOW,
      SETTINGS,
    );

    await expect(source.fetch({ since: null })).rejects.toThrow(
      "Larajobs is down",
    );
    expect(close).toHaveBeenCalled();
  });
});
