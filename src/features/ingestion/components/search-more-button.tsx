"use client";

import Link from "next/link";
import { useActionState } from "react";

import { Button } from "@/components/ui/button";
import { ACCOUNT_PATH } from "@/features/ingestion/larajobs-link";
import { SEARCH_MORE_IDLE } from "@/features/ingestion/search-more";
import type { SearchMoreAction } from "@/features/ingestion/types";
import { messages } from "@/lib/messages";

const text = messages.ingestion.searchMore;

/** Props for {@link SearchMoreButton}. */
export type SearchMoreButtonProps = {
  /** The Search more Server Action. */
  action: SearchMoreAction;
};

/**
 * The Jobs page's Search more button, with the last search's outcome beside it.
 * Nothing is fetched until it's clicked.
 *
 * @param props - The action.
 * @returns The button and its outcome.
 */
export function SearchMoreButton({ action }: SearchMoreButtonProps) {
  const [state, formAction, pending] = useActionState(action, SEARCH_MORE_IDLE);

  const statusLines = [
    state.summary &&
      text.summary(state.summary.inserted, state.summary.duplicates),
    state.alreadyRunning && text.alreadyRunning,
  ].filter(Boolean);

  return (
    <form action={formAction} className="flex items-center gap-3 text-sm">
      {statusLines.length > 0 && (
        <p role="status" className="text-muted-foreground">
          {statusLines.join(" ")}
        </p>
      )}
      {state.notLinked && (
        <Link href={ACCOUNT_PATH} className="underline underline-offset-4">
          {text.notLinked}
        </Link>
      )}
      {state.failed && (
        <p role="alert" className="text-destructive">
          {text.failed}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        {pending ? text.searching : text.button}
      </Button>
    </form>
  );
}
