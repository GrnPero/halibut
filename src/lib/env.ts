// Halibut: env var readers shared by src/server/config.ts and next.config.ts.

/**
 * Reads a positive integer from an env var, or returns the default when unset.
 *
 * @param name - The env var to read.
 * @param fallback - The value when the env var is unset or empty.
 * @returns The parsed integer.
 * @throws If the env var is set but isn't a positive integer.
 */
export function positiveIntFromEnv(name: string, fallback: number): number {
  const raw = process.env[name]?.trim();

  if (!raw) return fallback;

  const value = Number(raw);

  if (!Number.isSafeInteger(value) || value <= 0)
    throw new Error(`${name} must be a positive integer, got "${raw}"`);

  return value;
}
