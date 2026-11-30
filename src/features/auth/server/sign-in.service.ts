import "server-only";

import { APIError } from "better-auth/api";

import { signInSchema } from "@/features/auth/schemas";
import type { LoginThrottle } from "@/features/auth/server/login-throttle";
import type { SignInState } from "@/features/auth/types";
import { clientIp } from "@/server/request";

const UNAUTHORIZED = 401;

/** Better Auth's `auth.api.signInEmail`, narrowed to what this service uses. */
type SignInEmail = (request: {
  body: { email: string; password: string };
  headers: Headers;
}) => Promise<unknown>;

/**
 * Signs users in with email and password, on the server. Better Auth checks
 * the password and creates the session; this validates the input, throttles
 * failed attempts and translates Better Auth's errors (≈ Breeze's
 * LoginRequest around Auth::attempt).
 */
export class SignInService {
  /**
   * @param signInEmail - `auth.api.signInEmail` in the app, a fake in tests.
   *   With the `nextCookies()` plugin it sets the session cookie itself.
   * @param throttle - Counts failed attempts per email and IP.
   */
  constructor(
    private readonly signInEmail: SignInEmail,
    private readonly throttle: LoginThrottle,
  ) {}

  /**
   * Checks the throttle, then the credentials with Better Auth, which sets
   * the session cookie on success.
   *
   * @param input - Email and password, not yet validated.
   * @param headers - The incoming request's headers, for Better Auth's checks
   *   and the client IP.
   * @returns `{ error: null }` on success, otherwise why it failed.
   */
  async signIn(
    input: { email: unknown; password: unknown },
    headers: Headers,
  ): Promise<SignInState> {
    const parsed = signInSchema.safeParse(input);

    if (!parsed.success) return { error: "INVALID_CREDENTIALS" };

    const { email } = parsed.data;
    // Fakeable (see clientIp); the throttle's per-email layer covers that.
    const ip = clientIp(headers);

    // Counted before the password check, so parallel guesses can't slip past.
    if (!(await this.throttle.tryAttempt(email, ip)))
      return { error: "TOO_MANY_ATTEMPTS" };

    try {
      await this.signInEmail({ body: parsed.data, headers });
    } catch (error) {
      // A 401 means the password was checked and wrong: the attempt stays counted.
      if (error instanceof APIError && error.statusCode === UNAUTHORIZED)
        return { error: "INVALID_CREDENTIALS" };

      // Anything else never checked the password, so it isn't a guess.
      await this.throttle.refund(email, ip);

      return { error: "SIGN_IN_FAILED" };
    }

    await this.throttle.clear(email, ip);

    return { error: null };
  }
}
