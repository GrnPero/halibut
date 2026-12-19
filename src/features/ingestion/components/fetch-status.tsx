import Link from "next/link";
import { Fragment, type ReactNode } from "react";

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { ACCOUNT_PATH } from "@/features/ingestion/larajobs-link";
import type { LatestRun } from "@/features/ingestion/types";
import { RunStatus, SourceKind } from "@/lib/enums";
import { messages } from "@/lib/messages";
import { relativeTime } from "@/lib/relative-time";

const text = messages.ingestion.lastFetched;
const names = messages.ingestion.sources;

/** Display order: the order of `messages.ingestion.sources`. */
const ORDER = Object.keys(names);

/** Props for {@link FetchStatus}. */
export type FetchStatusProps = {
  /** Each source's newest finished run. */
  runs: readonly LatestRun[];
  /** The current time, for "2h ago". */
  now: Date;
};

/**
 * The line beside Search more: when the sources last fetched, and how each
 * one did. A failed source shows its error in a tooltip; an unlinked Larajobs
 * links to the Account page.
 *
 * @param props - The runs and the current time.
 * @returns The status line.
 */
export function FetchStatus({ runs, now }: FetchStatusProps) {
  if (runs.length === 0)
    return (
      <p data-testid="fetch-status" className="text-sm text-muted-foreground">
        {text.never}
      </p>
    );

  const sorted = [...runs].sort(
    (a, b) => ORDER.indexOf(a.source) - ORDER.indexOf(b.source),
  );

  const newest = Math.max(...runs.map((run) => run.finishedAt?.getTime() ?? 0));

  const parts: ReactNode[] = [
    text.when(relativeTime(new Date(newest), now)),
    ...sorted.map((run) => <SourceResult key={run.source} run={run} />),
  ];

  return (
    <TooltipProvider>
      <p data-testid="fetch-status" className="text-sm text-muted-foreground">
        {parts.map((part, index) => (
          <Fragment key={index}>
            {index > 0 && text.separator}
            {part}
          </Fragment>
        ))}
      </p>
    </TooltipProvider>
  );
}

function SourceResult({ run }: { run: LatestRun }) {
  const source = SourceKind.safeParse(run.source);
  const name = source.success ? names[source.data] : run.source;

  if (run.status === RunStatus.enum.succeeded)
    return (
      <span>
        {name} {text.succeeded(run.inserted)}
      </span>
    );

  // Larajobs' not-linked error carries this exact message.
  if (run.error === messages.larajobs.notLinkedError)
    return (
      <span>
        {name}{" "}
        <Link href={ACCOUNT_PATH} className="underline underline-offset-4">
          {text.notLinked}
        </Link>
      </span>
    );

  return (
    <Tooltip>
      <TooltipTrigger className="cursor-help text-destructive underline decoration-dotted underline-offset-4">
        {name} {text.failed}
      </TooltipTrigger>
      <TooltipContent>
        {run.error ?? messages.ingestion.unknownError}
      </TooltipContent>
    </Tooltip>
  );
}
