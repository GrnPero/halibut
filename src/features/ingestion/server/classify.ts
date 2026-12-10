import "server-only";

import { normalizeTitle } from "@/features/ingestion/server/normalize";
import type { RoleCategory } from "@/lib/enums";

// Halibut: sets Job.roleCategory from title rules; ambiguous titles wait for the LLM fallback.

/** The categories a rule can give; "unknown" is what the caller stores when none fits. */
export type ClassifiedRole = Exclude<RoleCategory, "unknown">;

/** One title rule: a pattern over the normalized title and the category it gives. */
export type RoleRule = {
  pattern: RegExp;
  category: ClassifiedRole;
};

/** What classifyRole() decided: a category when exactly one fits, otherwise null. */
export type RoleClassification = {
  category: ClassifiedRole | null;
  confident: boolean;
};

/** Title rules, run against normalizeTitle() output. They match role words, not stack names like React or Laravel. */
export const ROLE_RULES: ReadonlyArray<RoleRule> = [
  { pattern: /\bfull ?stack\b/, category: "full_stack" },
  {
    // normalizeTitle() turns "/", "&" and "," into spaces, so "and" is optional.
    pattern:
      /\b(?:back ?end (?:and )?front ?end|front ?end (?:and )?back ?end)\b/,
    category: "full_stack",
  },
  { pattern: /\bback ?end\b/, category: "backend" },
  { pattern: /\bserver side\b/, category: "backend" },
  { pattern: /\bfront ?end\b/, category: "frontend" },
  { pattern: /\bui (?:engineer|developer)\b/, category: "frontend" },
  { pattern: /\b(?:mobile|ios|android)\b/, category: "mobile" },
  {
    pattern: /\b(?:ai|ml|llm|genai|machine learning|artificial intelligence)\b/,
    category: "ai_engineering",
  },
  {
    pattern:
      /\b(?:devops|sre|site reliability|platform|cloud|infrastructure|data engineer|qa|quality assurance|test|sdet|security|embedded|firmware|game)\b/,
    category: "other",
  },
];

/** Stack-name rules, used only when no role rule matches, so a stack in a title never adds a conflict. */
export const FRAMEWORK_RULES: ReadonlyArray<RoleRule> = [
  { pattern: /\b(?:react native|flutter)\b/, category: "mobile" },
];

/** Categories a full-stack match covers, so matching them too isn't a conflict. */
export const FULL_STACK_COVERS: ReadonlyArray<ClassifiedRole> = [
  "backend",
  "frontend",
];

/** The result for a title no rule decides: no category and not confident. */
export const UNCLASSIFIED: RoleClassification = {
  category: null,
  confident: false,
};

/**
 * Classifies a job's role category from its title with keyword rules.
 *
 * @param title - The job title as the listing gives it.
 * @returns The category when the matching rules agree on one, otherwise `UNCLASSIFIED`.
 */
export function classifyRole(title: string): RoleClassification {
  const normalized = normalizeTitle(title);

  const matchAll = (rules: ReadonlyArray<RoleRule>) =>
    new Set(
      rules
        .filter((rule) => rule.pattern.test(normalized))
        .map((rule) => rule.category),
    );

  let matched = matchAll(ROLE_RULES);

  if (matched.has("full_stack"))
    for (const covered of FULL_STACK_COVERS) matched.delete(covered);

  if (matched.size === 0) matched = matchAll(FRAMEWORK_RULES);

  if (matched.size !== 1) return UNCLASSIFIED;

  const [category] = matched;

  return { category, confident: true };
}
