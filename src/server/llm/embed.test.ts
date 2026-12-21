import { MockEmbeddingModelV4 } from "ai/test";
import { afterEach, describe, expect, test, vi } from "vitest";

import { config } from "@/server/config";
import { embedText, embedTexts } from "@/server/llm/embed";
import {
  EmbeddingDimensionError,
  MissingApiKeyError,
} from "@/server/llm/errors";
import { API_KEY_ENV, EMBEDDING_DIMENSIONS } from "@/server/llm/models";

// A vector of the right length whose first number tells the inputs apart.
function vectorFor(seed: number, length = EMBEDDING_DIMENSIONS): number[] {
  return Array.from({ length }, (_, i) => (i === 0 ? seed : 0));
}

// Embeds each value as a vector seeded by its length, so order is checkable.
function lengthModel(length = EMBEDDING_DIMENSIONS) {
  return new MockEmbeddingModelV4({
    maxEmbeddingsPerCall: null,
    doEmbed: async ({ values }) => ({
      embeddings: values.map((value) => vectorFor(value.length, length)),
      warnings: [],
    }),
  });
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("embedTexts", () => {
  test("returns one vector per input, in order", async () => {
    const vectors = await embedTexts(["a", "abc", "ab"], lengthModel());

    expect(vectors.map((v) => v[0])).toEqual([1, 3, 2]);
    expect(vectors.every((v) => v.length === EMBEDDING_DIMENSIONS)).toBe(true);
  });

  test("returns nothing for no inputs, without calling the model", async () => {
    const model = lengthModel();

    expect(await embedTexts([], model)).toEqual([]);
    expect(model.doEmbedCalls).toHaveLength(0);
  });

  test("trims each input to the configured length", async () => {
    const model = lengthModel();
    const long = "x".repeat(config.llm.embeddingMaxChars + 50);

    await embedTexts([long], model);

    expect(model.doEmbedCalls[0].values[0]).toHaveLength(
      config.llm.embeddingMaxChars,
    );
  });

  test("throws when a vector has the wrong length", async () => {
    await expect(
      embedTexts(["a"], lengthModel(EMBEDDING_DIMENSIONS - 1)),
    ).rejects.toBeInstanceOf(EmbeddingDimensionError);
  });

  test("throws the typed error when the OpenAI key is missing", async () => {
    vi.stubEnv(API_KEY_ENV.openai, "");

    await expect(embedTexts(["a"])).rejects.toBeInstanceOf(MissingApiKeyError);
  });
});

describe("embedText", () => {
  test("returns the input's vector", async () => {
    const vector = await embedText("abcd", lengthModel());

    expect(vector[0]).toBe(4);
  });

  test("throws when the vector has the wrong length", async () => {
    await expect(
      embedText("a", lengthModel(EMBEDDING_DIMENSIONS + 1)),
    ).rejects.toBeInstanceOf(EmbeddingDimensionError);
  });
});
