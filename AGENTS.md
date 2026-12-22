<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Halibut

A personal job-search app that runs locally only. It pulls postings from JSearch, Larajobs' MCP server and Gmail job-alert emails into one deduplicated pool, ranks the pool against each resume, evaluates opened jobs with Claude against the user's framework, and tracks applications. The design is in [`docs/design.md`](docs/design.md), the screens in [`docs/screen-spec.md`](docs/screen-spec.md), the backlog in [`docs/open-questions.md`](docs/open-questions.md), and the planned order in [`docs/ROADMAP.md`](docs/ROADMAP.md).

**Items tagged with a story, like "(sc-169)", don't exist yet.** That story builds them. Until it lands, don't run, import or create them; follow the rule they describe. The story that builds an item removes its tag in the same PR.

## Layout

```
src/
  app/                      routes only: pages, layouts, Server Actions, Route Handlers (thin)
  features/<feature>/
    components/             the feature's React components
    server/*.service.ts     classes with dependencies   ≈ app/Domain/X/Services
    server/queries.ts       the feature's queries       ≈ repository / Eloquent scopes
    schemas.ts              Zod schemas                 ≈ Form Request rules
    types.ts                types shared inside the feature (only once two files need one)
    *.test.ts               unit tests, next to the file they test
  components/ui/            shadcn/ui components, as the CLI writes them (vendored; see Code style)
  components/layout/        the app shell: Nav, NavLinks, PageHeader
  server/                   shared infrastructure only: db, llm, auth, session, config
  lib/                      shared, framework-free code (enums.ts, messages.ts, utils.ts with cn())
tests/
  setup.ts                  runs before every test file (jest-dom matchers, cleanup)
  helpers/                  shared fakes and fixtures       ≈ factories
    db.ts                   testPrisma, createTestUser(), truncateAll()  ≈ RefreshDatabase
  integration/              *.integration.test.ts against halibut_test (npm run test:integration)
scripts/                    CLI entry points run with tsx (thin)       ≈ Artisan commands
prisma/                     schema.prisma, seed.ts (entry), seeder.ts (the steps), migrations
prompts/                    job-evaluation-framework.example.md (the real one is git-ignored)
generated/                  the generated Prisma client (git-ignored)
```

Import from `src/` with `@/...`, test helpers with `@tests/...`, and the generated Prisma client with `@generated/prisma/client`. Laravel mapping: `src/app/` handlers are thin controllers, and a feature folder is a domain folder.

## Run and check

```sh
npm run db:up                 # Postgres 16 + pgvector on localhost:5432 (container halibut-db)
npm run db:migrate            # apply migrations, then regenerate the Prisma client
npm run db:seed
npm run db:reset              # drop everything and re-apply the migrations (wipes local data; doesn't seed)
npm run db:studio             # browse the tables
npm run user:create -- --email you@example.com --name "Your Name"   # create an account; prompts for the password
npm run jobs:classify -- --all # ask Haiku for the role of jobs still "unknown" (or --email for one account)
npm run jobs:embed -- --all   # embed jobs still missing an embedding (or --email for one account)
npm run dev                   # http://localhost:3000
npm run build && npm run lint
npm run typecheck             # next typegen && tsc --noEmit
npm test                      # Vitest, once; npm run test:watch reruns on change
npm run test:integration      # integration tests against halibut_test (needs DATABASE_URL_TEST and db:up)
npm run format                # Prettier; format:check only lists unformatted files
npx shadcn@latest add <name>  # add a shadcn/ui component to src/components/ui (the dev runs it)
```

Tailwind loads through the `@tailwindcss/turbopack` loader in `next.config.ts`; there is no PostCSS config, and shadcn doesn't need one. Turbopack's filesystem caches are off for both build and dev (`turbopackFileSystemCacheForBuild` and `turbopackFileSystemCacheForDev: false`) because they sometimes served stale CSS from that loader. If styles still look stale, stop `npm run dev`, delete `.next` and restart. Dark mode follows the OS (`prefers-color-scheme`), not a `.dark` class.

If another Postgres already holds port 5432, Prisma connects to it and fails with errors like `type "vector" does not exist`. Stop that server first; the README has the details.

## Rules

- **Never commit `.env`, resumes, the applications CSV or `prompts/job-evaluation-framework.md`.** The repo is public. Run `git diff --cached --name-only` before every commit. No real personal data in fixtures or anywhere in the repo: no resumes, no sheet rows, no salary thresholds.
- **No magic numbers or strings.** Tunable values go in `src/server/config.ts`, read from env vars with a default. User-facing text goes in `src/lib/messages.ts`. Tests import the same constants instead of repeating literals.
- **Changing `BETTER_AUTH_SECRET` breaks stored Google and Larajobs tokens.** Better Auth encrypts Google's with it, and `SourceConnection` encrypts Larajobs' with it, so every user would have to link both again. Keep the secret once anyone has linked Gmail or Larajobs.
- **The user comes from Laravel.** When they bring up a Laravel feature (config, validation, middleware, queues, scheduling, Eloquent, global scopes, lang files, Pest/PHPUnit, …), name the equivalent here, or say plainly that none exists and what the closest option is.

## Architecture

- **Entry points stay thin.** Pages, Server Actions, Route Handlers and `scripts/` (≈ Laravel controllers and Artisan commands) read input, call a service, and respond. Business logic goes in a service in `src/features/` from the start, even when only one caller uses it today, so the next caller reuses it instead of copying it.
- **Every write runs in a transaction, even a single create, update or delete** (≈ `DB::transaction(fn)`); a multi-step write runs in one. Use Prisma's `$transaction(async (tx) => …)`, or `runWithTransaction(ctx.adapter, …)` for Better Auth internal-adapter writes (real only because its Prisma adapter has `transaction: true`). Never clean up with compensating deletes. Keep network calls and hashing outside the transaction.
- **Anything with dependencies is a service class** in `src/features/<feature>/server/*.service.ts`, one class per concern, with its dependencies (the scoped Prisma client, a model) passed to the constructor.
- **Stateless steps are plain exported functions** that take their dependencies as arguments.
- **Every page, Server Action and Route Handler verifies the session** with `verifySession()` (`src/server/session.ts`) or `getDb()`, which calls it. `src/proxy.ts` only checks that a cookie exists. A page that loads no data renders `<RequireSession />`. Never check in a layout: layouts don't re-render on navigation. Only `signIn` and `signOut` are exempt, and their comments say why.
- **User scoping is automatic.** Feature code uses `getDb()` (`src/server/db/session-db.ts`), the user-scoped Prisma client. Like a Laravel global scope (`#[ScopedBy]`) on every model, it adds `userId` to every query on the Halibut models, so feature code never writes `userId` itself. Better Auth's `User`, `Session`, `Account` and `Verification` aren't on the scoped client: queries to them throw; use `auth.api`.
  - Services take a `ScopedDb` (`src/server/db/scope/scoped-db.ts`) in their constructor. Scripts build one with `prismaForUser(userId)`.
  - A query that names another user's `userId`, or sets the `user` relation, throws `ScopeViolationError`. Creates and updates don't accept `userId` at the type level.
  - Never import the plain `prisma` client (`src/server/db/prisma.ts`) outside `src/server/db/`. ESLint's `no-restricted-imports` rule enforces it; only `src/server/db/**`, `src/server/auth.ts`, `prisma/seed.ts` and `scripts/**` may.
  - **Not covered by the scope:** raw SQL, nested writes (`create: { sightings: { create } }`), and related rows loaded with `include`/`select`, which are scoped only through their parent. Create related rows with their own scoped call.
  - A compound unique key that includes `userId` (like `userId_label`) still needs `userId` in an `upsert`'s `where`. Upsert by `id`, or look up with `findFirst`, instead.
  - **Raw SQL skips the scope.** Every function in `src/server/db/vectors.ts` takes `userId` explicitly, and every statement in it filters on it, subqueries included.
- **Raw vector SQL lives only in `src/server/db/vectors.ts`.** Model calls go only through `src/server/llm/`: `models.ts` (model IDs and keys), `embed.ts` (`embedText`, `embedTexts`) and `structured.ts` (`generateStructured`). Only `src/server/llm/` imports `@ai-sdk/*`; ESLint's `no-restricted-imports` rule enforces it. Log model errors with `logLlmError()`, never the whole SDK error: it carries the prompt (resume or job text).
- **Files under any `server/` folder start with `import "server-only"`.**
- **No barrel `index.ts` files.** Import from the file that defines the thing.
- **Reuse goes through the owning feature's `server/`.** When a second feature needs something, promote it there (or to `src/server/` if it's infrastructure). Don't copy it.
- **Types live with their owner; never a global `types.ts`.** Move a type up only when something needs it:
  1. Derive first: `Pick<Model, …>` from `@generated/prisma/client` for table shapes, `z.infer<typeof schema>` from `schemas.ts` for validated input.
  2. Used by one file: define it in that file.
  3. Shared inside a feature: `src/features/<feature>/types.ts`.
  4. Needed by another feature: import it from the owning feature. Don't copy it.
  5. Infrastructure (db, llm, auth): next to its code in `src/server/<area>/`.
  6. `.d.ts` files only for augmenting a library's types.
- **Rules hide jobs; the LLM only annotates them.** Nothing an LLM or an email produces triggers an action beyond creating job stubs. Jobs are hidden by explicit rules (salary floor, Not interested), never deleted, and never removed by the model.
- **JSearch requests are spent only when Search more is clicked.**

## Code style

`src/components/ui/` is vendored shadcn/ui code: keep it as the CLI writes it, so the rules below don't apply there and Prettier ignores it. Wrap or compose those components elsewhere instead of editing them.

- **Every exported function, class, method and type gets a TSDoc comment** (TypeScript's PHPDoc). One summary line, then `@param name - …`, `@returns` and `@throws` where they apply. Don't repeat types in the tags; the signature has them.
  ```ts
  /**
   * Reads the framework file and splits off its salary numbers.
   *
   * @param path - Path to the framework Markdown file.
   * @returns The framework text and its three salary numbers.
   * @throws If the file can't be read, is empty or has no salary block.
   */
  ```
- **Comments are short and to the point.** One line where one line does it; no paragraphs. Inline `//` comments explain why, not what.
- **Blank lines between steps:** after declarations, around blocks, after any `if` and before `return`. `@stylistic/padding-line-between-statements` enforces it; `npx eslint --fix` adds them.

## How we work

- **Never push to `main`.** Work on a branch, open a PR with `gh`, and merge only after the dev approves. Opening the PR triggers the Claude review workflow, which posts inline comments.
- **Write the unit tests first, then the feature.** Start with failing tests that describe the behavior, then write the code that makes them pass.
- **One story = one branch = one PR, and each story leaves a working, demoable app.**
- **Build each story in its phases (P1, P2, …), listed as the story's checklist. After each phase, stop and let the dev review. Start the next phase only after they say so.**
- **PR descriptions follow `.github/pull_request_template.md`.** `gh pr create --body` skips the template, so write the body to a file in the scratchpad from the template and pass it with `--body-file`. Keep every heading, and write "None." under any that don't apply. **Leave every QA checkbox unticked:** they're for the reviewer's manual testing, and a pre-ticked box reads as already tested. Report checks Claude ran in "Additional Notes" as plain text, not checkboxes. End with the Claude Code attribution line.
- **Stories live in Shortcut**, workspace "Personal Projects" (Standard workflow), epic [161](https://app.shortcut.com/personal-projects-15/epic/161) "Halibut - MVP".
  - Put the bracketed tag, e.g. `[sc-170]`, in commit messages and PR bodies. Shortcut only links a PR to a story when it sees the bracketed form. Link stories the PR only partly fixes, or just mentions, by URL without the tag, so the merge doesn't close them.
  - When the PR opens, move the stories it delivers to In Review. After the merge, move them to Done.
  - When docs reference something a later story builds, tag it with that story here and add a "Done when" checkbox to that story to remove the tag.
- **Update `docs/ROADMAP.md` and `docs/design.md` on the branch before the PR.** In the roadmap, mark the delivered stories done with the PR number, add any new stories, and update the "as of" date. When a story is added, closed or moved, update the epic description too. Fix any part of the design doc that no longer matches the code.
- **Whenever work is left uncommitted, end the reply with a ready-to-paste commit command.** Give a one-line summary with the story tags in the first `-m`, and one bullet per change in the second `-m`. Give only the `git commit` command: no `git add` and no `git diff --cached` lines, because the dev stages and checks the files themselves:
  ```sh
  git commit -m "Summary of change [sc-170]" -m "- First change
  - Second change"
  ```

## Code review

The Claude review workflow follows this section, and so does Claude when triaging review comments.

### Severity

Every finding's title starts with one circle:

- 🔴 **Blocking:** in normal use, the change crashes, loses or leaks data, opens a security hole, breaks the main flow (fetch jobs, see them ranked, open and evaluate one, track an application), or makes something worse than it is on `main`.
- 🟡 **Minor:** a real bug in the PR's code, but the trigger is unlikely (an upstream outage, odd config) or the impact is small.
- 🟢 **Nit:** style, naming, refactors, extra hardening, defensive checks, tests that could be stronger, and "what if" cases with no realistic trigger.
- 🟣 **Pre-existing:** a bug that's also on `main`, which the PR doesn't make worse.

Weigh how likely it is; the app only runs locally. Exception: these are **always 🔴**, however unlikely the trigger:

- importing the plain Prisma client in feature code
- raw SQL without a `userId` filter
- the private framework, salary thresholds or resume text leaking into the repo or logs
- LLM or email output triggering an action beyond creating job stubs
- spending JSearch requests without a click

### Reviewer limits

- Post every 🔴 finding, and at most 3 🟡/🟢 findings per run in total.
- Post 🟣 only for lines the PR touches.
- Code written to fix an earlier finding only gets a new finding if it's 🔴.

### Triage

This is for Claude in the working session, after the review posts. The reviewer only comments: it never files stories or touches Shortcut.

1. **Verify the finding.** Read the code and check that the failure scenario can really happen. If it's wrong or hallucinated, reply with why, resolve the thread, and file nothing.
2. **Check the circle.** If it's missing or wrong, set it by the rules above and tell the dev.
3. **Act on it:**
   - 🔴: the PR doesn't merge until it's fixed. Fix it in this PR, under the PR's existing stories. No new story.
   - 🟡: list it for the dev with a recommendation. File a To Do story in epic 161 only if they say yes, and link it by URL in the PR's "Related" line, not as a tag. Not fixed in this PR.
   - 🟢: no story. Reply "Nit, not fixing" and resolve the thread.
   - 🟣: search epic 161 for an existing story and link it if there is one. Otherwise propose one, and file it only if the dev says yes. Not fixed in this PR.
   - Each filed story is a `bug` or a `chore`, and includes the problem, the failure scenario, and a fix code snippet.
4. **Stop after two rounds of review fixes.** If a third push still draws a 🔴, ask the dev before fixing it.

## Open work

Shortcut epic [161](https://app.shortcut.com/personal-projects-15/epic/161) is the source of truth, and its description carries the story list. [`docs/ROADMAP.md`](docs/ROADMAP.md) mirrors it. **What to pick up next:** the first open story, top to bottom. When a story is added, closed or moved, update both places.
