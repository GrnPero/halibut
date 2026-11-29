import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRouter, useSearchParams } from "next/navigation";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { LoginForm } from "@/features/auth/components/login-form";
import { HOME_PATH } from "@/features/auth/redirect";
import { authClient } from "@/lib/auth-client";
import { messages } from "@/lib/messages";

vi.mock("next/navigation", () => ({
  useRouter: vi.fn(),
  useSearchParams: vi.fn(),
}));

// The real client fetches /api/auth, and no server runs in unit tests.
// Real sign-in is covered in tests/integration/auth.integration.test.ts.
vi.mock("@/lib/auth-client", () => ({
  authClient: { signIn: { email: vi.fn() } },
}));

const EMAIL = "someone@example.test";
const PASSWORD = "correct horse battery staple";

const router = { replace: vi.fn(), refresh: vi.fn() };
const signInEmail = vi.mocked(authClient.signIn.email);

/**
 * Renders the form as if the page URL had the given query string.
 *
 * @param query - The query string, without the leading "?".
 */
function renderWithQuery(query = "") {
  vi.mocked(useSearchParams).mockReturnValue(
    new URLSearchParams(query) as ReturnType<typeof useSearchParams>,
  );
  render(<LoginForm />);
}

/** Fills in the email and password and submits the form. */
async function signIn() {
  const user = userEvent.setup();

  await user.type(screen.getByLabelText(messages.login.emailLabel), EMAIL);
  await user.type(
    screen.getByLabelText(messages.login.passwordLabel),
    PASSWORD,
  );
  await user.click(screen.getByRole("button", { name: messages.login.submit }));
}

/** Makes the next sign-in call succeed. */
function acceptSignIn() {
  signInEmail.mockResolvedValue({ data: {}, error: null } as never);
}

describe("LoginForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useRouter).mockReturnValue(
      router as unknown as ReturnType<typeof useRouter>,
    );
  });

  test("has no sign-up or forgot-password links", () => {
    renderWithQuery();

    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });

  test("sends the email and password to Better Auth", async () => {
    acceptSignIn();
    renderWithQuery();

    await signIn();

    expect(signInEmail).toHaveBeenCalledWith({
      email: EMAIL,
      password: PASSWORD,
    });
  });

  test("shows the generic message when sign-in is rejected", async () => {
    signInEmail.mockResolvedValue({
      data: null,
      error: { status: 401, message: "Invalid email or password" },
    } as never);
    renderWithQuery();

    await signIn();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      messages.login.invalidCredentials,
    );
    expect(router.replace).not.toHaveBeenCalled();
  });

  test("shows the generic message and re-enables when the request fails", async () => {
    signInEmail.mockRejectedValue(new Error("network down"));
    renderWithQuery();

    await signIn();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      messages.login.invalidCredentials,
    );
    expect(
      screen.getByRole("button", { name: messages.login.submit }),
    ).toBeEnabled();
  });

  test("goes home after signing in without a next path", async () => {
    acceptSignIn();
    renderWithQuery();

    await signIn();

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(HOME_PATH));
    expect(router.refresh).toHaveBeenCalled();
  });

  test("goes to a same-origin next path after signing in", async () => {
    acceptSignIn();
    renderWithQuery("next=/applications");

    await signIn();

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/applications"),
    );
  });

  test("ignores a next path that leaves the site", async () => {
    acceptSignIn();
    renderWithQuery("next=//evil.com");

    await signIn();

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(HOME_PATH));
  });
});
