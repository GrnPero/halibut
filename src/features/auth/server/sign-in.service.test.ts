import { APIError } from "better-auth/api";
import { describe, expect, test, vi } from "vitest";

import { SignInService } from "@/features/auth/server/sign-in.service";

const CREDENTIALS = {
  email: "someone@example.test",
  password: "correct horse battery staple",
};

const HEADERS = new Headers();

/**
 * Builds the service around a fake `auth.api.signInEmail`.
 *
 * @param signInEmail - What the fake does when called.
 * @returns The service and the fake, to assert on.
 */
function serviceWith(signInEmail: () => Promise<unknown>) {
  const fake = vi.fn(signInEmail);

  return { service: new SignInService(fake), fake };
}

describe("SignInService.signIn", () => {
  test("passes the credentials and request headers to Better Auth", async () => {
    const { service, fake } = serviceWith(async () => ({}));

    await service.signIn(CREDENTIALS, HEADERS);

    expect(fake).toHaveBeenCalledWith({ body: CREDENTIALS, headers: HEADERS });
  });

  test("returns no error when Better Auth accepts", async () => {
    const { service } = serviceWith(async () => ({}));

    expect(await service.signIn(CREDENTIALS, HEADERS)).toBeNull();
  });

  test("reports invalid credentials for a 401", async () => {
    const { service } = serviceWith(async () => {
      throw new APIError("UNAUTHORIZED");
    });

    expect(await service.signIn(CREDENTIALS, HEADERS)).toBe(
      "INVALID_CREDENTIALS",
    );
  });

  test("reports a failed sign-in for any other refusal", async () => {
    const { service } = serviceWith(async () => {
      throw new APIError("FORBIDDEN");
    });

    expect(await service.signIn(CREDENTIALS, HEADERS)).toBe("SIGN_IN_FAILED");
  });

  test("reports a failed sign-in when Better Auth throws unexpectedly", async () => {
    const { service } = serviceWith(async () => {
      throw new Error("database down");
    });

    expect(await service.signIn(CREDENTIALS, HEADERS)).toBe("SIGN_IN_FAILED");
  });

  test("rejects a missing field without calling Better Auth", async () => {
    const { service, fake } = serviceWith(async () => ({}));

    expect(
      await service.signIn({ email: CREDENTIALS.email, password: "" }, HEADERS),
    ).toBe("INVALID_CREDENTIALS");
    expect(fake).not.toHaveBeenCalled();
  });
});
