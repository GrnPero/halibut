import "server-only";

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
