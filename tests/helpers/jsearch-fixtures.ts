// Halibut: JSearch /search-v2 responses shaped like OpenWeb Ninja returns them.
// Invented values only: no real posting, company or URL.

/** One job as /search-v2 returns it; loose so tests can break it on purpose. */
export type JSearchJobFixture = Record<string, unknown>;

/**
 * A full-time job in Los Angeles with a yearly USD salary and coordinates.
 *
 * @param overrides - Fields to replace.
 * @returns The job.
 */
export function jsearchJob(
  overrides: JSearchJobFixture = {},
): JSearchJobFixture {
  return {
    job_id: "eXaMpLeJoBiD1==",
    job_title: "Full Stack Developer",
    employer_name: "Example Co",
    employer_logo: null,
    job_publisher: "Example Board",
    // Display text; the codes are in job_employment_types.
    job_employment_type: "Full-time",
    job_employment_types: ["FULLTIME"],
    job_apply_link: "https://jobs.example.test/fsd-1/apply",
    job_description: "Build and run web services.",
    job_is_remote: false,
    job_posted_at_datetime_utc: "2026-12-08T10:00:00.000Z",
    job_location: "Los Angeles, CA",
    job_city: "Los Angeles",
    job_state: "CA",
    job_country: "US",
    job_latitude: 34.05,
    job_longitude: -118.24,
    job_min_salary: 120000,
    job_max_salary: 150000,
    // No job_salary_currency: /search doesn't send one.
    job_salary_period: "YEAR",
    ...overrides,
  };
}

/**
 * One /search-v2 response.
 *
 * @param jobs - The page's jobs.
 * @returns The response body.
 */
export function jsearchResponse(jobs: JSearchJobFixture[]) {
  return {
    status: "OK",
    request_id: "example-request",
    parameters: {},
    data: { jobs, cursor: "example-cursor" },
  };
}
