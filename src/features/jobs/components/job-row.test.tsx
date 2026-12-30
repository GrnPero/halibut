import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test } from "vitest";

import { JobRow } from "@/features/jobs/components/job-row";
import type { JobListItem } from "@/features/jobs/types";
import { messages } from "@/lib/messages";

const SALARY = "$150,000 - $170,000 / year";

// Made-up job; no real company or posting.
function job(overrides: Partial<JobListItem> = {}): JobListItem {
  return {
    id: "job-1",
    title: "Senior Laravel Developer",
    company: { name: "Acme Widgets" },
    locationRaw: "Pomona, CA",
    workMode: "onsite",
    salaryRaw: SALARY,
    postedAt: new Date("2026-12-08"),
    ...overrides,
  };
}

function renderRow(item: JobListItem, matchScore?: number) {
  return render(
    <ul>
      <JobRow job={item} matchScore={matchScore} />
    </ul>,
  );
}

describe("JobRow", () => {
  test("shows the title and company", () => {
    renderRow(job());

    expect(screen.getByText("Senior Laravel Developer")).toBeInTheDocument();
    expect(screen.getByText("Acme Widgets")).toBeInTheDocument();
  });

  test("shows the salary when it's known", () => {
    renderRow(job());

    expect(screen.getByText(SALARY)).toBeInTheDocument();
  });

  test("leaves the salary out when it's unknown", () => {
    renderRow(job({ salaryRaw: null }));

    expect(screen.queryByText(SALARY)).not.toBeInTheDocument();
  });

  test("shows Remote after the location for a remote job", () => {
    renderRow(job({ workMode: "remote", locationRaw: "United States" }));

    expect(
      screen.getByText(`United States · ${messages.jobs.workModes.remote}`),
    ).toBeInTheDocument();
  });

  test("shows Remote alone when a remote job has no location", () => {
    renderRow(job({ workMode: "remote", locationRaw: null }));

    expect(
      screen.getByText(messages.jobs.workModes.remote),
    ).toBeInTheDocument();
  });

  test("shows only the location when the work mode is unknown", () => {
    renderRow(job({ workMode: "unknown" }));

    expect(screen.getByText("Pomona, CA")).toBeInTheDocument();
  });

  test("shows the posted date as a calendar date, whatever the time zone", () => {
    renderRow(job({ postedAt: new Date("2026-12-08T00:00:00Z") }));

    expect(
      screen.getByText(messages.jobs.posted("Dec 8, 2026")),
    ).toBeInTheDocument();
  });

  test("leaves the posted date out when it's unknown", () => {
    renderRow(job({ postedAt: null }));

    expect(screen.queryByText(/Posted/)).not.toBeInTheDocument();
  });

  test.each([
    [0.876, 88],
    [1, 100],
    // Cosine similarity can be just over 1 or below 0.
    [1.0000001, 100],
    [-0.2, 0],
  ])("shows a match score of %d as %d percent", (score, percent) => {
    renderRow(job(), score);

    expect(screen.getByText(messages.jobs.match(percent))).toBeInTheDocument();
  });

  test("explains the score in a tooltip", async () => {
    renderRow(job(), 0.5);

    await userEvent.setup().hover(screen.getByText(messages.jobs.match(50)));

    expect(
      await screen.findByText(messages.jobs.matchHint),
    ).toBeInTheDocument();
  });

  test("shows no score in an unranked list", () => {
    renderRow(job());

    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
  });
});
