import "server-only";

import type { ClassifiedRole } from "@/features/ingestion/server/classify";
import { RoleCategory } from "@/lib/enums";
import { messages } from "@/lib/messages";
import type { ScopedDb } from "@/server/db/scope/scoped-db";
import { isUnusableAnswer, logLlmError } from "@/server/llm/errors";

/** Picks a job's category from its text (`classifyRoleWithModel`, or a test's fake). */
export type RoleModel = (
  title: string,
  description: string | null,
) => Promise<ClassifiedRole>;

/** What a backfill did. */
export type ClassifyResult = {
  classified: number;
  // Jobs still "unknown" afterwards.
  remaining: number;
  // True when a failed call ended it early.
  stopped: boolean;
};

/**
 * Classifies the jobs the title rules can't, within a limit of model calls.
 * Build one per Search more click or command: the limit covers its lifetime.
 */
export class RoleClassificationService {
  private calls = 0;
  private stopped = false;

  /**
   * @param db - The user's scoped client.
   * @param model - The role model (`classifyRoleWithModel` in the app).
   * @param maxCalls - The most model calls this instance makes.
   */
  constructor(
    private readonly db: ScopedDb,
    private readonly model: RoleModel,
    private readonly maxCalls: number,
  ) {}

  /**
   * Asks the model for a job's category. Never throws: a failed call (an
   * empty balance, say) is logged and ends this instance's calls, while an
   * unusable answer only costs that job its category.
   *
   * @param title - The job title.
   * @param description - The posting's text, if there is any.
   * @returns The category, or `unknown` without a usable answer.
   */
  async classify(
    title: string,
    description: string | null,
  ): Promise<RoleCategory> {
    if (!this.canCall()) return RoleCategory.enum.unknown;

    this.calls += 1;

    try {
      return await this.model(title, description);
    } catch (error) {
      logLlmError(messages.llm.classifyFailedLog, error);

      if (!isUnusableAnswer(error)) this.stopped = true;

      return RoleCategory.enum.unknown;
    }
  }

  /**
   * Classifies the user's jobs still marked `unknown`, newest first, up to
   * the call limit.
   *
   * @returns What was done and what is left.
   */
  async backfill(): Promise<ClassifyResult> {
    const { unknown } = RoleCategory.enum;

    const jobs = await this.db.job.findMany({
      where: { roleCategory: unknown },
      orderBy: [{ firstFoundAt: "desc" }, { id: "desc" }],
      take: this.maxCalls,
      select: { id: true, title: true, description: true },
    });

    let classified = 0;

    for (const job of jobs) {
      if (!this.canCall()) break;

      const roleCategory = await this.classify(job.title, job.description);

      if (roleCategory === unknown) continue;

      await this.db.$transaction((tx) =>
        tx.job.update({ where: { id: job.id }, data: { roleCategory } }),
      );
      classified += 1;
    }

    const remaining = await this.db.job.count({
      where: { roleCategory: unknown },
    });

    return { classified, remaining, stopped: this.stopped };
  }

  /**
   * Checks whether another model call is allowed.
   *
   * @returns False at the limit, or after a failed call.
   */
  private canCall(): boolean {
    return !this.stopped && this.calls < this.maxCalls;
  }
}
