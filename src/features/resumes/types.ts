import type { ResumeFileErrorCode } from "@/features/resumes/server/errors";

/** Why a resume wasn't saved; keys of `messages.resumes.errors`. */
export type ResumeErrorCode =
  | ResumeFileErrorCode
  | "FILE_REQUIRED"
  | "NAME_REQUIRED"
  | "NAME_TOO_LONG"
  | "NAME_TAKEN"
  | "EMBEDDING_FAILED"
  | "SAVE_FAILED";

/** What the upload Server Action hands back: the new resume's ID, or an error. */
export type UploadResumeResult =
  | { resumeId: string; error: null }
  | { resumeId: null; error: ResumeErrorCode };

/** The upload Server Action, as the modal calls it. */
export type UploadResumeAction = (
  form: FormData,
) => Promise<UploadResumeResult>;

/** The limits the modal checks before sending anything. */
export type UploadLimits = { maxBytes: number; nameMaxLength: number };
