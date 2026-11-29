import "server-only";

import { APIError } from "better-auth/api";

import { signInSchema } from "@/features/auth/schemas";
import type { SignInErrorCode } from "@/features/auth/types";

const UNAUTHORIZED = 401;

/** Better Auth's `auth.api.signInEmail`, narrowed to what this service uses. */
type SignInEmail = (request: {
  body: { email: string; password: string };
  headers: Headers;
}) => Promise<unknown>;

/**
 * Signs users in with email and password, on the server. Better Auth checks
 * the password and creates the session; this validates the input and
 * translates its errors (≈ Breeze's LoginRequest around Auth::attempt).
 */
export class SignInService {
  /**
   * @param signInEmail - `auth.api.signInEmail` in the app, a fake in tests.
   *   With the `nextCookies()` plugin it sets the session cookie itself.
   */
  constructor(private readonly signInEmail: SignInEmail) {}

  /**
   * Checks the credentials with Better Auth, which sets the session cookie on
   * success.
   *
   * @param input - Email and password, not yet validated.
   * @param headers - The incoming request's headers, for Better Auth's checks.
   * @returns Null on success, otherwise why it failed.
   */
  async signIn(
    input: { email: unknown; password: unknown },
    headers: Headers,
  ): Promise<SignInErrorCode | null> {
    const parsed = signInSchema.safeParse(input);

    if (!parsed.success) return "INVALID_CREDENTIALS";

    try {
      await this.signInEmail({ body: parsed.data, headers });
    } catch (error) {
      // Only a 401 means the credentials were checked and wrong.
      return error instanceof APIError && error.statusCode === UNAUTHORIZED
        ? "INVALID_CREDENTIALS"
        : "SIGN_IN_FAILED";
    }

    return null;
  }
}
