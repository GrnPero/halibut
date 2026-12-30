import "server-only";

import { positiveIntFromEnv } from "@/lib/env";
import { RESUME_MAX_BYTES } from "@/lib/upload-limit";

// Halibut: tunable values, read from env vars with defaults (≈ Laravel's config/).

/**
 * Reads a true/false flag from an env var, or returns the default when unset.
 *
 * @param name - The env var to read.
 * @param fallback - The value when the env var is unset or empty.
 * @returns The flag.
 * @throws If the env var is set to anything but true or false.
 */
function booleanFromEnv(name: string, fallback: boolean): boolean {
  const raw = process.env[name]?.trim().toLowerCase();

  if (!raw) return fallback;

  if (raw === "true") return true;

  if (raw === "false") return false;

  throw new Error(`${name} must be true or false, got "${raw}"`);
}

/**
 * Reads a comma-separated list from an env var, or returns the default when unset.
 *
 * @param name - The env var to read.
 * @param fallback - The list when the env var is unset or has no items.
 * @returns The trimmed, non-empty items.
 */
function listFromEnv(name: string, fallback: string[]): string[] {
  const items = (process.env[name] ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

  return items.length > 0 ? items : fallback;
}

// NIST SP 800-63B-4's minimum when a password is the only factor.
const passwordMinLength = positiveIntFromEnv("PASSWORD_MIN_LENGTH", 15);
// Better Auth's default maximum.
const passwordMaxLength = positiveIntFromEnv("PASSWORD_MAX_LENGTH", 128);

// Otherwise no password could pass, and every error would blame the password.
if (passwordMinLength > passwordMaxLength)
  throw new Error(
    `PASSWORD_MIN_LENGTH (${passwordMinLength}) must not exceed PASSWORD_MAX_LENGTH (${passwordMaxLength})`,
  );

// Failed sign-ins (≈ Breeze's LoginRequest throttle). Per email and IP:
// Breeze's 5 tries a minute. Per email across every IP, since the client can
// fake its IP header: a looser backstop.
const loginThrottle = {
  maxAttemptsPerEmailAndIp: positiveIntFromEnv("LOGIN_MAX_ATTEMPTS", 5),
  windowSecondsPerEmailAndIp: positiveIntFromEnv("LOGIN_WINDOW_SECONDS", 60),
  maxAttemptsPerEmail: positiveIntFromEnv("LOGIN_MAX_ATTEMPTS_PER_EMAIL", 20),
  windowSecondsPerEmail: positiveIntFromEnv(
    "LOGIN_WINDOW_SECONDS_PER_EMAIL",
    900,
  ),
};

// Paid hours in a year (40 × 52), used to put hourly pay on an annual scale.
const salaryHoursPerYear = positiveIntFromEnv("SALARY_HOURS_PER_YEAR", 2080);

// A fetch still "running" after this long counts as crashed, so it can't block fetching forever.
const ingestionStaleRunMinutes = positiveIntFromEnv(
  "INGESTION_STALE_RUN_MINUTES",
  15,
);

// The address the app is served at. Better Auth reads the same variable.
const appOrigin = originFromEnv("BETTER_AUTH_URL", "http://localhost:3000");

// Larajobs' MCP server, and where its OAuth sends the user back.
const larajobs = {
  mcpUrl: urlFromEnv("LARAJOBS_MCP_URL", "https://larajobs.com/mcp"),
  // Only used if the server stops advertising its scopes.
  scope: process.env.LARAJOBS_SCOPE?.trim() || "mcp:use",
  callbackUrl: `${appOrigin}/api/larajobs/callback`,
  // search_jobs' maximum page size.
  pageLimit: positiveIntFromEnv("LARAJOBS_PAGE_LIMIT", 200),
  // Calls per run; 15 pages of 200 cover more than the 30 days search_jobs allows.
  maxCalls: positiveIntFromEnv("LARAJOBS_MAX_CALLS", 15),
  // The first run looks back this far; direct posts are assumed recent.
  firstRunDays: positiveIntFromEnv("LARAJOBS_FIRST_RUN_DAYS", 7),
  // Larajobs' docs: rewind `since` by 5 minutes and dedupe by ID.
  sinceOverlapMinutes: positiveIntFromEnv("LARAJOBS_SINCE_OVERLAP_MINUTES", 5),
  // search_jobs rejects a `since` older than this.
  maxSinceDays: positiveIntFromEnv("LARAJOBS_MAX_SINCE_DAYS", 30),
  // Off: only jobs posted on Larajobs itself. On: also imports from other boards that match below.
  includeImported: booleanFromEnv("LARAJOBS_INCLUDE_IMPORTED", false),
  imported: {
    country: process.env.LARAJOBS_IMPORTED_COUNTRY?.trim() || "US",
    skill: process.env.LARAJOBS_IMPORTED_SKILL?.trim() || "laravel-php",
  },
};

// JSearch, through OpenWeb Ninja. Each Search more spends
// terms × (search areas + remote) × pagesPerQuery credits.
const jsearch = {
  apiUrl: urlFromEnv("JSEARCH_API_URL", "https://api.openwebninja.com/jsearch"),
  // One shared key for every user; null fails the JSearch run.
  apiKey: process.env.JSEARCH_API_KEY?.trim() || null,
  // Searched until resumes carry their own search terms.
  defaultQueries: listFromEnv("JSEARCH_DEFAULT_QUERIES", [
    "full stack developer",
    "laravel developer",
    "ai full stack developer",
  ]),
  // Each page is up to 10 jobs and costs one credit; JSearch allows 20 at most.
  pagesPerQuery: positiveIntFromEnv("JSEARCH_PAGES_PER_QUERY", 1),
  // date_posted on the first run, before any run succeeded.
  firstRunDatePosted: "week",
  // Added to the time since the last run before picking date_posted: Google
  // for Jobs often lists a job days after its posting date.
  indexLagHours: positiveIntFromEnv("JSEARCH_INDEX_LAG_HOURS", 48),
  country: process.env.JSEARCH_COUNTRY?.trim().toLowerCase() || "us",
};

// Model calls, all through src/server/llm/. The API keys are read there, when
// a model is called, so a missing key only fails the call that needs it.
const llm = {
  // The framework evaluation of an opened job.
  evaluationModel:
    process.env.LLM_EVALUATION_MODEL?.trim() || "claude-opus-5-5",
  // Bulk work: classification, email parsing, search terms.
  bulkModel: process.env.LLM_BULK_MODEL?.trim() || "claude-haiku-5-5",
  // Bulk work is simple; Haiku 5.5 thinks at medium effort by default.
  bulkEffort: "low",
  // Every stored vector must come from this one model: changing it means
  // re-embedding every job and resume.
  embeddingModel:
    process.env.LLM_EMBEDDING_MODEL?.trim() || "text-embedding-3-small",
  // text-embedding-3-small reads up to 8,191 tokens; this stays well under it.
  embeddingMaxChars: positiveIntFromEnv("EMBEDDING_MAX_CHARS", 20_000),
  // Jobs per embedding request in the jobs:embed backfill.
  embeddingBatchSize: positiveIntFromEnv("EMBEDDING_BATCH_SIZE", 100),
  // Characters of a description sent to classify a title; the role shows early.
  classifyMaxChars: positiveIntFromEnv("CLASSIFY_MAX_CHARS", 4_000),
  // Haiku calls per Search more click, or per account in jobs:classify.
  classifyMaxPerRun: positiveIntFromEnv("CLASSIFY_MAX_PER_RUN", 50),
} as const;

// Job-search terms Haiku suggests from a resume. Each saved term costs JSearch
// credits on every Search more.
const searchTerms = {
  min: positiveIntFromEnv("SEARCH_TERMS_MIN", 3),
  max: positiveIntFromEnv("SEARCH_TERMS_MAX", 8),
  // Characters of the resume sent to the model; more than most resumes have.
  maxChars: positiveIntFromEnv("SEARCH_TERMS_MAX_CHARS", 12_000),
};

/** Every tunable value in the app, grouped by area. */
export const config = {
  app: { origin: appOrigin },
  auth: { passwordMinLength, passwordMaxLength, loginThrottle },
  salary: { hoursPerYear: salaryHoursPerYear },
  ingestion: { staleRunMinutes: ingestionStaleRunMinutes },
  jobs: {
    // Most jobs a resume's tab ranks and shows.
    rankLimit: positiveIntFromEnv("JOBS_RANK_LIMIT", 500),
  },
  resumes: {
    maxBytes: RESUME_MAX_BYTES,
    // The name is the tab's label, so keep it short.
    nameMaxLength: positiveIntFromEnv("RESUME_NAME_MAX_LENGTH", 40),
  },
  searchTerms,
  larajobs,
  jsearch,
  llm,
} as const;

/**
 * Reads a URL from an env var, keeping it whole.
 *
 * @param name - The env var to read.
 * @param fallback - The URL when the env var is unset or empty.
 * @returns The URL as given.
 * @throws If the env var is set but isn't a URL.
 */
function urlFromEnv(name: string, fallback: string): string {
  const raw = process.env[name]?.trim() || fallback;

  if (!URL.canParse(raw))
    throw new Error(`${name} must be a URL, got "${raw}"`);

  return raw;
}

/**
 * Reads a URL from an env var and keeps only its origin
 * (`http://localhost:3000/x/` becomes `http://localhost:3000`).
 *
 * @param name - The env var to read.
 * @param fallback - The URL when the env var is unset or empty.
 * @returns The origin.
 * @throws If the env var is set but isn't a URL.
 */
function originFromEnv(name: string, fallback: string): string {
  const raw = process.env[name]?.trim() || fallback;

  if (!URL.canParse(raw))
    throw new Error(`${name} must be a URL, got "${raw}"`);

  return new URL(raw).origin;
}
