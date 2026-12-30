import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test } from "vitest";

import { UnrankedSection } from "@/features/jobs/components/unranked-section";
import type { JobListItem } from "@/features/jobs/types";
import { messages } from "@/lib/messages";

// Made-up jobs; no real company or posting.
const jobs: JobListItem[] = ["Laravel Developer", "PHP Developer"].map(
  (title) => ({
    id: title,
    title,
    company: { name: "Acme Widgets" },
    locationRaw: "Pomona, CA",
    workMode: "onsite",
    salaryRaw: null,
    postedAt: null,
  }),
);

describe("UnrankedSection", () => {
  test.each(["needsDescription", "notRankedYet"] as const)(
    "names the %s section with its job count",
    (kind) => {
      render(<UnrankedSection kind={kind} jobs={jobs} />);

      expect(
        screen.getByRole("button", {
          name: messages.jobs.unranked[kind](jobs.length),
        }),
      ).toBeInTheDocument();
    },
  );

  test("starts closed, and opens and closes on click", async () => {
    const browser = userEvent.setup();

    render(<UnrankedSection kind="needsDescription" jobs={jobs} />);

    const trigger = screen.getByRole("button");

    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText(jobs[0].title)).not.toBeInTheDocument();

    await browser.click(trigger);

    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(
      screen.getAllByRole("listitem").map((row) => row.textContent),
    ).toEqual(jobs.map((job) => expect.stringContaining(job.title)));

    await browser.click(trigger);

    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  test("shows no match score on its rows", async () => {
    render(<UnrankedSection kind="notRankedYet" jobs={jobs} />);

    await userEvent.setup().click(screen.getByRole("button"));

    expect(screen.getByText(jobs[0].title)).toBeInTheDocument();
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
  });

  test("shows nothing when it has no jobs", () => {
    const { container } = render(
      <UnrankedSection kind="needsDescription" jobs={[]} />,
    );

    expect(container).toBeEmptyDOMElement();
  });
});
