import { Skeleton } from "@/components/ui/skeleton";
import { messages } from "@/lib/messages";

// Enough placeholder rows to fill the first screen.
const PLACEHOLDER_ROWS = 5;

/**
 * Placeholder rows shown while the job list loads.
 *
 * @returns The skeleton list.
 */
export function JobListSkeleton() {
  return (
    <ul
      aria-busy="true"
      aria-label={messages.jobs.loading}
      className="divide-y"
    >
      {Array.from({ length: PLACEHOLDER_ROWS }, (_, i) => (
        <li key={i} className="flex flex-col gap-2 py-4">
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-4 w-1/5" />
          <Skeleton className="h-3 w-1/2" />
        </li>
      ))}
    </ul>
  );
}
