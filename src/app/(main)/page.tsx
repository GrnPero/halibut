import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { SearchMoreButton } from "@/features/ingestion/components/search-more-button";
import { JobListSkeleton } from "@/features/jobs/components/job-list-skeleton";
import { JobRow } from "@/features/jobs/components/job-row";
import { listJobs } from "@/features/jobs/server/queries";
import { messages } from "@/lib/messages";
import { getDb } from "@/server/db/session-db";

import { searchMore } from "./actions";

export const metadata: Metadata = { title: messages.pages.jobs.title };

/**
 * The Jobs page, the home page: the user's job pool, newest first, and the
 * Search more button that fills it.
 *
 * @returns The Jobs page.
 */
export default function JobsPage() {
  return (
    <>
      <PageHeader
        title={messages.pages.jobs.title}
        actions={<SearchMoreButton action={searchMore} />}
      />
      <Suspense fallback={<JobListSkeleton />}>
        <JobList />
      </Suspense>
    </>
  );
}

async function JobList() {
  const jobs = await listJobs(await getDb());

  if (jobs.length === 0)
    return <p className="py-4 text-muted-foreground">{messages.jobs.empty}</p>;

  return (
    <ul className="divide-y">
      {jobs.map((job) => (
        <JobRow key={job.id} job={job} />
      ))}
    </ul>
  );
}
