import "server-only";

import { Prisma } from "@generated/prisma/client";

import { ResumeError } from "@/features/resumes/server/errors";
import {
  extractResumeText,
  type ResumeFile,
} from "@/features/resumes/server/extract-text";
import { messages } from "@/lib/messages";
import type { ScopedDb } from "@/server/db/scope/scoped-db";
import { setResumeEmbedding } from "@/server/db/vectors";
import { logLlmError } from "@/server/llm/errors";

// Prisma's code for a broken unique constraint.
const UNIQUE_VIOLATION = "P2002";

/** Turns one text into its vector (`embedText`, or a test's fake). */
export type TextEmbedder = (text: string) => Promise<number[]>;

/** A resume to save, already validated by `uploadResumeSchema`. */
export type NewResume = {
  name: string;
  file: ResumeFile;
  isPrimary: boolean;
  searchTerms: string[];
};

/** Saves one user's resumes. */
export class ResumeService {
  /**
   * @param db - The user's scoped client.
   * @param userId - The same user; the vector SQL filters on it.
   * @param embed - The embedder (`embedText` in the app).
   */
  constructor(
    private readonly db: ScopedDb,
    private readonly userId: string,
    private readonly embed: TextEmbedder,
  ) {}

  /**
   * Reads, embeds and saves a resume. The user's first resume is always the
   * primary; a new primary replaces the old one. On any failure nothing is saved.
   *
   * @param input - The resume.
   * @returns The new resume's ID.
   * @throws ResumeFileError if the file can't be used.
   * @throws ResumeError if the name is taken or the embedding fails.
   */
  async create(input: NewResume): Promise<string> {
    const content = await extractResumeText(input.file);

    await this.assertNameIsFree(input.name);

    // A network call, so it stays outside the transaction.
    const vector = await this.embedContent(content);

    try {
      return await this.save(input, content, vector);
    } catch (error) {
      // The same name was saved while this one was embedding.
      if (isUniqueViolation(error)) throw new ResumeError("NAME_TAKEN");

      throw error;
    }
  }

  private async assertNameIsFree(name: string): Promise<void> {
    const taken = await this.db.resume.findFirst({
      where: { label: name },
      select: { id: true },
    });

    if (taken) throw new ResumeError("NAME_TAKEN");
  }

  private async embedContent(content: string): Promise<number[]> {
    try {
      return await this.embed(content);
    } catch (error) {
      logLlmError(messages.llm.resumeEmbeddingFailedLog, error);

      throw new ResumeError("EMBEDDING_FAILED");
    }
  }

  private save(
    { name, isPrimary, searchTerms }: NewResume,
    content: string,
    vector: number[],
  ): Promise<string> {
    return this.db.$transaction(async (tx) => {
      const isDefault = isPrimary || (await tx.resume.count()) === 0;

      if (isDefault)
        await tx.resume.updateMany({
          where: { isDefault: true },
          data: { isDefault: false },
        });

      const { id } = await tx.resume.create({
        data: { label: name, content, searchTerms, isDefault },
        select: { id: true },
      });

      await setResumeEmbedding(this.userId, id, vector, tx);

      return id;
    });
  }
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === UNIQUE_VIOLATION
  );
}
