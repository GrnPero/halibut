import { getSessionCookie } from "better-auth/cookies";
import { type NextRequest, NextResponse } from "next/server";

import { loginPath } from "@/features/auth/redirect";

/**
 * Sends anyone without a session cookie to the login page (≈ Laravel's `auth`
 * middleware). Only checks that the cookie exists: pages and Server Actions
 * still call `verifySession()`, which checks it against the database.
 *
 * @param request - The incoming request.
 * @returns A redirect to the login page, or nothing to let the request through.
 */
export function proxy(request: NextRequest): NextResponse {
  if (getSessionCookie(request)) return NextResponse.next();

  const { pathname, search } = request.nextUrl;

  return NextResponse.redirect(
    new URL(loginPath(pathname + search), request.url),
  );
}

/** Skips the login page, Better Auth's API, Next's assets and static files. */
export const config = {
  matcher: [
    "/((?!login|api/auth|_next/static|_next/image|favicon\\.ico|.*\\.[\\w]+$).*)",
  ],
};
