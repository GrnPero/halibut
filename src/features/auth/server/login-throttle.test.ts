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
 * Makes the given number of attempts one after another.
 *
 * @param throttle - The throttle to attempt on.
 * @param times - How many attempts.
 * @param ip - The client IP for each attempt.
 * @returns Each attempt's result, in order.
 */
async function attempts(throttle: LoginThrottle, times: number, ip = IP) {
  const results: boolean[] = [];

  for (let i = 0; i < times; i++)
    results.push(await throttle.tryAttempt(EMAIL, ip));

  return results;
}

describe("LoginThrottle", () => {
  test("allows attempts up to the email+IP limit, then refuses", async () => {
    const throttle = makeThrottle();

    expect(await attempts(throttle, PAIR_MAX + 1)).toEqual([
      ...Array<boolean>(PAIR_MAX).fill(true),
      false,
    ]);
  });

  test("lets only the limit through when attempts arrive at once", async () => {
    const throttle = makeThrottle();

    // Like a script firing guesses in parallel: none waits for another.
    const results = await Promise.all(
      Array.from({ length: 10 }, () => throttle.tryAttempt(EMAIL, IP)),
    );

    expect(results.filter(Boolean)).toHaveLength(PAIR_MAX);
  });

  test("doesn't spend the per-email budget on attempts the email+IP limit refused", async () => {
    const throttle = makeThrottle();

    // Far past the pair limit from one IP.
    await attempts(throttle, PAIR_MAX + 5);

    // Only PAIR_MAX points went to the email, so another IP still gets the rest.
    expect(await attempts(throttle, EMAIL_MAX - PAIR_MAX, OTHER_IP)).toEqual(
      Array<boolean>(EMAIL_MAX - PAIR_MAX).fill(true),
    );
  });

  test("refuses the email from every IP at the per-email limit", async () => {
    const throttle = makeThrottle();

    // Spread across IPs, as with a faked x-forwarded-for header.
    for (let i = 0; i < EMAIL_MAX; i++)
      await throttle.tryAttempt(EMAIL, `198.51.100.${i}`);

    expect(await throttle.tryAttempt(EMAIL, OTHER_IP)).toBe(false);
  });

  test("refund gives the points back", async () => {
    const throttle = makeThrottle();

    await attempts(throttle, PAIR_MAX);
    await throttle.refund(EMAIL, IP);

    expect(await throttle.tryAttempt(EMAIL, IP)).toBe(true);
  });

  test("clear resets the email+IP count but keeps the per-email count", async () => {
    const throttle = makeThrottle();

    await attempts(throttle, PAIR_MAX);
    await throttle.clear(EMAIL, IP);

    // PAIR_MAX + 1 = EMAIL_MAX: this one uses the last per-email point.
    expect(await throttle.tryAttempt(EMAIL, IP)).toBe(true);
    expect(await throttle.tryAttempt(EMAIL, IP)).toBe(false);
  });
});
