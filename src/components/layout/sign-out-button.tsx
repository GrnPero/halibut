"use client";

import { useFormStatus } from "react-dom";

import { Button } from "@/components/ui/button";
import { messages } from "@/lib/messages";

/**
 * The nav's Sign out button: a one-button form that posts to the sign-out
 * Server Action, so it works before JavaScript loads (≈ Breeze's logout form).
 *
 * @param props.action - The sign-out Server Action.
 * @returns The form with its button.
 */
export function SignOutButton({ action }: { action: () => Promise<void> }) {
  return (
    <form action={action}>
      <SubmitButton />
    </form>
  );
}

// useFormStatus only sees the form it's rendered inside, so it needs its own component.
function SubmitButton() {
  const { pending } = useFormStatus();

  return (
    <Button type="submit" variant="ghost" disabled={pending}>
      {messages.nav.signOut}
    </Button>
  );
}
