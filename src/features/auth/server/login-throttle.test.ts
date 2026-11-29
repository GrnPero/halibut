import { RateLimiterMemory } from "rate-limiter-flexible";
import { describe, expect, test } from "vitest";

import { LoginThrottle } from "@/features/auth/server/login-throttle";

const EMAIL = "someone@example.test";
const IP = "192.0.2.1";
const OTHER_IP = "192.0.2.2";

// Small limits keep the tests short; the app's come from config.
const PAIR_MAX = 2;
const EMAIL_MAX = 3;
const WINDOW_SECONDS = 60;

/** Builds a throttle with fresh, empty counters. */
function makeThrottle() {
  return new LoginThrottle(
    new RateLimiterMemory({ points: PAIR_MAX, duration: WINDOW_SECONDS }),
    new RateLimiterMemory({ points: EMAIL_MAX, duration: WINDOW_SECONDS }),
  );
}

/**
 * Records the given number of failed attempts.
 *
 * @param throttle - The throttle to record on.
 * @param times - How many failures.
 * @param ip - The client IP for each failure.
 */
async function fail(throttle: LoginThrottle, times: number, ip = IP) {
  for (let i = 0; i < times; i++) await throttle.recordFailure(EMAIL, ip);
}

describe("LoginThrottle", () => {
  test("allows attempts below the email+IP limit", async () => {
    const throttle = makeThrottle();

    await fail(throttle, PAIR_MAX - 1);

    expect(await throttle.isLockedOut(EMAIL, IP)).toBe(false);
  });

  test("locks out the email+IP pair at its limit", async () => {
    const throttle = makeThrottle();

    await fail(throttle, PAIR_MAX);

    expect(await throttle.isLockedOut(EMAIL, IP)).toBe(true);
  });

  test("doesn't lock out the same email from another IP below the email limit", async () => {
    const throttle = makeThrottle();

    await fail(throttle, PAIR_MAX);

    expect(await throttle.isLockedOut(EMAIL, OTHER_IP)).toBe(false);
  });

  test("locks out the email from every IP at the per-email limit", async () => {
    const throttle = makeThrottle();

    // Spread across IPs, as with a faked x-forwarded-for header.
    for (let i = 0; i < EMAIL_MAX; i++)
      await fail(throttle, 1, `198.51.100.${i}`);

    expect(await throttle.isLockedOut(EMAIL, OTHER_IP)).toBe(true);
  });

  test("clear resets the email+IP count but keeps the per-email count", async () => {
    const throttle = makeThrottle();

    await fail(throttle, PAIR_MAX);
    await throttle.clear(EMAIL, IP);

    expect(await throttle.isLockedOut(EMAIL, IP)).toBe(false);

    // One more failure reaches the per-email limit (PAIR_MAX + 1 = EMAIL_MAX).
    await fail(throttle, 1);

    expect(await throttle.isLockedOut(EMAIL, IP)).toBe(true);
  });
});
