"use client";

import { X } from "lucide-react";
import { type KeyboardEvent, useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldTitle } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { uniqueTerms } from "@/features/resumes/search-terms";
import { messages } from "@/lib/messages";

const text = messages.resumes.searchTerms;

/** Props for {@link SearchTermsField}. */
export type SearchTermsFieldProps = {
  terms: string[];
  onChange: (terms: string[]) => void;
  /** JSearch credits one term spends per Search more; null hides the cost. */
  creditsPerTerm: number | null;
  /** Whether suggestions are still on their way. */
  suggesting: boolean;
};

/**
 * The resume's search terms as editable chips, with what they cost to search.
 *
 * @param props - The terms, their setter, the cost and the pending state.
 * @returns The field.
 */
export function SearchTermsField({
  terms,
  onChange,
  creditsPerTerm,
  suggesting,
}: SearchTermsFieldProps) {
  const titleId = useId();
  const [draft, setDraft] = useState("");

  const edit = (index: number, value: string) =>
    onChange(terms.map((term, i) => (i === index ? value : term)));

  function addDraft() {
    onChange(uniqueTerms([...terms, draft]));
    setDraft("");
  }

  const count = uniqueTerms(terms).length;

  return (
    <Field aria-labelledby={titleId}>
      <FieldTitle id={titleId}>{text.label}</FieldTitle>
      {suggesting ? (
        <p role="status" className="text-sm text-muted-foreground">
          {text.suggesting}
        </p>
      ) : (
        <>
          {terms.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {/* Index keys: a chip keeps its focus while its text changes. */}
              {terms.map((term, index) => (
                <li key={index} className="flex items-center">
                  <Input
                    aria-label={text.termLabel}
                    value={term}
                    onChange={(event) => edit(index, event.target.value)}
                    onBlur={() => onChange(uniqueTerms(terms))}
                    onKeyDown={blurOnEnter}
                    className="field-sizing-content w-auto max-w-56 rounded-r-none"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label={text.remove(term)}
                    onClick={() =>
                      onChange(terms.filter((_, i) => i !== index))
                    }
                    className="rounded-l-none border-l-0"
                  >
                    <X />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <Input
            aria-label={text.addLabel}
            placeholder={text.addLabel}
            value={draft}
            autoComplete="off"
            onChange={(event) => setDraft(event.target.value)}
            // Also on blur, so clicking Save doesn't drop a half-added term.
            onBlur={addDraft}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;

              event.preventDefault();
              addDraft();
            }}
          />
          <FieldDescription>{describe(count, creditsPerTerm)}</FieldDescription>
        </>
      )}
    </Field>
  );
}

// Enter finishes the edit instead of submitting the modal.
function blurOnEnter(event: KeyboardEvent<HTMLInputElement>) {
  if (event.key !== "Enter") return;

  event.preventDefault();
  event.currentTarget.blur();
}

function describe(count: number, creditsPerTerm: number | null): string | null {
  if (count === 0) return text.empty;

  return creditsPerTerm === null
    ? null
    : text.cost(count, count * creditsPerTerm);
}
