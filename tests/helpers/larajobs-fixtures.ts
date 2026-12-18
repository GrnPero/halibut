// Halibut: search_jobs results shaped like Larajobs' MCP server returns them.
// Invented values only: no real Larajobs job, company or URL, since copying
// their data into a public repo is against their terms.

/** One job as search_jobs returns it; loose so tests can break it on purpose. */
export type LarajobsJobFixture = Record<string, unknown>;

/**
 * A job posted on Larajobs itself: remote, US, Laravel, salary in USD a year.
 *
 * @param overrides - Fields to replace.
 * @returns The job.
 */
export function directJob(
  overrides: LarajobsJobFixture = {},
): LarajobsJobFixture {
  return {
    id: "v3-1-example-co-senior-laravel-developer",
    title: "Senior Laravel Developer",
    company: "Example Co",
    origin: "direct",
    source: null,
    posted_on: "2026-12-08",
    first_public_at: "2026-12-08T10:00:00.000000Z",
    expires_at: "2027-01-07T10:00:00.000000Z",
    application_url: "https://jobs.example.test/v3-1/apply",
    details_url: null,
    workplace: ["remote"],
    employment: ["full_time"],
    skills: ["laravel-php", "php"],
    intents: ["backend"],
    seniority: "senior",
    locations: [
      { label: "Remote / United States", country: null, kind: "workplace" },
      { label: "United States", country: "US", kind: "remote_eligibility" },
    ],
    remote_worldwide: false,
    salary: {
      min: "150000.00",
      max: "170000.00",
      currency: "USD",
      period: "year",
      annual_max_usd: "170000.00",
    },
    ...overrides,
  };
}

/**
 * A job Larajobs imported from another board: remote, US, Laravel.
 *
 * @param overrides - Fields to replace.
 * @returns The job.
 */
export function importedJob(
  overrides: LarajobsJobFixture = {},
): LarajobsJobFixture {
  return directJob({
    id: "widget-labs-backend-engineer-01example",
    title: "Backend Engineer",
    company: "Widget Labs",
    origin: "imported",
    source: "board.example.test",
    application_url: "https://jobs.example.test/widget-labs-1/apply",
    details_url: "https://jobs.example.test/widget-labs-1",
    ...overrides,
  });
}

/**
 * One search_jobs page.
 *
 * @param jobs - The page's jobs.
 * @param nextCursor - The cursor for the next page, or null on the last.
 * @returns The page.
 */
export function searchPage(
  jobs: LarajobsJobFixture[],
  nextCursor: string | null = null,
) {
  return {
    jobs,
    next_cursor: nextCursor,
    poll_until: "2026-12-10T12:00:00.000000Z",
    terms_url: "https://terms.example.test",
    terms_version: "2026-11-05",
  };
}
