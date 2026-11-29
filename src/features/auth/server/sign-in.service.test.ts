import { APIError } from "better-auth/api";
import { describe, expect, test, vi } from "vitest";

import type { LoginThrottle } from "@/features/auth/server/login-throttle";
import { SignInService } from "@/features/auth/server/sign-in.service";

const CREDENTIALS = {
  email: "someone@example.test",
  password: "correct horse battery staple",
};

const CLIENT_IP = "203.0.113.5";

// The first x-forwarded-for entry is the client; later ones are proxies.
const HEADERS = new Headers({ "x-forwarded-for": `${CLIENT_IP}, 10.0.0.1` });

/**
 * Builds the service around a fake `auth.api.signInEmail` and a fake throttle.
 *
 * @param signInEmail - What the fake does when called.
 * @param lockedOut - Whether the throttle refuses the attempt.
 * @returns The service and both fakes, to assert on.
 */
function serviceWith(signInEmail: () => Promise<unknown>, lockedOut = false) {
  const fake = vi.fn(signInEmail);

  const throttle = {
    tryAttempt: vi.fn(async () => !lockedOut),
    refund: vi.fn(async () => {}),
    clear: vi.fn(async () => {}),
  };

  return {
    service: new SignInService(fake, throttle as unknown as LoginThrottle),
    fake,
    throttle,
  };
}

const accept = async () => ({});

const reject = (status: "UNAUTHORIZED" | "FORBIDDEN") => async () => {
  throw new APIError(status);
};

describe("SignInService.signIn", () => {
  test("passes the credentials and request headers to Better Auth", async () => {
    const { service, fake } = serviceWith(accept);

    await service.signIn(CREDENTIALS, HEADERS);

    expect(fake).toHaveBeenCalledWith({ body: CREDENTIALS, headers: HEADERS });
  });

  test("returns no error when Better Auth accepts, and clears the throttle", async () => {
    const { service, throttle } = serviceWith(accept);

    expect(await service.signIn(CREDENTIALS, HEADERS)).toEqual({
      error: null,
    });
    expect(throttle.clear).toHaveBeenCalledWith(CREDENTIALS.email, CLIENT_IP);
  });

  test("reports invalid credentials for a 401, keeping the attempt counted", async () => {
    const { service, throttle } = serviceWith(reject("UNAUTHORIZED"));

    expect(await service.signIn(CREDENTIALS, HEADERS)).toEqual({
      error: "INVALID_CREDENTIALS",
    });
    expect(throttle.refund).not.toHaveBeenCalled();
  });

  test("reports a failed sign-in for any other refusal, and refunds the attempt", async () => {
    // The password was never checked, so it isn't a guess.
    const { service, throttle } = serviceWith(reject("FORBIDDEN"));

    expect(await service.signIn(CREDENTIALS, HEADERS)).toEqual({
      error: "SIGN_IN_FAILED",
    });
    expect(throttle.refund).toHaveBeenCalledWith(CREDENTIALS.email, CLIENT_IP);
  });

  test("reports a failed sign-in when Better Auth throws unexpectedly, and refunds", async () => {
    const { service, throttle } = serviceWith(async () => {
      throw new Error("database down");
    });

    expect(await service.signIn(CREDENTIALS, HEADERS)).toEqual({
      error: "SIGN_IN_FAILED",
    });
    expect(throttle.refund).toHaveBeenCalled();
  });

  test("rejects a missing field without calling Better Auth", async () => {
    const { service, fake } = serviceWith(accept);

    expect(
      await service.signIn({ email: CREDENTIALS.email, password: "" }, HEADERS),
    ).toEqual({ error: "INVALID_CREDENTIALS" });
    expect(fake).not.toHaveBeenCalled();
  });

  test("refuses while throttled, without calling Better Auth", async () => {
    const { service, fake } = serviceWith(accept, true);

    expect(await service.signIn(CREDENTIALS, HEADERS)).toEqual({
      error: "TOO_MANY_ATTEMPTS",
    });
    expect(fake).not.toHaveBeenCalled();
  });

  test("counts the attempt by the first x-forwarded-for address, before Better Auth", async () => {
    const { service, throttle, fake } = serviceWith(accept);

    await service.signIn(CREDENTIALS, HEADERS);

    expect(throttle.tryAttempt.mock.invocationCallOrder[0]).toBeLessThan(
      fake.mock.invocationCallOrder[0],
    );
    expect(throttle.tryAttempt).toHaveBeenCalledWith(
      CREDENTIALS.email,
      CLIENT_IP,
    );
  });
});
