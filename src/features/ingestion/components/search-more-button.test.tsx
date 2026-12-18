import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test } from "vitest";

import { SearchMoreButton } from "@/features/ingestion/components/search-more-button";
import { ACCOUNT_PATH } from "@/features/ingestion/larajobs-link";
import { SEARCH_MORE_IDLE } from "@/features/ingestion/search-more";
import type {
  SearchMoreAction,
  SearchMoreState,
} from "@/features/ingestion/types";
import { messages } from "@/lib/messages";

const text = messages.ingestion.searchMore;

// Renders the button with an action that returns `state`, then clicks it.
async function clickWith(state: SearchMoreState) {
  const action: SearchMoreAction = async () => state;

  render(<SearchMoreButton action={action} />);
  await userEvent
    .setup()
    .click(screen.getByRole("button", { name: text.button }));
}

describe("SearchMoreButton", () => {
  test("shows only the button before the first click", () => {
    render(<SearchMoreButton action={async () => SEARCH_MORE_IDLE} />);

    expect(screen.getByRole("button", { name: text.button })).toBeEnabled();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  test("shows the pending state while searching", async () => {
    const { promise, resolve } = Promise.withResolvers<SearchMoreState>();
    const action: SearchMoreAction = () => promise;

    render(<SearchMoreButton action={action} />);
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: text.button }));

    expect(
      await screen.findByRole("button", { name: text.searching }),
    ).toBeDisabled();

    // React holds later actions until this one settles, so let it finish.
    resolve(SEARCH_MORE_IDLE);

    expect(
      await screen.findByRole("button", { name: text.button }),
    ).toBeEnabled();
  });

  test("shows how many jobs were new and already found", async () => {
    await clickWith({
      ...SEARCH_MORE_IDLE,
      summary: { inserted: 3, duplicates: 2 },
    });

    expect(await screen.findByRole("status")).toHaveTextContent(
      text.summary(3, 2),
    );
  });

  test("links to the Account page when Larajobs isn't linked", async () => {
    await clickWith({ ...SEARCH_MORE_IDLE, notLinked: true });

    expect(
      await screen.findByRole("link", { name: text.notLinked }),
    ).toHaveAttribute("href", ACCOUNT_PATH);
  });

  test("shows a generic error when a source failed", async () => {
    await clickWith({ ...SEARCH_MORE_IDLE, failed: true });

    expect(await screen.findByRole("alert")).toHaveTextContent(text.failed);
  });

  test("says so when a search is already running", async () => {
    await clickWith({ ...SEARCH_MORE_IDLE, alreadyRunning: true });

    expect(await screen.findByRole("status")).toHaveTextContent(
      text.alreadyRunning,
    );
  });
});
