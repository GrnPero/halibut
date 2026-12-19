import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test } from "vitest";

import { FetchStatus } from "@/features/ingestion/components/fetch-status";
import { ACCOUNT_PATH } from "@/features/ingestion/larajobs-link";
import type { LatestRun } from "@/features/ingestion/types";
import { RunStatus } from "@/lib/enums";
import { messages } from "@/lib/messages";
import { relativeTime } from "@/lib/relative-time";

const text = messages.ingestion.lastFetched;
const names = messages.ingestion.sources;

const NOW = new Date("2026-12-10T12:00:00.000Z");
const HOUR_MS = 60 * 60_000;
const hoursAgo = (hours: number) => new Date(NOW.getTime() - hours * HOUR_MS);

function succeeded(
  source: LatestRun["source"],
  inserted: number,
  hours = 2,
): LatestRun {
  return {
    source,
    status: RunStatus.enum.succeeded,
    finishedAt: hoursAgo(hours),
    inserted,
    error: null,
  };
}

function failed(
  source: LatestRun["source"],
  error: string,
  hours = 2,
): LatestRun {
  return {
    source,
    status: RunStatus.enum.failed,
    finishedAt: hoursAgo(hours),
    inserted: 0,
    error,
  };
}

describe("FetchStatus", () => {
  test("says never fetched before any run", () => {
    render(<FetchStatus runs={[]} now={NOW} />);

    expect(screen.getByText(text.never)).toBeInTheDocument();
  });

  test("shows when it last fetched and each source's new jobs, Larajobs first", () => {
    render(
      <FetchStatus
        runs={[succeeded("jsearch", 12), succeeded("larajobs", 3, 5)]}
        now={NOW}
      />,
    );

    const line = screen.getByTestId("fetch-status");

    // The newest run sets the time.
    expect(line).toHaveTextContent(
      [
        text.when(relativeTime(hoursAgo(2), NOW)),
        `${names.larajobs} ${text.succeeded(3)}`,
        `${names.jsearch} ${text.succeeded(12)}`,
      ].join(text.separator),
    );
  });

  test("a failed source shows failed, with its error in a tooltip", async () => {
    render(
      <FetchStatus
        runs={[
          succeeded("larajobs", 3),
          failed("jsearch", messages.jsearch.missingKey),
        ]}
        now={NOW}
      />,
    );

    const trigger = screen.getByRole("button", {
      name: `${names.jsearch} ${text.failed}`,
    });

    expect(
      screen.queryByText(messages.jsearch.missingKey),
    ).not.toBeInTheDocument();

    await userEvent.setup().hover(trigger);

    expect(
      await screen.findByText(messages.jsearch.missingKey),
    ).toBeInTheDocument();
  });

  test("Larajobs not linked links to the Account page while JSearch shows its jobs", () => {
    render(
      <FetchStatus
        runs={[
          failed("larajobs", messages.larajobs.notLinkedError),
          succeeded("jsearch", 12),
        ]}
        now={NOW}
      />,
    );

    expect(screen.getByTestId("fetch-status")).toHaveTextContent(
      `${names.larajobs} ${text.notLinked}`,
    );
    expect(screen.getByTestId("fetch-status")).toHaveTextContent(
      `${names.jsearch} ${text.succeeded(12)}`,
    );
    expect(screen.getByRole("link", { name: text.notLinked })).toHaveAttribute(
      "href",
      ACCOUNT_PATH,
    );
    expect(
      screen.queryByRole("button", { name: new RegExp(text.failed) }),
    ).not.toBeInTheDocument();
  });
});
