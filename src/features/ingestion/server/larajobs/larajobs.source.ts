import "server-only";

import {
  LarajobsJob,
  LarajobsSearchPage,
  type NormalizedListing,
} from "@/features/ingestion/schemas";
import { LarajobsPageCapError } from "@/features/ingestion/server/larajobs/errors";
import type { LarajobsSession } from "@/features/ingestion/server/larajobs/larajobs-client";
import type {
  Clock,
  FetchContext,
  JobSource,
} from "@/features/ingestion/server/types";
import type { EmploymentType, WorkMode } from "@/lib/enums";
import { messages } from "@/lib/messages";

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

const SEARCH_TOOL = "search_jobs";

// Larajobs' location kinds and the salary values Halibut can use.
const REMOTE_ELIGIBILITY = "remote_eligibility";
const WORKPLACE = "workplace";
const USD = "USD";
const SALARY_UNITS: Record<string, string> = { year: "year", hour: "hour" };

/** Larajobs workplace values, most specific to Halibut first. */
const WORK_MODES: [string, WorkMode][] = [
  ["remote", "remote"],
  ["hybrid", "hybrid"],
  ["on_site", "onsite"],
];

/** Larajobs employment values; contract wins over full-time ("Contract · Full-time"). */
const EMPLOYMENT_TYPES: [string, EmploymentType][] = [
  ["contract", "contract"],
  ["freelance", "contract"],
  ["temporary", "contract"],
  ["full_time", "w2_full_time"],
  ["part_time", "part_time"],
];

/** The tunable values the Larajobs source reads; `config.larajobs` in the app. */
export type LarajobsSourceSettings = {
  pageLimit: number;
  maxCalls: number;
  firstRunDays: number;
  sinceOverlapMinutes: number;
  maxSinceDays: number;
  includeImported: boolean;
  imported: { country: string; skill: string };
};

/** Opens a session with Larajobs' MCP server as the user. */
export type LarajobsConnect = () => Promise<LarajobsSession>;

/**
 * Larajobs, through its MCP server. Pages search_jobs from the last run (or
 * the first-run window), keeps jobs posted on Larajobs itself, and, behind
 * `LARAJOBS_INCLUDE_IMPORTED`, imports that are US, remote and Laravel.
 * search_jobs returns no descriptions, so listings have none.
 */
export class LarajobsSource implements JobSource {
  readonly kind = "larajobs" as const;

  /**
   * @param connect - Opens the MCP session; throws if the user hasn't linked Larajobs.
   * @param clock - Returns the current time.
   * @param settings - Paging, look-back and import filter settings.
   */
  constructor(
    private readonly connect: LarajobsConnect,
    private readonly clock: Clock,
    private readonly settings: LarajobsSourceSettings,
  ) {}

  /**
   * Fetches the jobs published since the last run.
   *
   * @param ctx - When the last successful run started.
   * @returns The kept jobs as listings.
   * @throws {LarajobsNotLinkedError} If the user hasn't linked Larajobs.
   * @throws {LarajobsPageCapError} If there were more pages than the call cap.
   * @throws If Larajobs fails or returns something that isn't a search page.
   */
  async fetch({ since }: FetchContext): Promise<NormalizedListing[]> {
    const session = await this.connect();

    try {
      const jobs = await this.readPages(session, this.sinceFor(since));

      return jobs.filter((job) => this.keeps(job)).map(toListing);
    } finally {
      await session.close();
    }
  }

  // The last run's start rewound by the overlap, or the first-run window, within search_jobs' limit.
  private sinceFor(since: Date | null): string {
    const now = this.clock().getTime();
    const earliest = now - this.settings.maxSinceDays * DAY_MS;

    const from = since
      ? since.getTime() - this.settings.sinceOverlapMinutes * MINUTE_MS
      : now - this.settings.firstRunDays * DAY_MS;

    return sinceString(new Date(Math.max(from, earliest)));
  }

  // Every page, oldest first; a job seen twice (the overlap) is kept once.
  private async readPages(
    session: LarajobsSession,
    since: string,
  ): Promise<LarajobsJob[]> {
    const jobs = new Map<string, LarajobsJob>();

    let args: Record<string, unknown> = {
      since,
      limit: this.settings.pageLimit,
      group_repeats: false,
    };

    for (let call = 1; ; call++) {
      const page = LarajobsSearchPage.parse(
        await session.callTool(SEARCH_TOOL, args),
      );

      for (const raw of page.jobs) {
        const parsed = LarajobsJob.safeParse(raw);

        if (parsed.success && !jobs.has(parsed.data.id))
          jobs.set(parsed.data.id, parsed.data);
      }

      if (!page.next_cursor) return [...jobs.values()];

      // Stopping early would move `since` past jobs never read.
      if (call >= this.settings.maxCalls)
        throw new LarajobsPageCapError(this.settings.maxCalls);

      // Larajobs: pass the cursor and no other arguments.
      args = { cursor: page.next_cursor };
    }
  }

  private keeps(job: LarajobsJob): boolean {
    if (job.origin === "direct") return true;

    return this.settings.includeImported && this.isWantedImport(job);
  }

  // US remote Laravel; "worldwide" remote alone doesn't count as US.
  private isWantedImport(job: LarajobsJob): boolean {
    const { country, skill } = this.settings.imported;

    const eligibility = job.locations.filter(
      (l) => l.kind === REMOTE_ELIGIBILITY,
    );

    const usRemote =
      eligibility.length > 0
        ? eligibility.some((l) => l.country === country)
        : job.workplace.includes("remote") &&
          job.locations.some((l) => l.country === country);

    return job.skills.includes(skill) && usRemote;
  }
}

/**
 * Maps a Larajobs job to the common listing shape.
 *
 * @param job - The parsed job.
 * @returns The listing.
 */
function toListing(job: LarajobsJob): NormalizedListing {
  const workplace = job.locations.find((l) => l.kind === WORKPLACE);

  return {
    title: job.title,
    company: job.company,
    locationRaw: (workplace ?? job.locations[0])?.label ?? null,
    workMode: workModeOf(job),
    employmentType:
      EMPLOYMENT_TYPES.find(([value]) => job.employment.includes(value))?.[1] ??
      "unknown",
    salaryRaw: salaryText(job.salary),
    postedAt: job.posted_on ? new Date(`${job.posted_on}T00:00:00.000Z`) : null,
    url: job.application_url ?? job.details_url,
    description: null,
    externalId: job.id,
    publisher:
      job.origin === "direct" ? messages.larajobs.publisher : job.source,
  };
}

function workModeOf(job: LarajobsJob): WorkMode {
  const listed = WORK_MODES.find(([value]) => job.workplace.includes(value));

  if (listed) return listed[1];

  // An unknown workplace with remote applicants allowed is a remote job.
  if (
    job.remote_worldwide ||
    job.locations.some((l) => l.kind === REMOTE_ELIGIBILITY)
  )
    return "remote";

  return "unknown";
}

// Text parseSalary reads ("$150,000 - $170,000 / year"); other currencies and periods stay unknown.
function salaryText(salary: LarajobsJob["salary"]): string | null {
  const unit = salary?.period ? SALARY_UNITS[salary.period] : undefined;

  if (!salary || salary.currency !== USD || !unit) return null;

  const min = dollars(salary.min);
  const max = dollars(salary.max);

  if (min && max) return `${min} - ${max} / ${unit}`;

  if (min) return `From ${min} / ${unit}`;

  if (max) return `Up to ${max} / ${unit}`;

  return null;
}

function dollars(amount: string | null): string | null {
  const value = Number(amount);

  if (amount === null || !Number.isFinite(value) || value <= 0) return null;

  return `$${value.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
}

// search_jobs takes UTC with microseconds: YYYY-MM-DDTHH:mm:ss.ffffffZ.
function sinceString(date: Date): string {
  return date.toISOString().replace(/\.(\d{3})Z$/, ".$1000Z");
}
