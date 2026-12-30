import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, test, vi } from "vitest";

import { SearchTermsField } from "@/features/resumes/components/search-terms-field";
import { messages } from "@/lib/messages";

const text = messages.resumes.searchTerms;
const CREDITS_PER_TERM = 3;

// Holds the terms like the modal does.
function Harness({
  initial,
  creditsPerTerm,
}: {
  initial: string[];
  creditsPerTerm: number | null;
}) {
  const [terms, setTerms] = useState(initial);

  return (
    <SearchTermsField
      terms={terms}
      onChange={setTerms}
      creditsPerTerm={creditsPerTerm}
      suggesting={false}
    />
  );
}

function renderField(
  initial: string[],
  creditsPerTerm: number | null = CREDITS_PER_TERM,
) {
  render(<Harness initial={initial} creditsPerTerm={creditsPerTerm} />);

  return userEvent.setup();
}

const shownTerms = () =>
  screen
    .queryAllByRole<HTMLInputElement>("textbox", { name: text.termLabel })
    .map((input) => input.value);

const addInput = () => screen.getByRole("textbox", { name: text.addLabel });

describe("SearchTermsField", () => {
  test("shows what the terms cost per Search more", () => {
    renderField(["laravel developer", "react developer"]);

    expect(screen.getByText(text.cost(2, 6))).toBeInTheDocument();
  });

  test("leaves the cost out when it isn't known", () => {
    renderField(["laravel developer"], null);

    expect(screen.queryByText(/credit/)).not.toBeInTheDocument();
  });

  test("adds a term on Enter, updating the cost", async () => {
    const user = renderField(["laravel developer"]);

    await user.type(addInput(), " php developer {Enter}");

    expect(shownTerms()).toEqual(["laravel developer", "php developer"]);
    expect(addInput()).toHaveValue("");
    expect(screen.getByText(text.cost(2, 6))).toBeInTheDocument();
  });

  test("adds a typed term when the field loses focus, so Save doesn't drop it", async () => {
    const user = renderField([]);

    await user.type(addInput(), "php developer");
    await user.tab();

    expect(shownTerms()).toEqual(["php developer"]);
  });

  test("ignores a repeated term", async () => {
    const user = renderField(["laravel developer"]);

    await user.type(addInput(), "Laravel Developer{Enter}");

    expect(shownTerms()).toEqual(["laravel developer"]);
  });

  test("edits a term, and drops it when emptied", async () => {
    const user = renderField(["laravel", "react"]);
    const [first] = screen.getAllByRole("textbox", { name: text.termLabel });

    await user.type(first, " developer{Enter}");

    expect(shownTerms()).toEqual(["laravel developer", "react"]);

    await user.clear(first);
    await user.tab();

    expect(shownTerms()).toEqual(["react"]);
  });

  test("removes a term", async () => {
    const user = renderField(["laravel developer", "react developer"]);

    await user.click(
      screen.getByRole("button", { name: text.remove("laravel developer") }),
    );

    expect(shownTerms()).toEqual(["react developer"]);
  });

  test("says so when there are no terms", () => {
    renderField([]);

    expect(screen.getByText(text.empty)).toBeInTheDocument();
  });

  test("shows only a status while suggesting", () => {
    render(
      <SearchTermsField
        terms={[]}
        onChange={vi.fn()}
        creditsPerTerm={null}
        suggesting
      />,
    );

    expect(screen.getByRole("status")).toHaveTextContent(text.suggesting);
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });
});
