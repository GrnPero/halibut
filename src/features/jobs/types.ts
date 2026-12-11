import type { Company, Job } from "@generated/prisma/client";

/** One job as the job list shows it. */
export type JobListItem = Pick<
  Job,
  "id" | "title" | "locationRaw" | "workMode" | "salaryRaw" | "postedAt"
> & { company: Pick<Company, "name"> };
