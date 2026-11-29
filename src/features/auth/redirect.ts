/** Where a signed-in user lands when no safe `next` path is given. */
export const HOME_PATH = "/";

/** The login page; Sign out and route protection (sc-177) send users here. */
export const LOGIN_PATH = "/login";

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

  // "//host" and "/\host" are protocol-relative URLs: browsers leave the site.
  if (next[1] === "/" || next[1] === "\\") {
    return HOME_PATH;
  }

  return next;
}
