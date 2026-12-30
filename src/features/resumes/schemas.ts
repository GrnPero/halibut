import { z } from "zod";

import type { ResumeErrorCode } from "@/features/resumes/types";
import { config } from "@/server/config";

// Each rule's message is the error code the modal looks up.
const code = (value: ResumeErrorCode) => value;

/**
 * Input for uploading a resume (≈ a Laravel Form Request's rules). The file's
 * size, type and contents are checked by `extractResumeText`.
 */
export const uploadResumeSchema = z.object({
  file: z
    .instanceof(File, { error: code("FILE_REQUIRED") })
    // An empty file input submits a nameless file.
    .refine((file) => file.name !== "", code("FILE_REQUIRED")),
  name: z
    .string(code("NAME_REQUIRED"))
    .trim()
    .min(1, code("NAME_REQUIRED"))
    .max(config.resumes.nameMaxLength, code("NAME_TOO_LONG")),
  isPrimary: z.boolean(),
  searchTerms: z.array(z.string().trim()).transform(uniqueTerms),
});

function uniqueTerms(terms: string[]): string[] {
  const byKey = new Map<string, string>();

  for (const term of terms) {
    const key = term.toLowerCase();

    if (term && !byKey.has(key)) byKey.set(key, term);
  }

  return [...byKey.values()];
}
