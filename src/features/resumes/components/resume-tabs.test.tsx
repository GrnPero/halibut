import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { ResumeTabs } from "@/features/resumes/components/resume-tabs";
import { resumeTabPath } from "@/features/resumes/tabs";

const tabs = [
  { id: "id-primary", label: "Laravel" },
  { id: "id-other", label: "AI" },
];

function renderTabs() {
  render(
    <ResumeTabs tabs={tabs} activeId="id-other">
      <button type="button">Add</button>
    </ResumeTabs>,
  );
}

describe("ResumeTabs", () => {
  test("links each resume to its tab, in the order given", () => {
    renderTabs();

    const links = screen.getAllByRole("link");

    expect(links.map((link) => link.textContent)).toEqual(["Laravel", "AI"]);
    expect(links.map((link) => link.getAttribute("href"))).toEqual(
      tabs.map((tab) => resumeTabPath(tab.id)),
    );
  });

  test("marks only the active tab as current", () => {
    renderTabs();

    expect(screen.getByRole("link", { name: "AI" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Laravel" })).not.toHaveAttribute(
      "aria-current",
    );
  });

  test("puts the add button after the tabs", () => {
    renderTabs();

    const items = screen.getAllByRole("listitem");

    expect(items.at(-1)).toContainElement(
      screen.getByRole("button", { name: "Add" }),
    );
  });
});
