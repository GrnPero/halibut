import "server-only";

import { embed, embedMany, type EmbeddingModel } from "ai";

import { messages } from "@/lib/messages";
import { config } from "@/server/config";
import { EmbeddingDimensionError } from "@/server/llm/errors";
import { EMBEDDING_DIMENSIONS, models } from "@/server/llm/models";

/**
 * Embeds one text, trimmed to the configured length.
 *
 * @param text - The text to embed.
 * @param model - The embedding model; tests pass a mock.
 * @returns Its vector of {@link EMBEDDING_DIMENSIONS} numbers.
 * @throws {MissingApiKeyError} If OPENAI_API_KEY isn't set.
 * @throws {EmbeddingDimensionError} If the vector has the wrong length.
 * @throws Whatever the provider fails with (see `logLlmError`).
 */
export async function embedText(
  text: string,
  model: EmbeddingModel = models.embedding(),
): Promise<number[]> {
  const { embedding } = await embed({ model, value: trimForEmbedding(text) });

  assertDimensions(embedding);

  return embedding;
}

/**
 * Embeds many texts, each trimmed to the configured length. The SDK splits
 * them into as many requests as the model needs.
 *
 * @param texts - The texts to embed.
 * @param model - The embedding model; tests pass a mock.
 * @returns One vector per text, in the same order.
 * @throws {MissingApiKeyError} If OPENAI_API_KEY isn't set and there's text to embed.
 * @throws {EmbeddingDimensionError} If a vector has the wrong length, or the count is off.
 * @throws Whatever the provider fails with (see `logLlmError`).
 */
export async function embedTexts(
  texts: readonly string[],
  model?: EmbeddingModel,
): Promise<number[][]> {
  if (texts.length === 0) return [];

  const { embeddings } = await embedMany({
    model: model ?? models.embedding(),
    values: texts.map(trimForEmbedding),
  });

  if (embeddings.length !== texts.length)
    throw new EmbeddingDimensionError(
      messages.llm.wrongCount(texts.length, embeddings.length),
    );

  embeddings.forEach(assertDimensions);

  return embeddings;
}

/**
 * Cuts a text to the most the embedding model should read.
 *
 * @param text - The text.
 * @returns Its first `config.llm.embeddingMaxChars` characters.
 */
function trimForEmbedding(text: string): string {
  return text.slice(0, config.llm.embeddingMaxChars);
}

/**
 * Checks that a vector fits the database's `vector(1536)` columns.
 *
 * @param vector - The vector.
 * @throws {EmbeddingDimensionError} If its length is wrong.
 */
function assertDimensions(vector: number[]): void {
  if (vector.length !== EMBEDDING_DIMENSIONS)
    throw new EmbeddingDimensionError(
      messages.llm.wrongDimensions(EMBEDDING_DIMENSIONS, vector.length),
    );
}
