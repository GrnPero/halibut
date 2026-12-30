import { Plus } from "lucide-react";
import type { Metadata } from "next";
import { type ReactNode, Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { FetchStatus } from "@/features/ingestion/components/fetch-status";
import { SearchMoreButton } from "@/features/ingestion/components/search-more-button";
import { latestRunsBySource } from "@/features/ingestion/server/queries";
import { JobListSkeleton } from "@/features/jobs/components/job-list-skeleton";
import { JobRow } from "@/features/jobs/components/job-row";
import { UnrankedSection } from "@/features/jobs/components/unranked-section";
import {
  listJobs,
  listRankedJobs,
  listUnrankedJobs,
} from "@/features/jobs/server/queries";
import { ResumeTabs } from "@/features/resumes/components/resume-tabs";
import { UploadResumeDialog } from "@/features/resumes/components/upload-resume-dialog";
import { listResumeTabs } from "@/features/resumes/server/queries";
import { activeTab } from "@/features/resumes/tabs";
import { messages } from "@/lib/messages";
import { config } from "@/server/config";
import { getDb } from "@/server/db/session-db";
import { verifySession } from "@/server/session";

import { searchMore } from "./actions";
import { suggestTerms, uploadResume } from "./resumes/actions";

export const metadata: Metadata = { title: messages.pages.jobs.title };

/**
 * The Jobs page, the home page: one tab per resume with the job pool ranked
 * against it and the jobs that can't be ranked below, and the Search more
 * button that fills the pool, with when each source last fetched. Without a
 * resume, the pool shows newest first.
 *
 * @param props.searchParams - `resume` picks the tab.
 * @returns The Jobs page.
 */
export default function JobsPage({ searchParams }: PageProps<"/">) {
  return (
    <>
      <PageHeader
        title={messages.pages.jobs.title}
        actions={
          <>
            <Suspense fallback={null}>
              <LastFetched />
            </Suspense>
            <SearchMoreButton action={searchMore} />
          </>
        }
      />
      <Suspense fallback={<JobListSkeleton />}>
        <JobFeed searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function LastFetched() {
  const runs = await latestRunsBySource(await getDb());

  return <FetchStatus runs={runs} now={new Date()} />;
}

// Reads the URL and the session, so it renders inside Suspense.
async function JobFeed({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  const { resume: requested } = await searchParams;
  const tabs = await listResumeTabs(await getDb());
  const active = activeTab(tabs, requested);

  if (!active)
    return (
      <>
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border p-4">
          <p>{messages.resumes.prompt}</p>
          <AddResume variant="outline" />
        </div>
        <NewestJobs />
      </>
    );

  return (
    <>
      <ResumeTabs tabs={tabs} activeId={active.id}>
        <AddResume variant="ghost" />
      </ResumeTabs>
      <RankedJobs resumeId={active.id} />
    </>
  );
}

function AddResume({ variant }: { variant: "outline" | "ghost" }) {
  return (
    <UploadResumeDialog
      actions={{ upload: uploadResume, suggestTerms }}
      limits={config.resumes}
      triggerVariant={variant}
    >
      <Plus data-icon="inline-start" />
      {messages.resumes.tabs.add}
    </UploadResumeDialog>
  );
}

async function RankedJobs({ resumeId }: { resumeId: string }) {
  const { userId } = await verifySession();
  const { rankLimit } = config.jobs;
  const db = await getDb();

  const [jobs, { needsDescription, notRankedYet }] = await Promise.all([
    listRankedJobs(db, userId, resumeId, rankLimit),
    listUnrankedJobs(db, userId),
  ]);

  const anyUnranked = needsDescription.length + notRankedYet.length > 0;

  return (
    <>
      {jobs.length === 0 ? (
        <Note>
          {anyUnranked ? messages.jobs.onlyUnranked : messages.jobs.noneRanked}
        </Note>
      ) : (
        <ul className="divide-y">
          {jobs.map(({ matchScore, ...job }) => (
            <JobRow key={job.id} job={job} matchScore={matchScore} />
          ))}
        </ul>
      )}
      {jobs.length >= rankLimit && (
        <Note>{messages.jobs.topOnly(rankLimit)}</Note>
      )}
      <UnrankedSection kind="needsDescription" jobs={needsDescription} />
      <UnrankedSection kind="notRankedYet" jobs={notRankedYet} />
    </>
  );
}

async function NewestJobs() {
  const jobs = await listJobs(await getDb());

  if (jobs.length === 0) return <Note>{messages.jobs.empty}</Note>;

  return (
    <ul className="divide-y">
      {jobs.map((job) => (
        <JobRow key={job.id} job={job} />
      ))}
    </ul>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <p className="py-4 text-muted-foreground">{children}</p>;
}
