import { ChevronRight } from "lucide-react";

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { JobRow } from "@/features/jobs/components/job-row";
import type { JobListItem, UnrankedJobLists } from "@/features/jobs/types";
import { messages } from "@/lib/messages";

/** Props for {@link UnrankedSection}. */
export type UnrankedSectionProps = {
  /** Why these jobs aren't ranked; picks the heading. */
  kind: keyof UnrankedJobLists;
  /** The jobs, in the order to show them. */
  jobs: readonly JobListItem[];
};

/**
 * A closed-by-default section of jobs that can't be ranked, with their count
 * in the heading.
 *
 * @param props - The kind of section and its jobs.
 * @returns The section, or nothing when it has no jobs.
 */
export function UnrankedSection({ kind, jobs }: UnrankedSectionProps) {
  if (jobs.length === 0) return null;

  return (
    <Collapsible className="border-t">
      <h2>
        <CollapsibleTrigger className="group flex w-full items-center gap-2 py-4 text-left font-medium">
          <ChevronRight
            aria-hidden="true"
            className="size-4 text-muted-foreground transition-transform group-data-panel-open:rotate-90"
          />
          {messages.jobs.unranked[kind](jobs.length)}
        </CollapsibleTrigger>
      </h2>
      <CollapsibleContent>
        <ul className="divide-y">
          {jobs.map((job) => (
            <JobRow key={job.id} job={job} />
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  );
}
