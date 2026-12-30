"use server";

import { revalidatePath } from "next/cache";

import { uploadResumeSchema } from "@/features/resumes/schemas";
import { resumeErrorCode } from "@/features/resumes/server/errors";
import { ResumeService } from "@/features/resumes/server/resume.service";
import type {
  ResumeErrorCode,
  UploadResumeResult,
} from "@/features/resumes/types";
import { getDb } from "@/server/db/session-db";
import { embedText } from "@/server/llm/embed";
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
      file: {
        name: file.name,
        type: file.type,
        bytes: new Uint8Array(await file.arrayBuffer()),
      },
    });

    revalidatePath("/");

    return { resumeId, error: null };
  } catch (error) {
    return { resumeId: null, error: resumeErrorCode(error) };
  }
}
