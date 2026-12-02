"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { LOGIN_PATH, safeNextPath } from "@/features/auth/redirect";
import { loginThrottle } from "@/features/auth/server/login-throttle";
import { SignInService } from "@/features/auth/server/sign-in.service";
import type { SignInState } from "@/features/auth/types";
import { auth } from "@/server/auth";

/**
 * Signs in from the login form, then redirects to `next` when it is a path on
 * this site, otherwise home. Works before JavaScript loads.
 *
 * Public on purpose: skips `verifySession()`, which would send signed-out
 * users back to this login page.
 *
 * @param _previous - The form's last state (unused; required by useActionState).
 * @param form - The submitted email, password and next path.
 * @returns The error to show; on success it redirects instead.
 */
export async function signIn(
  _previous: SignInState,
  form: FormData,
): Promise<SignInState> {
  const email = form.get("email");

  const result = await new SignInService(
    auth.api.signInEmail,
    loginThrottle,
  ).signIn({ email, password: form.get("password") }, await headers());

  // Refill the email after a failure (≈ Laravel's old('email')); never the password.
  if (result.error)
    return { ...result, email: typeof email === "string" ? email : "" };

  const next = form.get("next");

  redirect(safeNextPath(typeof next === "string" ? next : null));
}

/**
 * Signs out from the nav, then goes to the login page. Better Auth always
 * clears the session cookie here; it logs, rather than throws, a failed
 * database delete.
 *
 * Public on purpose: skips `verifySession()`, since it only clears the
 * caller's own cookie.
 */
export async function signOut(): Promise<void> {
  await auth.api.signOut({ headers: await headers() });

  redirect(LOGIN_PATH);
}
