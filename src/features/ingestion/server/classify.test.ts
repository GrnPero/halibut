import { describe, expect, test } from "vitest";

import {
  classifyRole,
  FRAMEWORK_RULES,
  ROLE_RULES,
  UNCLASSIFIED,
} from "@/features/ingestion/server/classify";
import { RoleCategory } from "@/lib/enums";
import {
  AMBIGUOUS_TITLES,
  CLASSIFIED_TITLES,
  CONFLICTING_TITLES,
} from "@tests/helpers/role-fixtures";

const CLASSIFIED_CATEGORIES = RoleCategory.options.filter(
  (category) => category !== "unknown",
);

describe("classifyRole", () => {
  test.each(CLASSIFIED_TITLES)(
    "classifies '$title' as $category",
    ({ title, category }) => {
      expect(classifyRole(title)).toEqual({ category, confident: true });
    },
  );

  test.each(AMBIGUOUS_TITLES)(
    "leaves '%s' unclassified when no rule matches",
    (title) => {
      expect(classifyRole(title)).toEqual(UNCLASSIFIED);
    },
  );

  test.each(CONFLICTING_TITLES)(
    "leaves '%s' unclassified when rules conflict",
    (title) => {
      expect(classifyRole(title)).toEqual(UNCLASSIFIED);
    },
  );

  test("unclassified means a null category, not confident", () => {
    expect(UNCLASSIFIED).toEqual({ category: null, confident: false });
  });

  test("never gives unknown; the caller stores it for a null category", () => {
    const categories: ReadonlyArray<RoleCategory> = ROLE_RULES.map(
      (rule) => rule.category,
    );

    expect(categories).not.toContain("unknown");
    expect(classifyRole("Solutions Engineer").category).toBeNull();
  });

  test("keeps framework names out of the role rules", () => {
    const rolePatterns = ROLE_RULES.map((rule) => rule.pattern.source);

    for (const rule of FRAMEWORK_RULES)
      expect(rolePatterns).not.toContain(rule.pattern.source);

    expect(classifyRole("React Native").category).toBe("mobile");
    expect(ROLE_RULES.some((rule) => rule.pattern.test("react native"))).toBe(
      false,
    );
  });

  test.each(CLASSIFIED_CATEGORIES)("has a rule for %s", (category) => {
    expect(ROLE_RULES.some((rule) => rule.category === category)).toBe(true);
  });

  test.each(CLASSIFIED_CATEGORIES)(
    "has a classified-title fixture for %s",
    (category) => {
      expect(CLASSIFIED_TITLES.some((row) => row.category === category)).toBe(
        true,
      );
    },
  );
});
