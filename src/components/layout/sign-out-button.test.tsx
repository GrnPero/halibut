import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";

import { SignOutButton } from "@/components/layout/sign-out-button";
import { messages } from "@/lib/messages";

const signOutButton = () =>
  screen.getByRole("button", { name: messages.nav.signOut });

describe("SignOutButton", () => {
  test("submits to the sign-out action", async () => {
    const action = vi.fn(async () => {});

    render(<SignOutButton action={action} />);
    await userEvent.setup().click(signOutButton());

    await waitFor(() => expect(action).toHaveBeenCalled());
  });

  test("is disabled while signing out", async () => {
    // Never settles, like a sign-out still in flight.
    const action = vi.fn(() => new Promise<void>(() => {}));

    render(<SignOutButton action={action} />);
    await userEvent.setup().click(signOutButton());

    await waitFor(() => expect(signOutButton()).toBeDisabled());
  });
});
