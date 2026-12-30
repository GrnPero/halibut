// @vitest-environment node
import * as unpdf from "unpdf";
import { afterEach, describe, expect, test, vi } from "vitest";

import type { ResumeFileErrorCode } from "@/features/resumes/server/errors";
import {
  extractResumeText,
  normalizeResumeText,
  type ResumeFile,
} from "@/features/resumes/server/extract-text";
import { config } from "@/server/config";
import {
  MIME_TYPES,
  RESUME_FIXTURE_LINES,
  resumeFile,
} from "@tests/helpers/resume-fixtures";

vi.mock("unpdf", { spy: true });

afterEach(() => {
  vi.clearAllMocks();
});

const bytesOf = (text: string) => new TextEncoder().encode(text);

function expectRejection(file: ResumeFile, code: ResumeFileErrorCode) {
  return expect(extractResumeText(file)).rejects.toMatchObject({
    name: "ResumeFileError",
    code,
  });
}

describe("extractResumeText", () => {
  test.each(["resume.pdf", "resume.docx"] as const)(
    "reads every line of %s in order",
    async (name) => {
      const text = await extractResumeText(resumeFile(name));

      expect(text.split("\n").filter(Boolean)).toEqual(RESUME_FIXTURE_LINES);
    },
  );

  test.each(["", "application/octet-stream"])(
    "goes by the extension when the browser sends type %j",
    async (type) => {
      const file = { ...resumeFile("resume.pdf", type), name: "RESUME.PDF" };

      expect(await extractResumeText(file)).toContain(RESUME_FIXTURE_LINES[0]);
    },
  );

  test("leaves the caller's bytes usable", async () => {
    const file = resumeFile("resume.pdf");
    const size = file.bytes.byteLength;

    await extractResumeText(file);

    expect(file.bytes.byteLength).toBe(size);
  });

  test("rejects an oversize file before parsing it", async () => {
    const bytes = new Uint8Array(config.resumes.maxBytes + 1);

    await expectRejection(
      { name: "resume.pdf", type: MIME_TYPES.pdf, bytes },
      "TOO_LARGE",
    );
    expect(unpdf.extractText).not.toHaveBeenCalled();
  });

  test.each([
    ["resume.txt", "text/plain"],
    ["resume.png", "image/png"],
    ["resume.txt", ""],
    ["resume", ""],
  ])("rejects %s sent as %j", async (name, type) => {
    await expectRejection(
      { name, type, bytes: bytesOf("Sam Example") },
      "UNSUPPORTED_TYPE",
    );
  });

  test.each([
    ["resume.pdf", MIME_TYPES.pdf],
    ["resume.docx", MIME_TYPES.docx],
  ])("rejects a corrupt %s", async (name, type) => {
    await expectRejection(
      { name, type, bytes: bytesOf("not really this format") },
      "UNREADABLE",
    );
  });

  test("rejects a PDF that only holds images", async () => {
    await expectRejection(resumeFile("resume-image-only.pdf"), "NO_TEXT");
  });
});

describe("normalizeResumeText", () => {
  test("tidies whitespace but keeps paragraphs", () => {
    expect(
      normalizeResumeText("  Sam \t Example \r\n\n\n\n Developer\u00a0 \n"),
    ).toBe("Sam Example\n\nDeveloper");
  });

  test("drops NUL and other control characters, which Postgres rejects", () => {
    expect(normalizeResumeText("Sam\u0000 Exam\u0007ple")).toBe("Sam Example");
  });
});
