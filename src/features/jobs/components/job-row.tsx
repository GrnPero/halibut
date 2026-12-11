import type { JobListItem } from "@/features/jobs/types";
import { WorkMode } from "@/lib/enums";
import { messages } from "@/lib/messages";

// Job.postedAt is a calendar date stored as UTC midnight; UTC keeps the day.
const postedDate = new Intl.DateTimeFormat(messages.jobs.locale, {
  dateStyle: "medium",
  timeZone: "UTC",
});

/** Props for {@link JobRow}. */
export type JobRowProps = {
  /** The job to show. */
  job: JobListItem;
};

/**
 * One row of the job list: title, company, where, salary when known, and
 * when it was posted.
 *
 * @param props - The job.
 * @returns The row, as a list item.
 */
export function JobRow({ job }: JobRowProps) {
  const details = [
    locationLabel(job),
    job.salaryRaw,
    job.postedAt && messages.jobs.posted(postedDate.format(job.postedAt)),
  ].filter(Boolean);

  return (
    <li className="flex flex-col gap-1 py-4">
      <p className="font-medium">{job.title}</p>
      <p className="text-muted-foreground">{job.company.name}</p>
      {details.length > 0 && (
        <p className="flex flex-wrap gap-x-4 text-sm text-muted-foreground">
          {details.map((detail) => (
            <span key={detail}>{detail}</span>
          ))}
        </p>
      )}
    </li>
  );
}

// "Pomona, CA · Hybrid", "Remote", or just the location when the mode is unknown.
function locationLabel(job: JobListItem): string | null {
  const mode = WorkMode.safeParse(job.workMode);

  const modeLabel =
    mode.success && mode.data !== "unknown"
      ? messages.jobs.workModes[mode.data]
      : null;

  return [job.locationRaw, modeLabel].filter(Boolean).join(" · ") || null;
}
