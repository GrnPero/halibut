import "server-only";

import { generateText, Output, type LanguageModel } from "ai";
import type { z } from "zod";

import { config } from "@/server/config";
import { models } from "@/server/llm/models";

/** What `generateStructured` sends. */
export type StructuredRequest<S extends z.ZodType> = {
  // The answer's shape; the answer is validated against it.
  schema: S;
  // Fixed instructions. Untrusted text (job, email) goes in `prompt`, never here.
  system: string;
  prompt: string;
  // Defaults to the bulk model (Haiku); tests pass a mock.
  model?: LanguageModel;
};

/**
 * Asks a model for an answer in a fixed shape, validated with Zod.
 *
 * @param request - The schema, the instructions, the text and the model.
 * @returns The validated answer.
 * @throws {MissingApiKeyError} If ANTHROPIC_API_KEY isn't set.
 * @throws If the answer doesn't match the schema, or the provider fails (see `logLlmError`).
 */
export async function generateStructured<S extends z.ZodType>(
  request: StructuredRequest<S>,
): Promise<z.infer<S>> {
  const { output } = await generateText({
    model: request.model ?? models.bulk(),
    system: request.system,
    prompt: request.prompt,
    output: Output.object({ schema: request.schema }),
    providerOptions: { anthropic: { effort: config.llm.bulkEffort } },
  });

  return output as z.infer<S>;
}
