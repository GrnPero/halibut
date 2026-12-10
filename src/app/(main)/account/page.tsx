import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { LarajobsConnection } from "@/features/ingestion/components/larajobs-connection";
import {
  LINK_RESULT_PARAM,
  parseLinkResult,
} from "@/features/ingestion/larajobs-link";
import { larajobsOAuthFor } from "@/features/ingestion/server/larajobs/larajobs-oauth.factory";
import { messages } from "@/lib/messages";
import { getDb } from "@/server/db/session-db";

import { linkLarajobs } from "./actions";

export const metadata: Metadata = { title: messages.pages.account.title };

/**
 * The Account page: links the job sources that need the user's own login.
 *
 * @param props.searchParams - Carries the Larajobs link result after the callback.
 * @returns The Account page.
 */
export default function AccountPage({ searchParams }: PageProps<"/account">) {
  return (
    <>
      <PageHeader title={messages.pages.account.title} />
      <Suspense>
        <LarajobsSection searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function LarajobsSection({
  searchParams,
}: Pick<PageProps<"/account">, "searchParams">) {
  const service = await larajobsOAuthFor(await getDb());
  const linked = await service.isLinked();
  const result = parseLinkResult((await searchParams)[LINK_RESULT_PARAM]);

  return (
    <LarajobsConnection linked={linked} result={result} action={linkLarajobs} />
  );
}
