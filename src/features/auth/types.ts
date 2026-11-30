/** Why a sign-in failed; keys of `messages.login.errors`. */
export type SignInErrorCode =
  "INVALID_CREDENTIALS" | "TOO_MANY_ATTEMPTS" | "SIGN_IN_FAILED";

/** What the sign-in Server Action hands back to the form. */
export type SignInState = {
  error: SignInErrorCode | null;
  /** The submitted email, to refill the field after a failure (≈ `old('email')`). Never the password. */
  email?: string;
};

/** The sign-in Server Action's signature, as `useActionState` calls it. */
export type SignInAction = (
  previous: SignInState,
  form: FormData,
) => Promise<SignInState>;
