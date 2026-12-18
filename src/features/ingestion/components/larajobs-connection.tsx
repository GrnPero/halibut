"use client";

import { useActionState } from "react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { LarajobsLinkResult } from "@/features/ingestion/schemas";
import type { LinkLarajobsAction } from "@/features/ingestion/types";
import { messages } from "@/lib/messages";

/** Props for {@link LarajobsConnection}. */
export type LarajobsConnectionProps = {
  /** Whether the user has working Larajobs tokens. */
  linked: boolean;
  /** How the last link attempt ended, from the callback; null when there was none. */
  result: LarajobsLinkResult | null;
  /** The Link Larajobs Server Action. */
  action: LinkLarajobsAction;
};

/**
 * The Account page's Larajobs card: whether it's linked, the last link
 * result, and a button that starts linking.
 *
 * @param props - The link status, last result and action.
 * @returns The card.
 */
export function LarajobsConnection({
  linked,
  result,
  action,
}: LarajobsConnectionProps) {
  const [state, formAction, pending] = useActionState(action, { error: null });

  return (
    <Card>
      <CardHeader>
        <CardTitle>{messages.larajobs.heading}</CardTitle>
        <CardDescription>{messages.larajobs.description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        <p>{linked ? messages.larajobs.linked : messages.larajobs.notLinked}</p>
        {result && (
          <p role="status" className="text-muted-foreground">
            {messages.larajobs.results[result]}
          </p>
        )}
        {state.error && (
          <p role="alert" className="text-destructive">
            {state.error}
          </p>
        )}
      </CardContent>
      <CardFooter>
        <form action={formAction}>
          <Button type="submit" disabled={pending}>
            {pending
              ? messages.larajobs.linking
              : linked
                ? messages.larajobs.relink
                : messages.larajobs.link}
          </Button>
        </form>
      </CardFooter>
    </Card>
  );
}
