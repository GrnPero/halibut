// Halibut: the resume upload limit. Separate from src/server/config.ts because
// next.config.ts needs it too and can't import "server-only" files.

import { positiveIntFromEnv } from "./env";

const BYTES_PER_MB = 1024 * 1024;

// Room for the multipart boundaries and the form's other fields.
const MULTIPART_OVERHEAD_BYTES = 100 * 1024;

/** The largest resume file accepted, in bytes. */
export const RESUME_MAX_BYTES =
  positiveIntFromEnv("RESUME_MAX_MB", 5) * BYTES_PER_MB;

/** The largest Server Action request body, in bytes: a full-size resume plus its form. */
export const UPLOAD_BODY_LIMIT_BYTES =
  RESUME_MAX_BYTES + MULTIPART_OVERHEAD_BYTES;
