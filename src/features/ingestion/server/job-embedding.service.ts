import "server-only";

import { messages } from "@/lib/messages";
import {
  jobsMissingEmbedding,
  setJobEmbeddings,
  type JobToEmbed,
} from "@/server/db/vectors";
import { logLlmError } from "@/server/llm/errors";

/** Turns texts into vectors, one per text and in order (`embedTexts`, or a test's fake). */
export type Embedder = (texts: readonly string[]) => Promise<number[][]>;

/** What an embedding pass did. */
export type EmbedResult = {
  embedded: number;
  // Jobs left without an embedding because the model or the write failed.
  missed: number;
};

/**
 * Embeds one user's job descriptions and stores the vectors. A model failure
 * is logged without the job text and counted, never thrown.
 */
export class JobEmbeddingService {
  /**
   * @param userId - The owner of the jobs; the vector SQL filters on it.
   * @param embed - The embedder (`embedTexts` in the app).
   * @param batchSize - Jobs per embedding request.
   */
  constructor(
    private readonly userId: string,
    private readonly embed: Embedder,
    private readonly batchSize: number,
  ) {}

  /**
   * Embeds the given jobs, batch by batch, skipping blank descriptions. After
   * the first failure (an empty balance, say) it stops calling the model and
   * counts the rest as missed.
   *
   * @param jobs - The jobs and their descriptions.
   * @returns How many were embedded and how many were missed.
   */
  async embedJobs(jobs: readonly JobToEmbed[]): Promise<EmbedResult> {
    const result: EmbedResult = { embedded: 0, missed: 0 };
    const toEmbed = jobs.filter((job) => job.description.trim() !== "");

    for (let start = 0; start < toEmbed.length; start += this.batchSize) {
      const batch = toEmbed.slice(start, start + this.batchSize);

      try {
        const vectors = await this.embed(batch.map((job) => job.description));

        result.embedded += await setJobEmbeddings(
          this.userId,
          batch.map((job, i) => ({ jobId: job.id, vector: vectors[i] })),
        );
      } catch (error) {
        logLlmError(messages.llm.embeddingFailedLog, error);
        result.missed += toEmbed.length - start;

        break;
      }
    }

    return result;
  }

  /**
   * Embeds every job of the user's that has a description and no embedding,
   * one batch at a time. Stops at the first failure.
   *
   * @returns How many were embedded, and how many of the failed batch were missed.
   */
  async backfill(): Promise<EmbedResult> {
    const total: EmbedResult = { embedded: 0, missed: 0 };

    while (true) {
      const batch = await jobsMissingEmbedding(this.userId, this.batchSize);

      if (batch.length === 0) break;

      const result = await this.embedJobs(batch);

      total.embedded += result.embedded;
      total.missed += result.missed;

      // Nothing written means the next query returns the same jobs.
      if (result.missed > 0 || result.embedded === 0) break;
    }

    return total;
  }
}
