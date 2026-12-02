import { Suspense } from "react";

import { verifySession } from "@/server/session";

/**
 * Verifies the session on a page that loads no data, so it has no `getDb()`
 * call to do it. Not in the layout: layouts don't re-render on navigation.
 *
 * @returns Nothing visible; redirects to the login page without a session.
 */
export function RequireSession() {
  return (
    <Suspense>
      <SessionCheck />
    </Suspense>
  );
}

async function SessionCheck() {
  await verifySession();

  return null;
}
