// Halibut: a fake embedder for integration tests, standing in for embedTexts()
// so no test calls OpenAI.

import type { Embedder } from "@/features/ingestion/server/job-embedding.service";
import { EMBEDDING_DIMENSIONS } from "@/server/llm/models";

/** A fake embedder plus every batch of texts it was asked to embed. */
export type FakeEmbedder = Embedder & { calls: string[][] };

/**
 * A made-up vector of the right length, weighted on the first two axes.
 *
 * @param x - The first number.
 * @param y - The second number.
 * @returns The vector.
 */
export function axisVector(x: number, y = 0): number[] {
  const vector = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);

  vector[0] = x;
  vector[1] = y;

  return vector;
}

/**
 * An embedder that returns the same vector for every text, or throws.
 *
 * @param error - Thrown on every call when given.
 * @returns The fake, recording each call's texts.
 */
export function fakeEmbedder(error?: Error): FakeEmbedder {
  const calls: string[][] = [];

  const embed = async (texts: readonly string[]) => {
    calls.push([...texts]);

    if (error) throw error;

    return texts.map(() => axisVector(1));
  };

  return Object.assign(embed, { calls });
}
