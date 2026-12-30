import "server-only";

import mammoth from "mammoth";
import { extractText } from "unpdf";

import { ResumeFileError } from "@/features/resumes/server/errors";
import { config } from "@/server/config";

/** An uploaded resume, read into memory. */
export type ResumeFile = {
  /** The file name, extension included. */
  name: string;
  /** The MIME type the browser sent; may be empty. */
  type: string;
  bytes: Uint8Array;
};

type ResumeFormat = "pdf" | "docx";

const FORMAT_BY_TYPE: Record<string, ResumeFormat> = {
  "application/pdf": "pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
    "docx",
};

// What browsers send when the OS doesn't know the file type.
const UNKNOWN_TYPES = ["", "application/octet-stream"];

const PARSERS: Record<ResumeFormat, (bytes: Uint8Array) => Promise<string>> = {
  pdf: readPdf,
  docx: readDocx,
};

/**
 * Reads the text of an uploaded resume.
 *
 * @param file - The uploaded PDF or DOCX.
 * @returns The text, with its whitespace tidied.
 * @throws ResumeFileError if the file is too large, isn't a PDF or DOCX, can't
 *   be read or has no text.
 */
export async function extractResumeText(file: ResumeFile): Promise<string> {
  if (file.bytes.byteLength > config.resumes.maxBytes)
    throw new ResumeFileError("TOO_LARGE");

  const format = formatOf(file);

  if (!format) throw new ResumeFileError("UNSUPPORTED_TYPE");

  const text = normalizeResumeText(await parse(format, file.bytes));

  if (!text) throw new ResumeFileError("NO_TEXT");

  return text;
}

/**
 * Reads an uploaded file into memory.
 *
 * @param file - The file from the form.
 * @returns The file, ready for {@link extractResumeText}.
 */
export async function toResumeFile(file: File): Promise<ResumeFile> {
  return {
    name: file.name,
    type: file.type,
    bytes: new Uint8Array(await file.arrayBuffer()),
  };
}

/**
 * Tidies extracted text: single spaces, at most one blank line in a row, and
 * no control characters (Postgres rejects NUL in text).
 *
 * @param text - The text as the parser returned it.
 * @returns The tidied text; empty when there was only whitespace.
 */
export function normalizeResumeText(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[^\S\n]+/g, " ")
    .replace(/\p{Cc}/gu, (char) => (char === "\n" ? char : ""))
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function formatOf({ name, type }: ResumeFile): ResumeFormat | null {
  if (!UNKNOWN_TYPES.includes(type)) return FORMAT_BY_TYPE[type] ?? null;

  const extension = name.toLowerCase().split(".").pop();

  return extension === "pdf" || extension === "docx" ? extension : null;
}

async function parse(format: ResumeFormat, bytes: Uint8Array): Promise<string> {
  try {
    return await PARSERS[format](bytes);
  } catch (error) {
    throw new ResumeFileError("UNREADABLE", error);
  }
}

async function readPdf(bytes: Uint8Array): Promise<string> {
  // PDF.js takes ownership of the bytes it's given, so it gets a copy.
  // Verbosity 0 keeps its warnings about the file out of the server log.
  const { text } = await extractText(
    { data: bytes.slice(), verbosity: 0 },
    { mergePages: true },
  );

  return text;
}

async function readDocx(bytes: Uint8Array): Promise<string> {
  const { value } = await mammoth.extractRawText({
    buffer: Buffer.from(bytes),
  });

  return value;
}
