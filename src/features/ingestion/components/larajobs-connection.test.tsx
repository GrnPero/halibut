import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";

import { LarajobsConnection } from "@/features/ingestion/components/larajobs-connection";
import type { LinkLarajobsAction } from "@/features/ingestion/types";
import { messages } from "@/lib/messages";

const noop: LinkLarajobsAction = async () => ({ error: null });

describe("LarajobsConnection", () => {
  test("offers to link when not linked", () => {
    render(<LarajobsConnection linked={false} result={null} action={noop} />);

    expect(screen.getByText(messages.larajobs.notLinked)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: messages.larajobs.link }),
    ).toBeInTheDocument();
  });

  test("offers to link again when linked", () => {
    render(<LarajobsConnection linked result={null} action={noop} />);

    expect(screen.getByText(messages.larajobs.linked)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: messages.larajobs.relink }),
    ).toBeInTheDocument();
  });

  test("shows how the last link attempt ended", () => {
    render(
      <LarajobsConnection
        linked={false}
        result="state_mismatch"
        action={noop}
      />,
    );

    expect(screen.getByRole("status")).toHaveTextContent(
      messages.larajobs.results.state_mismatch,
    );
  });

  test("shows the action's error", async () => {
    const action = vi.fn<LinkLarajobsAction>(async () => ({
      error: messages.larajobs.startFailed,
    }));

    render(<LarajobsConnection linked={false} result={null} action={action} />);
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: messages.larajobs.link }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      messages.larajobs.startFailed,
    );
  });
});
