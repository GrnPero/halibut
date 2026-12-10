// @vitest-environment node
// NextRequest needs Node's Request, not jsdom's.

import {
  getRedirectUrl,
  unstable_doesMiddlewareMatch,
} from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { describe, expect, test } from "vitest";

import { LOGIN_PATH, loginPath } from "@/features/auth/redirect";
import { config, proxy } from "@/proxy";

const ORIGIN = "http://localhost:3000";

// Better Auth's default session cookie; proxy only checks that it exists.
const SESSION_COOKIE = "better-auth.session_token=made-up-token";

function request(path: string, cookie?: string) {
  return new NextRequest(new URL(path, ORIGIN), {
    headers: cookie ? { cookie } : {},
  });
}

describe("proxy", () => {
  test.each(["/", "/applications?status=open"])(
    "sends %s to the login page when there's no session cookie",
    (path) => {
      const response = proxy(request(path));

      expect(getRedirectUrl(response)).toBe(
        new URL(loginPath(path), ORIGIN).href,
      );
    },
  );

  test("sends / to the plain login page", () => {
    const response = proxy(request("/"));

    expect(getRedirectUrl(response)).toBe(new URL(LOGIN_PATH, ORIGIN).href);
  });

  test("lets a request with a session cookie through", () => {
    const response = proxy(request("/", SESSION_COOKIE));

    expect(getRedirectUrl(response)).toBeNull();
  });
});

describe("proxy matcher", () => {
  test.each(["/", "/applications", "/jobs/123"])("runs on %s", (url) => {
    expect(unstable_doesMiddlewareMatch({ config, url })).toBe(true);
  });

  test.each([
    "/login",
    "/api/auth/sign-in/email",
    "/_next/static/chunks/app.js",
    "/_next/image?url=x",
    "/favicon.ico",
    "/logo.png",
  ])("skips %s", (url) => {
    expect(unstable_doesMiddlewareMatch({ config, url })).toBe(false);
  });
});
