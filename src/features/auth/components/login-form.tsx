"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { safeNextPath } from "@/features/auth/redirect";
import { authClient } from "@/lib/auth-client";
import { messages } from "@/lib/messages";

const NEXT_PARAM = "next";

/**
 * The email and password form (shadcn's login-01 block, without sign-up,
 * forgot password or social login). On success it goes to `?next=` when that
 * is a path on this site, otherwise home.
 *
 * @returns The sign-in card.
 */
export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);

    setPending(true);
    setFailed(false);

    let signedIn = false;

    try {
      const { error } = await authClient.signIn.email({
        email: String(form.get("email")),
        password: String(form.get("password")),
      });

      signedIn = !error;
    } catch {
      // A network failure gets the same message: there's nothing else to do.
      signedIn = false;
    }

    if (!signedIn) {
      setFailed(true);
      setPending(false);

      return;
    }

    router.replace(safeNextPath(searchParams.get(NEXT_PARAM)));
    // Re-renders server components so they see the new session cookie.
    router.refresh();
  }

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle>{messages.login.heading}</CardTitle>
        <CardDescription>{messages.login.description}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit}>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="email">
                {messages.login.emailLabel}
              </FieldLabel>
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="password">
                {messages.login.passwordLabel}
              </FieldLabel>
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
              />
            </Field>
            {failed && (
              <FieldError>{messages.login.invalidCredentials}</FieldError>
            )}
            <Field>
              <Button type="submit" disabled={pending}>
                {pending ? messages.login.submitting : messages.login.submit}
              </Button>
            </Field>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
}
