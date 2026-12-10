import "server-only";

// Halibut: tunable values, read from env vars with defaults (≈ Laravel's config/).

/**
 * Reads a positive integer from an env var, or returns the default when unset.
 *
 * @param name - The env var to read.
 * @param fallback - The value when the env var is unset or empty.
 * @returns The parsed integer.
 * @throws If the env var is set but isn't a positive integer.
 */
function positiveIntFromEnv(name: string, fallback: number): number {
  const raw = process.env[name]?.trim();

  if (!raw) return fallback;

  const value = Number(raw);

  if (!Number.isSafeInteger(value) || value <= 0)
    throw new Error(`${name} must be a positive integer, got "${raw}"`);

  return value;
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
};

/** Every tunable value in the app, grouped by area. */
export const config = {
  app: { origin: appOrigin },
  auth: { passwordMinLength, passwordMaxLength, loginThrottle },
  salary: { hoursPerYear: salaryHoursPerYear },
  ingestion: { staleRunMinutes: ingestionStaleRunMinutes },
  larajobs,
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
