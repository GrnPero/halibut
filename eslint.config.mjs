import stylistic from "@stylistic/eslint-plugin";
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const DECLARATIONS = ["const", "let", "var"];

const SINGLE_LINE_DECLARATIONS = [
  "singleline-const",
  "singleline-let",
  "singleline-var",
];

// The plain Prisma client skips the user scope, so only infrastructure and
// CLI entry points may import it.
const PLAIN_PRISMA_MESSAGE =
  "The plain client skips the user scope. Use getDb() from @/server/db/session-db, or take a ScopedDb in the constructor.";

const PLAIN_PRISMA_ALLOWED = [
  "src/server/db/**",
  "src/server/auth.ts",
  "prisma/seed.ts",
  "scripts/**",
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    ignores: PLAIN_PRISMA_ALLOWED,
    rules: {
      "no-restricted-imports": [
        "error",
        {
          // Matches the @/ alias and relative paths alike.
          patterns: [
            { group: ["**/server/db/prisma"], message: PLAIN_PRISMA_MESSAGE },
          ],
        },
      ],
    },
  },
  // Blank lines between steps so a human can scan the code. Prettier keeps
  // blank lines but never adds them; `npx eslint --fix` does.
  {
    plugins: { "@stylistic": stylistic },
    rules: {
      "@stylistic/padding-line-between-statements": [
        "error",
        // A blank line before every return.
        { blankLine: "always", prev: "*", next: "return" },
        // A blank line after declarations; a run of one-line ones can stay together.
        { blankLine: "always", prev: DECLARATIONS, next: "*" },
        {
          blankLine: "any",
          prev: SINGLE_LINE_DECLARATIONS,
          next: SINGLE_LINE_DECLARATIONS,
        },
        // A blank line before and after any braced block (if, for, try, …).
        { blankLine: "always", prev: "*", next: "block-like" },
        { blankLine: "always", prev: "block-like", next: "*" },
        // Also after a braceless if, like a one-line guard clause.
        { blankLine: "always", prev: "if", next: "*" },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
