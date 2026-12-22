import { describe, expect, test, vi } from "vitest";

import { JSearchKeyMissingError } from "@/features/ingestion/server/jsearch/errors";
import {
  JSearchSource,
  type JSearchSearchInputs,
  type JSearchSourceSettings,
} from "@/features/ingestion/server/jsearch/jsearch.source";
import { PartialFetchError } from "@/features/ingestion/server/errors";
import { messages } from "@/lib/messages";
import { config } from "@/server/config";
import {
  jsearchJob,
  type JSearchJobFixture,
  jsearchResponse,
} from "@tests/helpers/jsearch-fixtures";

const NOW = new Date("2026-12-10T12:00:00.000Z");
const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;

const TEST_KEY = "test-key";
const API_URL = "https://api.example.test/jsearch";

const SETTINGS: JSearchSourceSettings = {
  ...config.jsearch,
  apiUrl: API_URL,
  apiKey: TEST_KEY,
  defaultQueries: ["full stack developer"],
  pagesPerQuery: 1,
};

const NO_INPUTS: JSearchSearchInputs = { terms: [], areas: [] };

const POMONA = { label: "Pomona, CA", radiusMiles: 50 };
const AREA_A = { label: "A", radiusMiles: 50 };
const AREA_B = { label: "B", radiusMiles: 50 };
const AREA_C = { label: "C", radiusMiles: 50 };

/**
 * A fake fetch that answers every request with the given jobs, or a status.
 *
 * @param jobs - The jobs each response carries.
 * @param status - The HTTP status of every response.
 * @returns The fetch, with the requests it received.
 */
function fakeFetch(jobs: JSearchJobFixture[] = [], status = 200) {
  return vi.fn<typeof fetch>(
    async () => new Response(JSON.stringify(jsearchResponse(jobs)), { status }),
  );
}

/**
 * Builds the source over a fake fetch.
 *
 * @param fetchFn - The fake fetch.
 * @param inputs - The resume terms and search areas.
 * @param overrides - Settings to change.
 * @returns The source.
 */
function sourceWith(
  fetchFn: ReturnType<typeof fakeFetch>,
  inputs: JSearchSearchInputs = NO_INPUTS,
  overrides: Partial<JSearchSourceSettings> = {},
) {
  return new JSearchSource(
    fetchFn,
    async () => inputs,
    () => NOW,
    { ...SETTINGS, ...overrides },
  );
}

/**
 * A fake fetch whose first requests each return one new job, then answers
 * every later request with the given status.
 *
 * @param okCount - How many requests succeed.
 * @param status - The status after that.
 * @returns The fetch, with the requests it received.
 */
function failingAfter(okCount: number, status: number) {
  let calls = 0;

  return vi.fn<typeof fetch>(async () => {
    calls += 1;

    if (calls > okCount) return new Response("{}", { status });

    const job = jsearchJob({ job_id: `job-${calls}` });

    return new Response(JSON.stringify(jsearchResponse([job])), {
      status: 200,
    });
  });
}

/** The URLs a fake fetch was called with, parsed. */
function requestedUrls(fetchFn: ReturnType<typeof fakeFetch>): URL[] {
  return fetchFn.mock.calls.map(([url]) => new URL(String(url)));
}

describe("JSearchSource mapping", () => {
  test("maps a job to a listing, publisher and coordinates included", async () => {
    const [listing] = await sourceWith(fakeFetch([jsearchJob()])).fetch({
      since: null,
    });

    expect(listing).toEqual({
      title: "Full Stack Developer",
      company: "Example Co",
      locationRaw: "Los Angeles, CA",
      workMode: "unknown",
      employmentType: "w2_full_time",
      salaryRaw: "$120,000 - $150,000 / year",
      postedAt: new Date("2026-12-08T10:00:00.000Z"),
      url: "https://jobs.example.test/fsd-1/apply",
      description: "Build and run web services.",
      latitude: 34.05,
      longitude: -118.24,
      externalId: "eXaMpLeJoBiD1==",
      publisher: "Example Board",
    });
  });

  test("a remote contract job paid by the hour", async () => {
    const [listing] = await sourceWith(
      fakeFetch([
        jsearchJob({
          job_is_remote: true,
          job_employment_type: "Contractor",
          job_employment_types: ["CONTRACTOR"],
          job_min_salary: 60,
          job_max_salary: 75.5,
          job_salary_period: "HOUR",
        }),
      ]),
    ).fetch({ since: null });

    expect(listing).toMatchObject({
      workMode: "remote",
      employmentType: "contract",
      salaryRaw: "$60 - $75.5 / hour",
    });
  });

  test("contract wins when a job lists contract and full-time", async () => {
    const [listing] = await sourceWith(
      fakeFetch([
        jsearchJob({
          job_employment_type: "Full-time and Contractor",
          job_employment_types: ["FULLTIME", "CONTRACTOR"],
        }),
      ]),
    ).fetch({ since: null });

    expect(listing.employmentType).toBe("contract");
  });

  test("falls back to the display text when there are no codes", async () => {
    const [listing] = await sourceWith(
      fakeFetch([
        jsearchJob({
          job_employment_type: "Part-time",
          job_employment_types: null,
        }),
      ]),
    ).fetch({ since: null });

    expect(listing.employmentType).toBe("part_time");
  });

  test("a salary in another currency is left out", async () => {
    const [listing] = await sourceWith(
      fakeFetch([jsearchJob({ job_salary_currency: "EUR" })]),
    ).fetch({ since: null });

    expect(listing.salaryRaw).toBeNull();
  });

  test("builds the location from city and state when there's no location text", async () => {
    const [listing] = await sourceWith(
      fakeFetch([jsearchJob({ job_location: null })]),
    ).fetch({ since: null });

    expect(listing.locationRaw).toBe("Los Angeles, CA");
  });

  test("leaves out salaries it can't annualize, and unknown fields stay unknown", async () => {
    const [listing] = await sourceWith(
      fakeFetch([
        jsearchJob({
          job_salary_period: "MONTH",
          job_employment_type: "Internship",
          job_employment_types: ["INTERN"],
          job_latitude: null,
          job_longitude: null,
          job_posted_at_datetime_utc: null,
          job_apply_link: null,
        }),
      ]),
    ).fetch({ since: null });

    expect(listing).toMatchObject({
      salaryRaw: null,
      employmentType: "unknown",
      latitude: null,
      longitude: null,
      postedAt: null,
      url: null,
    });
  });

  test("skips a job without an ID and keeps the rest", async () => {
    const listings = await sourceWith(
      fakeFetch([jsearchJob({ job_id: null }), jsearchJob()]),
    ).fetch({ since: null });

    expect(listings.map((l) => l.externalId)).toEqual(["eXaMpLeJoBiD1=="]);
  });

  test("a job two searches return comes back once", async () => {
    const fetchFn = fakeFetch([jsearchJob()]);

    const listings = await sourceWith(fetchFn, {
      terms: [],
      areas: [POMONA],
    }).fetch({ since: null });

    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(listings).toHaveLength(1);
  });
});

describe("JSearchSource requests", () => {
  test("a missing key throws before any request", async () => {
    const fetchFn = fakeFetch();

    const run = sourceWith(fetchFn, NO_INPUTS, { apiKey: null }).fetch({
      since: null,
    });

    await expect(run).rejects.toThrow(JSearchKeyMissingError);
    await expect(run).rejects.toThrow(messages.jsearch.missingKey);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  test("sends one request per search, asking for every page at once", async () => {
    const fetchFn = fakeFetch();

    await sourceWith(
      fetchFn,
      {
        terms: ["laravel developer", "react developer"],
        areas: [AREA_A, AREA_B],
      },
      { pagesPerQuery: 3 },
    ).fetch({ since: null });

    expect(fetchFn).toHaveBeenCalledTimes(2 * (2 + 1));

    for (const url of requestedUrls(fetchFn))
      expect(url.searchParams.get("num_pages")).toBe("3");
  });

  test("searches each term in each area, plus remote, with the key header", async () => {
    const fetchFn = fakeFetch();

    await sourceWith(fetchFn, {
      terms: ["laravel developer"],
      areas: [POMONA],
    }).fetch({ since: null });

    const [local, remote] = requestedUrls(fetchFn);

    expect(local.origin + local.pathname).toBe(`${API_URL}/search-v2`);
    expect(local.searchParams.get("query")).toBe(
      "laravel developer jobs in Pomona, CA",
    );
    expect(local.searchParams.get("work_from_home")).toBeNull();
    expect(local.searchParams.get("page")).toBeNull();
    expect(local.searchParams.get("num_pages")).toBe("1");
    expect(local.searchParams.get("country")).toBe(SETTINGS.country);

    expect(remote.searchParams.get("query")).toBe("laravel developer");
    expect(remote.searchParams.get("work_from_home")).toBe("true");

    const init = fetchFn.mock.calls[0][1];

    expect(new Headers(init?.headers).get("x-api-key")).toBe(TEST_KEY);
  });

  test("a local search sends its area's radius in km; a remote one sends none", async () => {
    const fetchFn = fakeFetch();

    await sourceWith(fetchFn, {
      terms: ["laravel developer"],
      areas: [POMONA, { label: "Ontario, CA", radiusMiles: 10 }],
    }).fetch({ since: null });

    expect(
      requestedUrls(fetchFn).map((u) => u.searchParams.get("radius")),
    ).toEqual(["80", "16", null]);
  });

  test("falls back to the default terms when no resume has any", async () => {
    const fetchFn = fakeFetch();

    await sourceWith(fetchFn).fetch({ since: null });

    expect(
      requestedUrls(fetchFn).map((u) => u.searchParams.get("query")),
    ).toEqual(SETTINGS.defaultQueries);
  });

  test("uses the resume terms once each, ignoring case", async () => {
    const fetchFn = fakeFetch();

    await sourceWith(fetchFn, {
      terms: ["Laravel Developer", "laravel developer ", "react developer"],
      areas: [],
    }).fetch({ since: null });

    expect(
      requestedUrls(fetchFn).map((u) => u.searchParams.get("query")),
    ).toEqual(["Laravel Developer", "react developer"]);
  });

  test.each([
    ["the first run", null, SETTINGS.firstRunDatePosted],
    ["a run 12 hours ago", 12 * HOUR_MS, "today"],
    ["a run 2 days ago", 2 * DAY_MS, "3days"],
    ["a run 5 days ago", 5 * DAY_MS, "week"],
    ["a run 20 days ago", 20 * DAY_MS, "month"],
    ["a run 40 days ago", 40 * DAY_MS, "all"],
  ])(
    "date_posted after %s, with no index lag",
    async (_label, ago, expected) => {
      const fetchFn = fakeFetch();
      const since = ago === null ? null : new Date(NOW.getTime() - ago);

      await sourceWith(fetchFn, NO_INPUTS, { indexLagHours: 0 }).fetch({
        since,
      });

      expect(requestedUrls(fetchFn)[0].searchParams.get("date_posted")).toBe(
        expected,
      );
    },
  );

  test("the index lag widens the window: a run 2 hours ago with 2 days of lag asks for 3days", async () => {
    const fetchFn = fakeFetch();
    const since = new Date(NOW.getTime() - 2 * HOUR_MS);

    await sourceWith(fetchFn, NO_INPUTS, { indexLagHours: 48 }).fetch({
      since,
    });

    expect(requestedUrls(fetchFn)[0].searchParams.get("date_posted")).toBe(
      "3days",
    );
  });

  test("429 throws the used-up message", async () => {
    const run = sourceWith(fakeFetch([], 429)).fetch({ since: null });

    await expect(run).rejects.toThrow(messages.jsearch.quotaReached);
  });

  test("a 429 after some searches keeps those jobs and stops requesting", async () => {
    const fetchFn = failingAfter(2, 429);

    const run = sourceWith(fetchFn, {
      terms: ["laravel developer"],
      areas: [AREA_A, AREA_B, AREA_C],
    }).fetch({ since: null });

    await expect(run).rejects.toThrow(PartialFetchError);
    await expect(run).rejects.toThrow(messages.jsearch.quotaReached);

    const error = await run.catch((e: unknown) => e);

    expect(
      (error as PartialFetchError).listings.map((l) => l.externalId),
    ).toEqual(["job-1", "job-2"]);
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });

  test("a 429 on the first request throws the plain error", async () => {
    const run = sourceWith(failingAfter(0, 429)).fetch({ since: null });

    await expect(run).rejects.toThrow(messages.jsearch.quotaReached);
    await expect(run).rejects.not.toBeInstanceOf(PartialFetchError);
  });

  test("another error status throws the plain message, never the key", async () => {
    const run = sourceWith(fakeFetch([], 500)).fetch({ since: null });

    await expect(run).rejects.toThrow(messages.jsearch.requestFailed);
    await expect(run).rejects.not.toThrow(TEST_KEY);
  });

  test.each([
    ["a body that isn't a search response", JSON.stringify({ oops: true })],
    ["a body that isn't JSON", "<html>Bad gateway</html>"],
  ])(
    "%s logs the details and throws the plain message",
    async (_label, body) => {
      const log = vi.spyOn(console, "error").mockImplementation(() => {});

      const fetchFn = vi.fn<typeof fetch>(
        async () => new Response(body, { status: 200 }),
      );

      const run = sourceWith(fetchFn).fetch({ since: null });

      await expect(run).rejects.toThrow(messages.jsearch.requestFailed);
      expect(log).toHaveBeenCalledWith(
        messages.jsearch.unexpectedBodyLog,
        expect.anything(),
      );

      log.mockRestore();
    },
  );
});
