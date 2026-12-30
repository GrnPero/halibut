import type { Company, Job } from "@generated/prisma/client";

/** One job as the job list shows it. */
export type JobListItem = Pick<
  Job,
  "id" | "title" | "locationRaw" | "workMode" | "salaryRaw" | "postedAt"
> & { company: Pick<Company, "name"> };

/** A job in a resume's ranked list, with its cosine similarity to the resume. */
export type RankedJobListItem = JobListItem & { matchScore: number };
