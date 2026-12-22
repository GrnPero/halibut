// Halibut: asks Haiku for the role category of jobs still marked "unknown"
// (≈ an Artisan command).
//
//   npm run jobs:classify -- --email you@example.com
//   npm run jobs:classify -- --all
//
// Makes at most CLASSIFY_MAX_PER_RUN calls per account; run it again for the
// rest. The logic lives in RoleClassificationService; this file only reads
// input and prints.

import "dotenv/config";
import { parseArgs } from "node:util";

import { classifyRoleWithModel } from "@/features/ingestion/server/classify-model";
import { RoleClassificationService } from "@/features/ingestion/server/role-classification.service";
import { messages } from "@/lib/messages";
import { config } from "@/server/config";
import { prisma } from "@/server/db/prisma";
import { prismaForUser } from "@/server/db/scope/scoped-client";

async function main() {
  const { values } = parseArgs({
    options: { email: { type: "string" }, all: { type: "boolean" } },
  });

  // Exactly one of the two, so a typo can't widen the run to everyone.
  if (Boolean(values.email) === Boolean(values.all)) {
    console.error(messages.jobsClassify.usage);
    process.exitCode = 1;

    return;
  }

  const users = await prisma.user.findMany({
    where: values.all ? {} : { email: values.email },
    select: { id: true, email: true },
  });

  if (users.length === 0) {
    console.error(messages.jobsClassify.noAccount);
    process.exitCode = 1;

    return;
  }

  for (const user of users) {
    const service = new RoleClassificationService(
      prismaForUser(user.id),
      classifyRoleWithModel,
      config.llm.classifyMaxPerRun,
    );

    const { classified, remaining, stopped } = await service.backfill();

    console.log(
      messages.jobsClassify.result(user.email, classified, remaining),
    );

    if (stopped) {
      // The next user's calls would most likely fail the same way.
      console.error(messages.jobsClassify.stopped);
      process.exitCode = 1;

      break;
    }
  }
}

main()
  .catch((error) => {
    console.error(messages.jobsClassify.unexpected, error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
