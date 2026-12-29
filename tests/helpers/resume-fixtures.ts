// Halibut: made-up resume files for upload tests. No real person or employer.

import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { ResumeFile } from "@/features/resumes/server/extract-text";

const FIXTURES_DIR = join(process.cwd(), "tests/helpers/fixtures");

/** The MIME types browsers send for resume files. */
export const MIME_TYPES = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
} as const;

/** Text found in both resume.pdf (across its two pages) and resume.docx, in order. */
export const RESUME_FIXTURE_LINES = [
  "Sam Example",
  "Full Stack Developer",
  "Example Co: built scheduling tools with TypeScript and React.",
  "Skills: Laravel, PostgreSQL, Docker",
];

/**
 * Loads a made-up resume as an uploaded file.
 *
 * @param name - The file's name in tests/helpers/fixtures.
 * @param type - The MIME type to claim.
 * @returns The file, ready for extractResumeText.
 */
export function resumeFile(
  name: "resume.pdf" | "resume.docx" | "resume-image-only.pdf",
  type: string = name.endsWith(".pdf") ? MIME_TYPES.pdf : MIME_TYPES.docx,
): ResumeFile {
  return {
    name,
    type,
    bytes: new Uint8Array(readFileSync(join(FIXTURES_DIR, name))),
  };
}
