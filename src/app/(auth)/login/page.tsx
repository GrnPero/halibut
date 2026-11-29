import type { Metadata } from "next";
import { Suspense } from "react";

import { LoginForm } from "@/features/auth/components/login-form";
import { messages } from "@/lib/messages";

export const metadata: Metadata = { title: messages.pages.login.title };

/**
 * The login page. The form reads `?next=`, which Next.js requires to sit
 * inside a Suspense boundary.
 *
 * @returns The sign-in form.
 */
export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
