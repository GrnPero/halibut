import "server-only";

import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";

import { config } from "@/server/config";
import { authDatabase } from "@/server/db/auth-adapter";

/**
 * The Better Auth instance: email and password login with sign-up off, and
 * OAuth tokens encrypted at rest.
 *
 * Better Auth reads `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL` from the
 * environment itself. The secret also encrypts stored Google tokens, and
 * Larajobs tokens through `larajobsOAuthFor`, so changing it means every user
 * links both again.
 */
export const auth = betterAuth({
  database: authDatabase,
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    minPasswordLength: config.auth.passwordMinLength,
    maxPasswordLength: config.auth.passwordMaxLength,
  },
  account: { encryptOAuthTokens: true },
  advanced: {
    // Leaves `id` out of inserts so Postgres's gen_random_uuid() fills it;
    // the default would be a base62 string the uuid columns reject.
    database: { generateId: "uuid" },
  },
  // Must stay last: it sets cookies from Server Actions.
  plugins: [nextCookies()],
});
