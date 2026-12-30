// Halibut: search-term rules shared by the upload modal, its Server Actions
// and the JSearch source.

/**
 * Trims terms and drops blank and repeated ones, ignoring case; the first
 * spelling wins.
 *
 * @param terms - The terms, as typed or suggested.
 * @returns Each term once.
 */
export function uniqueTerms(terms: readonly string[]): string[] {
  const byKey = new Map<string, string>();

  for (const term of terms) {
    const trimmed = term.trim();
    const key = trimmed.toLowerCase();

    if (trimmed && !byKey.has(key)) byKey.set(key, trimmed);
  }

  return [...byKey.values()];
}
