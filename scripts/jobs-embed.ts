// Halibut: embeds every job that has a description but no embedding yet
// (≈ an Artisan command).
//
//   npm run jobs:embed -- --email you@example.com
//   npm run jobs:embed -- --all
//
// Safe to run again: it only picks up jobs still missing an embedding. The
// logic lives in JobEmbeddingService; this file only reads input and prints.

import "dotenv/config";
import { parseArgs } from "node:util";

import { JobEmbeddingService } from "@/features/ingestion/server/job-embedding.service";
import { messages } from "@/lib/messages";
import { config } from "@/server/config";
import { prisma } from "@/server/db/prisma";
import { embedTexts } from "@/server/llm/embed";

async function main() {
  const { values } = parseArgs({
    options: { email: { type: "string" }, all: { type: "boolean" } },
  });

  // Exactly one of the two, so a typo can't widen the run to everyone.
  if (Boolean(values.email) === Boolean(values.all)) {
    console.error(messages.jobsEmbed.usage);
    process.exitCode = 1;

    return;
  }

  const users = await prisma.user.findMany({
    where: values.all ? {} : { email: values.email },
    select: { id: true, email: true },
  });

  if (users.length === 0) {
    console.error(messages.jobsEmbed.noAccount);
    process.exitCode = 1;

    return;
  }

  for (const user of users) {
    const service = new JobEmbeddingService(
      user.id,
      embedTexts,
      config.llm.embeddingBatchSize,
    );

    const { embedded, missed } = await service.backfill();

    console.log(messages.jobsEmbed.result(user.email, embedded));

    if (missed > 0) {
      // The next user's calls would most likely fail the same way.
      console.error(messages.jobsEmbed.stopped);
      process.exitCode = 1;

      break;
    }
  }
}

main()
  .catch((error) => {
    console.error(messages.jobsEmbed.unexpected, error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
