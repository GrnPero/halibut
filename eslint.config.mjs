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

// Model calls go through src/server/llm/, so provider packages stay there.
const PROVIDER_SDK_MESSAGE =
  "Call models through @/server/llm/ (models.ts, embed.ts, structured.ts). Only src/server/llm/ imports a provider package.";

const PROVIDER_SDK_ALLOWED = ["src/server/llm/**"];

// Matches the @/ alias and relative paths alike.
const PLAIN_PRISMA_PATTERN = {
  group: ["**/server/db/prisma"],
  message: PLAIN_PRISMA_MESSAGE,
};

const PROVIDER_SDK_PATTERN = {
  group: ["@ai-sdk/*"],
  message: PROVIDER_SDK_MESSAGE,
};

/**
 * One no-restricted-imports setting. A later block replaces an earlier one's
 * patterns rather than adding to them, so each block lists every pattern its
 * files must obey.
 *
 * @param patterns - The banned import patterns.
 * @returns The rules entry.
 */
function restrictImports(patterns) {
  return { "no-restricted-imports": ["error", { patterns }] };
}

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    ignores: [...PLAIN_PRISMA_ALLOWED, ...PROVIDER_SDK_ALLOWED],
    rules: restrictImports([PLAIN_PRISMA_PATTERN, PROVIDER_SDK_PATTERN]),
  },
  {
    files: PROVIDER_SDK_ALLOWED,
    rules: restrictImports([PLAIN_PRISMA_PATTERN]),
  },
  {
    files: PLAIN_PRISMA_ALLOWED,
    rules: restrictImports([PROVIDER_SDK_PATTERN]),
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
