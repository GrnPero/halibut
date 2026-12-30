"use client";

import { unstable_rethrow } from "next/navigation";
import { useRef, useState } from "react";

import type {
  ResumeErrorCode,
  SuggestTermsAction,
  SuggestTermsResult,
} from "@/features/resumes/types";

/** What {@link useSuggestedTerms} gives the modal. */
export type SuggestedTerms = {
  terms: string[];
  setTerms: (terms: string[]) => void;
  /** Null until the first answer, or when the request failed. */
  creditsPerTerm: number | null;
  suggesting: boolean;
  /** Fetches terms for a file, replacing the current ones. */
  suggest: (file: File) => Promise<void>;
  /** Clears everything and ignores any answer still on its way. */
  reset: () => void;
};

/**
 * Holds the modal's search terms and fetches suggestions for the picked file.
 * Only the newest file's answer counts.
 *
 * @param action - The suggest Server Action.
 * @param onError - Called when the file itself can't be used.
 * @returns The terms, their state and the functions to change them.
 */
export function useSuggestedTerms(
  action: SuggestTermsAction,
  onError: (error: ResumeErrorCode) => void,
): SuggestedTerms {
  const [terms, setTerms] = useState<string[]>([]);
  const [creditsPerTerm, setCreditsPerTerm] = useState<number | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const currentFile = useRef<File | null>(null);

  function reset() {
    currentFile.current = null;
    setTerms([]);
    setCreditsPerTerm(null);
    setSuggesting(false);
  }

  async function suggest(file: File) {
    reset();
    currentFile.current = file;
    setSuggesting(true);

    const result = await request(action, file);

    // Another file was picked, or the modal closed, while waiting.
    if (currentFile.current !== file) return;

    setTerms(result.terms);
    setCreditsPerTerm(result.creditsPerTerm);
    setSuggesting(false);

    if (result.error) onError(result.error);
  }

  return { terms, setTerms, creditsPerTerm, suggesting, suggest, reset };
}

// A failed request leaves the terms empty; the resume can still be saved.
async function request(
  action: SuggestTermsAction,
  file: File,
): Promise<SuggestTermsResult> {
  const form = new FormData();

  form.set("file", file);

  try {
    return await action(form);
  } catch (error) {
    // Lets the redirect to the login page through when the session expired.
    unstable_rethrow(error);

    return { terms: [], creditsPerTerm: null, error: null };
  }
}
