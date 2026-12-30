import "server-only";

import type { ResumeErrorCode } from "@/features/resumes/types";
import { messages } from "@/lib/messages";

/**
 * Why a resume file was rejected. UNREADABLE covers corrupt and
 * password-protected files; NO_TEXT is usually a scan.
 */
export type ResumeFileErrorCode =
  "TOO_LARGE" | "UNSUPPORTED_TYPE" | "UNREADABLE" | "NO_TEXT";

/** An uploaded resume whose text can't be used. */
export class ResumeFileError extends Error {
  /**
   * @param code - Why the file was rejected.
   * @param parserError - What the parser threw. Only its name is kept, since
   *   its message can quote the resume and end up in a log.
   */
  constructor(
    readonly code: ResumeFileErrorCode,
    parserError?: unknown,
  ) {
    const reason = parserError instanceof Error ? ` (${parserError.name})` : "";

    super(`Resume file rejected: ${code}${reason}`);
    this.name = "ResumeFileError";
  }
}

/** A readable resume that couldn't be saved. */
export class ResumeError extends Error {
  /**
   * @param code - Why it wasn't saved.
   */
  constructor(readonly code: "NAME_TAKEN" | "EMBEDDING_FAILED") {
    super(`Resume not saved: ${code}`);
    this.name = "ResumeError";
  }
}

/**
 * Turns what an upload threw into the code to show. An unexpected error is
 * logged by name only: a database error's message can quote the resume.
 *
 * @param error - What the upload threw.
 * @returns The error code.
 */
export function resumeErrorCode(error: unknown): ResumeErrorCode {
  if (error instanceof ResumeFileError || error instanceof ResumeError)
    return error.code;

  console.error(
    messages.resumes.saveFailedLog,
    error instanceof Error ? error.name : typeof error,
  );

  return "SAVE_FAILED";
}
