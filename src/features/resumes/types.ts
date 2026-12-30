import type { Resume } from "@generated/prisma/client";

import type { ResumeFileErrorCode } from "@/features/resumes/server/errors";

/** A resume as a tab on the Jobs page. */
export type ResumeTab = Pick<Resume, "id" | "label">;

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

/** What the suggest Server Action hands back for a picked file. */
export type SuggestTermsResult = {
  /** Empty when the model failed; the resume can still be saved. */
  terms: string[];
  /** JSearch credits one term spends per Search more; null when unknown. */
  creditsPerTerm: number | null;
  /** What's wrong with the file, if anything. */
  error: ResumeErrorCode | null;
};

/** The suggest Server Action, as the modal calls it. */
export type SuggestTermsAction = (
  form: FormData,
) => Promise<SuggestTermsResult>;

/** The Server Actions the modal calls. */
export type ResumeActions = {
  upload: UploadResumeAction;
  suggestTerms: SuggestTermsAction;
};

/** The limits the modal checks before sending anything. */
export type UploadLimits = { maxBytes: number; nameMaxLength: number };
