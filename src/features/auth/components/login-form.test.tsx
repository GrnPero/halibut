import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";

import { LoginForm } from "@/features/auth/components/login-form";
import type { SignInAction } from "@/features/auth/types";
import { messages } from "@/lib/messages";

const EMAIL = "someone@example.test";
const PASSWORD = "correct horse battery staple";

/**
 * Renders the form with a fake Server Action.
 *
 * @param action - Stands in for the real action in src/app/(auth)/login.
 * @param next - The `?next=` value the page passes down.
 */
function renderForm(action: SignInAction, next?: string) {
  render(<LoginForm action={action} next={next} />);
}

/** Fills in the email and password and submits the form. */
async function submit() {
  const user = userEvent.setup();

  await user.type(screen.getByLabelText(messages.login.emailLabel), EMAIL);
  await user.type(
    screen.getByLabelText(messages.login.passwordLabel),
    PASSWORD,
  );
  await user.click(screen.getByRole("button", { name: messages.login.submit }));
}

describe("LoginForm", () => {
  test("has no sign-up or forgot-password links", () => {
    renderForm(vi.fn());

    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });

  test("sends the email, password and next path to the action", async () => {
    const action = vi.fn<SignInAction>(async () => ({ error: null }));

    renderForm(action, "/applications");
    await submit();

    await waitFor(() => expect(action).toHaveBeenCalled());
    const form = action.mock.calls[0][1];

    expect(form.get("email")).toBe(EMAIL);
    expect(form.get("password")).toBe(PASSWORD);
    expect(form.get("next")).toBe("/applications");
  });

  test.each([
    ["wrong credentials", "INVALID_CREDENTIALS"],
    ["too many attempts", "TOO_MANY_ATTEMPTS"],
    ["any other failure", "SIGN_IN_FAILED"],
  ] as const)("shows the message for %s", async (_label, error) => {
    renderForm(async () => ({ error }));

    await submit();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      messages.login.errors[error],
    );
  });

  test("keeps the email and clears the password after a failed sign-in", async () => {
    // React resets the form after the action; the returned email survives it.
    renderForm(async () => ({ error: "INVALID_CREDENTIALS", email: EMAIL }));

    await submit();
    await screen.findByRole("alert");

    expect(screen.getByLabelText(messages.login.emailLabel)).toHaveValue(EMAIL);
    expect(screen.getByLabelText(messages.login.passwordLabel)).toHaveValue("");
  });
});
