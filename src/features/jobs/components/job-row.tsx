import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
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
  /** Its cosine similarity to the active resume; left out of unranked lists. */
  matchScore?: number;
};

/**
 * One row of the job list: title, company, where, salary when known, and
 * when it was posted. In a ranked list, also how well it matches.
 *
 * @param props - The job and its score.
 * @returns The row, as a list item.
 */
export function JobRow({ job, matchScore }: JobRowProps) {
  const details = [
    locationLabel(job),
    job.salaryRaw,
    job.postedAt && messages.jobs.posted(postedDate.format(job.postedAt)),
  ].filter(Boolean);

  return (
    <li className="flex flex-col gap-1 py-4">
      <div className="flex items-baseline justify-between gap-4">
        <p className="font-medium">{job.title}</p>
        {matchScore !== undefined && <MatchScore score={matchScore} />}
      </div>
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

function MatchScore({ score }: { score: number }) {
  // Cosine similarity can land just over 1, or below 0.
  const percent = Math.round(Math.min(Math.max(score, 0), 1) * 100);

  return (
    <Tooltip>
      <TooltipTrigger className="shrink-0 cursor-help text-sm text-muted-foreground tabular-nums">
        {messages.jobs.match(percent)}
      </TooltipTrigger>
      <TooltipContent>{messages.jobs.matchHint}</TooltipContent>
    </Tooltip>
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
