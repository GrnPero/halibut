import type { Company, Job } from "@generated/prisma/client";

/** One job as the job list shows it. */
export type JobListItem = Pick<
  Job,
  "id" | "title" | "locationRaw" | "workMode" | "salaryRaw" | "postedAt"
> & { company: Pick<Company, "name"> };

/** A job in a resume's ranked list, with its cosine similarity to the resume. */
export type RankedJobListItem = JobListItem & { matchScore: number };

/** The visible jobs that can't be ranked, by what they're missing. */
export type UnrankedJobLists = {
  /** No description, so there's nothing to embed. */
  needsDescription: JobListItem[];
  /** A description, but no embedding yet. */
  notRankedYet: JobListItem[];
};
