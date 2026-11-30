import type { Metadata } from "next";
import { Suspense } from "react";

import { signIn } from "@/app/(auth)/actions";
import { LoginForm } from "@/features/auth/components/login-form";
import { messages } from "@/lib/messages";

export const metadata: Metadata = { title: messages.pages.login.title };

/**
 * The login page. Reading `?next=` makes it dynamic, so that part renders
 * inside Suspense (Cache Components requires it).
 *
 * @param props - The page props.
 * @returns The sign-in form.
 */
export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <Suspense>
      <LoginFormWithNext searchParams={searchParams} />
    </Suspense>
  );
}

// Read on the server, so the form is in the HTML before JavaScript loads.
async function LoginFormWithNext({
  searchParams,
}: Pick<PageProps<"/login">, "searchParams">) {
  const { next } = await searchParams;

  return (
    <LoginForm
      action={signIn}
      next={typeof next === "string" ? next : undefined}
    />
  );
}
