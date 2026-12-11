// Halibut: the Account page's address and its `?larajobs=` result, shared by
// the callback Route Handler (which writes it) and the page (which reads it).

import { LarajobsLinkResult } from "@/features/ingestion/schemas";

/** Where the Link Larajobs button lives, and where the callback returns to. */
export const ACCOUNT_PATH = "/account";

/** The query param that carries the link result. */
export const LINK_RESULT_PARAM = "larajobs";

/**
 * Builds the Account page path that shows a link result.
 *
 * @param result - How the link attempt ended.
 * @returns The path with the result in its query string.
 */
export function accountPathWithResult(result: LarajobsLinkResult): string {
  const query = new URLSearchParams({ [LINK_RESULT_PARAM]: result });

  return `${ACCOUNT_PATH}?${query}`;
}

/**
 * Reads the link result from a search param, ignoring anything unexpected.
 *
 * @param value - The raw search param value.
 * @returns The result, or null if it's missing, repeated or unknown.
 */
export function parseLinkResult(
  value: string | string[] | undefined,
): LarajobsLinkResult | null {
  const parsed = LarajobsLinkResult.safeParse(value);

  return parsed.success ? parsed.data : null;
}
