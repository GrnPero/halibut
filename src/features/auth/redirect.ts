import { config } from "@/server/config";

/** Where a signed-in user lands when no safe `next` path is given. */
export const HOME_PATH = "/";

/** The login page; Sign out and route protection send users here. */
export const LOGIN_PATH = "/login";

/** The query parameter that carries the page to return to after sign-in. */
export const NEXT_PARAM = "next";

/**
 * Builds the login URL that returns to `next` after sign-in.
 *
 * @param next - The path the user was trying to open.
 * @returns The login path, with `?next=` unless `next` is the home path.
 */
export function loginPath(next: string): string {
  // Sign-in lands on home anyway, so skip the noise.
  if (next === HOME_PATH) return LOGIN_PATH;

  return `${LOGIN_PATH}?${new URLSearchParams({ [NEXT_PARAM]: next })}`;
}

/**
 * Picks where to go after signing in, accepting only same-origin paths.
 *
 * @param next - The raw `?next=` value, if any.
 * @returns `next` when it is a path on this site, otherwise the home path.
 */
export function safeNextPath(next: string | null): string {
  if (!next?.startsWith("/")) {
    return HOME_PATH;
  }

  // Where would the browser go if it followed `next` from our site? Parsing
  // it as the browser does catches tricks a string check misses: tab/LF/CR are
  // stripped and "\" reads as "/", so "/\t/evil.com" becomes "//evil.com".
  const url = new URL(next, config.app.origin);

  if (url.origin !== config.app.origin) {
    return HOME_PATH;
  }

  return url.pathname + url.search + url.hash;
}
