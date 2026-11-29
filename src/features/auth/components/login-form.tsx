"use client";

import { useActionState } from "react";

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
import type { SignInAction, SignInState } from "@/features/auth/types";
import { messages } from "@/lib/messages";

const INITIAL_STATE: SignInState = { error: null };

/**
 * The email and password form (shadcn's login-01 block, without sign-up,
 * forgot password or social login). It posts to a Server Action, so it works
 * before JavaScript loads and never puts the password in the URL.
 *
 * @param props.action - The sign-in Server Action.
 * @param props.next - The raw `?next=` value; the action checks it.
 * @returns The sign-in card.
 */
export function LoginForm({
  action,
  next,
}: {
  action: SignInAction;
  next?: string;
}) {
  const [state, formAction, pending] = useActionState(action, INITIAL_STATE);

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle>{messages.login.heading}</CardTitle>
        <CardDescription>{messages.login.description}</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={formAction}>
          {next && <input type="hidden" name="next" value={next} />}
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
                // React resets the form after the action; a reset restores
                // defaultValue, so the email survives a failed sign-in.
                defaultValue={state.email}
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
            {state.error && (
              <FieldError>{messages.login.errors[state.error]}</FieldError>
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
