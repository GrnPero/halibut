import "server-only";

import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";

import { config } from "@/server/config";
import { MissingApiKeyError } from "@/server/llm/errors";

// Halibut: every model the app calls, in one place (≈ a Laravel config file
// for one service). Feature code never imports a provider package.

/** Numbers per embedding; matches the `vector(1536)` columns. */
export const EMBEDDING_DIMENSIONS = 1536;

/** The env vars holding each provider's API key. */
export const API_KEY_ENV = {
  anthropic: "ANTHROPIC_API_KEY",
  openai: "OPENAI_API_KEY",
} as const;

/**
 * Reads an API key when a model is about to be called, not at import, so a
 * missing key only fails the calls that need it.
 *
 * @param name - The env var holding the key.
 * @returns The key.
 * @throws {MissingApiKeyError} If the env var is unset or empty.
 */
function requireKey(name: string): string {
  const key = process.env[name]?.trim();

  if (!key) throw new MissingApiKeyError(name);

  return key;
}

/**
 * Builds the Anthropic provider with its key.
 *
 * @returns The provider.
 * @throws {MissingApiKeyError} If ANTHROPIC_API_KEY isn't set.
 */
function anthropic() {
  return createAnthropic({ apiKey: requireKey(API_KEY_ENV.anthropic) });
}

/**
 * Builds the OpenAI provider with its key.
 *
 * @returns The provider.
 * @throws {MissingApiKeyError} If OPENAI_API_KEY isn't set.
 */
function openai() {
  return createOpenAI({ apiKey: requireKey(API_KEY_ENV.openai) });
}

/**
 * The app's models, built on each call so the key is checked then.
 * Each throws {@link MissingApiKeyError} when its provider's key isn't set.
 */
export const models = {
  /** Opus, for the framework evaluation of an opened job. */
  evaluation: () => anthropic()(config.llm.evaluationModel),
  /** Haiku, for classification, email parsing and search terms. */
  bulk: () => anthropic()(config.llm.bulkModel),
  /** OpenAI's embedding model; every stored vector comes from it. */
  embedding: () => openai().embeddingModel(config.llm.embeddingModel),
};
