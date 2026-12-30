"use server";

import { revalidatePath } from "next/cache";

import { jsearchCreditsPerTerm } from "@/features/ingestion/server/queries";
import {
  suggestTermsSchema,
  uploadResumeSchema,
} from "@/features/resumes/schemas";
import { resumeErrorCode } from "@/features/resumes/server/errors";
import {
  extractResumeText,
  toResumeFile,
} from "@/features/resumes/server/extract-text";
import { ResumeService } from "@/features/resumes/server/resume.service";
import { suggestSearchTerms } from "@/features/resumes/server/suggest-search-terms";
import type {
  ResumeErrorCode,
  SuggestTermsResult,
  UploadResumeResult,
} from "@/features/resumes/types";
import { messages } from "@/lib/messages";
import { getDb } from "@/server/db/session-db";
import { embedText } from "@/server/llm/embed";
import { logLlmError } from "@/server/llm/errors";
import { verifySession } from "@/server/session";

/**
 * Saves an uploaded resume with its embedding, then refreshes the Jobs page.
 *
 * @param form - The modal's fields: `file`, `name`, `isPrimary` and any `searchTerms`.
 * @returns The new resume's ID, or why it wasn't saved.
 */
export async function uploadResume(
  form: FormData,
): Promise<UploadResumeResult> {
  const { userId } = await verifySession();

  const input = uploadResumeSchema.safeParse({
    file: form.get("file"),
    name: form.get("name"),
    isPrimary: form.has("isPrimary"),
    searchTerms: form.getAll("searchTerms"),
  });

  if (!input.success)
    return {
      resumeId: null,
      // The schema's messages are error codes.
      error: input.error.issues[0].message as ResumeErrorCode,
    };

  const { file, ...fields } = input.data;

  try {
    const service = new ResumeService(await getDb(), userId, embedText);

    const resumeId = await service.create({
      ...fields,
      file: await toResumeFile(file),
    });

    revalidatePath("/");

    return { resumeId, error: null };
  } catch (error) {
    return { resumeId: null, error: resumeErrorCode(error) };
  }
}

/**
 * Suggests search terms for a picked resume, before it's saved. Makes one
 * small Haiku call and spends no JSearch credits.
 *
 * @param form - The picked `file`.
 * @returns The terms, what each costs per Search more, and any file problem.
 */
export async function suggestTerms(
  form: FormData,
): Promise<SuggestTermsResult> {
  const creditsPerTerm = await jsearchCreditsPerTerm(await getDb());
  const input = suggestTermsSchema.safeParse({ file: form.get("file") });

  if (!input.success)
    return { terms: [], creditsPerTerm, error: "FILE_REQUIRED" };

  let content: string;

  try {
    content = await extractResumeText(await toResumeFile(input.data.file));
  } catch (error) {
    return { terms: [], creditsPerTerm, error: resumeErrorCode(error) };
  }

  try {
    const terms = await suggestSearchTerms(content);

    return { terms, creditsPerTerm, error: null };
  } catch (error) {
    // Only a convenience: the user can type terms, or save without any.
    logLlmError(messages.llm.suggestTermsFailedLog, error);

    return { terms: [], creditsPerTerm, error: null };
  }
}
