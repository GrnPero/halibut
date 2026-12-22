import "server-only";

import type { SearchArea } from "@generated/prisma/client";

import {
  JSearchJob,
  JSearchResponse,
  type NormalizedListing,
} from "@/features/ingestion/schemas";
import { PartialFetchError } from "@/features/ingestion/server/errors";
import { JSearchKeyMissingError } from "@/features/ingestion/server/jsearch/errors";
import { salaryText } from "@/features/ingestion/server/salary-text";
import type {
  Clock,
  FetchContext,
  JobSource,
} from "@/features/ingestion/server/types";
import type { EmploymentType, SalaryPeriod } from "@/lib/enums";
import { messages } from "@/lib/messages";

const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;

/** JSearch takes the radius in kilometers. */
const KM_PER_MILE = 1.609344;

const SEARCH_PATH = "/search-v2";
const KEY_HEADER = "x-api-key";
const TOO_MANY_REQUESTS = 429;
const USD = "USD";

/** date_posted values, the widest window first after "all"; each covers a run that old. */
const DATE_POSTED_WINDOWS: [number, string][] = [
  [DAY_MS, "today"],
  [3 * DAY_MS, "3days"],
  [7 * DAY_MS, "week"],
  [30 * DAY_MS, "month"],
];

const DATE_POSTED_ALL = "all";

/** JSearch employment codes; contract wins over full-time, as for Larajobs. */
const EMPLOYMENT_TYPES: [string, EmploymentType][] = [
  ["CONTRACTOR", "contract"],
  ["FULLTIME", "w2_full_time"],
  ["PARTTIME", "part_time"],
];

/** JSearch salary periods Halibut can annualize. */
const SALARY_PERIODS: Record<string, SalaryPeriod> = {
  YEAR: "year",
  HOUR: "hour",
};

/** The tunable values the JSearch source reads; `config.jsearch` in the app. */
export type JSearchSourceSettings = {
  apiUrl: string;
  apiKey: string | null;
  defaultQueries: readonly string[];
  pagesPerQuery: number;
  firstRunDatePosted: string;
  indexLagHours: number;
  country: string;
};

/** What one run searches: the resumes' terms and the search areas. */
export type JSearchSearchInputs = {
  terms: string[];
  areas: Pick<SearchArea, "label" | "radiusMiles">[];
};

/** One search to send; a remote one has no radius. */
type Search = { query: string; radiusMiles: number | null; remote: boolean };

/**
 * JSearch, through OpenWeb Ninja. Searches each term in each search area and
 * once remote, a fixed number of pages each, so a run spends a known number
 * of credits. Runs only from Search more.
 */
export class JSearchSource implements JobSource {
  readonly kind = "jsearch" as const;

  /**
   * @param fetchFn - Sends the HTTP requests.
   * @param loadSearch - Reads the resume terms and search areas.
   * @param clock - Returns the current time.
   * @param settings - The key, URL, default terms and pages.
   */
  constructor(
    private readonly fetchFn: typeof fetch,
    private readonly loadSearch: () => Promise<JSearchSearchInputs>,
    private readonly clock: Clock,
    private readonly settings: JSearchSourceSettings,
  ) {}

  /**
   * Fetches the jobs posted since the last run, across every search.
   *
   * @param ctx - When the last successful run started.
   * @returns The jobs as listings, each once.
   * @throws {JSearchKeyMissingError} If no API key is set.
   * @throws {PartialFetchError} If a request fails after others found jobs.
   * @throws If a request fails before any job was found: an error status or
   *   an unexpected body.
   */
  async fetch({ since }: FetchContext): Promise<NormalizedListing[]> {
    const { apiKey } = this.settings;

    if (!apiKey) throw new JSearchKeyMissingError();

    const datePosted = this.datePostedFor(since);
    const jobs = new Map<string, JSearchJob>();

    try {
      for (const search of await this.searches()) {
        const found = await this.request(apiKey, search, datePosted);

        for (const job of found)
          if (!jobs.has(job.job_id)) jobs.set(job.job_id, job);
      }
    } catch (error) {
      // Stop at the first failure (a 429 or outage fails the rest too), but
      // keep the jobs the spent requests already found.
      if (jobs.size === 0) throw error;

      throw new PartialFetchError([...jobs.values()].map(toListing), error);
    }

    return [...jobs.values()].map(toListing);
  }

  // Each term in each area, then the term alone, remote only.
  private async searches(): Promise<Search[]> {
    const { terms, areas } = await this.loadSearch();
    const unique = uniqueTerms(terms);
    const queries = unique.length > 0 ? unique : this.settings.defaultQueries;

    return queries.flatMap((term) => [
      ...areas.map(({ label, radiusMiles }) => ({
        query: `${term} jobs in ${label}`,
        radiusMiles,
        remote: false,
      })),
      { query: term, radiusMiles: null, remote: true },
    ]);
  }

  // The narrowest window covering the time since the last run, plus slack for
  // jobs Google for Jobs indexes after their posting date.
  private datePostedFor(since: Date | null): string {
    if (!since) return this.settings.firstRunDatePosted;

    const age =
      this.clock().getTime() -
      since.getTime() +
      this.settings.indexLagHours * HOUR_MS;

    return (
      DATE_POSTED_WINDOWS.find(([span]) => age <= span)?.[1] ?? DATE_POSTED_ALL
    );
  }

  private async request(
    apiKey: string,
    search: Search,
    datePosted: string,
  ): Promise<JSearchJob[]> {
    const url = new URL(`${this.settings.apiUrl}${SEARCH_PATH}`);

    url.searchParams.set("query", search.query);
    url.searchParams.set("num_pages", String(this.settings.pagesPerQuery));
    url.searchParams.set("country", this.settings.country);
    url.searchParams.set("date_posted", datePosted);

    if (search.radiusMiles !== null)
      url.searchParams.set(
        "radius",
        String(Math.round(search.radiusMiles * KM_PER_MILE)),
      );

    if (search.remote) url.searchParams.set("work_from_home", "true");

    const response = await this.fetchFn(url, {
      headers: { [KEY_HEADER]: apiKey },
    });

    if (!response.ok) {
      console.error(messages.jsearch.requestFailedLog(response.status));

      throw new Error(
        response.status === TOO_MANY_REQUESTS
          ? messages.jsearch.quotaReached
          : messages.jsearch.requestFailed,
      );
    }

    // A bad body's Zod or JSON error would reach the UI, so log it instead.
    const body = JSearchResponse.safeParse(
      await response.json().catch(() => null),
    );

    if (!body.success) {
      console.error(messages.jsearch.unexpectedBodyLog, body.error);

      throw new Error(messages.jsearch.requestFailed);
    }

    return body.data.data.jobs.flatMap((raw) => {
      const parsed = JSearchJob.safeParse(raw);

      return parsed.success ? [parsed.data] : [];
    });
  }
}

/**
 * Drops repeated terms, ignoring case and spacing; the first spelling wins.
 *
 * @param terms - The resumes' search terms.
 * @returns Each term once.
 */
function uniqueTerms(terms: readonly string[]): string[] {
  const seen = new Map<string, string>();

  for (const term of terms) {
    const trimmed = term.trim();
    const key = trimmed.toLowerCase();

    if (trimmed && !seen.has(key)) seen.set(key, trimmed);
  }

  return [...seen.values()];
}

/**
 * Maps a JSearch job to the common listing shape.
 *
 * @param job - The parsed job.
 * @returns The listing.
 */
function toListing(job: JSearchJob): NormalizedListing {
  return {
    title: job.job_title,
    company: job.employer_name,
    locationRaw: locationOf(job),
    workMode: job.job_is_remote ? "remote" : "unknown",
    employmentType: employmentTypeOf(job),
    salaryRaw: jsearchSalaryText(job),
    postedAt: dateOrNull(job.job_posted_at_datetime_utc),
    // A broken link drops only the link, not the job.
    url:
      job.job_apply_link && URL.canParse(job.job_apply_link)
        ? job.job_apply_link
        : null,
    description: job.job_description ?? null,
    latitude: job.job_latitude ?? null,
    longitude: job.job_longitude ?? null,
    externalId: job.job_id,
    publisher: job.job_publisher ?? null,
  };
}

// The codes, or the display text as a code ("Full-time" → FULLTIME).
function employmentTypeOf(job: JSearchJob): EmploymentType {
  const codes = job.job_employment_types?.length
    ? job.job_employment_types.map((code) => code.toUpperCase())
    : [(job.job_employment_type ?? "").replace(/[^a-z]/gi, "").toUpperCase()];

  return (
    EMPLOYMENT_TYPES.find(([code]) => codes.includes(code))?.[1] ?? "unknown"
  );
}

function locationOf(job: JSearchJob): string | null {
  if (job.job_location?.trim()) return job.job_location.trim();

  const parts = [job.job_city, job.job_state].filter((part) => part?.trim());

  return parts.length > 0 ? parts.join(", ") : null;
}

// Per year or per hour, in USD; /search-v2 sends no currency, so none means USD.
function jsearchSalaryText(job: JSearchJob): string | null {
  const period = SALARY_PERIODS[job.job_salary_period?.toUpperCase() ?? ""];
  const currency = job.job_salary_currency;

  if (!period || (currency && currency !== USD)) return null;

  return salaryText(
    job.job_min_salary ?? null,
    job.job_max_salary ?? null,
    period,
  );
}

function dateOrNull(value: string | null | undefined): Date | null {
  if (!value) return null;

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? null : date;
}
